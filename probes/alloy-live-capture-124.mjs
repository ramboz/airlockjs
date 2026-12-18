#!/usr/bin/env node
// Slice 071-124: the ONE live run for row S-04.4 only (capture plan c57-capture-plan.md, sha256 85b0622e..., REC-2): stock Alloy 2.31.1
// booted `defaultConsent: "pending"`, `thirdPartyCookiesEnabled: false`, then setConsent Adobe 2.0 and setConsent Adobe 1.0.
//
//   node --env-file=<owner .env> probes/alloy-live-capture-124.mjs --run    the single live run (only after the coordinator's RUN GO)
//   node probes/alloy-live-capture-124.mjs --dry-run                         zero-outbound wiring proof (synthetic local responses)
//   node probes/alloy-live-capture-124.mjs --preflight                       env NAMES only, no network
//
// Stock arm only; the chamber arm is replayed offline in 071-125. Credentials come only from process.env (loaded by `node --env-file`);
// this file never opens, reads or prints any .env, and prints env NAMES only. Static imports are node built-ins only: guards install first.
import http from "node:http";
import https from "node:https";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PINNED_SHA = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";
const DECISION = "c57-capture-plan.md sha256 85b0622e... (REC-2, one run, no retries)";
const LIVE_DIR = "rig/out/live-capture-124";
const DRY_DIR = "rig/out/live-capture-124-dry";
const MARKER = "started.marker";
// Second one-run marker outside the worktree: a fresh checkout or a deleted rig/out cannot re-arm the run.
export const SHARED_MARKER = process.env.AIRLOCK_124_SHARED_MARKER || "/Users/ramboz/.copilot/session-state/39814cab-da5e-41bb-ad28-478c65aeb8e3/files/live-capture-124.started";
export const MAX_REQUESTS = 6; // hard cap; 2 are expected
export const EXPECTED_REQUESTS = 2;
export const PAGE_PORT = 4424;
const TOMBSTONE_DIR = "docs/delivery/live-capture-124"; // committed run record: its presence means the run is spent
export const REQUIRED_ENV = ["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"]; // single-org: no second org, no optional withheld ids
const EDGE_HOST = "edge.adobedc.net";
export const SCENARIO_ID = "124-two-consent-standards";

const args = new Set(process.argv.slice(2));
const MODE = args.has("--run") ? "run" : args.has("--dry-run") ? "dry" : args.has("--preflight") ? "preflight" : null;
const DRY = MODE === "dry";

