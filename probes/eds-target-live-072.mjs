#!/usr/bin/env node
// Slice 072-05: the ONE live run of the EDS Target demo (plan: docs/specs/072-eds-target-demo/slice-05-live-run-plan.md).
//
//   node --env-file="$HOME/.airlock/demo-072.env" probes/eds-target-live-072.mjs --run   run 1 (spent; halted on the collect 204)
//   ... --run --attempt=2                                                                  the owner-granted rerun (only after its GO)
//   node probes/eds-target-live-072.mjs --dry-run                                         zero outbound: vendor hosts from fixtures
//   node probes/eds-target-live-072.mjs --preflight                                       env NAMES, markers, bundle, build; no network
//
// Needs AIRLOCK_ALLOY_BUNDLE (the pinned alloy-2.31.1.min.js) for the demo build. Real IDs come only from process.env
// (loaded by `node --env-file`); this file never opens or prints the env file and prints env NAMES only. The real org and
// datastream replace the placeholders of scripts/demo-config.js IN MEMORY, in the response that serves that file to the
// page; nothing with a real ID is written outside the git-ignored raw/ directory.
import http from "node:http";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEMO = join(ROOT, "demos/eds-target");
export const PAGE_ORIGIN = "http://localhost:3112";
export const EDGE_HOST = "edge.adobedc.net";
export const OPTEL_HOST = "ot.aem.live";
export const MAX_TARGET_LOADS = 8; // hero A/B + XT loads (fresh visitor each); stop early once covered
export const MAX_OPTEL_LOADS = 1; // one sampled airlock-variant load for the OpTel hits
export const MAX_EDGE_REQUESTS = 48; // hard cap over the whole run (about 4 expected per load)
export const MAX_OPTEL_REQUESTS = 20;
export const REQUIRED_ENV = ["AIRLOCK_DEMO_ORG_ID", "AIRLOCK_DEMO_DATASTREAM_ID"];
// Not sent by the page (the datastream carries them); kept only as redaction needles in case the Edge echoes them.
export const NEEDLE_ENV = ["AIRLOCK_DEMO_SANDBOX", "AIRLOCK_DEMO_REPORT_SUITE", "AIRLOCK_TARGET_PROPERTY_TOKEN"];
const PLACEHOLDER_ORG = "DEMOPLACEHOLDER000000000@AdobeOrg";
const PLACEHOLDER_DS = "00000000-0000-0000-0000-000000000000";
const DRY_DIR = "rig/out/eds-target-live-072-dry";
// The owner granted exactly two attempts: run 1 (spent, halted on the collect 204) and one rerun. Each attempt has its own
// worktree marker, shared marker and committed record; there is no attempt 3.
const SHARED_DIR = "/Users/ramboz/.copilot/session-state/a1783db1-da98-4a3a-ac85-320e8cfb0544/files";
export const ATTEMPTS = {
  1: { liveDir: "rig/out/eds-target-live-072", tombstone: "docs/delivery/live-run-072-05/run-record.md", shared: `${SHARED_DIR}/live-run-072-05.started` },
  2: { liveDir: "rig/out/eds-target-live-072-run2", tombstone: "docs/delivery/live-run-072-05/run-2/run-record.md", shared: `${SHARED_DIR}/live-run-072-05-run2.started` },
};

const argv = process.argv.slice(2);
const args = new Set(argv);
const MODE = args.has("--run") ? "run" : args.has("--dry-run") ? "dry" : args.has("--preflight") ? "preflight" : null;
const attemptArg = argv.find((a) => a.startsWith("--attempt="));
const ATTEMPT = attemptArg ? Number(attemptArg.slice("--attempt=".length)) : 1;
const A = ATTEMPTS[ATTEMPT];
const LIVE_DIR = A?.liveDir;
export const SHARED_MARKER = process.env.AIRLOCK_072_SHARED_MARKER || A?.shared;

