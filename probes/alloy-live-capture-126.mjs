#!/usr/bin/env node
// Slice 071-126: staging for the two live runs REC-3 and REC-4 (capture plan c57-capture-plan-ext.md, review PASS v4), stock Alloy 2.31.1 only.
//
//   node --env-file=<owner .env> probes/alloy-live-capture-126.mjs --run --scenario rec3|rec4   one live run per scenario (coordinator's RUN GO only)
//   node probes/alloy-live-capture-126.mjs --dry-run --scenario rec3|rec4                      zero-outbound wiring proof (synthetic local responses)
//   node probes/alloy-live-capture-126.mjs --preflight --scenario rec3|rec4                    env NAMES and owner records only, no network
//
// rec3: sendEvent twice, boot consent "in", third-party cookies off, no cookie or storage seed (the second hit goes to /ee/<cluster>/v1/interact).
// rec4: three subscribeRulesetItems subscribers, then one sendEvent with default personalization.
// Credentials come only from process.env (loaded by `node --env-file`); this file never opens, reads or prints any .env and prints env NAMES only.
// Static imports are node built-ins only: guards install first. Deviations from probe 95 (each pinned by a test): no adobedc.demdex.net /ee/v1/
// allowance, loopback limited to the scenario port and its two paths, no cookie or storage seed.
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
const DECISION = "c57-capture-plan-ext.md (REC-3 and REC-4, one run each, no retries)";
const LIVE_ROOT = "rig/out/live-capture-126";
const DRY_ROOT = "rig/out/live-capture-126-dry";
const MARKER = "started.marker";
const TOMBSTONE_DIR = "docs/delivery/live-capture-126"; // committed <rec>-run-record.md: that scenario's one run is spent
const DEFAULT_SHARED_DIR = "/Users/ramboz/.copilot/session-state/39814cab-da5e-41bb-ad28-478c65aeb8e3/files/live-capture-126";
export const REQUIRED_ENV = ["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"];
const EDGE_HOST = "edge.adobedc.net";
export const SCENARIOS = {
  rec3: { port: 4426, expected: 2, cap: 6, id: "126-rec3-audiences", pageName: "airlock-aud-test", row: "REC-3" },
  rec4: { port: 4427, expected: 1, cap: 4, id: "126-rec4-rules", pageName: "airlock-other", row: "REC-4", surface: "web://127.0.0.1:4427/" },
};

const argv = process.argv.slice(2);
const args = new Set(argv);
const MODE = args.has("--run") ? "run" : args.has("--dry-run") ? "dry" : args.has("--preflight") ? "preflight" : null;
const DRY = MODE === "dry";
const scenarioArg = argv.includes("--scenario") ? argv[argv.indexOf("--scenario") + 1] : undefined;
const SCENARIO = Object.hasOwn(SCENARIOS, scenarioArg ?? "") ? scenarioArg : null;

