#!/usr/bin/env node
// Slice 071-95: the ONE live run the owner granted for row SR-12.5 only (owner-decision-c40-batch1.md, sha256 633a5df2...,
// q2_boot_pending_row=new_run: one live run, no retries, evidence for SR-12.5; both arms set up alike, booting with consent pending).
//
//   node --env-file=.env probes/alloy-live-capture-95.mjs --run       the single live run
//   node probes/alloy-live-capture-95.mjs --dry-run                    zero-outbound wiring proof (synthetic local responses)
//   node probes/alloy-live-capture-95.mjs --preflight                  env NAMES only, no network
//
// Design (a): this records the STOCK arm only, configured `defaultConsent: "pending"`. The Airlock arm is replayed offline against the
// recording (test/adobe-071-95-pending-boot-replay.test.js), booted pending too (the seam refuses "in", the worker configures pending), so
// both arms are configured alike. Credentials come only from process.env (the owner's .env loaded by `node --env-file=.env`); this file
// never opens, reads or prints any .env, and prints env NAMES only. Static imports are node built-ins only: guards install first.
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
const DECISION = "owner-decision-c40-batch1.md sha256 633a5df2... (q2_boot_pending_row=new_run)";
const LIVE_DIR = "rig/out/live-capture-95";
const DRY_DIR = "rig/out/live-capture-95-dry";
const MARKER = "started.marker";
// Second one-run marker outside the worktree: a fresh checkout or a deleted rig/out cannot re-arm the run.
export const SHARED_MARKER = process.env.AIRLOCK_95_SHARED_MARKER || "/Users/ramboz/.copilot/session-state/2d398c33-5eb0-4770-baa3-4c0e6faa6f88/files/live-capture-95.started";
const MAX_REQUESTS = 12;
export const PAGE_PORT = 4395;
const TOMBSTONE_DIR = "docs/delivery/live-capture-95"; // committed run record: its presence means the run is spent
export const REQUIRED_ENV = ["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"]; // single-org: no second org, no optional withheld ids
const EDGE_HOST = "edge.adobedc.net";
const DEMDEX_HOST = "adobedc.demdex.net";
export const SCENARIO_ID = "95-pending-in-flight";

const args = new Set(process.argv.slice(2));
const MODE = args.has("--run") ? "run" : args.has("--dry-run") ? "dry" : args.has("--preflight") ? "preflight" : null;
const DRY = MODE === "dry";

