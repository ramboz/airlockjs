// Hosted stock-vs-Airlock pair runner (spec 064-16 corrected live check, scenario S1 page-view-library).
//   node runner.mjs --dry  --page <local http origin URL> --out <dir>
//   node runner.mjs --live --readiness <receipt.json> --out <new private dir outside the repo>
// Both arms load the REAL hosted page (the document is never fulfilled or replaced), headed, with the same S1 input.
// The stock arm drives the page's own stock Alloy; the Airlock arm loads the unmodified production adapter and chamber
// worker AFTER the page's real EDS bootstrap has finished (the page itself does not boot Airlock), through listed
// same-origin assets, with the consent hold ON and a governed grant. The browser context routes every request through
// guard.mjs (frozen request-KIND guard: one stock interact; one Airlock governed set-consent plus one interact): wrong
// targets, extra sends and any Airlock vendor request the chamber did not itself ask for are aborted before they leave,
// and the spend is persisted before the request continues. Exit 0 only for a complete run; anything else exits 3 with
// the settled evidence preserved. Dry mode answers the vendor hosts from the frozen baseline and refuses a non-loopback
// page; it is never evidence.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, constants, fsyncSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GUARD_SHA256, SERVED_ASSET_PREFIX, VENDOR_HOSTS, armBudget, assertBaselineUnchanged, assertDecisions, assertEffectiveConfig, collectEdsEvidence, errCode, normalizeTarget, pageViewEvent,
  assertEquivalentArms, assertHostedEds, assertNoNativeDispatch, checkReadiness, classifyRequest, consumeAuthorization,
  finishArm, findCorrelatedFetch, initLedger, preparePrivateRun, recordAbort, spendRequest, spentFor, startArm,
} from "./guard.mjs";
import { compareRequest, compareResponse, compareToBaseline, summarize } from "./compare.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASELINE = "test/fixtures/adobe-capture/s1-base.json";
const BASELINE_SHA = "e4da26251b69efe5fb72da4ba3ac5d8856701f8ab414c3a677c6a8c1a5515019";
const ALLOY_SHA = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";
const PV = { xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } } } };
// The governed equivalent of the stock `defaultConsent:"in"` of S1: an explicit grant, delivered through the consent vector.
const GOVERNED_CONSENT = Object.freeze({ analytics_storage: "granted", personalization: "granted" });
const ARM_TIMEOUT_MS = 90000;
const EXIT_INCOMPLETE = 3;