// ---- guards (installed first) ---------------------------------------------------------------------------------
const violations = [];
// A violation, an unplanned request, an unplanned status, a prompt, a request failure or the cap stops the run: nothing further leaves.
export const stop = { reason: null };
const halt = (reason) => { stop.reason ??= reason; };
let outbound = 0;
let simulated = 0;
const isLoopback = (h) => h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
const safePath = (u) => { try { return new URL(u).pathname; } catch { return ""; } };
const safeHost = (u) => { try { return new URL(u).hostname; } catch { return "unparseable"; } };
const onDomain = (h, d) => h === d || h.endsWith(`.${d}`);
// Section 3.3 hosts: seen at all, they stop the run. Everything that is not the Edge is cap 0.
export const STOP_HOSTS = [
  { family: "demdex", match: (h) => onDomain(h, "demdex.net") },
  { family: "everesttech", match: (h) => onDomain(h, "everesttech.net") },
  { family: "everestjs", match: (h) => onDomain(h, "everestjs.net") },
  { family: "id5-sync", match: (h) => onDomain(h, "id5-sync.com") },
  { family: "rlcdn", match: (h) => onDomain(h, "rlcdn.com") },
  { family: "privacymanager", match: (h) => onDomain(h, "privacymanager.io") },
];
export const hostFamily = (url) => STOP_HOSTS.find((s) => s.match(safeHost(url)))?.family ?? null;
const isEdgeUrl = (url) => { try { const u = new URL(url); return u.protocol === "https:" && u.hostname === EDGE_HOST && u.pathname.startsWith("/ee/"); } catch { return false; } };
export const hostCap = (url, rec = SCENARIO) => (isEdgeUrl(url) && rec ? SCENARIOS[rec].cap : 0);
export function allowedUrl(u, dry = DRY, rec = SCENARIO) {
  void rec;
  let url;
  try { url = new URL(u); } catch { return false; }
  if (isLoopback(url.hostname)) return true;
  if (dry) return false;
  return isEdgeUrl(u);
}
function guardNode() {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const u = typeof input === "string" ? input : input?.url ?? String(input);
    if (!allowedUrl(u)) { violations.push({ via: "fetch", host: safeHost(u) }); halt("violation"); return Promise.reject(new Error("blocked by 071-126 guard")); }
    return realFetch(input, init);
  };
  for (const mod of [http, https]) {
    const real = mod.request;
    mod.request = function guarded(opts, ...rest) {
      const target = typeof opts === "string" || opts instanceof URL ? String(opts)
        : `${opts?.protocol ?? (mod === https ? "https:" : "http:")}//${opts?.hostname ?? opts?.host ?? "localhost"}${opts?.path ?? "/"}`;
      if (!allowedUrl(target)) { violations.push({ via: "node-http", host: safeHost(target) }); halt("violation"); throw new Error("blocked by 071-126 guard"); }
      return real.call(this, opts, ...rest);
    };
  }
}
if (MODE) guardNode();

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const run = (cmd, a) => execFileSync(cmd, a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const isSet = (env, n) => typeof env[n] === "string" && env[n].trim() !== "";
export const missingEnvNames = (env = process.env) => REQUIRED_ENV.filter((n) => !isSet(env, n));

// ---- markers, owner records, preflight --------------------------------------------------------------------------
const sharedDirFromEnv = (env = process.env) => env.AIRLOCK_126_SHARED_DIR || DEFAULT_SHARED_DIR;
// One shared one-run marker per scenario outside the worktree: a fresh checkout or a deleted rig/out cannot re-arm that run.
export const sharedMarker = (rec, dir = sharedDirFromEnv()) => join(dir, `live-capture-126-${rec}.started`);
export const ownerRecords = (rec, dir = sharedDirFromEnv()) => ({
  ready: join(dir, `owner-ready-126-${rec}`),
  idSyncOff: join(dir, "owner-id-sync-off-126"),
  aam: join(dir, "owner-aam-status-126"),
});
export function preflightProblems(rec, { env = process.env, sharedDir = sharedDirFromEnv(env), root = ROOT } = {}) {
  const problems = [];
  const missing = missingEnvNames(env);
  if (missing.length) problems.push(`missing env var names: ${missing.join(", ")}`);
  if (!env.AIRLOCK_ALLOY_BUNDLE) problems.push("AIRLOCK_ALLOY_BUNDLE is not set");
  if (env.AIRLOCK_OFFLINE !== "1") problems.push("AIRLOCK_OFFLINE must be 1 (the bundle is never downloaded)");
  if (env.AIRLOCK_126_SHARED_DIR) problems.push("the AIRLOCK_126_SHARED_DIR override is not allowed for --run (dry-run only)");
  if (env.AIRLOCK_RETRY) problems.push("AIRLOCK_RETRY is set: this run allows no retries");
  const rec_ = ownerRecords(rec, sharedDir);
  if (!existsSync(rec_.ready)) problems.push(`owner ready record for ${rec} is missing`);
  if (!existsSync(rec_.idSyncOff)) problems.push("owner ID sync off record is missing");
  if (!existsSync(rec_.aam)) problems.push("owner AAM status record is missing");
  else if (/still present/i.test(readFileSync(rec_.aam, "utf8"))) problems.push("AAM still present: the owner must remove it first");
  if (existsSync(sharedMarker(rec, sharedDir))) problems.push(`the shared one-run marker for ${rec} exists: its one granted run is spent`);
  if (existsSync(join(root, LIVE_ROOT, rec, MARKER))) problems.push(`a ${rec} live run already started (marker present): its one granted run is spent`);
  const tomb = join(root, TOMBSTONE_DIR);
  if (existsSync(tomb) && readdirSync(tomb).some((f) => f.startsWith(rec) && /-run-record\.md$/.test(f))) problems.push(`a committed ${rec} run record exists under ${TOMBSTONE_DIR}: its one granted run is spent`);
  return problems;
}
function preflightRepo(rec) {
  const problems = [];
  try { run("git", ["check-ignore", "-q", `${LIVE_ROOT}/${rec}/x`]); } catch { problems.push(`${LIVE_ROOT}/${rec} is not git-ignored`); }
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
// rec3: POST /ee/v1/interact, then POST /ee/<cluster>/v1/interact. rec4: one POST /ee/v1/interact. Anything else is unplanned whatever its status.
const FIRST_INTERACT = /^\/ee\/v1\/interact$/;
const CLUSTER_INTERACT = /^\/ee\/[^/]+\/v1\/interact$/;
const ANY_INTERACT = /^\/ee\/(?:[^/]+\/)?v1\/interact$/;
export function plannedPair(method, url, index, rec = SCENARIO) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (!rec || index >= SCENARIOS[rec].expected) return false;
  if (String(method).toUpperCase() !== "POST" || u.protocol !== "https:" || u.hostname !== EDGE_HOST) return false;
  return (index === 0 ? FIRST_INTERACT : CLUSTER_INTERACT).test(u.pathname);
}
const loopbackAllowed = (method, url, rec) => {
  let u;
  try { u = new URL(url); } catch { return false; }
  return Boolean(rec) && String(method).toUpperCase() === "GET" && u.port === String(SCENARIOS[rec].port) && (u.pathname === "/" || u.pathname === "/alloy.js");
};
// The one admission decision for a request the page makes. A stop refuses everything after it except the page's own two loopback assets.
export function admit(method, url, index, dry = DRY, rec = SCENARIO) {
  if (isLoopback(safeHost(url))) return loopbackAllowed(method, url, rec) ? { allow: true } : { allow: false, reason: "violation" };
  if (stop.reason) return { allow: false, reason: "stopped" };
  if (!allowedUrl(url, dry, rec) && !(dry && safeHost(url) === EDGE_HOST)) return { allow: false, reason: "violation" };
  if (!plannedPair(method, url, index, rec)) return { allow: false, reason: "unplanned-request" };
  return { allow: true };
}
export function recordVerdict(verdict, url, violations) {
  if (verdict.reason === "stopped") return;
  violations.push({ via: verdict.reason, host: safeHost(url), family: hostFamily(url) });
  halt(verdict.reason);
}
export const plannedStatus = (status) => status === 200;
// `phaseRequests` are the non-loopback requests actually sent: [{ method, url, body, started_ms, ended_ms }].
export function sequenceFindings(phaseRequests, rec = SCENARIO) {
  const found = [];
  const { expected } = SCENARIOS[rec];
  const adobe = phaseRequests.filter((r) => !isLoopback(safeHost(r.url)));
  const interact = adobe.filter((r) => String(r.method).toUpperCase() === "POST" && ANY_INTERACT.test(safePath(r.url)));
  if (adobe.length !== interact.length) found.push("edge-request-other-than-interact");
  if (interact.length !== expected) found.push(`interact-count-not-${expected}`);
  if (interact.length === expected) {
    const [a, b] = [...interact].sort((x, y) => x.started_ms - y.started_ms);
    if (!FIRST_INTERACT.test(safePath(a.url))) found.push("first-interact-on-cluster-path");
    if (b) {
      if (!CLUSTER_INTERACT.test(safePath(b.url))) found.push("second-interact-not-on-cluster-path");
      if (b.started_ms < a.ended_ms) found.push("second-interact-sent-before-first-response");
    }
  }
  return found;
}

// ---- redaction (071-92 discipline plus the section 5 identifiers) ---------------------------------------------
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const PLACEHOLDER_UUID = /^00000000-0000-4000-8000-0000000[0-9a-f]{5}$/i;
const ID_PARENT = { activity: "activity", experience: "treatment", consequences: "consequence", detail: "consequence" };
const THIRD_PARTY = { id5: "id5", ramp: "rampid", surfer: "surferid", advIds: "advertiser" };
const KEPT_ALIAS = "airlock-c57";
const KEPT_CONTENT = "airlock test";
export function makeRedactor({ orgs = [], datastreams = [] }) {
  const ecids = new Map();
  const fakeEcid = (real) => {
    if (!ecids.has(real)) ecids.set(real, String(ecids.size + 1).padStart(38, "0"));
    return ecids.get(real);
  };
  const named = new Map();
  const label = (kind, real) => {
    if (!named.has(kind)) named.set(kind, new Map());
    const m = named.get(kind);
    if (!m.has(String(real))) m.set(String(real), `redacted-${kind}-${String(m.size + 1).padStart(2, "0")}`);
    return m.get(String(real));
  };
  const pairs = [];
  orgs.forEach((org, i) => {
    const tag = `REDACTEDORG${String.fromCharCode(65 + i)}`;
    pairs.push([org, `${tag}@AdobeOrg`], [org.replace("@", "_"), `${tag}_AdobeOrg`]);
    const bare = org.split("@")[0];
    if (bare.length >= 8) pairs.push([bare, tag]);
  });
  datastreams.forEach((id, i) => pairs.push([id, `00000000-0000-4000-8000-0000000000a${i + 1}`]));
  pairs.sort((a, b) => b[0].length - a[0].length);
  const text = (s) => {
    let out = s;
    for (const [real, tag] of pairs) if (real) out = out.split(real).join(tag);
    out = out.replace(/(kndctr_[A-Za-z0-9_.-]*_identity(?:=|","value":"|\\",\\"value\\":\\"))[^;\s"\\]+/g, "$1redacted-identity-cookie");
    out = out.replace(/\b\d{38}\b/g, fakeEcid);
    out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "redacted-jwt");
    out = out.replace(UUID, (u) => (PLACEHOLDER_UUID.test(u) ? u : `00000000-0000-4000-8000-0000000b${String(label("uuid", u).slice(-2)).padStart(4, "0")}`));
    out = out.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (ip) => (ip.startsWith("127.") || ip === "0.0.0.0" ? ip : "192.0.2.1"));
    return out;
  };
  // ctx is the activation spec the value sits in ("pull" or "push"); parentKey is the key the value sits under (arrays inherit it).
  const walk = (v, ctx = null, parentKey = null) => {
    if (Array.isArray(v)) return v.map((x) => walk(x, ctx, parentKey));
    if (v && typeof v === "object") {
      const own = typeof v.type === "string" && /^activation:(pull|push)$/.test(v.type) ? v.type.slice("activation:".length) : ctx;
      const o = {};
      for (const [k, val] of Object.entries(v)) o[text(k)] = field(k, val, v, own, parentKey);
      if ((/_identity$/.test(String(o.name ?? "")) || /_identity$/.test(String(o.key ?? ""))) && typeof o.value === "string") o.value = "redacted-identity-cookie";
      return o;
    }
    if (typeof v === "string" && /^\s*[{[]/.test(v)) {
      // The recorder stores request and response bodies as JSON strings: walk them so the key rules apply inside.
      try { return JSON.stringify(walk(JSON.parse(v), ctx, parentKey)); } catch { /* not JSON: text() below */ }
    }
    if (typeof v === "string") return ctx === "pull" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? label("audience", v) : text(v);
    return v;
  };
  const scalar = (val) => typeof val === "string" || typeof val === "number";
  const field = (k, val, parent, ctx, parentKey) => {
    if (k === "id" && scalar(val)) {
      if (ctx === "push" && (parentKey === "segments" || parentKey === "destination" || parentKey === "destinations")) return label(parentKey === "segments" ? "aam-seg" : "aam-dest", val);
      if (parent.scopeDetails) return label("proposition", val);
      if (ID_PARENT[parentKey]) return label(ID_PARENT[parentKey], val);
    }
    if (ctx === "push" && k === "region" && scalar(val)) return "redacted-aam-region";
    if (ctx === "pull" && k === "alias" && typeof val === "string") return val === KEPT_ALIAS ? val : "redacted-alias";
    if (k === "campaignId" && scalar(val)) return label("campaign", val);
    if ((k === "correlationID" || k === "correlationId") && scalar(val)) return label("correlation", val);
    if (k === "eventToken" && scalar(val)) return label("event-token", val);
    if (Object.hasOwn(THIRD_PARTY, k)) {
      if (scalar(val)) return label(THIRD_PARTY[k], val);
      if (Array.isArray(val)) return val.map((x) => (scalar(x) ? label(THIRD_PARTY[k], x) : walk(x, ctx, k)));
    }
    if (k === "content" && typeof val === "string") {
      if (/^\s*[{[]/.test(val)) {
        try { return JSON.stringify(walk(JSON.parse(val), ctx, k)); } catch { /* not JSON: fall through */ }
      }
      if (parentKey === "data") return val === KEPT_CONTENT ? val : "redacted-content";
    }
    return walk(val, ctx, k);
  };
  return { text, object: (v) => walk(v) };
}
// A *_body string that looks like JSON but does not parse, or a body the recorder truncated, cannot be redacted by key: stage nothing.
function unparsedBody(serialized) {
  let doc;
  try { doc = JSON.parse(serialized); } catch { return false; }
  const bad = (v) => {
    if (Array.isArray(v)) return v.some(bad);
    if (!v || typeof v !== "object") return false;
    return Object.entries(v).some(([k, x]) => {
      if (/_body_truncated$/.test(k) && x === true) return true;
      if (/_body$/.test(k) && typeof x === "string" && /^\ufeff?\s*[{[]/.test(x)) {
        try { JSON.parse(x.replace(/^\ufeff/, "")); } catch { return true; }
        if (x.startsWith("\ufeff")) return true;
      }
      return bad(x);
    });
  };
  return bad(doc);
}
export function leakFindings(serialized, { orgs = [], datastreams = [] }) {
  const found = [];
  const secrets = [...orgs, ...orgs.map((o) => o.replace("@", "_")), ...orgs.map((o) => o.split("@")[0]), ...datastreams]
    .filter((s) => typeof s === "string" && s.length >= 4);
  if (secrets.some((s) => serialized.includes(s))) found.push("secret-value");
  if (/\b[0-9A-F]{24}@AdobeOrg\b/i.test(serialized) && !/REDACTEDORG[A-Z]@AdobeOrg/.test(serialized)) found.push("org-shape");
  if (/\b\d{38}\b/.test(serialized.replace(/\b0{0,37}\d{1,3}\b/g, ""))) found.push("ecid-shape");
  if (/\beyJ[A-Za-z0-9_-]{8,}\.eyJ/.test(serialized)) found.push("jwt");
  if ((serialized.match(UUID) ?? []).some((u) => !PLACEHOLDER_UUID.test(u))) found.push("uuid");
  // Bodies are JSON strings (possibly nested), so every check also runs on up to four unescaped views of the text.
  const views = [serialized];
  for (let i = 0; i < 4; i++) views.push(views[i].replace(/\\(["\\])/g, "$1"));
  const any = (re) => views.some((v) => re.test(v));
  if (any(/_identity(?:=|","value":")(?!redacted-identity-cookie)[^;\s"]{8,}/)) found.push("identity-cookie");
  if (views.some((v) => /activation:/.test(v) && /"id"\s*:\s*"?\d{6,19}"?\s*[,}]/.test(v))) found.push("activation-numeric-id");
  if (any(/"(?:id5|ramp|surfer|advIds)"\s*:\s*(?!"redacted-|\["redacted-|null)\S/)) found.push("third-party-id");
  if (any(/"eventToken"\s*:\s*"(?!redacted-event-token-)/)) found.push("event-token");
  if (unparsedBody(serialized)) found.push("unparsed-body");
  return found;
}

// ---- the scenarios --------------------------------------------------------------------------------------------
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
// Boot with consent in and third-party cookies off; no cookie or storage seed.
const cfg = (e) => ({ datastreamId: e.datastream, orgId: e.org, clickCollectionEnabled: false, defaultConsent: "in", thirdPartyCookiesEnabled: false });
export const sendEventOptions = (rec) => {
  const xdm = { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: SCENARIOS[rec].pageName } } };
  return rec === "rec4" ? { renderDecisions: false, xdm, personalization: { defaultPersonalizationEnabled: true } } : { xdm };
};

export const PHASES = {
  rec3: [
    { name: "audiences", fn: async (page, step, e) => {
      await step("configure", call(page, "configure", cfg(e)));
      await step("sendEvent:1", call(page, "sendEvent", sendEventOptions("rec3")));
      if (stop.reason) return;
      await step("sendEvent:2", call(page, "sendEvent", sendEventOptions("rec3")));
    } },
  ],
  rec4: [
    { name: "rules", fn: async (page, step, e, ctl) => {
      await step("configure", call(page, "configure", cfg(e)));
      await step("subscribe:3", settle(page.evaluate(async () => {
        try {
          window.__rulesetCalls = { plain: [], surfaces: [], schemas: [] };
          const mk = (name) => (p) => { window.__rulesetCalls[name].push(Array.isArray(p?.propositions) ? p.propositions.length : -1); };
          await window.alloy("subscribeRulesetItems", { callback: mk("plain") });
          await window.alloy("subscribeRulesetItems", { surfaces: [], callback: mk("surfaces") });
          await window.alloy("subscribeRulesetItems", { schemas: [], callback: mk("schemas") });
          return { ok: true };
        } catch (err) { return { ok: false, error: { name: err.name, message: err.message } }; }
      })));
      if (stop.reason) return;
      await step("sendEvent", call(page, "sendEvent", sendEventOptions("rec4")));
      await sleep(DRY ? 300 : 1500);
      ctl.subscribers = await page.evaluate(() => window.__rulesetCalls ?? null);
    } },
  ],
};

// ---- dry-run synthetic Adobe responses (labelled, never evidence) ---------------------------------------------
const FAKE_ECID = "12345678901234567890123456789012345678";
const FAKE_UUID = "11111111-2222-4333-8444-555555555555";
const RULES = { version: 1, rules: [{
  condition: { type: "group", definition: { logic: "and", conditions: [
    { type: "matcher", definition: { key: "xdm.web.webPageDetails.name", matcher: "eq", values: [{ value: "airlock-rules-test" }] } },
    { type: "matcher", definition: { key: "~type", matcher: "eq", values: [{ value: "com.adobe.eventType.generic.track" }] } },
    { type: "matcher", definition: { key: "~source", matcher: "eq", values: [{ value: "com.adobe.eventSource.requestContent" }] } },
  ] } },
  consequences: [{ id: "cons-0123456789abcdef", type: "schema", detail: { id: "det-0123456789abcdef", schema: "https://ns.adobe.com/personalization/message/in-app", data: { content: KEPT_CONTENT } } }],
}] };
function syntheticResponse(url, org, rec) {
  const underscore = org.replace("@", "_");
  const store = (key, value) => ({ key: `kndctr_${underscore}_${key}`, value, maxAge: 3600, attrs: { SameSite: "none" } });
  const handles = [
    { type: "identity:result", payload: [{ namespace: { code: "ECID" }, id: FAKE_ECID }] },
    { type: "locationHint:result", payload: [{ scope: "EdgeNetwork", hint: "or2" }] },
    { type: "state:store", payload: [store("cluster", "or2"), store("identity", Buffer.concat([Buffer.from([0x0a, 0x26]), Buffer.from(FAKE_ECID)]).toString("base64"))] },
  ];
  if (rec === "rec3") handles.push({ type: "activation:pull", payload: [{ segments: [{ id: FAKE_UUID }], alias: KEPT_ALIAS }] });
  else handles.push({ type: "personalization:decisions", payload: [{ id: "prop-abcdef0123456789", scope: SCENARIOS.rec4.surface, scopeDetails: { decisionProvider: "TGT", activity: { id: "act-1234567890abcdef" }, experience: { id: "treat-1234567890" },
      strategies: [{ step: "entry", trafficType: "0" }], characteristics: { eventToken: "dry-run-event-token" }, correlationID: "corr-abcdef012345" },
    items: [{ id: "item-1", schema: "https://ns.adobe.com/personalization/ruleset-item", meta: {}, data: RULES }] }] });
  return { status: 200, headers: { "content-type": "application/json", "x-adobe-edge": "OR2;9" }, body: JSON.stringify({ requestId: "dry-run", handle: handles }) };
}

const pageHtml = (rec) => `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>airlock 071-126 ${rec}</title>
<script>!function(n,o){o.forEach(function(o){n[o]||((n.__alloyNS=n.__alloyNS||[]).push(o),n[o]=function(){var u=arguments;return new Promise(function(i,l){n[o].q.push([i,l,u])})},n[o].q=[])})}(window,["alloy"]);</script>
<script src="/alloy.js" async></script><body>071-126 ${rec}</body>`;

async function main() {
  if (!MODE || !SCENARIO) { console.error("usage: --run | --dry-run | --preflight, each with --scenario rec3|rec4"); process.exit(2); }
  const rec = SCENARIO;
  const sc = SCENARIOS[rec];
  if (MODE === "preflight") {
    const problems = preflightProblems(rec);
    console.log(JSON.stringify({ mode: "preflight", scenario: rec, ok: problems.length === 0, required_env_names: REQUIRED_ENV, problems }));
    process.exit(problems.length ? 2 : 0);
  }
  if (MODE === "run") {
    const problems = [...preflightProblems(rec), ...preflightRepo(rec), ...await toolingProblems()];
    if (problems.length) { console.error(`071-126 ${rec} preflight BLOCKED (0 requests made):\n- ${problems.join("\n- ")}`); process.exit(2); }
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

  const outDir = join(ROOT, DRY ? DRY_ROOT : LIVE_ROOT, rec);
  mkdirSync(join(outDir, "staged"), { recursive: true });
  mkdirSync(join(outDir, "raw"), { recursive: true });
  const { chromium } = await import("playwright");
  const { attachCaptureRecorder } = await import(pathToFileURL(join(ROOT, "probes/adobe-compatibility/capture-recorder.mjs")).href);
  const { buildManifest, finishFixture } = await import(pathToFileURL(join(ROOT, "probes/adobe-compatibility/capture-fixture.mjs")).href);

  const server = createServer((req, res) => {
    if (req.url === "/alloy.js") { res.writeHead(200, { "content-type": "text/javascript" }); res.end(bundle); return; }
    if (req.url.split("?")[0] === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end(pageHtml(rec)); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(sc.port, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1" + (DRY ? "" : `, EXCLUDE ${EDGE_HOST}`)],
  });
  const report = { mode: MODE, decision: DECISION, scenario: rec, row: sc.row, ok: false };
  let issued = 0;
  const markers = { shared: sharedMarker(rec), local: join(outDir, MARKER) };
  if (!DRY) { // this scenario's one-run markers (shared first, outside the worktree), written immediately before the first navigation
    mkdirSync(dirname(markers.shared), { recursive: true });
    closeSync(openSync(markers.shared, "wx"));
    closeSync(openSync(markers.local, "wx"));
  }
  let outcome = null;
  const ctl = { subscribers: null };
  const statuses = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US", timezoneId: "America/New_York" });
    const recorder = attachCaptureRecorder(context, { pageOrigin: origin });
    const steps = [];
    const wire = [];
    const bodies = [];
    const byRequest = new Map();
    context.on("request", (r) => {
      if (isLoopback(safeHost(r.url()))) return;
      const w = { method: r.method(), url: r.url(), body: r.postData() ?? "", started_ms: Date.now(), ended_ms: null };
      byRequest.set(r, w); wire.push(w);
    });
    const finish = (r) => { const w = byRequest.get(r); if (w && w.ended_ms === null) w.ended_ms = Date.now(); };
    context.on("requestfinished", finish);
    context.on("requestfailed", (r) => { finish(r); if (!isLoopback(safeHost(r.url())) && !stop.reason) halt("request-failed"); });
    context.on("response", (resp) => {
      if (isLoopback(safeHost(resp.url()))) return;
      statuses.push(resp.status());
      bodies.push(resp.text().catch(() => ""));
      if (!plannedStatus(resp.status())) halt("unplanned-status");
    });
    try {
      let seen = 0; // Edge requests admitted so far, the index into the planned pairs
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = request.url();
        const verdict = admit(request.method(), url, seen, DRY, rec);
        if (!verdict.allow) {
          recordVerdict(verdict, url, violations);
          return route.abort("blockedbyclient");
        }
        if (isLoopback(safeHost(url))) return route.continue();
        seen += 1;
        if (DRY) {
          simulated += 1;
          const s = syntheticResponse(url, e.org, rec);
          return route.fulfill({ status: s.status, headers: s.headers, body: s.body });
        }
        if (issued >= hostCap(url, rec)) { violations.push({ via: "cap", host: safeHost(url) }); halt("cap"); return route.abort("blockedbyclient"); }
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
      for (const phase of PHASES[rec]) {
        steps.push({ step: `phase:${phase.name}`, at_ms: Date.now() - started });
        await page.goto(`${origin}/?airlock126=${rec}`, { waitUntil: "load" });
        await page.waitForFunction(() => Object.hasOwn(window.alloy?.q ?? [], "push"), null, { timeout: 15000 }).catch(() => { throw new Error("alloy bundle did not start"); });
        await phase.fn(page, step, e, ctl);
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
      const capture = { recording_id: sc.id, state: "071-126", scenario: sc.id, variant: null, rerecord: null,
        note: DRY ? "dry run: synthetic local responses, not evidence" : `slice 071-126 live run; ${sc.row} (stock Alloy, consent in, third-party cookies off)`,
        user_agent: ua, alloy_loads: alloy.loads, dropped, steps, subscribers: ctl.subscribers };
      // The raw capture is kept (git-ignored) so one failed redaction never loses the single granted run.
      writeFileSync(join(outDir, "raw", `${sc.id}.json`), JSON.stringify({ manifest, capture, requests }, null, 2));
      const sequence = wire.every((r) => Number.isFinite(r.ended_ms)) ? sequenceFindings(wire, rec) : ["wire-timing-unavailable"];
      const stopped = stop.reason !== null;
      if (!stopped && !sequence.length) { // a stopped or mismatched run stages nothing
        const red = redactor.object({ manifest, capture, requests });
        const done = finishFixture({ manifest: red.manifest, capture: red.capture, requests: red.requests,
          withheld: { analyticsReportSuite: "unset-withheld-analytics", targetPropertyToken: "unset-withheld-property", targetEnvironmentId: "unset-withheld-environment" } });
        const leaks = leakFindings(done.text, secrets);
        if (leaks.length) throw new Error(`redaction check failed: ${leaks.join(",")}`);
        writeFileSync(join(outDir, "staged", `${sc.id}.json`), done.text);
      }
      const joined = (await Promise.all(bodies)).join("\n");
      const evidence = rec === "rec3" ? joined.includes("activation:pull") : joined.includes("personalization/ruleset-item");
      const timedOut = steps.filter((s) => s.error?.name === "StepTimeout").map((s) => s.step);
      const mismatched = stepMismatches(steps);
      const noEvidence = stopped || mismatched.length > 0 || sequence.length > 0 || !evidence;
      outcome = { ok: !noEvidence, no_evidence: noEvidence, evidence_seen: evidence,
        stop_reason: stop.reason, sequence_findings: sequence, step_timeouts: timedOut, step_mismatches: mismatched,
        requests: requests.length, edge_requests: wire.length, edge_statuses: statuses, subscribers: ctl.subscribers,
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
    console.error(`071-126 runner error (details withheld): ${String(err?.code ?? err?.name ?? "error")}`);
    process.exit(1);
  });
}