// ---- guards (installed first) ---------------------------------------------------------------------------------
const violations = [];
let outbound = 0;
let simulated = 0;
const isLoopback = (h) => h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
export function allowedUrl(u, dry = DRY) {
  let url;
  try { url = new URL(u); } catch { return false; }
  if (isLoopback(url.hostname)) return true;
  if (dry) return false;
  if (url.protocol !== "https:") return false;
  if (url.hostname === EDGE_HOST) return url.pathname.startsWith("/ee/");
  if (url.hostname === DEMDEX_HOST) return url.pathname.startsWith("/ee/v1/");
  return false;
}
const safeHost = (u) => { try { return new URL(u).hostname; } catch { return "unparseable"; } };
function guardNode() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const u = typeof input === "string" ? input : input?.url ?? String(input);
    if (!allowedUrl(u)) { violations.push({ via: "fetch", host: safeHost(u) }); return Promise.reject(new Error("blocked by 071-95 guard")); }
    return realFetch(input, init);
  };
  for (const mod of [http, https]) {
    const real = mod.request;
    mod.request = function guarded(opts, ...rest) {
      const target = typeof opts === "string" || opts instanceof URL ? String(opts)
        : `${opts?.protocol ?? (mod === https ? "https:" : "http:")}//${opts?.hostname ?? opts?.host ?? "localhost"}${opts?.path ?? "/"}`;
      if (!allowedUrl(target)) { violations.push({ via: "node-http", host: safeHost(target) }); throw new Error("blocked by 071-95 guard"); }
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

// ---- matched-setup proof, evaluated from what was actually recorded ------------------------------------------
// The run is only usable for SR-12.5 when the recorded phase has: the identity cookie already sent (no identity/acquire), two
// set-consent (A awaited, B in flight) and one interact, B sent after A ended, and the interact request started after B was sent
// and it must NOT start before B's response ended (consent really was in flight when the send was issued, and held). `timeline` is [{ path, start, end }] of the Adobe-host requests of the phase.
export function matchedSetupFindings(phaseRequests) {
  const found = [];
  const adobe = phaseRequests.filter((r) => !isLoopback(safeHost(r.url)));
  const acquires = adobe.filter((r) => /identity\/acquire/.test(r.url));
  const consent = adobe.filter((r) => /set-consent/.test(r.url));
  const interact = adobe.filter((r) => /\/v1\/interact\?/.test(r.url));
  if (acquires.length) found.push("identity-acquire-in-phase");
  if (consent.length !== 2) found.push("set-consent-count-not-2");
  if (interact.length !== 1) found.push("interact-count-not-1");
  if (consent.length === 2 && interact.length === 1) {
    const [a, b] = [...consent].sort((x, y) => x.started_ms - y.started_ms);
    if (b.started_ms < a.ended_ms) found.push("second-set-consent-sent-before-first-response");
    if (b.started_ms > interact[0].started_ms) found.push("interact-sent-before-second-set-consent");
    if (interact[0].started_ms < b.ended_ms) found.push("interact-left-before-second-consent-response");
  }
  return found;
}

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
const PV = { xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock095-page" } } } };
const CONSENT_IN = { consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }] };
const CONSENT_IN_B = { consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" }, metadata: { time: "2026-01-01T00:00:00.000Z" } } }] };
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
const clusterCookie = (org, value) => ({ name: `kndctr_${org.replace("@", "_")}_cluster`, value, path: "/", domain: "127.0.0.1" });

// One fresh browser context, two page loads. Phase 1 warms the identity cookie with defaultConsent "in" (it never calls setConsent, so
// no consent cookie is written). Phase 2 reloads and boots stock PENDING with that identity cookie present, awaits setConsent A
// (general in), then starts setConsent B un-awaited (different hash, else consentHashStore makes it a no-op) and issues sendEvent
// while B is in flight. A booted-pending, never-consented state alone would hold the send without consent.suspend() (suspend is
// pending()), so only the B-in-flight window discriminates. Row: SR-12.5 only.
export const PHASES = [
  { name: "warm-identity", fn: async (page, step, e) => {
    await step("configure:default-in", call(page, "configure", cfg(e, { defaultConsent: "in" })));
    await step("sendEvent:warm", call(page, "sendEvent", PV));
  } },
  { name: "consent-in-flight", reload: true, mark: true, fn: async (page, step, e) => {
    await step("configure:default-pending", call(page, "configure", cfg(e, { defaultConsent: "pending" })));
    await step("setConsent:A-in", call(page, "setConsent", CONSENT_IN));
    const consent = call(page, "setConsent", CONSENT_IN_B); // started, not awaited
    const inFlight = call(page, "sendEvent", PV); // issued while set-consent B is in flight
    await step("setConsent:B-in-flight", consent);
    await step("sendEvent:in-flight", inFlight);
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

const PAGE_HTML = `<!doctype html><meta charset="utf-8"><title>airlock 071-95 capture</title>
<script>!function(n,o){o.forEach(function(o){n[o]||((n.__alloyNS=n.__alloyNS||[]).push(o),n[o]=function(){var u=arguments;return new Promise(function(i,l){n[o].q.push([i,l,u])})},n[o].q=[])})}(window,["alloy"]);</script>
<script src="/alloy.js" async></script><body>071-95</body>`;

async function main() {
  if (!MODE) { console.error("usage: --run | --dry-run | --preflight"); process.exit(2); }
  if (MODE === "preflight") {
    const problems = preflightLive();
    console.log(JSON.stringify({ mode: "preflight", ok: problems.length === 0, required_env_names: REQUIRED_ENV, problems }));
    process.exit(problems.length ? 2 : 0);
  }
  if (MODE === "run") {
    const problems = [...preflightLive(), ...preflightRepo(), ...await toolingProblems()];
    if (problems.length) { console.error(`071-95 preflight BLOCKED (0 requests made):\n- ${problems.join("\n- ")}`); process.exit(2); }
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
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1" + (DRY ? "" : `, EXCLUDE ${EDGE_HOST}, EXCLUDE ${DEMDEX_HOST}`)],
  });
  const report = { mode: MODE, decision: DECISION, scenario: SCENARIO_ID, row: "SR-12.5", ok: false };
  let issued = 0;
  if (!DRY) { // the one-run markers (shared first, outside the worktree), written immediately before the first navigation
    mkdirSync(dirname(SHARED_MARKER), { recursive: true });
    closeSync(openSync(SHARED_MARKER, "wx"));
    closeSync(openSync(join(outDir, MARKER), "wx"));
  }
  let outcome = null;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US", timezoneId: "America/New_York" });
    const recorder = attachCaptureRecorder(context, { pageOrigin: origin });
    const steps = [];
    // Own request timing (the shared recorder keeps a start time only): when each Adobe-host request left and when it finished.
    const wire = [];
    let wireMark = 0;
    const byRequest = new Map();
    context.on("request", (r) => {
      if (isLoopback(safeHost(r.url()))) return;
      const rec = { url: r.url(), started_ms: Date.now(), ended_ms: null };
      byRequest.set(r, rec); wire.push(rec);
    });
    const finish = (r) => { const rec = byRequest.get(r); if (rec && rec.ended_ms === null) rec.ended_ms = Date.now(); };
    context.on("requestfinished", finish);
    context.on("requestfailed", finish);
    try {
      await context.route("**/*", async (route) => {
        const url = route.request().url();
        if (isLoopback(safeHost(url))) return route.continue();
        if (!allowedUrl(url) && !(DRY && (safeHost(url) === EDGE_HOST || safeHost(url) === DEMDEX_HOST))) {
          violations.push({ via: "page", host: safeHost(url) });
          return route.abort("blockedbyclient");
        }
        if (DRY) {
          simulated += 1;
          const s = syntheticResponse(url, e.org);
          return route.fulfill({ status: s.status, headers: s.headers, body: s.body });
        }
        if (issued >= MAX_REQUESTS) { violations.push({ via: "cap", host: safeHost(url) }); return route.abort("blockedbyclient"); }
        issued += 1; outbound += 1;
        return route.continue();
      });
      await context.addCookies([clusterCookie(e.org, "or2")]);
      const page = await context.newPage();
      const before = { cookies: await context.cookies(), localStorage: {}, sessionStorage: {} };
      const started = Date.now();
      const step = async (name, promise) => {
        const timeout = new Promise((r) => setTimeout(() => r({ ok: false, error: { name: "StepTimeout" } }), DRY ? 8000 : 30000));
        const result = await Promise.race([promise, timeout]);
        steps.push({ step: name, at_ms: Date.now() - started, ...(result && typeof result === "object" && "ok" in result ? result : {}) });
        return result;
      };
      for (const phase of PHASES) {
        if (phase.reload || PHASES[0] === phase) {
          steps.push({ step: `phase:${phase.name}`, at_ms: Date.now() - started });
          if (phase.mark) wireMark = wire.length; // Adobe-host requests of this phase start after this index
          await page.goto(`${origin}/?airlock095=${SCENARIO_ID}&phase=${phase.name}`, { waitUntil: "load" });
          await page.waitForFunction(() => Object.hasOwn(window.alloy?.q ?? [], "push"), null, { timeout: 15000 }).catch(() => { throw new Error("alloy bundle did not start"); });
        }
        await phase.fn(page, step, e);
        await sleep(DRY ? 300 : 2500);
      }
      await recorder.settle();
      const alloy = await recorder.verifyAlloy();
      const after = { cookies: await context.cookies(), localStorage: {}, sessionStorage: {} };
      const ua = await page.evaluate(() => navigator.userAgent);
      const { requests, dropped } = await recorder.records();
      const manifest = buildManifest({
        capturedAt: new Date().toISOString(),
        input: { url: page.url(), referrer: null, viewport: { width: 1280, height: 800 }, locale: "en-US", timezone: "America/New_York",
          egress: { region: "non-eea", exit_id: "default" }, browser: { name: "chromium", version: /Chrome\/([0-9.]+)/.exec(ua)?.[1] ?? "0" },
          mode: "headless", profileKind: "fresh" },
        alloySha256: alloy.sha256, before, after,
      });
      const capture = { recording_id: SCENARIO_ID, state: "071-95", scenario: SCENARIO_ID, variant: null, rerecord: null,
        note: DRY ? "dry run: synthetic local responses, not evidence" : "slice 071-95 live run; row SR-12.5 (stock booted defaultConsent pending)",
        user_agent: ua, alloy_loads: alloy.loads, dropped, steps,
        wire_timing: wire.map((w) => ({ path: safeHost(w.url) === EDGE_HOST || safeHost(w.url) === DEMDEX_HOST ? new URL(w.url).pathname : "other", started_ms: w.started_ms - started, ended_ms: w.ended_ms === null ? null : w.ended_ms - started })) };
      // The raw capture is kept (git-ignored) so one failed redaction never loses the single granted run.
      writeFileSync(join(outDir, "raw", `${SCENARIO_ID}.json`), JSON.stringify({ manifest, capture, requests }, null, 2));
      const red = redactor.object({ manifest, capture, requests });
      const done = finishFixture({ manifest: red.manifest, capture: red.capture, requests: red.requests,
        withheld: { analyticsReportSuite: "unset-withheld-analytics", targetPropertyToken: "unset-withheld-property", targetEnvironmentId: "unset-withheld-environment" } });
      const leaks = leakFindings(done.text, secrets);
      if (leaks.length) throw new Error(`redaction check failed: ${leaks.join(",")}`);
      writeFileSync(join(outDir, "staged", `${SCENARIO_ID}.json`), done.text);

      // Matched-setup check on the phase-2 Adobe-host requests, from the probe's own timing.
      const timed = wire.slice(wireMark);
      const matched = timed.length && timed.every((r) => Number.isFinite(r.ended_ms)) ? matchedSetupFindings(timed) : ["wire-timing-unavailable"];
      const timedOut = steps.filter((s) => s.error?.name === "StepTimeout").map((s) => s.step);
      const mismatched = stepMismatches(steps);
      outcome = { ok: mismatched.length === 0 && matched.length === 0, matched_setup_findings: matched, step_timeouts: timedOut, step_mismatches: mismatched,
        requests: requests.length, adobe_requests_in_phase: timed.length,
        failed_requests: requests.filter((r) => r.failure).length, steps: steps.map((s) => `${s.step}:${s.ok ?? "-"}`) };
    } catch (err) {
      outcome = { ok: false, error: String(err?.message ?? err).replace(/[A-Za-z0-9._-]{24,}/g, "<redacted>").slice(0, 200) };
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
    console.error(`071-95 runner error (details withheld): ${String(err?.code ?? err?.name ?? "error")}`);
    process.exit(1);
  });
}