// ---- guards ---------------------------------------------------------------------------------------------------
export const stop = { reason: null };
const halt = (reason) => { stop.reason ??= reason; };
const violations = [];
const isLoopback = (h) => h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
// What the BROWSER may reach live: the Edge under /ee/ and the OpTel collector. Everything else is aborted and stops the run.
export function liveHost(u) {
  let url;
  try { url = new URL(u); } catch { return null; }
  if (url.protocol !== "https:") return null;
  if (url.hostname === EDGE_HOST && url.pathname.startsWith("/ee/")) return "edge";
  if (url.hostname === OPTEL_HOST) return "optel";
  return null;
}
// The node process itself makes no network call at all (loopback only); Playwright drives Chromium over a pipe.
function guardNode() {
  const realFetch = globalThis.fetch;
  const ok = (u) => { try { return isLoopback(new URL(u).hostname); } catch { return false; } };
  globalThis.fetch = (input, init) => {
    const u = typeof input === "string" ? input : input?.url ?? String(input);
    if (!ok(u)) { violations.push({ via: "node-fetch" }); halt("violation"); return Promise.reject(new Error("blocked by 072-05 guard")); }
    return realFetch(input, init);
  };
  for (const mod of [http, https]) {
    const real = mod.request;
    mod.request = function guarded(opts, ...rest) {
      const host = typeof opts === "string" || opts instanceof URL ? new URL(String(opts)).hostname : opts?.hostname ?? opts?.host ?? "localhost";
      if (!isLoopback(String(host).replace(/:\d+$/, ""))) { violations.push({ via: "node-http" }); halt("violation"); throw new Error("blocked by 072-05 guard"); }
      return real.call(this, opts, ...rest);
    };
  }
}

const isSet = (env, n) => typeof env[n] === "string" && env[n].trim() !== "";
export const missingEnvNames = (env = process.env) => REQUIRED_ENV.filter((n) => !isSet(env, n));
export function spentReasons(root = ROOT, attempt = ATTEMPT, sharedMarker = SHARED_MARKER) {
  const a = ATTEMPTS[attempt];
  if (!a) return [`no attempt ${attempt} granted`];
  const r = [];
  if (existsSync(join(root, a.tombstone))) r.push("run record committed");
  if (existsSync(join(root, a.liveDir, "started.marker"))) r.push("worktree marker");
  if (existsSync(sharedMarker ?? a.shared)) r.push("shared marker");
  return r;
}
// Edge /v1/collect is fire-and-forget and answers 204 No Content by design; every other Edge call (set-consent, interact)
// must answer 200 (its errors[] is checked separately).
export function edgeStatusOk(pathname, status) {
  return status === 200 || (status === 204 && /^\/ee\/(?:[a-z0-9]+\/)?v1\/collect$/.test(pathname));
}

