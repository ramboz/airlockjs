// Hosted stock-vs-Airlock pair runner (spec 064-16 corrected live check, scenario S1 page-view-library).
//   node runner.mjs --dry  --page <local http origin URL> --out <dir>
//   node runner.mjs --live --readiness <receipt.json> --out <dir>
// Both arms load the REAL hosted page (the document is never fulfilled or replaced), headed, with the same S1 input.
// The stock arm drives the page's own stock Alloy; the Airlock arm loads the unmodified production adapter and chamber
// worker next to it through listed same-origin assets, with the consent hold ON and a governed grant. The browser
// context routes every request through guard.mjs: one interact per arm, wrong targets and extra sends are aborted
// before they leave, and the spend is persisted before the request continues. Dry mode answers the vendor hosts from
// the frozen baseline and refuses a non-loopback page; it is never evidence.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, constants, fsyncSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SERVED_ASSET_PREFIX, VENDOR_HOSTS, armBudget, assertBaselineUnchanged, assertEquivalentArms, classifyRequest,
  finishArm, recordAbort, spendRequest, spentFor, startArm,
} from "./guard.mjs";
import { compareRequest, compareResponse, summarize } from "./compare.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASELINE = "test/fixtures/adobe-capture/s1-base.json";
const BASELINE_SHA = "e4da26251b69efe5fb72da4ba3ac5d8856701f8ab414c3a677c6a8c1a5515019";
const ALLOY_SHA = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";
const PV = { xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } } } };
// The governed equivalent of the stock `defaultConsent:"in"` of S1: an explicit grant, delivered through the consent vector.
const GOVERNED_CONSENT = Object.freeze({ analytics_storage: "granted", personalization: "granted" });
const ARM_TIMEOUT_MS = 90000;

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
  return {
    fixture, recorded, input, pageUrl: pageUrl.toString(),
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

// Main-thread, passive: watches the production chamber's messages and the host's replies. It never alters either.
const OBSERVER = `
window.__pair = { fetches: [], replies: [], other: [], diag: [] };
const NW = window.Worker;
window.Worker = class extends NW {
  constructor(...a) {
    super(...a);
    const post = this.postMessage.bind(this);
    this.postMessage = (m, ...r) => { if (m && m.type === "intercepted-fetch-response") window.__pair.replies.push({ id: m.id, status: m.status, statusText: m.statusText, headers: m.headers, body: m.body }); return post(m, ...r); };
    this.addEventListener("message", (e) => { const m = e.data || {};
      if (m.type === "intercepted-fetch") window.__pair.fetches.push({ id: m.id, url: m.url, method: m.method, headers: m.headers, body: m.body, beacon: !!m.beacon });
      else if (m.type === "fatal") window.__pair.other.push({ type: m.type, phase: m.phase }); });
  }
};`;

async function runArm({ arm, mode, ctx, out, ledger, base, assets, budget, headed }) {
  startArm(ledger, arm);
  const profile = mkdtempSync(join(tmpdir(), `pair-${arm}-`));
  const rec = { arm, mode, requests: [], aborts: [], steps: [], error: null, safety_stop: null };
  const pageOrigin = new URL(ctx.pageUrl).origin;
  const started = Date.now();
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, {
      headless: !headed, viewport: base.input.viewport, locale: base.input.locale, timezoneId: base.input.timezone,
      serviceWorkers: "block",
    });
    const records = [];
    context.on("requestfinished", async (req) => {
      if (!VENDOR_HOSTS.includes(new URL(req.url()).hostname)) return;
      try {
        const res = await req.response();
        records.push({ url: req.url(), method: req.method(), headers: await req.allHeaders(), body: req.postData(), status: res.status(), response_headers: await res.allHeaders(), response_body: await res.text() });
      } catch (e) { records.push({ url: req.url(), method: req.method(), observe_error: String(e.message || e) }); }
    });
    context.on("requestfailed", (req) => { if (VENDOR_HOSTS.includes(new URL(req.url()).hostname)) records.push({ url: req.url(), method: req.method(), failure: req.failure()?.errorText }); });
    await context.route("**/*", async (route) => {
      const req = route.request();
      const d = classifyRequest({
        url: req.url(), method: req.method(), arm, pageOrigin, datastreamId: base.datastreamId,
        servedAssets: Object.keys(assets), budget, spent: spentFor(ledger, arm),
      });
      if (d.action === "abort") {
        rec.aborts.push({ host: new URL(req.url()).hostname, reason: d.reason });
        recordAbort(ledger, arm, d.reason);
        if (VENDOR_HOSTS.includes(new URL(req.url()).hostname)) rec.safety_stop ??= d.reason;
        return route.abort("blockedbyclient");
      }
      if (d.action === "serve-asset") return route.fulfill({ contentType: "text/javascript", body: assets[d.asset] });
      if (d.spend) {
        try { spendRequest(ledger, arm, d.kind, budget); } catch (e) { rec.safety_stop ??= String(e.message); return route.abort("blockedbyclient"); }
        if (mode === "dry") {
          const ok = d.kind === "interact" ? base.recorded : { status: 200, response_headers: { "content-type": "application/json" }, response_body: JSON.stringify({ requestId: "dry", handle: [{ type: "state:store", payload: [{ key: `kndctr_${base.orgId.replace("@", "_")}_consent`, value: "general=in", maxAge: 15552000 }] }] }) };
          const keep = Object.fromEntries(Object.entries(ok.response_headers || {}).filter(([k]) => !/^(content-encoding|content-length|set-cookie|date|server|via|strict-transport-security|:)/i.test(k)));
          // The recorded CORS headers name the hosted origin; the dry page is loopback, so name that instead.
          for (const k of Object.keys(keep)) if (/^access-control-/i.test(k)) delete keep[k];
          const pageOrigin = new URL(ctx.pageUrl).origin;
          return route.fulfill({ status: ok.status, headers: { ...keep, "access-control-allow-origin": pageOrigin, "access-control-allow-credentials": "true" }, body: ok.response_body });
        }
      }
      return route.continue();
    });
    if (arm === "airlock") await context.addInitScript(OBSERVER);
    const page = context.pages()[0] ?? await context.newPage();
    const pageLog = [];
    const step = async (name, p) => { const r = await withTimeout(p, 25000, name); rec.steps.push({ step: name, at_ms: Date.now() - started, ok: r && typeof r === "object" && "ok" in r ? r.ok : true }); return r; };
    page.on("pageerror", (e) => pageLog.push({ t: "pageerror", m: String(e.message).slice(0, 300) }));
    page.on("console", (m) => { if (/error|warn/.test(m.type()) && pageLog.length < 40) pageLog.push({ t: m.type(), m: m.text().slice(0, 300) }); });
    await withTimeout(page.goto(ctx.pageUrl, { waitUntil: "load" }), 30000, "goto");
    await withTimeout(page.waitForFunction(() => window.__airlockCapture || window.__airlockCaptureFailure, null, { timeout: 30000 }), 35000, "capture gate");
    if (await page.evaluate(() => window.__airlockCaptureFailure)) throw new Error("capture gate failed to start");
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
      await step("getLibraryInfo", call("getLibraryInfo"));
      await step("sendEvent", call("sendEvent", PV));
    } else {
      await page.addScriptTag({ url: `${SERVED_ASSET_PREFIX}adapter.js` });
      await page.evaluate(async ({ bundleUrl, workerUrl, datastreamId, orgId, consent }) => {
        window.__diagnostics = [];
        window.__handle = await window.AirlockEds.bootAlloy({
          bundleUrl, workerUrl, datastreamId, orgId, clickCollectionEnabled: false, consent,
          onDiagnostic: (r) => { window.__pair.diag.push(JSON.parse(JSON.stringify(r))); },
        });
      }, { bundleUrl: base.alloyPath, workerUrl: `${SERVED_ASSET_PREFIX}chamber.js`, datastreamId: base.datastreamId, orgId: base.orgId, consent: GOVERNED_CONSENT });
      rec.steps.push({ step: "bootAlloy", at_ms: Date.now() - started, ok: true });
      await page.evaluate((xdm) => window.__handle.push({ event: "page_view", page_location: location.href, params: { xdm } }), PV.xdm);
      rec.steps.push({ step: "push(page_view)", at_ms: Date.now() - started, ok: true });
      const want = budget.interact + budget["set-consent"];
      await withTimeout(page.waitForFunction((n) => window.__pair.replies.length >= n, want, { timeout: 40000 }), 45000, "dispatch+response").catch((e) => rec.steps.push({ step: "wait-dispatch", ok: false, error: e.message }));
    }
    await page.waitForTimeout(2500);
    rec.requests = records;
    rec.cookies = (await context.cookies()).map((c) => ({ name: c.name, domain: c.domain, value: c.value }));
    if (arm === "airlock") {
      rec.chamber = await page.evaluate(() => window.__pair);
      rec.stats = await page.evaluate(() => { try { return JSON.parse(JSON.stringify(window.__handle.stats())); } catch { return null; } });
    }
    rec.page_log = pageLog;
    rec.spent = spentFor(ledger, arm);
    rec.elapsed_ms = Date.now() - started;
  } catch (e) {
    rec.error = String(e.message || e);
  } finally {
    await context?.close().catch(() => {});
    rmSync(profile, { recursive: true, force: true });
  }
  const file = writePrivate(out, `raw-${arm}.json`, JSON.stringify(rec, null, 2));
  finishArm(ledger, arm, rec.error ? "ERROR" : rec.safety_stop ? "SAFETY_STOP" : "COMPLETED");
  return { rec, file };
}