export const hashAssets = (assets) => ({ ...Object.fromEntries(Object.entries(assets).map(([k, v]) => [k, createHash("sha256").update(v).digest("hex")])), alloy: ALLOY_SHA });
const sha = (b) => createHash("sha256").update(b).digest("hex");
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${what}`)), ms))]);

export function writePrivate(dir, name, text) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const fd = openSync(join(dir, name), constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o600);
  writeSync(fd, text); fsyncSync(fd); closeSync(fd);
  return { name, sha256: sha(text), bytes: Buffer.byteLength(text) };
}

export function loadBaseline(repo = REPO) {
  const bytes = readFileSync(join(repo, BASELINE));
  const problems = assertBaselineUnchanged({ expectedSha: BASELINE_SHA, actualSha: sha(bytes) });
  if (problems.length) throw new Error(problems.join("; "));
  const fixture = JSON.parse(bytes.toString("utf8"));
  const recorded = fixture.requests.find((r) => r.method === "POST");
  const input = fixture.manifest.input_state;
  const pageUrl = new URL(input.url);
  pageUrl.searchParams.set("run", `airlock064-${randomBytes(16).toString("hex")}`);
  const libInfo = fixture.capture.steps.find((x) => x.step === "getLibraryInfo")?.result?.libraryInfo;
  return {
    fixture, recorded, input, baselineConfigs: libInfo?.configs ?? null, pageUrl: pageUrl.toString(),
    alloyPath: new URL(fixture.requests[0].url).pathname,
    datastreamId: new URL(recorded.url).searchParams.get("configId"),
    orgId: "908936ED5D35CC220A495CD4@AdobeOrg",
  };
}

export async function bundleAssets(repo = REPO) {
  const common = { bundle: true, format: "iife", platform: "browser", target: "es2022", write: false, logLevel: "silent" };
  const [adapter, worker] = await Promise.all([
    build({ ...common, entryPoints: [join(repo, "adapters/eds/index.js")], globalName: "AirlockEds" }),
    build({ ...common, entryPoints: [join(repo, "connectors/alloy/alloy-chamber.worker.js")] }),
  ]);
  return {
    [`${SERVED_ASSET_PREFIX}adapter.js`]: adapter.outputFiles[0].text,
    [`${SERVED_ASSET_PREFIX}chamber.js`]: worker.outputFiles[0].text,
  };
}


// Main-thread, passive: watches the production chamber's messages (init, fetches) and the host's replies, and records
// which commands the page's own stock `alloy` receives. It never alters a message or a call.
const OBSERVER = `
window.__pair = { init: null, result: null, fetches: [], replies: [], other: [], diag: [], nativeCalls: [] };
(() => {
  let v;
  Object.defineProperty(window, "alloy", { configurable: true, get() { return v; }, set(f) {
    v = typeof f === "function" ? new Proxy(f, { apply(t, th, args) { window.__pair.nativeCalls.push(String(args[0])); return Reflect.apply(t, th, args); } }) : f;
  } });
})();
const NW = window.Worker;
window.Worker = class extends NW {
  constructor(...a) {
    super(...a);
    const post = this.postMessage.bind(this);
    this.postMessage = (m, ...r) => {
      if (m && m.type === "init") window.__pair.init = JSON.parse(JSON.stringify({ config: m.config, consent: m.consent, bundleUrl: m.bundleUrl }));
      if (m && m.type === "intercepted-fetch-response") window.__pair.replies.push({ id: m.id, status: m.status, statusText: m.statusText, headers: m.headers, body: m.body });
      return post(m, ...r);
    };
    this.addEventListener("message", (e) => { const m = e.data || {};
      if (m.type === "intercepted-fetch") window.__pair.fetches.push({ id: m.id, url: m.url, method: m.method, headers: m.headers, body: m.body, beacon: !!m.beacon });
      else if (m.type === "result") window.__pair.result = { summary: { egressConfined: m.summary && m.summary.egressConfined, importScriptsRevoked: m.summary && m.summary.importScriptsRevoked, sendEventSettled: m.summary && m.summary.sendEventSettled } };
      else if (m.type === "fatal") window.__pair.other.push({ type: m.type, phase: m.phase }); });
  }
};`;

const isVendor = (u) => { try { return VENDOR_HOSTS.includes(new URL(u).hostname); } catch { return false; } };
const interactOf = (records) => records.filter((q) => q.method === "POST" && /\/v1\/interact/.test(q.url) && q.status !== undefined);

async function runArm({ arm, mode, ctx, out, ledger, base, assets, budget, headed }) {
  startArm(ledger, arm);
  const profile = join(out, "profiles", arm);
  mkdirSync(profile, { recursive: true, mode: 0o700 });
  const rec = { arm, mode, requests: [], aborts: [], steps: [], problems: [], error: null, safety_stop: null };
  const pageOrigin = new URL(ctx.pageUrl).origin;
  const started = Date.now();
  const used = new Set(); // chamber fetches already matched to a vendor request
  const gate = { verified: arm === "airlock" };
  const records = [];
  const pageLog = [];
  const byReq = new Map();
  const pending = new Set();
  let context, page, killer;
  try {
    context = await chromium.launchPersistentContext(profile, {
      headless: !headed, viewport: base.input.viewport, locale: base.input.locale, timezoneId: base.input.timezone,
      serviceWorkers: "block",
    });
    killer = setTimeout(() => { rec.error ??= "arm deadline exceeded"; rec.error_code ??= "E_DEADLINE"; context.close().catch(() => {}); }, ARM_TIMEOUT_MS);
    // Request evidence (url, method, headers, body) is captured when the request is issued, before any response or failure
    // can lose it; later events only add to the same record. Observer tasks are tracked and drained before close.
    const track = (p) => { const t = p.catch(() => {}).finally(() => pending.delete(t)); pending.add(t); };
    context.on("request", (req) => {
      if (!isVendor(req.url())) return;
      const r0 = { url: req.url(), method: req.method(), headers: req.headers(), body: req.postData() };
      byReq.set(req, r0); records.push(r0);
      track((async () => { r0.headers = await req.allHeaders(); })());
    });
    context.on("requestfinished", (req) => {
      const r0 = byReq.get(req); if (!r0) return;
      track((async () => {
        try {
          const res = await req.response();
          r0.status = res.status(); r0.response_headers = await res.allHeaders(); r0.response_body = await res.text();
        } catch (e) { r0.observe_error = errCode(e); r0.observe_detail = String(e?.message || e); }
      })());
    });
    context.on("requestfailed", (req) => { const r0 = byReq.get(req); if (r0) r0.failure = req.failure()?.errorText ?? "failed"; });
    await context.route("**/*", async (route) => {
      const req = route.request();
      const refuse = (reason) => {
        rec.aborts.push({ host: new URL(req.url()).hostname, reason });
        recordAbort(ledger, arm, reason);
        if (isVendor(req.url())) rec.safety_stop ??= reason;
        return route.abort("blockedbyclient");
      };
      const d = classifyRequest({
        url: req.url(), method: req.method(), arm, pageOrigin, datastreamId: base.datastreamId,
        servedAssets: Object.keys(assets), budget, spent: spentFor(ledger, arm),
      });
      if (d.action === "abort") return refuse(d.reason);
      if (d.action === "serve-asset") return route.fulfill({ contentType: "text/javascript", body: assets[d.asset] });
      if (d.spend) {
        // Pre-send gates: effective config verified, and (Airlock) the request is one the chamber itself asked for.
        if (!gate.verified) return refuse("effective-config-unverified");
        if (arm === "airlock") {
          let seen;
          try { seen = await page.evaluate(() => ({ init: window.__pair.init, fetches: window.__pair.fetches, nativeCalls: window.__pair.nativeCalls })); } catch { return refuse("chamber-state-unreadable"); }
          const cfg = assertEffectiveConfig({ baseline: base.baselineConfigs, airlock: seen.init });
          if (cfg.length) { rec.problems.push(...cfg); return refuse("effective-config-mismatch"); }
          if (assertNoNativeDispatch(seen.nativeCalls).length) return refuse("page-native-dispatch");
          const i = findCorrelatedFetch(seen.fetches, used, req.url(), req.postData());
          if (i < 0) return refuse("uncorrelated-vendor-request");
          used.add(i);
        }
        try { spendRequest(ledger, arm, d.kind, budget); } catch (e) { rec.safety_stop ??= String(e.message); return route.abort("blockedbyclient"); }
        if (mode === "dry") {
          const ok = d.kind === "interact" ? base.recorded : { status: 200, response_headers: { "content-type": "application/json" }, response_body: JSON.stringify({ requestId: "dry", handle: [{ type: "state:store", payload: [{ key: `kndctr_${base.orgId.replace("@", "_")}_consent`, value: "general=in", maxAge: 15552000 }] }] }) };
          const keep = Object.fromEntries(Object.entries(ok.response_headers || {}).filter(([k]) => !/^(content-encoding|content-length|set-cookie|date|server|via|strict-transport-security|:)/i.test(k)));
          // The recorded CORS headers name the hosted origin; the dry page is loopback, so name that instead.
          for (const k of Object.keys(keep)) if (/^access-control-/i.test(k)) delete keep[k];
          return route.fulfill({ status: ok.status, headers: { ...keep, "access-control-allow-origin": pageOrigin, "access-control-allow-credentials": "true" }, body: ok.response_body });
        }
      }
      return route.continue();
    });
    await context.addInitScript(OBSERVER);
    page = context.pages()[0] ?? await context.newPage();
        const step = async (name, p) => {
      const r = await withTimeout(p, 25000, name);
      const ok = r && typeof r === "object" && "ok" in r ? r.ok : true;
      rec.steps.push({ step: name, at_ms: Date.now() - started, ok, ...(ok ? {} : { error: r.error }) });
      if (!ok) throw new Error(`sdk call failed: ${name}`);
      return r;
    };
    page.on("pageerror", (e) => pageLog.push({ t: "pageerror", m: String(e.message).slice(0, 300) }));
    page.on("console", (m) => { if (/error|warn/.test(m.type()) && pageLog.length < 40) pageLog.push({ t: m.type(), m: m.text().slice(0, 300) }); });
    await withTimeout(page.goto(ctx.pageUrl, { waitUntil: "load" }), 30000, "goto");
    await withTimeout(page.waitForFunction(() => window.__airlockCapture || window.__airlockCaptureFailure, null, { timeout: 30000 }), 35000, "capture gate");
    if (await page.evaluate(() => window.__airlockCaptureFailure)) throw new Error("capture gate failed to start");
    // The document must be the hosted EDS page with its OWN bootstrap completed (sections and blocks loaded, body revealed);
    // live mode waits for that, then refuses anything else. Reading the DOM sends nothing.
    const collect = () => page.evaluate(`(${collectEdsEvidence.toString()})(window)`);
    let eds = await collect();
    for (let n = 0; n < 40 && assertHostedEds(eds).length && mode === "live"; n++) { await page.waitForTimeout(500); eds = await collect(); }
    rec.eds = { evidence: eds, problems: assertHostedEds(eds) };
    if (mode === "live" && rec.eds.problems.length) throw new Error(`hosted EDS bootstrap not complete: ${rec.eds.problems.length} check(s) failed`);
    // The hosted vendored Alloy must be the pinned bytes before anything is sent.
    const alloyHash = await page.evaluate(async (p) => {
      const buf = await (await fetch(p)).arrayBuffer();
      return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
    }, base.alloyPath);
    if (alloyHash !== ALLOY_SHA) throw new Error("hosted alloy bytes do not match the pin");
    rec.alloy_sha256 = alloyHash;
    if (arm === "stock") {
      const call = (c, o) => page.evaluate(async ([c, o]) => {
        try { const r = await window.alloy(c, o); return { ok: true, result: JSON.parse(JSON.stringify(r ?? null)) }; } catch (e) { return { ok: false, error: { name: e.name, message: e.message } }; }
      }, [c, o]);
      await step("configure", call("configure", { datastreamId: base.datastreamId, orgId: base.orgId, defaultConsent: "in", clickCollectionEnabled: false }));
      const info = await step("getLibraryInfo", call("getLibraryInfo"));
      rec.effective_config = info.result?.libraryInfo?.configs ?? null;
      const cfg = assertEffectiveConfig({ baseline: base.baselineConfigs, stock: rec.effective_config });
      if (cfg.length) { rec.problems.push(...cfg); throw new Error("effective stock config is not the S1 input"); }
      gate.verified = true;
      await step("sendEvent", call("sendEvent", PV));
    } else {
      await page.addScriptTag({ url: `${SERVED_ASSET_PREFIX}adapter.js` });
      await page.evaluate(async ({ bundleUrl, workerUrl, datastreamId, orgId, consent }) => {
        window.__handle = await window.AirlockEds.bootAlloy({
          bundleUrl, workerUrl, datastreamId, orgId, clickCollectionEnabled: false, consent,
          onDiagnostic: (r) => { window.__pair.diag.push(JSON.parse(JSON.stringify(r))); },
        });
      }, { bundleUrl: base.alloyPath, workerUrl: `${SERVED_ASSET_PREFIX}chamber.js`, datastreamId: base.datastreamId, orgId: base.orgId, consent: GOVERNED_CONSENT });
      rec.steps.push({ step: "bootAlloy", at_ms: Date.now() - started, ok: true });
      await page.evaluate((ev) => window.__handle.push(ev), pageViewEvent(PV.xdm));
      rec.steps.push({ step: "push(page_view)", at_ms: Date.now() - started, ok: true });
      const want = budget.interact + budget["set-consent"];
      await withTimeout(page.waitForFunction((n) => window.__pair.replies.length >= n, want, { timeout: 40000 }), 45000, "dispatch+response");
    }
    await page.waitForTimeout(2500);
  } catch (e) {
    rec.error ??= String(e.message || e);
    rec.error_code ??= errCode(e);
  } finally {
    clearTimeout(killer);
    rec.page_log = pageLog;
    await Promise.allSettled([...pending]);
    if (page) {
      try { rec.chamber = await page.evaluate(() => window.__pair); } catch { /* context already closed */ }
      if (arm === "airlock") try { rec.stats = await page.evaluate(() => JSON.parse(JSON.stringify(window.__handle.stats()))); } catch { rec.stats = null; }
    }
    try { rec.cookies = (await context.cookies()).map((c) => ({ name: c.name, domain: c.domain, value: c.value })); } catch { rec.cookies = null; }
    await context?.close().catch(() => {});
    rmSync(profile, { recursive: true, force: true });
    rec.requests = records;
    rec.spent = spentFor(ledger, arm);
    rec.elapsed_ms = Date.now() - started;
  }
  if (arm === "airlock" && rec.chamber) {
    rec.problems.push(...assertNoNativeDispatch(rec.chamber.nativeCalls));
    rec.problems.push(...assertDecisions({ vendorRequests: records.filter((q) => q.method === "POST" && q.status !== undefined), chamber: rec.chamber, budget, init: rec.chamber.init }));
  }
  if (rec.requests.some((q) => q.observe_error || q.failure || (q.method === "POST" && q.status === undefined))) rec.problems.push("a vendor request failed or was not observed");
  if (rec.spent.interact !== budget.interact || rec.spent["set-consent"] !== budget["set-consent"]) rec.problems.push(`spend ${JSON.stringify(rec.spent)} differs from the arm budget`);
  const file = writePrivate(out, `raw-${arm}.json`, JSON.stringify(rec, null, 2));
  finishArm(ledger, arm, rec.error ? "ERROR" : rec.safety_stop ? "SAFETY_STOP" : rec.problems.length ? "INCOMPLETE" : "COMPLETED");
  return { rec, file };
}

export async function runPair({ mode, pageUrl, out, headed, readiness, repo = REPO }) {
  const base = loadBaseline(repo);
  if (!base.baselineConfigs) throw new Error("frozen baseline has no recorded library info");
  if (pageUrl) base.pageUrl = pageUrl;
  const host = new URL(base.pageUrl).hostname;
  const loopback = host === "127.0.0.1" || host === "localhost";
  if (mode === "dry" && !loopback) throw new Error("dry mode only runs against a loopback page");
  const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" }).trim();
  const head = git("rev-parse", "HEAD"), tree = git("rev-parse", "HEAD^{tree}");
  const dirty = git("status", "--porcelain", "--untracked-files=all").length > 0;
  const assets = await bundleAssets(repo);
  const assetHashes = hashAssets(assets);
  const target = normalizeTarget(base.pageUrl);
  if (mode === "live") {
    if (loopback) throw new Error("live mode needs the hosted page");
    if (!headed) throw new Error("live mode is headed only");
    if (dirty) throw new Error("source tree is not clean: the reviewed commit is not what would run");
    let r;
    try { r = JSON.parse(readFileSync(readiness ?? "", "utf8")); } catch { throw new Error("live mode needs the readiness receipt"); }
    const bad = checkReadiness(r, { head, tree, guardSha: GUARD_SHA256, out, assets: assetHashes, target });
    if (bad.length) throw new Error(`readiness receipt refused: ${bad.length} binding(s) differ`);
  }
  const inputOf = (arm) => ({ url: base.pageUrl, viewport: base.input.viewport, locale: base.input.locale, timezone: base.input.timezone, headed: Boolean(headed), referrer: null, pageReplaced: false, arm });
  const problems = assertEquivalentArms({ input: inputOf("stock") }, { input: inputOf("airlock") });
  if (mode === "dry" && !headed) problems.splice(0, problems.length, ...problems.filter((p) => !/not headed|\.headed differs/.test(p)));
  if (problems.length) throw new Error(`arms not equivalent: ${problems.join("; ")}`);

  const runDir = preparePrivateRun(out, { repo });
  if (mode === "live") consumeAuthorization(readiness);
  const ledger = join(runDir, "ledger.json");
  initLedger(ledger, { guardSha: GUARD_SHA256, runSha: sha(runDir) });
  writePrivate(runDir, "run.json", JSON.stringify({ mode, head, tree, source_dirty: dirty, assets_sha256: assetHashes, target_sha256: target, guard_sha256: GUARD_SHA256, run_location_sha256: sha(runDir), created: new Date().toISOString() }, null, 2));
  const results = {};
  const failures = [];
  const sealedErrors = [];
  let comparison = null;
  const files = {};
  try {
    const shared = { mode, out: runDir, ledger, base, assets, headed, ctx: { pageUrl: base.pageUrl } };
    for (const arm of ["stock", "airlock"]) {
      results[arm] = await runArm({ ...shared, arm, budget: armBudget(arm) });
      files[arm] = results[arm].file;
      const r = results[arm].rec;
      if (r.error) failures.push(`${arm}: ${r.error_code ?? "E_UNCLASSIFIED"}`);
      if (r.safety_stop) failures.push(`${arm}: safety stop ${r.safety_stop}`);
      for (const p of r.problems) failures.push(`${arm}: ${p}`);
      if (r.error || r.safety_stop) break;
    }
    const one = (arm) => { const q = results[arm] ? interactOf(results[arm].rec.requests) : []; return q.length === 1 ? q[0] : null; };
    const s = one("stock"), a = one("airlock");
    if (s && a) {
      comparison = {
        arms: { request: compareRequest(s, a), response: compareResponse({ status: s.status, headers: s.response_headers, body: s.response_body }, { status: a.status, headers: a.response_headers, body: a.response_body }) },
        stock_vs_baseline: compareToBaseline(base.recorded, s),
        airlock_vs_baseline: compareToBaseline(base.recorded, a),
        note: "the Airlock governed set-consent request has no frozen-baseline counterpart",
      };
      files.comparison = writePrivate(runDir, "comparison.json", JSON.stringify(comparison, null, 2));
    } else failures.push("no stock/airlock interact pair to compare");
  } catch (e) {
    failures.push(`runner: ${errCode(e)}`);
    sealedErrors.push(String(e?.stack || e));
  }
  const outcome = failures.length ? "incomplete" : "complete";
  const result = {
    mode, outcome, failures, guard_sha256: GUARD_SHA256, head, files,
    live_evidence: mode === "live" && outcome === "complete",
    hosted_eds_complete: Object.fromEntries(Object.entries(results).map(([n, x]) => [n, (x.rec.eds?.problems ?? ["not collected"]).length === 0])),
    arms: Object.fromEntries(Object.entries(results).map(([n, r]) => [n, { error: r.rec.error_code ?? null, safety_stop: r.rec.safety_stop, aborts: r.rec.aborts.length, requests: r.rec.requests.length, spent: r.rec.spent, steps: r.rec.steps.map((st) => `${st.step}:${st.ok}`) }])),
    summary: comparison ? { arms: summarize(comparison.arms), stock_vs_baseline: summarize(comparison.stock_vs_baseline), airlock_vs_baseline: summarize(comparison.airlock_vs_baseline) } : null,
  };
  if (sealedErrors.length) files.sealed_errors = writePrivate(runDir, "sealed-errors.txt", sealedErrors.join("\n"));
  files.result = writePrivate(runDir, "result.json", JSON.stringify(result, null, 2));
  return result;
}

const CLI_FLAGS = new Set(["--dry", "--live", "--headed", "--page", "--out", "--readiness", "--describe"]);
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const unknown = a.filter((x) => x.startsWith("--") && !CLI_FLAGS.has(x));
  if (unknown.length) { console.error(`unknown option ${unknown.join(", ")}`); process.exit(2); }
  const arg = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
  if (a.includes("--describe")) {
    // Offline: the bindings a readiness receipt must carry (hashes only; nothing private, nothing sent).
    const g = (...x) => execFileSync("git", ["-C", REPO, ...x], { encoding: "utf8" }).trim();
    bundleAssets(REPO).then((as) => {
      console.log(JSON.stringify({ head: g("rev-parse", "HEAD"), tree: g("rev-parse", "HEAD^{tree}"), source_clean: g("status", "--porcelain", "--untracked-files=all") === "", guard_sha256: GUARD_SHA256, assets_sha256: hashAssets(as), target_sha256: normalizeTarget(loadBaseline(REPO).pageUrl) }, null, 1));
      process.exit(0);
    }).catch((e) => { console.error(errCode(e)); process.exit(1); });
  } else {
  const dry = a.includes("--dry"), live = a.includes("--live");
  if (dry === live) { console.error("choose exactly one of --dry / --live"); process.exit(2); }
  const out = arg("--out");
  if (!out) { console.error("--out is required"); process.exit(2); }
  setTimeout(() => { console.error("global watchdog"); process.exit(4); }, 240000).unref();
  runPair({ mode: dry ? "dry" : "live", pageUrl: arg("--page"), out: resolve(out), headed: live || a.includes("--headed"), readiness: arg("--readiness") })
    .then((r) => { console.log(JSON.stringify(r, null, 1)); process.exit(r.outcome === "complete" ? 0 : EXIT_INCOMPLETE); })
    .catch((e) => { console.error(errCode(e)); process.exit(1); });
}
}
