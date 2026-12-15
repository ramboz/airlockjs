#!/usr/bin/env node
// Slice 071-92: the ONE batched live capture run the owner granted (decision record
// sha256 808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662, item 4; no retries).
//
//   node --env-file=.env probes/alloy-live-capture-92.mjs --run       the single live run
//   node probes/alloy-live-capture-92.mjs --dry-run                    zero-outbound wiring proof
//   node probes/alloy-live-capture-92.mjs --preflight                  env NAMES only, no network
//
// Stock pinned Alloy (2.31.1) on a loopback page, scenarios recorded through the 064-04 recorder in the
// `airlock.adobe-capture` fixture format. Credentials come only from process.env (the owner's .env loaded by
// `node --env-file=.env`); this file never opens, reads or prints any .env, and prints env NAMES only.
// Static imports are node built-ins only: the guards are installed before anything else loads.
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
const DECISION_SHA = "808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662";
const LIVE_DIR = "rig/out/live-capture-92";
const DRY_DIR = "rig/out/live-capture-92-dry";
const MARKER = "started.marker";
const MAX_REQUESTS = 80;
export const PAGE_PORT = 4392; // fixed so a pre-configured AJO code-based campaign surface (web://127.0.0.1:4392/) can match
const TOMBSTONE_DIR = "docs/delivery/live-capture-92"; // committed run record: its presence means the run is spent
const PRIMARY_ENV = ["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"];
const SECOND_ORG_ENV = ["ALLOY_ORG_ID_2", "ALLOY_DATASTREAM_ID_2"];
export const REQUIRED_ENV = [...PRIMARY_ENV, ...SECOND_ORG_ENV]; // the _2 pair is optional: both absent means single-org mode
export const NO_SECOND_ORG_EVIDENCE = "no-evidence: second-org credentials not provided";
export const OPTIONAL_ENV = ["AIRLOCK_WITHHELD_ANALYTICS_SUITE", "AIRLOCK_WITHHELD_TARGET_PROPERTY", "AIRLOCK_WITHHELD_TARGET_ENVIRONMENT"];
const EDGE_HOST = "edge.adobedc.net";
const DEMDEX_HOST = "adobedc.demdex.net";

const args = new Set(process.argv.slice(2));
const MODE = args.has("--run") ? "run" : args.has("--dry-run") ? "dry" : args.has("--preflight") ? "preflight" : null;
const DRY = MODE === "dry";

// ---- guards (installed first, before any other module loads) --------------------------------------------------
const violations = [];
let outbound = 0; // requests that actually leave the machine toward the two allowed Adobe hosts (live only)
let simulated = 0; // dry run: Adobe-host requests answered locally

const isLoopback = (h) => h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
function allowedUrl(u) {
  let url;
  try { url = new URL(u); } catch { return false; }
  if (isLoopback(url.hostname)) return true;
  if (DRY) return false;
  if (url.protocol !== "https:") return false;
  if (url.hostname === EDGE_HOST) return url.pathname.startsWith("/ee/");
  if (url.hostname === DEMDEX_HOST) return url.pathname.startsWith("/ee/v1/");
  return false;
}
function guardNode() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const u = typeof input === "string" ? input : input?.url ?? String(input);
    if (!allowedUrl(u)) { violations.push({ via: "fetch", host: safeHost(u) }); return Promise.reject(new Error("blocked by 071-92 guard")); }
    return realFetch(input, init);
  };
  for (const mod of [http, https]) {
    const real = mod.request;
    mod.request = function guarded(opts, ...rest) {
      const target = typeof opts === "string" || opts instanceof URL ? String(opts)
        : `${opts?.protocol ?? (mod === https ? "https:" : "http:")}//${opts?.hostname ?? opts?.host ?? "localhost"}${opts?.path ?? "/"}`;
      if (!allowedUrl(target)) { violations.push({ via: "node-http", host: safeHost(target) }); throw new Error("blocked by 071-92 guard"); }
      return real.call(this, opts, ...rest);
    };
  }
}
const safeHost = (u) => { try { return new URL(u).hostname; } catch { return "unparseable"; } };
if (MODE) guardNode();