// ---- guards (installed first) ---------------------------------------------------------------------------------
const violations = [];
// A violation, an unplanned request, an unplanned status, a prompt or the cap stops the run: nothing further leaves.
export const stop = { reason: null };
const halt = (reason) => { stop.reason ??= reason; };
let outbound = 0;
let simulated = 0;
const isLoopback = (h) => h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
export function allowedUrl(u, dry = DRY) {
  let url;
  try { url = new URL(u); } catch { return false; }
  if (isLoopback(url.hostname)) return true;
  if (dry) return false;
  if (url.protocol !== "https:") return false;
  return url.hostname === EDGE_HOST && url.pathname.startsWith("/ee/");
}
const safePath = (u) => { try { return new URL(u).pathname; } catch { return ""; } };
const safeHost = (u) => { try { return new URL(u).hostname; } catch { return "unparseable"; } };
function guardNode() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const u = typeof input === "string" ? input : input?.url ?? String(input);
    if (!allowedUrl(u)) { violations.push({ via: "fetch", host: safeHost(u) }); halt("violation"); return Promise.reject(new Error("blocked by 071-124 guard")); }
    return realFetch(input, init);
  };
  for (const mod of [http, https]) {
    const real = mod.request;
    mod.request = function guarded(opts, ...rest) {
      const target = typeof opts === "string" || opts instanceof URL ? String(opts)
        : `${opts?.protocol ?? (mod === https ? "https:" : "http:")}//${opts?.hostname ?? opts?.host ?? "localhost"}${opts?.path ?? "/"}`;
      if (!allowedUrl(target)) { violations.push({ via: "node-http", host: safeHost(target) }); halt("violation"); throw new Error("blocked by 071-124 guard"); }
      return real.call(this, opts, ...rest);
    };
  }
}
if (MODE) guardNode();

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const run = (cmd, a) => execFileSync(cmd, a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const isSet = (env, n) => typeof env[n] === "string" && env[n].trim() !== "";
export const missingEnvNames = (env = process.env) => REQUIRED_ENV.filter((n) => !isSet(env, n));

// ---- preflight ------------------------------------------------------------------------------------------------
function preflightLive() {
  const problems = [];
  const missing = missingEnvNames();
  if (missing.length) problems.push(`missing env var names: ${missing.join(", ")}`);
  if (!process.env.AIRLOCK_ALLOY_BUNDLE) problems.push("AIRLOCK_ALLOY_BUNDLE is not set");
  if (process.env.AIRLOCK_OFFLINE !== "1") problems.push("AIRLOCK_OFFLINE must be 1 (the bundle is never downloaded)");
  if (process.env.AIRLOCK_124_SHARED_MARKER) problems.push("the AIRLOCK_124_SHARED_MARKER override is not allowed for --run (dry-run only)");
  if (process.env.AIRLOCK_RETRY) problems.push("AIRLOCK_RETRY is set: this run allows no retries");
  if (existsSync(SHARED_MARKER)) problems.push("the shared one-run marker exists: the one granted run is spent");
  if (existsSync(join(ROOT, LIVE_DIR, MARKER))) problems.push("a live run already started (marker present): the one granted run is spent");
  const tomb = join(ROOT, TOMBSTONE_DIR);
  if (existsSync(tomb) && readdirSync(tomb).some((f) => /^run-record\./.test(f))) problems.push(`a committed run record exists under ${TOMBSTONE_DIR}: the one granted run is spent`);
  return problems;
}
function preflightRepo() {
  const problems = [];
  try { run("git", ["check-ignore", "-q", `${LIVE_DIR}/x`]); } catch { problems.push(`${LIVE_DIR} is not git-ignored`); }
  try { run("git", ["diff", "--quiet", "HEAD"]); } catch { problems.push("working tree is dirty (run from a clean committed HEAD)"); }
  return problems;
}
export function gitleaksProblems(exec = () => run("gitleaks", ["version"])) {
  try { exec(); } catch (err) { return [err.code === "ENOENT" ? "gitleaks is not installed (the staged-file secret scan needs it)" : "gitleaks failed to run"]; }
  return [];
}
// Checked before the one-run marker so a missing browser never burns the run.
async function toolingProblems() {
  const gl = gitleaksProblems();
  if (gl.length) return gl;
  try {
    const { chromium } = await import("playwright");
    if (!existsSync(chromium.executablePath())) return ["Playwright Chromium executable is missing (run: npx playwright install chromium)"];
  } catch { return ["playwright cannot be imported (node_modules symlink to AIRLOCK_NM missing?)"]; }
  return [];
}

// ---- planned requests and the sequence proof -------------------------------------------------------------------
// Planned pairs: POST /ee/v1/privacy/set-consent (no cluster known yet) and POST /ee/<cluster>/v1/privacy/set-consent, in that order, 200 each.
// Any other method+endpoint is unplanned whatever its status, and so is a third request.
const SET_CONSENT_PATH = /^\/ee\/(?:[^/]+\/)?v1\/privacy\/set-consent$/;
export function plannedPair(method, url, index) {
  let u;
  try { u = new URL(url); } catch { return false; }
  return index < EXPECTED_REQUESTS && String(method).toUpperCase() === "POST" && u.protocol === "https:" && u.hostname === EDGE_HOST && SET_CONSENT_PATH.test(u.pathname);
}
// The one admission decision for a request the page makes. A stop (earlier violation, unplanned request or status, prompt, cap) refuses everything after it.
export function admit(method, url, index, dry = DRY) {
  if (isLoopback(safeHost(url))) return { allow: true };
  if (stop.reason) return { allow: false, reason: "stopped" };
  if (!allowedUrl(url, dry) && !(dry && safeHost(url) === EDGE_HOST)) return { allow: false, reason: "violation" };
  if (!plannedPair(method, url, index)) return { allow: false, reason: "unplanned-request" };
  return { allow: true };
}
export const plannedStatus = (status) => status === 200;
const consentVersion = (body) => { try { return JSON.parse(body)?.consent?.[0]?.version ?? null; } catch { return null; } };
// `phaseRequests` are the Edge-host requests actually sent: [{ method, url, body, started_ms, ended_ms }]. The run only counts when the Edge
// saw exactly the two planned set-consent POSTs, in order (Adobe 2.0 then Adobe 1.0, the second after the first response), and nothing else.
export function sequenceFindings(phaseRequests) {
  const found = [];
  const adobe = phaseRequests.filter((r) => !isLoopback(safeHost(r.url)));
  const consent = adobe.filter((r) => String(r.method).toUpperCase() === "POST" && SET_CONSENT_PATH.test(safePath(r.url)));
  if (adobe.length !== consent.length) found.push("edge-request-other-than-set-consent");
  if (consent.length !== EXPECTED_REQUESTS) found.push("set-consent-count-not-2");
  if (consent.length === EXPECTED_REQUESTS) {
    const [a, b] = [...consent].sort((x, y) => x.started_ms - y.started_ms);
    if (consentVersion(a.body) !== "2.0" || consentVersion(b.body) !== "1.0") found.push("set-consent-order-not-2.0-then-1.0");
    if (b.started_ms < a.ended_ms) found.push("second-set-consent-sent-before-first-response");
  }
  return found;
}
// Consent-hash storage key names only (never values); the part after "consentHashes." is the standard.version, the org part is not kept.
export const hashKeySuffixes = (keys) => keys.filter((k) => /consentHashes\./.test(k)).map((k) => k.slice(k.indexOf("consentHashes.") + "consentHashes.".length)).sort();

// ---- redaction (same discipline as 071-92) -------------------------------------------------------------------
export function makeRedactor({ orgs = [], datastreams = [] }) {
  const ecids = new Map();
  const fakeEcid = (real) => {
    if (!ecids.has(real)) ecids.set(real, String(ecids.size + 1).padStart(38, "0"));
    return ecids.get(real);
  };
  const pairs = [];
  orgs.forEach((org, i) => {
    const label = `REDACTEDORG${String.fromCharCode(65 + i)}`;
    pairs.push([org, `${label}@AdobeOrg`], [org.replace("@", "_"), `${label}_AdobeOrg`]);
    const bare = org.split("@")[0];
    if (bare.length >= 8) pairs.push([bare, label]);
  });
  datastreams.forEach((id, i) => pairs.push([id, `00000000-0000-4000-8000-0000000000a${i + 1}`]));
  pairs.sort((a, b) => b[0].length - a[0].length);
  const text = (s) => {
    let out = s;
    for (const [real, label] of pairs) if (real) out = out.split(real).join(label);
    out = out.replace(/(kndctr_[A-Za-z0-9_.-]*_identity(?:=|","value":"|\\",\\"value\\":\\"))[^;\s"\\]+/g, "$1redacted-identity-cookie");
    out = out.replace(/\b\d{38}\b/g, fakeEcid);
    out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "redacted-jwt");
    out = out.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (ip) => (ip.startsWith("127.") || ip === "0.0.0.0" ? ip : "192.0.2.1"));
    return out;
  };
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const o = {};
      for (const [k, val] of Object.entries(v)) o[text(k)] = walk(val);
      if (typeof o.name === "string" && /_identity$/.test(o.name) && typeof o.value === "string") o.value = "redacted-identity-cookie";
      return o;
    }
    return typeof v === "string" ? text(v) : v;
  };
  return { text, object: walk };
}
export function leakFindings(serialized, { orgs = [], datastreams = [] }) {
  const found = [];
  const secrets = [...orgs, ...orgs.map((o) => o.replace("@", "_")), ...orgs.map((o) => o.split("@")[0]), ...datastreams]
    .filter((s) => typeof s === "string" && s.length >= 4);
  if (secrets.some((s) => serialized.includes(s))) found.push("secret-value");
  if (/\b[0-9A-F]{24}@AdobeOrg\b/i.test(serialized) && !/REDACTEDORG[A-Z]@AdobeOrg/.test(serialized)) found.push("org-shape");
  if (/\b\d{38}\b/.test(serialized.replace(/\b0{0,37}\d{1,3}\b/g, ""))) found.push("ecid-shape");
  if (/\beyJ[A-Za-z0-9_-]{8,}\.eyJ/.test(serialized)) found.push("jwt");
  if (/_identity(?:=|","value":")(?!redacted-identity-cookie)[^;\s"]{8,}/.test(serialized)) found.push("identity-cookie");
  return found;
}

// ---- the one scenario -----------------------------------------------------------------------------------------
const CONSENT_2 = { consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }] };
const CONSENT_1 = { consent: [{ standard: "Adobe", version: "1.0", value: { general: "in" } }] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const settle = (promise) => Promise.resolve(promise).then((v) => v,
  (e) => ({ ok: false, error: { name: "StepRejected", message: String(e?.message ?? e).slice(0, 120) } }));
export function stepMismatches(steps) {
  return steps.filter((s) => "ok" in s).filter((s) => {
    const name = s.error?.name;
    return name === "StepTimeout" || name === "StepRejected" || s.ok !== true;
  }).map((s) => s.step);
}
const call = (page, command, options) => settle(page.evaluate(async ([c, o]) => {
  try {
    const r = await window.alloy(c, o);
    return { ok: true, result: JSON.parse(JSON.stringify(r ?? null)) };
  } catch (e) { return { ok: false, error: { name: e.name, message: e.message, code: e.code } }; }
}, [command, options]));
const cfg = (e, extra = {}) => ({ datastreamId: e.datastream, orgId: e.org, clickCollectionEnabled: false, ...extra });
const readHashKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("consentHashes")));