export async function runPair({ mode, pageUrl, out, headed, readiness, governedConsentRequest = false, repo = REPO }) {
  const base = loadBaseline(repo);
  if (pageUrl) base.pageUrl = pageUrl;
  const host = new URL(base.pageUrl).hostname;
  const loopback = host === "127.0.0.1" || host === "localhost";
  if (mode === "dry" && !loopback) throw new Error("dry mode only runs against a loopback page");
  if (mode === "live") {
    if (loopback) throw new Error("live mode needs the hosted page");
    if (!headed) throw new Error("live mode is headed only");
    const head = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    let r;
    try { r = JSON.parse(readFileSync(readiness ?? "", "utf8")); } catch { throw new Error("live mode needs the readiness receipt"); }
    if (r.verdict !== "pass" || r.head !== head) throw new Error("readiness receipt does not pass for this head");
  }
  const inputOf = (arm) => ({ url: base.pageUrl, viewport: base.input.viewport, locale: base.input.locale, timezone: base.input.timezone, headed: Boolean(headed), referrer: null, pageReplaced: false, arm });
  const stockCfg = { datastreamId: base.datastreamId, orgId: base.orgId, clickCollectionEnabled: false };
  const airlockCfg = { ...stockCfg, consent: GOVERNED_CONSENT };
  const problems = assertEquivalentArms({ input: inputOf("stock"), config: stockCfg }, { input: inputOf("airlock"), config: airlockCfg });
  if (mode === "dry" && !headed) problems.splice(0, problems.length, ...problems.filter((p) => !/not headed|\.headed differs/.test(p)));
  if (problems.length) throw new Error(`arms not equivalent: ${problems.join("; ")}`);

  const assets = await bundleAssets(repo);
  const ledger = join(out, "ledger.json");
  mkdirSync(out, { recursive: true, mode: 0o700 });
  const results = {};
  const shared = { mode, out, ledger, base, assets, headed, ctx: { pageUrl: base.pageUrl } };
  for (const arm of ["stock", "airlock"]) {
    results[arm] = await withTimeout(runArm({ ...shared, arm, budget: armBudget(arm, { governedConsentRequest }) }), ARM_TIMEOUT_MS, `${arm} arm`);
    if (results[arm].rec.error || results[arm].rec.safety_stop) break;
  }
  const pair = results.stock && results.airlock && results.stock.rec.requests[0] && results.airlock.rec.requests.find((q) => /\/v1\/interact/.test(q.url));
  const comparison = pair ? {
    request: compareRequest(results.stock.rec.requests.find((q) => /\/v1\/interact/.test(q.url)), pair),
    response: compareResponse({ status: results.stock.rec.requests[0].status, body: results.stock.rec.requests[0].response_body }, { status: pair.status, body: pair.response_body }),
  } : null;
  const files = Object.fromEntries(Object.entries(results).map(([a, r]) => [a, r.file]));
  if (comparison) files.comparison = writePrivate(out, "comparison.json", JSON.stringify(comparison, null, 2));
  return {
    mode, files,
    arms: Object.fromEntries(Object.entries(results).map(([a, r]) => [a, { error: r.rec.error, safety_stop: r.rec.safety_stop, aborts: r.rec.aborts.length, requests: r.rec.requests.length, spent: r.rec.spent, steps: r.rec.steps.map((s) => `${s.step}:${s.ok}`) }])),
    summary: comparison ? summarize(comparison) : null,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const arg = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
  const dry = a.includes("--dry"), live = a.includes("--live");
  if (dry === live) { console.error("choose exactly one of --dry / --live"); process.exit(2); }
  const out = arg("--out");
  if (!out) { console.error("--out is required"); process.exit(2); }
  setTimeout(() => { console.error("global watchdog"); process.exit(4); }, 240000).unref();
  runPair({ mode: dry ? "dry" : "live", pageUrl: arg("--page"), out: resolve(out), headed: live || a.includes("--headed"), readiness: arg("--readiness"), governedConsentRequest: a.includes("--allow-set-consent") })
    .then((r) => { console.log(JSON.stringify(r, null, 1)); process.exit(0); })
    .catch((e) => { console.error(String(e.message || e)); process.exit(1); });
}