// ---- preflight ----------------------------------------------------------------------------------------------
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const run = (cmd, a) => execFileSync(cmd, a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const isSet = (env, n) => typeof env[n] === "string" && env[n].trim() !== "";
// "present" (both), "absent" (neither: single-org mode, SR-25.4 gets no evidence) or "partial" (a preflight failure).
export function secondOrgMode(env = process.env) {
  const n = SECOND_ORG_ENV.filter((k) => isSet(env, k)).length;
  return n === 2 ? "present" : n === 0 ? "absent" : "partial";
}
export function missingEnvNames(env = process.env) {
  const second = secondOrgMode(env) === "partial" ? SECOND_ORG_ENV : [];
  return [...PRIMARY_ENV, ...second].filter((n) => !isSet(env, n));
}

function preflightLive() {
  const problems = [];
  const missing = missingEnvNames();
  if (missing.length) problems.push(`missing env var names: ${missing.join(", ")}`);
  if (!process.env.AIRLOCK_ALLOY_BUNDLE) problems.push("AIRLOCK_ALLOY_BUNDLE is not set");
  if (process.env.AIRLOCK_OFFLINE !== "1") problems.push("AIRLOCK_OFFLINE must be 1 (the bundle is never downloaded)");
  if (process.env.AIRLOCK_RETRY) problems.push("AIRLOCK_RETRY is set: this run allows no retries");
  if (secondOrgMode() === "present" && process.env.ALLOY_ORG_ID === process.env.ALLOY_ORG_ID_2) problems.push("ALLOY_ORG_ID_2 must differ from ALLOY_ORG_ID");
  if (existsSync(join(ROOT, LIVE_DIR, MARKER))) problems.push("a live run already started (marker present): the one granted run is spent");
  const tomb = join(ROOT, TOMBSTONE_DIR);
  if (existsSync(tomb) && readdirSync(tomb).some((f) => /^run-record\./.test(f))) problems.push(`a committed run record exists under ${TOMBSTONE_DIR}: the one granted run is spent`);
  return problems;
}

// Tooling the live run needs; checked before the one-run marker is written so a missing browser never burns the run.
export function gitleaksProblems(exec = () => run("gitleaks", ["version"])) {
  try { exec(); } catch (err) { return [err.code === "ENOENT" ? "gitleaks is not installed (the staged-file secret scan needs it)" : "gitleaks failed to run"]; }
  return [];
}

async function toolingProblems() {
  const gl = gitleaksProblems();
  if (gl.length) return gl;
  try {
    const { chromium } = await import("playwright");
    if (!existsSync(chromium.executablePath())) return ["Playwright Chromium executable is missing (run: npx playwright install chromium)"];
  } catch { return ["playwright cannot be imported (node_modules symlink to AIRLOCK_NM missing?)"]; }
  return [];
}

// Per-scenario request accounting: Alloy retries (429/502/503/504 + Retry-After) and the demdex-to-edge fallback must show up.
export function analyzeRequests(requests, hash = (t) => createHash("sha256").update(t ?? "").digest("hex").slice(0, 12)) {
  const counts = new Map();
  const hosts = {};
  const retryStatuses = [];
  let demdexFailed = false;
  let edgeAfterDemdexFailure = false;
  for (const r of requests) {
    let u; try { u = new URL(r.url); } catch { continue; }
    hosts[u.hostname] = (hosts[u.hostname] ?? 0) + 1;
    if (isLoopback(u.hostname)) continue; // page loads are not egress
    const key = `${r.method} ${u.hostname}${u.pathname} ${hash(r.request_body)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if ([429, 502, 503, 504].includes(r.status)) retryStatuses.push({ path: u.pathname, status: r.status, retry_after: r.response_headers?.["retry-after"] ?? null });
    if (u.hostname === DEMDEX_HOST && (r.failure || r.status === null || r.status >= 400)) demdexFailed = true;
    else if (u.hostname === EDGE_HOST && demdexFailed) edgeAfterDemdexFailure = true;
  }
  const repeated = [...counts].filter(([, n]) => n > 1).map(([key, n]) => ({ request: key.replace(/ [0-9a-f]{12}$/, ""), count: n }));
  return { total: requests.length, by_host: hosts, repeated_requests: repeated, retry_statuses: retryStatuses,
    demdex_to_edge_fallback: edgeAfterDemdexFailure, owner_must_acknowledge: repeated.length > 0 || retryStatuses.length > 0 || edgeAfterDemdexFailure };
}

function preflightRepo() {
  const problems = [];
  try { run("git", ["check-ignore", "-q", `${LIVE_DIR}/x`]); } catch { problems.push(`${LIVE_DIR} is not git-ignored`); }
  try { run("git", ["diff", "--quiet", "HEAD"]); } catch { problems.push("working tree is dirty (run from a clean committed HEAD)"); }
  return problems;
}

// ---- redaction ------------------------------------------------------------------------------------------------
export function makeRedactor({ orgs = [], datastreams = [], extra = [] }) {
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
  extra.forEach((v, i) => { if (typeof v === "string" && v.length >= 4) pairs.push([v, `withheld-id-${i + 1}`]); });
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
  // Cookie objects keep their (org-derived) names; identity cookie values are protobuf-wrapped ECIDs.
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

export function leakFindings(serialized, { orgs = [], datastreams = [], extra = [] }) {
  const found = [];
  const secrets = [...orgs, ...orgs.map((o) => o.replace("@", "_")), ...orgs.map((o) => o.split("@")[0]), ...datastreams, ...extra]
    .filter((s) => typeof s === "string" && s.length >= 4);
  if (secrets.some((s) => serialized.includes(s))) found.push("secret-value");
  if (/\b[0-9A-F]{24}@AdobeOrg\b/i.test(serialized) && !/REDACTEDORG[A-Z]@AdobeOrg/.test(serialized)) found.push("org-shape");
  if (/\b\d{38}\b/.test(serialized.replace(/\b0{0,37}\d{1,3}\b/g, ""))) found.push("ecid-shape");
  if (/\beyJ[A-Za-z0-9_-]{8,}\.eyJ/.test(serialized)) found.push("jwt");
  if (/_identity(?:=|","value":")(?!redacted-identity-cookie)[^;\s"]{8,}/.test(serialized)) found.push("identity-cookie");
  return found;
}

// ---- scenarios ------------------------------------------------------------------------------------------------
const PV = { xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock092-page" } } } };
const CONSENT = (v) => ({ consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: v } } }] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A step promise never rejects: a page crash or close is recorded as a StepRejected outcome, so no rejection goes unhandled
// (which would kill Node before run-record.json is written).
export const settle = (promise) => Promise.resolve(promise).then((v) => v,
  (e) => ({ ok: false, error: { name: "StepRejected", message: String(e?.message ?? e).slice(0, 120) } }));
// A step passes when its outcome matches its expectation: resolve (default), reject (an Alloy rejection is the artifact), or settle (either).
export function stepMismatches(steps) {
  return steps.filter((s) => "ok" in s).filter((s) => {
    const name = s.error?.name;
    if (name === "StepTimeout" || name === "StepRejected") return true;
    if (s.expect_url !== undefined && s.result?.url !== s.expect_url) return true;
    const want = s.expect ?? "resolve";
    return want === "settle" ? false : want === "reject" ? s.ok !== false : s.ok !== true;
  }).map((s) => s.step);
}
const call = (page, command, options) => settle(page.evaluate(async ([c, o]) => {
  try {
    const r = await window.alloy(c, o);
    return { ok: true, result: JSON.parse(JSON.stringify(r ?? null)) };
  } catch (e) { return { ok: false, error: { name: e.name, message: e.message, code: e.code } }; }
}, [command, options]));
const clusterCookie = (org, value) => ({ name: `kndctr_${org.replace("@", "_")}_cluster`, value, path: "/", domain: "127.0.0.1" });
const cfg = (e, extra = {}) => ({ datastreamId: e.datastream, orgId: e.org, defaultConsent: "in", clickCollectionEnabled: false, ...extra });

// Each scenario is a fresh browser context (fresh profile); `phases` may reload the page inside the same context.
// `rows` names the acceptance rows it is meant to make observable; the observed handles are reported after the run.
export const SCENARIOS = [
  {
    id: "92-or2-consent", rows: ["SR-12.5", "SR-12.6", "SR-27.2"], org: "A",
    cookies: (e) => [clusterCookie(e.org, "or2")],
    phases: [
      { name: "warm-identity", fn: async (page, step, e) => {
        await step("configure", call(page, "configure", cfg(e)));
        await step("sendEvent:warm", call(page, "sendEvent", PV));
      } },
      { name: "consent-in-flight", reload: true, fn: async (page, step, e) => {
        // Warm profile, defaultConsent "in": sendEvent is issued while set-consent is in flight (no queue flush involved).
        await step("configure:default-in", call(page, "configure", cfg(e)));
        const consent = call(page, "setConsent", CONSENT("y"));
        const inFlight = call(page, "sendEvent", PV);
        await step("setConsent:in", consent);
        await step("sendEvent:in-flight", inFlight);
      } },
      { name: "stored-in-beats-default-out", reload: true, fn: async (page, step, e) => {
        await step("configure:default-out", call(page, "configure", cfg(e, { defaultConsent: "out" })));
        await step("sendEvent:stored-in", call(page, "sendEvent", PV));
      } },
    ],
  },
  {
    id: "92-second-org", rows: ["SR-25.4"], org: "B",
    phases: [
      { name: "fresh", fn: async (page, step, e) => {
        await step("configure", call(page, "configure", cfg(e)));
        await step("sendEvent", call(page, "sendEvent", PV));
        await step("getIdentity", call(page, "getIdentity"));
      } },
      { name: "returning", reload: true, fn: async (page, step, e) => {
        await step("configure", call(page, "configure", cfg(e)));
        await step("sendEvent", call(page, "sendEvent", PV));
      } },
    ],
  },
  {
    id: "92-response-handles", rows: ["SR-03.3", "SR-03.4", "SR-41.5"], org: "A",
    phases: [
      { name: "components", fn: async (page, step, e) => {
        await step("configure", call(page, "configure", cfg(e)));
        await step("sendEvent:plain", call(page, "sendEvent", PV));
        await step("sendEvent:decisions", call(page, "sendEvent", { ...PV, renderDecisions: false, personalization: { decisionScopes: ["__view__"], decisionContext: { airlock092: "ruleset-probe" } } }));
        await step("sendEvent:destinations", call(page, "sendEvent", { ...PV, xdm: { ...PV.xdm, identityMap: { airlock092ns: [{ id: "airlock092-id", authenticatedState: "ambiguous", primary: false }] } } }));
      } },
    ],
  },
  {
    id: "92-edge-varying", rows: ["S-13"], org: "A",
    cookies: (e) => [clusterCookie(e.org, "va6")],
    phases: [
      { name: "interact-then-beacon", fn: async (page, step, e) => {
        await step("configure", call(page, "configure", cfg(e)));
        await step("sendEvent:interact", call(page, "sendEvent", PV));
        await step("sendEvent:beacon", call(page, "sendEvent", { ...PV, documentUnloading: true }));
      } },
    ],
  },
  {
    id: "92-identity-failure", rows: ["E-19.4"], org: "A", failIdentityAcquire: true,
    phases: [
      { name: "acquire-fails", fn: async (page, step, e) => {
        await step("configure", call(page, "configure", cfg(e)));
        // appendIdentityToUrl first (a getIdentity after the failed acquire is observed on its own page load below);
        // the pinned bundle resolves it with the input URL unchanged.
        const landing = "https://destination.example/landing";
        await step("appendIdentityToUrl", call(page, "appendIdentityToUrl", { url: landing }), "resolve", { expect_url: landing });
      } },
      // Fresh page load: a getIdentity issued after the failed acquire is observed on its own, not behind appendIdentityToUrl.
      { name: "acquire-fails-getIdentity", reload: true, fn: async (page, step, e) => {
        await step("configure", call(page, "configure", cfg(e)));
        await step("getIdentity", call(page, "getIdentity"), "reject");
      } },
    ],
  },
];

// ---- dry-run synthetic Adobe responses (labelled, never recorded as evidence) ---------------------------------
const FAKE_ECID = "12345678901234567890123456789012345678";
function syntheticResponse(url, org) {
  const { pathname } = new URL(url);
  const underscore = org.replace("@", "_");
  const cluster = /\/ee\/(or2|va6)\//.exec(pathname)?.[1] ?? "or2";
  const edge = /beacon|collect/.test(pathname) ? "VA6;9" : "OR2;9";
  const store = (key, value) => ({ key: `kndctr_${underscore}_${key}`, value, maxAge: 3600, attrs: { SameSite: "none" } });
  const handles = [
    { type: "identity:result", payload: [{ namespace: { code: "ECID" }, id: FAKE_ECID }] },
    { type: "locationHint:result", payload: [{ scope: "EdgeNetwork", hint: cluster }] },
    { type: "state:store", payload: [store("cluster", cluster), store("identity", Buffer.concat([Buffer.from([0x0a, 0x26]), Buffer.from(FAKE_ECID)]).toString("base64"))] },
  ];
  if (/set-consent/.test(pathname)) handles[2].payload.push(store("consent", "general=in"));
  if (/set-consent/.test(pathname)) handles.push({ type: "consent:preferences", payload: [{ collect: { val: "y" } }] });
  else {
    handles.push({ type: "activation:pull", payload: [{ type: "url", url: "https://destination.example/pull" }] });
    handles.push({ type: "personalization:decisions", payload: [{ id: "dry-run-ruleset", scope: "__view__", items: [{ schema: "https://ns.adobe.com/personalization/ruleset-item", data: { version: 1, rules: [] } }] }] });
  }
  return { status: /set-consent/.test(pathname) ? 200 : 200, headers: { "content-type": "application/json", "x-adobe-edge": edge }, body: JSON.stringify({ requestId: "dry-run", handle: handles }) };
}

// ---- runner ---------------------------------------------------------------------------------------------------
const PAGE_HTML = `<!doctype html><meta charset="utf-8"><title>airlock 071-92 capture</title>
<script>!function(n,o){o.forEach(function(o){n[o]||((n.__alloyNS=n.__alloyNS||[]).push(o),n[o]=function(){var u=arguments;return new Promise(function(i,l){n[o].q.push([i,l,u])})},n[o].q=[])})}(window,["alloy"]);</script>
<script src="/alloy.js" async></script><body>071-92</body>`;

async function main() {
  if (!MODE) { console.error("usage: --run | --dry-run | --preflight"); process.exit(2); }
  if (MODE === "preflight") {
    const problems = preflightLive();
    const second_org = secondOrgMode();
    const notice = second_org === "absent" ? `single-org mode: scenario 92-second-org is skipped; SR-25.4 is recorded as ${NO_SECOND_ORG_EVIDENCE}` : null;
    console.log(JSON.stringify({ mode: "preflight", ok: problems.length === 0, required_env_names: REQUIRED_ENV, second_org, notice, problems }));
    process.exit(problems.length ? 2 : 0);
  }
  if (MODE === "run") {
    const problems = [...preflightLive(), ...preflightRepo(), ...await toolingProblems()];
    if (problems.length) { console.error(`071-92 preflight BLOCKED (0 requests made):\n- ${problems.join("\n- ")}`); process.exit(2); }
  }
  const bundlePath = process.env.AIRLOCK_ALLOY_BUNDLE;
  if (!bundlePath || !existsSync(bundlePath)) { console.error("AIRLOCK_ALLOY_BUNDLE must name the pinned bundle file"); process.exit(2); }
  const bundle = readFileSync(bundlePath);
  if (sha256(bundle) !== PINNED_SHA) { console.error("bundle sha256 is not the pinned 2.31.1 digest"); process.exit(2); }

  const env = DRY
    ? { A: { org: "AAAAAAAAAAAAAAAAAAAAAAAA@AdobeOrg", datastream: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
        B: { org: "BBBBBBBBBBBBBBBBBBBBBBBB@AdobeOrg", datastream: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } }
    : { A: { org: process.env.ALLOY_ORG_ID, datastream: process.env.ALLOY_DATASTREAM_ID },
        ...(secondOrgMode() === "present" ? { B: { org: process.env.ALLOY_ORG_ID_2, datastream: process.env.ALLOY_DATASTREAM_ID_2 } } : {}) };
  const secrets = { orgs: [env.A.org, env.B?.org].filter(Boolean), datastreams: [env.A.datastream, env.B?.datastream].filter(Boolean),
    extra: OPTIONAL_ENV.map((n) => process.env[n]).filter(Boolean) };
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
  const report = { mode: MODE, decision_sha256: DECISION_SHA, scenarios: [] };
  let issued = 0;
  if (!DRY) closeSync(openSync(join(outDir, MARKER), "wx")); // the one-run marker, written immediately before the first navigation
  try {
    for (const scenario of SCENARIOS) {
      const e = env[scenario.org];
      const entry = { id: scenario.id, rows: scenario.rows, ok: false };
      report.scenarios.push(entry);
      if (!e) {
        Object.assign(entry, { ok: true, skipped: true, evidence: Object.fromEntries(scenario.rows.map((r) => [r, NO_SECOND_ORG_EVIDENCE])) });
        continue;
      }
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US", timezoneId: "America/New_York" });
      const recorder = attachCaptureRecorder(context, { pageOrigin: origin });
      const steps = [];
      try {
        await context.route("**/*", async (route) => {
          const url = route.request().url();
          if (isLoopback(safeHost(url))) return route.continue();
          if (!allowedUrl(url) && !(DRY && (safeHost(url) === EDGE_HOST || safeHost(url) === DEMDEX_HOST))) {
            violations.push({ via: "page", host: safeHost(url) });
            return route.abort("blockedbyclient");
          }
          if (/identity\/acquire/.test(url) && scenario.failIdentityAcquire) return route.abort("failed");
          if (DRY) {
            simulated += 1;
            const s = syntheticResponse(url, e.org);
            return route.fulfill({ status: s.status, headers: s.headers, body: s.body });
          }
          if (issued >= MAX_REQUESTS) { violations.push({ via: "cap", host: safeHost(url) }); return route.abort("blockedbyclient"); }
          issued += 1; outbound += 1;
          return route.continue();
        });
        if (scenario.cookies) await context.addCookies(scenario.cookies(e));
        const page = await context.newPage();
        const before = { cookies: await context.cookies(), localStorage: {}, sessionStorage: {} };
        const started = Date.now();
        const step = async (name, promise, expect = "resolve", extra = {}) => {
          const timeout = new Promise((r) => setTimeout(() => r({ ok: false, error: { name: "StepTimeout" } }), DRY ? 8000 : 30000));
          const result = await Promise.race([promise, timeout]);
          steps.push({ step: name, expect, ...extra, at_ms: Date.now() - started, ...(result && typeof result === "object" && "ok" in result ? result : {}) });
          return result;
        };
        for (const phase of scenario.phases) {
          if (phase.reload || scenario.phases[0] === phase) {
            steps.push({ step: `phase:${phase.name}`, at_ms: Date.now() - started });
            await page.goto(`${origin}/?airlock092=${scenario.id}&phase=${phase.name}`, { waitUntil: "load" });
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
        const capture = { recording_id: scenario.id, state: "071-92", scenario: scenario.id, variant: null, rerecord: null,
          note: DRY ? "dry run: synthetic local responses, not evidence" : `slice 071-92 live batch; rows ${scenario.rows.join(", ")}`,
          user_agent: ua, alloy_loads: alloy.loads, dropped, steps };
        // The raw capture is kept (git-ignored) so one failed redaction never loses the single granted run.
        writeFileSync(join(outDir, "raw", `${scenario.id}.json`), JSON.stringify({ manifest, capture, requests }, null, 2));
        const red = redactor.object({ manifest, capture, requests });
        const withheld = {
          analyticsReportSuite: process.env.AIRLOCK_WITHHELD_ANALYTICS_SUITE || "unset-withheld-analytics",
          targetPropertyToken: process.env.AIRLOCK_WITHHELD_TARGET_PROPERTY || "unset-withheld-property",
          targetEnvironmentId: process.env.AIRLOCK_WITHHELD_TARGET_ENVIRONMENT || "unset-withheld-environment",
        };
        const done = finishFixture({ manifest: red.manifest, capture: red.capture, requests: red.requests, withheld });
        const leaks = leakFindings(done.text, secrets);
        if (leaks.length) throw new Error(`redaction check failed: ${leaks.join(",")}`);
        writeFileSync(join(outDir, "staged", `${scenario.id}.json`), done.text);
        const handles = new Set();
        for (const r of red.requests) {
          try { for (const h of JSON.parse(r.response_body ?? "{}").handle ?? []) handles.add(h.type); } catch { /* not JSON */ }
        }
        const edges = [...new Set(red.requests.map((r) => r.response_headers?.["x-adobe-edge"]).filter(Boolean))];
        const timedOut = steps.filter((s) => s.error?.name === "StepTimeout").map((s) => s.step);
        const mismatched = stepMismatches(steps);
        Object.assign(entry, { ok: mismatched.length === 0, step_timeouts: timedOut, step_mismatches: mismatched, request_analysis: analyzeRequests(requests), requests: requests.length, hosts: [...new Set(requests.map((r) => safeHost(r.url)))],
          handles: [...handles].sort(), edge_values: edges, failed_requests: requests.filter((r) => r.failure).length,
          steps: steps.map((s) => `${s.step}:${s.ok ?? "-"}`) });
      } catch (err) {
        entry.error = String(err?.message ?? err).replace(/[A-Za-z0-9._-]{24,}/g, "<redacted>").slice(0, 200);
      } finally {
        await recorder.stop().catch(() => {});
        await context.close().catch(() => {});
      }
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  report.owner_must_acknowledge = report.scenarios.filter((x) => x.request_analysis?.owner_must_acknowledge).map((x) => x.id);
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
  process.exit(bad || report.scenarios.some((s) => !s.ok) || gitleaks === "FINDINGS" ? 1 : 0);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => {
    console.error(`071-92 runner error (details withheld): ${String(err?.code ?? err?.name ?? "error")}`);
    process.exit(1);
  });
}