// One fresh context, one page load, no seeded cookies. Stock boots PENDING with third-party cookies off (no demdex), then setConsent
// Adobe 2.0 (a hash key for Adobe.2.0), then Adobe 1.0 (a hash key for Adobe.1.0). After each call the consent-hash key NAMES are read.
// A stop (violation, unplanned request or status, prompt, cap) ends the scenario at once: no further step runs. Row: S-04.4 only.
export const PHASES = [
  { name: "two-consent-standards", fn: async (page, step, e, ctl) => {
    await step("configure:pending", call(page, "configure", cfg(e, { defaultConsent: "pending", thirdPartyCookiesEnabled: false })));
    for (const [name, options] of [["setConsent:adobe-2.0", CONSENT_2], ["setConsent:adobe-1.0", CONSENT_1]]) {
      if (stop.reason) return;
      await step(name, call(page, "setConsent", options));
      ctl.hashKeys.push({ after: name, keys: hashKeySuffixes(await readHashKeys(page)) });
    }
  } },
];

// ---- dry-run synthetic Adobe responses (labelled, never evidence) ---------------------------------------------
const FAKE_ECID = "12345678901234567890123456789012345678";
function syntheticResponse(url, org) {
  const { pathname } = new URL(url);
  const underscore = org.replace("@", "_");
  const store = (key, value) => ({ key: `kndctr_${underscore}_${key}`, value, maxAge: 3600, attrs: { SameSite: "none" } });
  const handles = [
    { type: "identity:result", payload: [{ namespace: { code: "ECID" }, id: FAKE_ECID }] },
    { type: "locationHint:result", payload: [{ scope: "EdgeNetwork", hint: "or2" }] },
    { type: "state:store", payload: [store("cluster", "or2"), store("identity", Buffer.concat([Buffer.from([0x0a, 0x26]), Buffer.from(FAKE_ECID)]).toString("base64"))] },
  ];
  if (/set-consent/.test(pathname)) { handles[2].payload.push(store("consent", "general=in")); handles.push({ type: "consent:preferences", payload: [{ collect: { val: "y" } }] }); }
  return { status: 200, headers: { "content-type": "application/json", "x-adobe-edge": "OR2;9" }, body: JSON.stringify({ requestId: "dry-run", handle: handles }) };
}