// ---- redaction ------------------------------------------------------------------------------------------------
// Real values from the env (org, datastream and the three needles), Target activity ids, proposition ids, event tokens,
// ECIDs, identity cookies and JWT-shaped strings are replaced by stable labels. Experience ids (0/1) stay: they name the arm.
const ADOBE_COOKIE = /^(kndctr_|AMCVS?_|s_|mbox|at_)/;
export function makeRedactor({ secrets = [], activityIds = [] }) {
  const pairs = [];
  const add = (real, label) => { if (typeof real === "string" && real.length >= 4) pairs.push([real, label]); };
  secrets.forEach((s, i) => {
    const label = `REDACTED${String.fromCharCode(65 + i)}`;
    add(s, label);
    add(encodeURIComponent(s), label);
    if (s.includes("@")) { add(s.replace("@", "_"), label); add(s.split("@")[0], label); }
  });
  pairs.sort((a, b) => b[0].length - a[0].length);
  const acts = activityIds.filter(Boolean).map((a, i) => [new RegExp(`\\b${a}\\b`, "g"), `ACT${String.fromCharCode(65 + i)}`]);
  const ecids = new Map();
  const fakeEcid = (real) => {
    if (!ecids.has(real)) ecids.set(real, String(ecids.size + 1).padStart(38, "0"));
    return ecids.get(real);
  };
  const text = (s) => {
    let out = s;
    for (const [real, label] of pairs) out = out.split(real).join(label);
    out = out.replace(/AT:[A-Za-z0-9+/=]{8,}/g, "AT:redacted-proposition");
    out = out.replace(/(\\?"eventToken\\?"\s*:\s*\\?")[^"\\]+/g, "$1redacted-event-token");
    out = out.replace(/(kndctr_[A-Za-z0-9_.-]*_(?:identity|cluster|consent)(?:=|","value":"|\\",\\"value\\":\\"))[^;\s"\\]+/g, "$1redacted-cookie");
    out = out.replace(/\b\d{38}\b/g, fakeEcid);
    out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "redacted-jwt");
    for (const [re, label] of acts) out = out.replace(re, label);
    return out;
  };
  const object = (v) => {
    if (Array.isArray(v)) return v.map(object);
    if (v && typeof v === "object") {
      const o = {};
      for (const [k, val] of Object.entries(v)) {
        // HAR request.cookies[] / response.cookies[]: name and value are separate strings, so every value is dropped.
        o[text(k)] = k === "cookies" && Array.isArray(val)
          ? val.map((c) => (c && typeof c === "object" ? { ...object(c), value: "redacted-cookie" } : object(c)))
          : object(val);
      }
      // HAR headers: the value of a cookie header is dropped whole; so is any {name, value} pair naming an Adobe cookie.
      if (typeof o.name === "string" && /^(cookie|set-cookie)$/i.test(o.name) && typeof o.value === "string") o.value = "redacted-cookie-header";
      if (typeof o.name === "string" && ADOBE_COOKIE.test(o.name) && typeof o.value === "string") o.value = "redacted-cookie";
      return o;
    }
    return typeof v === "string" ? text(v) : v;
  };
  return { text, object };
}
export function leakFindings(serialized, { secrets = [], activityIds = [] }) {
  const found = [];
  const needles = secrets.flatMap((s) => [s, encodeURIComponent(s), ...(s.includes("@") ? [s.split("@")[0]] : [])]).filter((s) => s && s.length >= 4);
  if (needles.some((s) => serialized.includes(s))) found.push("secret-value");
  if (activityIds.filter(Boolean).some((a) => new RegExp(`\\b${a}\\b`).test(serialized))) found.push("activity-id");
  if (/\b[0-9A-F]{24}@AdobeOrg\b/i.test(serialized)) found.push("org-shape");
  if (/AT:(?!redacted-proposition)[A-Za-z0-9+/=]{8,}/.test(serialized)) found.push("proposition-id");
  // Every quote may be backslash-escaped: HAR bodies keep the Edge JSON as an escaped string.
  if (/\\?"eventToken\\?"\s*:\s*\\?"(?!redacted-event-token)/.test(serialized)) found.push("event-token");
  if (/\b(?!0{30})\d{38}\b/.test(serialized)) found.push("ecid-shape");
  if (/\beyJ[A-Za-z0-9_-]{8,}\.eyJ/.test(serialized)) found.push("jwt");
  if (/kndctr_[A-Za-z0-9_.-]*_identity(?:=|\\?",\s*\\?"value\\?":\s*\\?")(?!redacted-cookie)[^;\s"\\]{8,}/.test(serialized)) found.push("identity-cookie");
  if (/"name":\s*"(?:kndctr_|AMCVS?_|s_|mbox|at_)[^"]*",\s*"value":\s*"(?!redacted-cookie)[^"]+"/.test(serialized)) found.push("adobe-cookie");
  return found;
}

// ---- the plan -------------------------------------------------------------------------------------------------
// Target loads alternate the two XT audience cases; each is a fresh context (a new visitor, so an independent A/B draw).
export const targetLoadPath = (i) => (i % 2 === 0 ? "/?audience=vip" : "/");
export function coverage(loads) {
  const arms = new Set(loads.map((l) => l.heroExperience).filter((x) => x != null));
  return {
    arms: arms.size,
    vip: loads.filter((l) => l.audience === "vip").length,
    other: loads.filter((l) => l.audience === "other").length,
    done: arms.size >= 2 && loads.some((l) => l.audience === "vip") && loads.some((l) => l.audience === "other"),
  };
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const fixture = (n) => { const { _comment, ...f } = JSON.parse(readFileSync(join(DEMO, "fixtures", `${n}.json`), "utf8")); return f; };
const cors = (req) => ({ "access-control-allow-origin": req.headers().origin || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" });
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
// Third-party script bodies (the OpTel enhancer) are not evidence: keep JSON response bodies only.
export function stripNonJson(har) {
  for (const e of har.log?.entries || []) {
    const c = e.response?.content;
    if (c && typeof c.text === "string" && !/json/i.test(c.mimeType || "")) { c.text = `[${c.text.length} chars of ${c.mimeType || "unknown"} dropped]`; delete c.encoding; }
  }
  return har;
}
// The real set-consent (run 1 HAR) also stores the identity and cluster cookies; with them Alloy sends later display
// notifications to /v1/collect (204), as live. The shared fixture stores consent only, so the dry run adds both here.
function dryConsent() {
  const f = fixture("set-consent");
  const prefix = `kndctr_${PLACEHOLDER_ORG.replace("@", "_")}_`;
  const store = { type: "state:store", payload: [
    { key: `${prefix}cluster`, value: "or2", maxAge: 1800 },
    { key: `${prefix}identity`, value: "dry-run-identity", maxAge: 34128000 },
  ] };
  return { ...f, handle: [...f.handle, store] };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (!MODE || !A) { console.error("usage: --preflight | --dry-run | --run [--attempt=2]"); process.exit(2); }
  guardNode();
  const live = MODE === "run";
  const missing = missingEnvNames();
  const spent = spentReasons();
  console.log(`072-05 ${MODE} attempt ${ATTEMPT}: required env ${REQUIRED_ENV.map((n) => `${n}=${missing.includes(n) ? "MISSING" : "set"}`).join(" ")}; needles ${NEEDLE_ENV.map((n) => `${n}=${isSet(process.env, n) ? "set" : "unset"}`).join(" ")}; spent: ${spent.join(", ") || "no"}`);
  const bundle = isSet(process.env, "AIRLOCK_ALLOY_BUNDLE") && existsSync(process.env.AIRLOCK_ALLOY_BUNDLE);
  console.log(`072-05 ${MODE}: AIRLOCK_ALLOY_BUNDLE=${bundle ? "found" : "MISSING"}`);
  if (!bundle) process.exit(1);
  // Everything that can fail without traffic happens BEFORE the run is marked spent: env, bundle, build, browser.
  execFileSync("node", [join(DEMO, "build.mjs")], { cwd: ROOT, stdio: "pipe", env: process.env });
  if (MODE === "preflight") { process.exit(missing.length || spent.length ? 1 : 0); }
  if (live && (missing.length || spent.length)) { console.error("refusing --run: env missing or run already spent"); process.exit(1); }
  // The go-ahead names one head SHA: the run must be from that commit, with a clean worktree.
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim() !== "";
  if (live && (dirty || !isSet(process.env, "AIRLOCK_072_GO_SHA") || process.env.AIRLOCK_072_GO_SHA.trim() !== head)) {
    console.error(`refusing --run: ${dirty ? "dirty worktree" : "HEAD is not AIRLOCK_072_GO_SHA"}`);
    process.exit(1);
  }
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();

  const outDir = join(ROOT, live ? LIVE_DIR : DRY_DIR);
  if (!live) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, "raw"), { recursive: true });
  if (live) {
    // One-run markers BEFORE the first page load: a crash mid-run still spends the run.
    writeFileSync(join(outDir, "started.marker"), new Date().toISOString());
    mkdirSync(dirname(SHARED_MARKER), { recursive: true });
    writeFileSync(SHARED_MARKER, new Date().toISOString());
  }

  const secrets = live ? [...REQUIRED_ENV, ...NEEDLE_ENV].filter((n) => isSet(process.env, n)).map((n) => process.env[n].trim()) : [];
  const configJs = readFileSync(join(DEMO, "scripts/demo-config.js"), "utf8");
  const servedConfig = live
    ? configJs.split(PLACEHOLDER_ORG).join(process.env.AIRLOCK_DEMO_ORG_ID.trim()).split(PLACEHOLDER_DS).join(process.env.AIRLOCK_DEMO_DATASTREAM_ID.trim())
    : configJs;

  const counts = { edge: 0, optel: 0, aborted: 0 };
  const edgeErrors = [];
  const activityIds = new Set();
  const loads = [];
  const started = new Date().toISOString();

  async function oneLoad({ n, path, kind, linkClick = false }) {
    const harPath = join(outDir, "raw", `load-${n}.har`);
    const ctx = await browser.newContext({ recordHar: { path: harPath, urlFilter: /adobedc\.net|ot\.aem\.live/, content: "embed" }, viewport: { width: 1000, height: 900 } });
    const page = await ctx.newPage();
    const reqs = [];
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    if (kind === "optel") await page.addInitScript(() => { Math.random = () => 0; }); // the 072-04 offline test's sampling seam
    page.on("response", (res) => {
      const which = liveHost(res.url());
      if (!which) return;
      const rec = reqs.find((r) => r.req === res.request());
      if (rec) rec.status = res.status();
      if (res.request().method() === "OPTIONS") return;
      // The Edge answers 207 with errors[] when Target or Analytics fails upstream: that is a stop, like any status but
      // 200 (or 204 on /v1/collect).
      if (which === "edge" ? !edgeStatusOk(new URL(res.url()).pathname, res.status()) : res.status() < 200 || res.status() > 299) halt(`HTTP ${res.status()} from ${which}`);
    });
    await ctx.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === PAGE_ORIGIN) {
        const rel = url.pathname === "/" ? "/index.html" : url.pathname;
        if (rel === "/scripts/demo-config.js") return route.fulfill({ status: 200, contentType: "text/javascript", body: servedConfig });
        const file = join(DEMO, rel);
        if (!file.startsWith(DEMO) || rel.startsWith("/fixtures/") || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ status: 200, contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
      }
      const which = liveHost(req.url());
      if (!which || stop.reason) {
        counts.aborted += 1;
        if (!which) { violations.push({ via: "browser", host: url.hostname }); halt("violation"); }
        return route.abort();
      }
      const rec = { req, host: which, method: req.method(), path: url.pathname, body: parse(req.postData()) };
      reqs.push(rec);
      if (req.method() !== "OPTIONS") {
        counts[which] += 1;
        if (counts.edge > MAX_EDGE_REQUESTS || counts.optel > MAX_OPTEL_REQUESTS) { halt("request cap"); return route.abort(); }
      }
      if (live) return route.continue();
      // Dry run: the same flow answered locally (zero outbound).
      // Real Edge: /v1/collect answers 204 with no body.
      if (which === "optel" || req.method() !== "POST" || /\/v1\/collect$/.test(url.pathname)) return route.fulfill({ status: 204, headers: cors(req), body: "" });
      let answer = url.pathname.includes("set-consent") ? dryConsent() : fixture("interact-offers-recorded-shape");
      if (!url.pathname.includes("set-consent") && !path.includes("audience=vip")) answer = { ...answer, handle: answer.handle.map((h) => ({ ...h, payload: h.payload.filter((p) => p.scope !== "demo-xt-offer") })) };
      return route.fulfill({ status: 200, headers: { "content-type": "application/json", ...cors(req) }, body: JSON.stringify(answer) });
    });

    await page.goto(`${PAGE_ORIGIN}${path}`);
    await page.waitForFunction(() => window.__demo && window.__demo.done, null, { timeout: 30000 }).catch(() => halt("page did not finish"));
    await sleep(4000); // prehide backstop (3 s) and the display report
    if (linkClick && !stop.reason) {
      await page.evaluate(() => window.__demo.martech.sendAnalyticsEvent({
        eventType: "web.webinteraction.linkClicks",
        web: { webInteraction: { name: "offer-cta", type: "other", URL: `${location.origin}/pricing`, linkClicks: { value: 1 } } },
      })).catch(() => halt("link click failed"));
      await sleep(1500);
    }
    // The page shows no IDs; checked before the screenshot so a screenshot can never carry one.
    const bodyText = await page.evaluate(() => document.body.innerText);
    if (secrets.some((s) => bodyText.includes(s))) halt("secret visible in page");
    const shot = join(outDir, "raw", `load-${n}.png`);
    if (!stop.reason) await page.screenshot({ path: shot, fullPage: true });
    const dom = await page.evaluate(() => ({
      hero: document.querySelector("main .hero h1")?.textContent ?? null,
      offerTitle: document.querySelector("main .offer .offer-title")?.textContent ?? null,
      offerFilled: !!document.querySelector("main .offer[data-airlock-filled]"),
      martechFailed: window.__demo.martechFailed ?? null,
    }));
    await ctx.close(); // flushes the HAR

    const events = reqs.filter((r) => r.host === "edge" && r.body).flatMap((r) => (r.body.events || []).map((e) => ({ path: r.path, eventType: e.xdm?.eventType ?? null, scopes: (e.xdm?._experience?.decisioning?.propositions || []).map((p) => p.scope) })));
    const decisions = [];
    try {
      const har = JSON.parse(readFileSync(harPath, "utf8"));
      for (const e of har.log.entries) {
        const body = parse(e.response?.content?.text);
        if (Array.isArray(body?.errors) && body.errors.length) { edgeErrors.push(...body.errors.map((x) => ({ type: x.type ?? null, status: x.status ?? null, title: x.title ?? null }))); halt("Edge errors[]"); }
        for (const h of body?.handle || []) {
          if (h.type !== "personalization:decisions") continue;
          for (const p of h.payload || []) {
            if (p.scopeDetails?.activity?.id) activityIds.add(String(p.scopeDetails.activity.id));
            if ((p.items || []).some((i) => i.data?.type === "customCode")) halt("customCode seen");
            const d = { scope: p.scope, experience: p.scopeDetails?.experience?.id ?? null, schemas: (p.items || []).map((i) => i.schema.split("/").pop()) };
            if (!decisions.some((x) => JSON.stringify(x) === JSON.stringify(d))) decisions.push(d);
          }
        }
      }
    } catch { halt("HAR unreadable"); }
    const hero = decisions.find((d) => d.scope === "demo-hero");
    return {
      n, kind, path,
      audience: path.includes("audience=vip") ? "vip" : "other",
      heroExperience: hero ? hero.experience : null,
      decisions,
      dom,
      requests: reqs.filter((r) => r.method !== "OPTIONS").map((r) => ({ host: r.host === "edge" ? EDGE_HOST : OPTEL_HOST, method: r.method, path: r.path.replace(/\/ee\/[a-z0-9]+\/v1\//, "/ee/{region}/v1/"), status: r.status ?? null, optel: r.host === "optel" ? r.body?.checkpoint ?? null : undefined })),
      events,
      errors,
    };
  }

  let n = 0;
  try {
    for (let i = 0; i < MAX_TARGET_LOADS && !stop.reason; i++) {
      const load = await oneLoad({ n: ++n, path: targetLoadPath(i), kind: "target", linkClick: i === 0 });
      loads.push(load);
      if (!load.decisions.some((d) => d.scope === "demo-hero") && loads.length >= 2 && !loads.at(-2).decisions.some((d) => d.scope === "demo-hero")) halt("no hero decision on two consecutive loads");
      if (coverage(loads).done) break;
    }
    for (let i = 0; i < MAX_OPTEL_LOADS && !stop.reason; i++) loads.push(await oneLoad({ n: ++n, path: "/", kind: "optel" }));
  } finally {
    await browser.close();
  }

  // ---- stage the redacted evidence --------------------------------------------------------------------------------
  const ids = [...activityIds];
  const red = makeRedactor({ secrets, activityIds: ids });
  const staged = join(outDir, "staged");
  rmSync(staged, { recursive: true, force: true });
  mkdirSync(staged, { recursive: true });
  const summary = red.object({ mode: MODE, attempt: ATTEMPT, head, edgeErrors, started, ended: new Date().toISOString(), stop: stop.reason, violations, counts, coverage: coverage(loads.filter((l) => l.kind === "target")), loads });
  writeFileSync(join(staged, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  for (const f of readdirSync(join(outDir, "raw"))) {
    if (f.endsWith(".har")) writeFileSync(join(staged, f), JSON.stringify(red.object(stripNonJson(JSON.parse(readFileSync(join(outDir, "raw", f), "utf8")))), null, 1) + "\n");
    else if (f.endsWith(".png")) writeFileSync(join(staged, f), readFileSync(join(outDir, "raw", f)));
  }
  const leaks = readdirSync(staged).filter((f) => !f.endsWith(".png")).flatMap((f) => leakFindings(readFileSync(join(staged, f), "utf8"), { secrets, activityIds: ids }).map((k) => `${f}:${k}`));
  let gitleaks = "not-run";
  try { execFileSync("gitleaks", ["dir", "--no-banner", "--redact", staged], { stdio: "pipe" }); gitleaks = "clean"; } catch (err) { gitleaks = err.code === "ENOENT" ? "not-installed" : "FINDINGS"; }
  const cov = coverage(loads.filter((l) => l.kind === "target"));
  console.log(JSON.stringify({ mode: MODE, attempt: ATTEMPT, stop: stop.reason, violations: violations.length, counts, loads: loads.length, coverage: cov, leaks, gitleaks, staged: staged.replace(ROOT + "/", "") }));
  process.exit(stop.reason || violations.length || leaks.length || gitleaks === "FINDINGS" ? 1 : 0);
}

if (MODE) main().catch((err) => {
  console.error(`072-05 ${MODE} failed: ${String(err?.message ?? err).replace(/[A-Za-z0-9@._-]{20,}/g, "<redacted>").slice(0, 200)}`);
  process.exit(1);
});