const PAGE_HTML = `<!doctype html><meta charset="utf-8"><title>airlock 071-124 capture</title>
<script>!function(n,o){o.forEach(function(o){n[o]||((n.__alloyNS=n.__alloyNS||[]).push(o),n[o]=function(){var u=arguments;return new Promise(function(i,l){n[o].q.push([i,l,u])})},n[o].q=[])})}(window,["alloy"]);</script>
<script src="/alloy.js" async></script><body>071-124</body>`;

async function main() {
  if (!MODE) { console.error("usage: --run | --dry-run | --preflight"); process.exit(2); }
  if (MODE === "preflight") {
    const problems = preflightLive();
    console.log(JSON.stringify({ mode: "preflight", ok: problems.length === 0, required_env_names: REQUIRED_ENV, problems }));
    process.exit(problems.length ? 2 : 0);
  }
  if (MODE === "run") {
    const problems = [...preflightLive(), ...preflightRepo(), ...await toolingProblems()];
    if (problems.length) { console.error(`071-124 preflight BLOCKED (0 requests made):\n- ${problems.join("\n- ")}`); process.exit(2); }
  }
  const bundlePath = process.env.AIRLOCK_ALLOY_BUNDLE;
  if (!bundlePath || !existsSync(bundlePath)) { console.error("AIRLOCK_ALLOY_BUNDLE must name the pinned bundle file"); process.exit(2); }
  const bundle = readFileSync(bundlePath);
  if (sha256(bundle) !== PINNED_SHA) { console.error("bundle sha256 is not the pinned 2.31.1 digest"); process.exit(2); }

  const e = DRY
    ? { org: "AAAAAAAAAAAAAAAAAAAAAAAA@AdobeOrg", datastream: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }
    : { org: process.env.ALLOY_ORG_ID, datastream: process.env.ALLOY_DATASTREAM_ID };
  const secrets = { orgs: [e.org], datastreams: [e.datastream] };
  const redactor = makeRedactor(secrets);

  const outDir = join(ROOT, DRY ? DRY_DIR : LIVE_DIR);
  mkdirSync(join(outDir, "staged"), { recursive: true });
  mkdirSync(join(outDir, "raw"), { recursive: true });
  const { chromium } = await import("playwright");
  const { attachCaptureRecorder } = await import(pathToFileURL(join(ROOT, "probes/adobe-compatibility/capture-recorder.mjs")).href);
  const { buildManifest, finishFixture } = await import(pathToFileURL(join(ROOT, "probes/adobe-compatibility/capture-fixture.mjs")).href);

  const server = createServer((req, res) => {
    if (req.url === "/alloy.js") { res.writeHead(200, { "content-type": "text/javascript" }); res.end(bundle); return; }
    res.writeHead(200, { "content-type": "text/html" }); res.end(PAGE_HTML);
  });
  await new Promise((r) => server.listen(PAGE_PORT, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1" + (DRY ? "" : `, EXCLUDE ${EDGE_HOST}`)],
  });
  const report = { mode: MODE, decision: DECISION, scenario: SCENARIO_ID, row: "S-04.4", ok: false };
  let issued = 0;
  if (!DRY) { // the one-run markers (shared first, outside the worktree), written immediately before the first navigation
    mkdirSync(dirname(SHARED_MARKER), { recursive: true });
    closeSync(openSync(SHARED_MARKER, "wx"));
    closeSync(openSync(join(outDir, MARKER), "wx"));
  }
  let outcome = null;
  const ctl = { hashKeys: [] };
  const statuses = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US", timezoneId: "America/New_York" });
    const recorder = attachCaptureRecorder(context, { pageOrigin: origin });
    const steps = [];
    // Own request record of the Edge-host requests actually sent: method, url, body, start and end time.
    const wire = [];
    const byRequest = new Map();
    context.on("request", (r) => {
      if (isLoopback(safeHost(r.url()))) return;
      const rec = { method: r.method(), url: r.url(), body: r.postData() ?? "", started_ms: Date.now(), ended_ms: null };
      byRequest.set(r, rec); wire.push(rec);
    });
    const finish = (r) => { const rec = byRequest.get(r); if (rec && rec.ended_ms === null) rec.ended_ms = Date.now(); };
    context.on("requestfinished", finish);
    context.on("requestfailed", (r) => { finish(r); if (!isLoopback(safeHost(r.url())) && !stop.reason) halt("request-failed"); });
    context.on("response", (resp) => {
      if (isLoopback(safeHost(resp.url()))) return;
      statuses.push(resp.status());
      if (!plannedStatus(resp.status())) halt("unplanned-status");
    });
    try {
      let seen = 0; // Edge requests admitted so far, the index into the planned pairs
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = request.url();
        const verdict = admit(request.method(), url, seen);
        if (!verdict.allow) {
          if (verdict.reason !== "stopped") { violations.push({ via: verdict.reason, host: safeHost(url) }); halt(verdict.reason); }
          return route.abort("blockedbyclient");
        }
        if (isLoopback(safeHost(url))) return route.continue();
        seen += 1;
        if (DRY) {
          simulated += 1;
          const s = syntheticResponse(url, e.org);
          return route.fulfill({ status: s.status, headers: s.headers, body: s.body });
        }
        if (issued >= MAX_REQUESTS) { violations.push({ via: "cap", host: safeHost(url) }); halt("cap"); return route.abort("blockedbyclient"); }
        issued += 1; outbound += 1;
        return route.continue();
      });
      const page = await context.newPage();
      page.on("dialog", (d) => { halt("prompt"); d.dismiss().catch(() => {}); });
      page.on("popup", () => halt("prompt"));
      const before = { cookies: await context.cookies(), localStorage: {}, sessionStorage: {} };
      const started = Date.now();
      const step = async (name, promise) => {
        const timeout = new Promise((r) => setTimeout(() => r({ ok: false, error: { name: "StepTimeout" } }), DRY ? 8000 : 30000));
        const result = await Promise.race([promise, timeout]);
        steps.push({ step: name, at_ms: Date.now() - started, ...(result && typeof result === "object" && "ok" in result ? result : {}) });
        return result;
      };
      for (const phase of PHASES) {
        steps.push({ step: `phase:${phase.name}`, at_ms: Date.now() - started });
        await page.goto(`${origin}/?airlock124=${SCENARIO_ID}&phase=${phase.name}`, { waitUntil: "load" });
        await page.waitForFunction(() => Object.hasOwn(window.alloy?.q ?? [], "push"), null, { timeout: 15000 }).catch(() => { throw new Error("alloy bundle did not start"); });
        await phase.fn(page, step, e, ctl);
        await sleep(DRY ? 300 : 2500);
      }
      await recorder.settle();
      const alloy = await recorder.verifyAlloy();
      // Consent-hash entries only (names and the hash values the 071-62 pattern compares); never logged, redacted with the rest of the fixture.
      const hashStore = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.includes("consentHashes"))));
      const after = { cookies: await context.cookies(), localStorage: hashStore, sessionStorage: {} };
      const ua = await page.evaluate(() => navigator.userAgent);
      const { requests, dropped } = await recorder.records();
      const manifest = buildManifest({
        capturedAt: new Date().toISOString(),
        input: { url: page.url(), referrer: null, viewport: { width: 1280, height: 800 }, locale: "en-US", timezone: "America/New_York",
          egress: { region: "non-eea", exit_id: "default" }, browser: { name: "chromium", version: /Chrome\/([0-9.]+)/.exec(ua)?.[1] ?? "0" },
          mode: "headless", profileKind: "fresh" },
        alloySha256: alloy.sha256, before, after,
      });
      const capture = { recording_id: SCENARIO_ID, state: "071-124", scenario: SCENARIO_ID, variant: null, rerecord: null,
        note: DRY ? "dry run: synthetic local responses, not evidence" : "slice 071-124 live run; row S-04.4 (stock defaultConsent pending, setConsent Adobe 2.0 then Adobe 1.0)",
        user_agent: ua, alloy_loads: alloy.loads, dropped, steps, consent_hash_keys: ctl.hashKeys };
      // The raw capture is kept (git-ignored) so one failed redaction never loses the single granted run.
      writeFileSync(join(outDir, "raw", `${SCENARIO_ID}.json`), JSON.stringify({ manifest, capture, requests }, null, 2));
      const sequence = wire.every((r) => Number.isFinite(r.ended_ms)) ? sequenceFindings(wire) : ["wire-timing-unavailable"];
      const stopped = stop.reason !== null;
      if (!stopped && !sequence.length) { // a stopped or mismatched run stages nothing
        const red = redactor.object({ manifest, capture, requests });
        const done = finishFixture({ manifest: red.manifest, capture: red.capture, requests: red.requests,
          withheld: { analyticsReportSuite: "unset-withheld-analytics", targetPropertyToken: "unset-withheld-property", targetEnvironmentId: "unset-withheld-environment" } });
        const leaks = leakFindings(done.text, secrets);
        if (leaks.length) throw new Error(`redaction check failed: ${leaks.join(",")}`);
        writeFileSync(join(outDir, "staged", `${SCENARIO_ID}.json`), done.text);
      }
      const timedOut = steps.filter((s) => s.error?.name === "StepTimeout").map((s) => s.step);
      const mismatched = stepMismatches(steps);
      outcome = { ok: !stopped && mismatched.length === 0 && sequence.length === 0, no_evidence: stopped || mismatched.length > 0 || sequence.length > 0,
        stop_reason: stop.reason, sequence_findings: sequence, step_timeouts: timedOut, step_mismatches: mismatched,
        requests: requests.length, edge_requests: wire.length, edge_statuses: statuses, consent_hash_keys: ctl.hashKeys,
        failed_requests: requests.filter((r) => r.failure).length, steps: steps.map((s) => `${s.step}:${s.ok ?? "-"}`) };
    } catch (err) {
      outcome = { ok: false, no_evidence: true, stop_reason: stop.reason, error: String(err?.message ?? err).replace(/[A-Za-z0-9._-]{24,}/g, "<redacted>").slice(0, 200) };
    } finally {
      await recorder.stop().catch(() => {});
      await context.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  Object.assign(report, outcome ?? {});
  report.outbound_requests = outbound;
  report.simulated_responses = simulated;
  report.guard_violations = violations.length;
  report.staged_files = readdirSync(join(outDir, "staged")).sort();
  let gitleaks = "not-run";
  try { run("gitleaks", ["dir", "--no-banner", "--redact", join(outDir, "staged")]); gitleaks = "clean"; } catch (err) { gitleaks = err.code === "ENOENT" ? "not-installed" : "FINDINGS"; }
  report.gitleaks = gitleaks;
  writeFileSync(join(outDir, "run-record.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report));
  const bad = DRY ? outbound !== 0 || violations.length !== 0 || simulated === 0 : violations.length !== 0;
  process.exit(bad || !report.ok || gitleaks === "FINDINGS" ? 1 : 0);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => {
    console.error(`071-124 runner error (details withheld): ${String(err?.code ?? err?.name ?? "error")}`);
    process.exit(1);
  });
}
