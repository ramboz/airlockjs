// Spec 070-03: offline preflight runner for the adopter demo (preflight-run-card.md sections 4-8, 12).
//
// This module is SDK-free at load time: it imports no SDK, no browser and no network client, and it
// never reads a pinned file unless a caller hands it an explicit path. Everything that matters is
// injectable so the stub tests in test/adobe-demo-preflight.test.js need neither Chromium nor the
// pinned inputs. A browser can only be reached through `launchBrowser`, which needs a capability token
// that `verifyContainment` mints from an independently reported process-tree control AND a distinct
// execution admission. The default invocation supplies neither, so it is always blocked.
//
// It makes no measurement, records no timing, and takes no acceptance credit.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const VENDOR_HOST = "edge.adobedc.net";
export const PINS = Object.freeze({
  index: "e26eeb5ff4b54355e7170c4d7556bfc5d6198a2bbbf32525b62301367c2a032f",
  acdl: "c8d3a94761576569086cdc65e2bd9bbcfa6ccbf73fe1adf0709f815c684b778c",
  alloy: "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8",
});
// The only request header the product's POSTs need an explicit allowance for (content-type text/plain).
export const ALLOWED_REQUEST_HEADERS = Object.freeze(["content-type"]);
export const VIEW_SCOPE = "__view__";
const CONSENT_COOKIE = "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_consent";
const ARM_LOADS = 5;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** Section 12.4c: one fixed header set on every matched vendor response; only the approved origin is allowed. */
export const commonHeaders = (approvedOrigin) => ({
  "access-control-allow-origin": approvedOrigin,
  "access-control-allow-credentials": "true",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": ALLOWED_REQUEST_HEADERS.join(", "),
  vary: "origin",
});

const jsonAnswer = (approvedOrigin, body) => ({
  status: 200,
  headers: { ...commonHeaders(approvedOrigin), "content-type": "application/json" },
  body: JSON.stringify(body),
});
const noContent = (approvedOrigin) => ({ status: 204, headers: commonHeaders(approvedOrigin), body: "" });

const DEFAULT_OFFER = (scope) => ({
  id: "airlock-070-synthetic-offer",
  scope,
  scopeDetails: { decisionProvider: "TGT", activity: { id: "airlock-070-activity" }, characteristics: { eventToken: "airlock-070-token" } },
  items: [{ id: "airlock-070-item", schema: "https://ns.adobe.com/personalization/dom-action", data: { type: "setHtml", selector: "#offer", content: "<b>airlock-070-offer</b>" } }],
});

const ENDPOINT = /^\/ee\/(?:[^/]+\/)?v1\/(interact|collect|privacy\/set-consent)$/;

const personalizationQueries = (body) => {
  const found = [];
  if (body && body.query && body.query.personalization !== undefined) found.push(body.query.personalization);
  for (const ev of Array.isArray(body && body.events) ? body.events : []) {
    if (ev && ev.query && ev.query.personalization !== undefined) found.push(ev.query.personalization);
  }
  return found;
};

/** True when the scope list is exactly [owned] or [owned, __view__] in either order, each once. */
const admissibleScopes = (scopes, owned) => {
  if (!Array.isArray(scopes) || !scopes.every((s) => typeof s === "string")) return false;
  const owns = scopes.filter((s) => s === owned).length;
  const views = scopes.filter((s) => s === VIEW_SCOPE).length;
  return owns === 1 && views <= 1 && scopes.length === owns + views;
};

/**
 * The finite, ordered synthetic response matrix. First match wins; anything unmatched is `{ok:false}`
 * and the caller aborts. No row is a default or fallback.
 */
export const createMatrix = ({ approvedOrigin, ownedScope, requestId = "airlock-070-request", offer } = {}) => {
  let offerQueries = 0;
  let viewScopePresent = false;
  const fail = (reason) => ({ ok: false, reason });
  const classify = (req) => {
    let url;
    try {
      url = new URL(req.url);
    } catch {
      return fail("unparseable url");
    }
    if (url.protocol !== "https:" || url.host !== VENDOR_HOST) return fail("not the logical vendor host");
    const origin = req.headers && req.headers.origin;
    if (origin !== approvedOrigin) return fail("foreign or missing origin");
    const m = ENDPOINT.exec(url.pathname);
    if (!m) return fail("unlisted path");
    const kind = m[1];
    const method = String(req.method).toUpperCase();

    if (method === "OPTIONS") {
      if (req.headers["access-control-request-method"] !== "POST") return fail("preflight method not POST");
      const asked = String(req.headers["access-control-request-headers"] || "")
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean);
      if (!asked.every((h) => ALLOWED_REQUEST_HEADERS.includes(h))) return fail("preflight headers not allowed");
      return { ok: true, row: 5, response: noContent(approvedOrigin) };
    }
    if (method !== "POST") return fail("method not in matrix");

    if (kind === "collect") return { ok: true, row: 4, response: noContent(approvedOrigin) };
    let body;
    try {
      body = JSON.parse(req.postData || "");
    } catch {
      return fail("unparseable body");
    }
    if (!body || typeof body !== "object") return fail("unparseable body");
    if (kind === "privacy/set-consent") {
      return {
        ok: true,
        row: 1,
        response: jsonAnswer(approvedOrigin, { requestId, handle: [{ type: "state:store", payload: [{ key: CONSENT_COOKIE, value: "general=in", maxAge: 15552000 }] }], errors: [], warnings: [] }),
      };
    }
    const queries = personalizationQueries(body);
    if (queries.length === 0) return { ok: true, row: 3, response: jsonAnswer(approvedOrigin, { requestId, handle: [], errors: [], warnings: [] }) };
    if (queries.length !== 1 || offerQueries >= 1) return fail("more than one offer query");
    const scopes = queries[0] && queries[0].decisionScopes;
    if (!admissibleScopes(scopes, ownedScope)) return fail("offer scopes not the owned frozen scope");
    offerQueries += 1;
    viewScopePresent = scopes.includes(VIEW_SCOPE);
    return {
      ok: true,
      row: 2,
      response: jsonAnswer(approvedOrigin, { requestId, handle: [{ type: "personalization:decisions", eventIndex: 0, payload: [offer || DEFAULT_OFFER(ownedScope)] }], errors: [], warnings: [] }),
    };
  };
  return { classify, observation: () => ({ offerQueries, viewScopePresent }) };
};

/** A missing or malformed harness response is harness-invalid, never a product negative. */
export const validateAnswer = (answer, approvedOrigin) => {
  const bad = (reason) => ({ ok: false, reason });
  if (!answer || typeof answer !== "object" || !answer.headers) return bad("no answer");
  if (answer.status !== 200 && answer.status !== 204) return bad("status not in matrix");
  const expected = answer.status === 200 ? { ...commonHeaders(approvedOrigin), "content-type": "application/json" } : commonHeaders(approvedOrigin);
  const keys = Object.keys(answer.headers);
  if (keys.length !== Object.keys(expected).length || !keys.every((k) => answer.headers[k] === expected[k])) return bad("header set differs from the frozen policy");
  if (answer.status === 200) {
    try {
      JSON.parse(answer.body);
    } catch {
      return bad("200 body is not JSON");
    }
  } else if (answer.body !== "") return bad("204 carries a body");
  return { ok: true };
};

const eventTypesOf = (postData) => {
  try {
    const body = JSON.parse(postData || "");
    return (Array.isArray(body.events) ? body.events : []).map((e) => e && e.xdm && e.xdm.eventType).filter(Boolean);
  } catch {
    return [];
  }
};
const bundledDecisioningOf = (postData) => {
  try {
    const body = JSON.parse(postData || "");
    return (body.events || []).some((e) => e && e.xdm && e.xdm.eventType === "web.webpagedetails.pageViews" && e.xdm._experience && e.xdm._experience.decisioning);
  } catch {
    return false;
  }
};

/**
 * Strict router: every request is recorded before it is answered; anything off the page origin or the
 * logical vendor host, any unserved page path and any unclassified vendor request is aborted with no
 * default and no recorded-capture fallback.
 */
export const createStrictRouter = ({ approvedOrigin, matrix, serve }) => {
  const records = [];
  const state = { invalid: undefined };
  const mark = (kind, reason) => {
    if (!state.invalid) state.invalid = { kind, reason };
  };
  const route = (req) => {
    let url;
    try {
      url = new URL(req.url);
    } catch {
      url = null;
    }
    const rec = {
      order: records.length + 1,
      method: req.method,
      host: url ? url.host : "unparseable",
      path: url ? url.pathname : "",
      bodySha256: sha256(req.postData || ""),
      eventTypes: eventTypesOf(req.postData),
      bundledDecisioning: bundledDecisioningOf(req.postData),
    };
    records.push(rec);
    const abort = (reason, kind = "egress") => {
      rec.disposition = "abort";
      mark(kind, reason);
      return { action: "abort", reason };
    };
    if (!url) return abort("unparseable url");
    if (url.origin === approvedOrigin && (url.protocol === "http:" || url.protocol === "https:")) {
      const hit = Object.prototype.hasOwnProperty.call(serve, url.pathname) ? serve[url.pathname] : null;
      if (!hit || req.method !== "GET") return abort("unserved page path");
      rec.disposition = "fulfill";
      return { action: "fulfill", response: hit };
    }
    if (url.protocol === "https:" && url.host === VENDOR_HOST) {
      const c = matrix.classify(req);
      if (!c.ok) return abort(c.reason);
      const v = validateAnswer(c.response, approvedOrigin);
      if (!v.ok) return abort(v.reason, "harness");
      rec.row = c.row;
      rec.disposition = "fulfill";
      return { action: "fulfill", response: c.response };
    }
    return abort("off-allowlist host or scheme");
  };
  return {
    route,
    records,
    get invalid() {
      return state.invalid;
    },
  };
};

/** Display placement from recorded event types: separate display request, display bundled in the page view, or none. */
export const classifyDisplay = (records) => {
  if (records.some((r) => (r.eventTypes || []).includes("decisioning.propositionDisplay"))) return "separate";
  if (records.some((r) => r.bundledDecisioning)) return "bundled";
  return "none";
};

/** Explicit paths only; every hash must match the frozen pin. No acquisition of any kind. */
export const loadPins = ({ paths = {}, readFile = readFileSync, expected = PINS } = {}) => {
  const bytes = {};
  for (const role of Object.keys(expected)) {
    if (!paths[role]) return { ok: false, failed: role, detail: "path unset" };
    let b;
    try {
      b = readFile(paths[role]);
    } catch {
      return { ok: false, failed: role, detail: "unreadable" };
    }
    if (sha256(b) !== expected[role]) return { ok: false, failed: role, detail: "hash mismatch" };
    bytes[role] = b;
  }
  return { ok: true, bytes };
};

const PRE_CHROME = ["egress", "git", "pins", "fixture", "bundle", "env", "labels", "hosts"];
/** Run card 12.5 checks in order; stop at the first failure and never call the later probes. */
export const runPreChromeChecks = (probes = {}) => {
  for (const name of PRE_CHROME) {
    if (typeof probes[name] !== "function") return { ok: false, failed: name, detail: "probe missing" };
    let r;
    try {
      r = probes[name]();
    } catch {
      r = { ok: false, detail: "probe threw" };
    }
    if (!r || !r.ok) return { ok: false, failed: name, detail: (r && r.detail) || "failed" };
  }
  return { ok: true };
};

const FORBIDDEN_TOP = ["AIRLOCK_BOOT", "placements", "handle", "preboot"];
/** Only the approved product entry `martechConfig.airlock = {bundleUrl, workerUrl}` is allowed in the library arm. */
export const guardArmConfig = (arm, config = {}) => {
  const bad = (reason) => ({ ok: false, reason });
  for (const k of FORBIDDEN_TOP) if (k in config) return bad(`forbidden key ${k}`);
  if (arm === "stock") return "airlock" in config ? bad("stock arm carries airlock") : { ok: true };
  const a = config.airlock;
  if (!a || typeof a !== "object") return bad("library arm lacks the product entry");
  const keys = Object.keys(a).sort().join(",");
  if (keys !== "bundleUrl,workerUrl" || typeof a.bundleUrl !== "string" || typeof a.workerUrl !== "string") return bad("airlock keys differ from the approved entry");
  return { ok: true };
};

/** Strict 5 stock then 5 library loads; one call per load, no retry, stop at the first invalid sample. */
export const runSeries = async ({ runLoad }) => {
  const samples = [];
  const out = (extra) => ({ completed: false, samples, productFailures: samples.filter((s) => s.productFailure).length, ...extra });
  const placements = {};
  for (const arm of ["stock", "library"]) {
    for (let i = 0; i < ARM_LOADS; i += 1) {
      const s = await runLoad(arm, i);
      samples.push({ arm, index: i, ...s });
      if (!s || !s.valid) return out({ stopReason: `invalid sample at ${arm}${i}: ${(s && s.reason) || "unspecified"}` });
    }
    const set = new Set(samples.filter((s) => s.arm === arm).map((s) => s.placement));
    if (set.size !== 1) return out({ stopReason: `in-arm placement disagreement in ${arm}` });
    placements[arm] = [...set][0];
  }
  let packaging;
  if (placements.stock === placements.library) packaging = "equal";
  else if (placements.stock === "separate" && placements.library === "bundled") packaging = "separate-vs-bundled";
  else return out({ stopReason: `hold: uncovered cross-arm placement ${placements.stock}-vs-${placements.library}` });
  return { completed: true, samples, productFailures: samples.filter((s) => s.productFailure).length, packaging };
};

const DROP_KEY = /^(duration|durationms|lcp|cls|inp|startTime|timing|timestamp|ts|ms)$|token|secret|password|credential|authorization|cookie/i;
const PRIVATE_PATH = /(?:\/Users|\/home)\/[^\s"']*/g;
/** Strip timing and secret-like keys and redact private absolute paths; safe to run on a failed record. */
export const sanitizeEvidence = (value) => {
  if (Array.isArray(value)) return value.map(sanitizeEvidence);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (!DROP_KEY.test(k)) out[k] = sanitizeEvidence(v);
    return out;
  }
  return typeof value === "string" ? value.replace(PRIVATE_PATH, "[path]") : value;
};

export const buildEvidence = ({ revision, stopReason, samples = [], pins = {}, toolchain = {}, packaging, observation } = {}) =>
  sanitizeEvidence({
    revision,
    pins,
    toolchain,
    stopReason: stopReason || null,
    packaging: packaging || null,
    observation: observation || null,
    samples,
    geometry: "not modelled",
  });

const tokens = new WeakSet();
/**
 * Mint a one-use-style capability only from an independently reported control covering the process tree
 * and an admission that names that control, this runner revision, the locked toolchain, 5+5 loads, 0 retries.
 */
export const verifyContainment = ({ probe, admission, runnerRevision } = {}) => {
  const no = (reason) => ({ ok: false, reason });
  if (!probe || !admission) return no("containment control not verified or not admitted");
  const p = probe;
  const strong =
    p.name && p.version && p.provisioner && p.scope === "process-tree" && p.defaultDenyExternal === true && p.ipv4Denied === true && p.ipv6Denied === true && p.udpDenied === true && p.blankPageExit === 0 && p.active === true;
  if (!strong) return no("containment probe incomplete");
  if (admission.control !== p.name) return no("admission names a different control");
  if (!runnerRevision || admission.runnerRevision !== runnerRevision) return no("admission names a different runner revision");
  if (admission.toolchain !== "locked" || admission.loads !== "5+5" || admission.retries !== 0) return no("admission scope differs");
  const token = Object.freeze({ kind: "containment" });
  tokens.add(token);
  return { ok: true, token };
};

/**
 * The only path to a browser. It needs a token (a scope check on plain receipts, NOT a security
 * boundary) and a trusted launcher supplied by the caller, already confined by its own control. This
 * module never imports a browser library and has no default launcher.
 */
export const launchBrowser = async (token, { launcher } = {}) => {
  if (!token || typeof token !== "object" || !tokens.has(token)) throw new Error("containment token required: no browser without a verified control and admission");
  if (!launcher || typeof launcher.launch !== "function") throw new Error("a trusted, already-confined launcher must be supplied; there is no default launcher");
  return launcher.launch({ headless: true });
};

export const DEFAULT_ORIGIN = "http://127.0.0.1:4173";
export const OWNED_SCOPE = "airlock.readiness.2e2319c8";
export const ORG_ID = "908936ED5D35CC220A495CD4@AdobeOrg";
export const DATASTREAM_ID = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";
export const EXPECTED_OFFER_TEXT = "airlock-070-offer";
export const LIBRARY_ENTRY = Object.freeze({ bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" });

const PAGE_BODY = '<main><h1>Airlock demo preflight page</h1><p>Equivalent content in every arm.</p><div id="offer">default content</div><button id="act" style="padding:12px">Interact</button></main>';
const asset = (body, type) => ({ status: 200, headers: { "content-type": type }, body: String(body) });

/**
 * Deterministic authoring-side arm assembly from verified pin bytes plus the locked build outputs. The
 * stock arm serves the pinned index/ACDL/Alloy under /martech/. The library arm serves the built library
 * as /martech/index.js, the pinned ACDL, and the exact `{bundleUrl, workerUrl}` product entry: the pinned
 * Alloy as the bundle and the built worker as the chamber. No handle, no preboot, no placements.
 */
export const assembleArm = ({ arm, pinBytes, build }) => {
  const no = (reason) => ({ ok: false, reason });
  if (arm !== "stock" && arm !== "library") return no("unknown arm");
  for (const k of ["index", "acdl", "alloy"]) if (!pinBytes || !pinBytes[k]) return no(`pin bytes missing: ${k}`);
  const text = (b) => Buffer.from(b).toString("utf8");
  const armConfig = arm === "library" ? { airlock: { ...LIBRARY_ENTRY } } : {};
  const guard = guardArmConfig(arm, armConfig);
  if (!guard.ok) return no(guard.reason);
  let serve;
  if (arm === "stock") {
    serve = { "/martech/index.js": asset(text(pinBytes.index), "text/javascript"), "/martech/acdl.min.js": asset(text(pinBytes.acdl), "text/javascript"), "/martech/alloy.min.js": asset(text(pinBytes.alloy), "text/javascript") };
  } else {
    if (!build || !build.library || !build.worker) return no("locked build outputs missing");
    serve = {
      "/martech/index.js": asset(build.library, "text/javascript"),
      "/martech/acdl.min.js": asset(text(pinBytes.acdl), "text/javascript"),
      [LIBRARY_ENTRY.bundleUrl]: asset(text(pinBytes.alloy), "text/javascript"),
      [LIBRARY_ENTRY.workerUrl]: asset(build.worker, "text/javascript"),
    };
  }
  const cfg = JSON.stringify(armConfig).replace(/</g, "\\u003c");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>preflight</title><script>window.__armConfig=${cfg};</script></head><body>${PAGE_BODY}<script>document.addEventListener("DOMContentLoaded",function(){document.getElementById("offer").setAttribute("data-block-status","loaded");});</script></body></html>`;
  serve["/"] = asset(html, "text/html");
  return { ok: true, serve, html, armConfig };
};

const summarize = (records) => records.map(({ order, method, host, path, disposition, row, eventTypes, bodySha256 }) => ({ order, method, host, path, disposition, row: row ?? null, eventTypes, bodySha256 }));

const journey = async ({ orgId, datastreamId, scope }) => {
  const m = await (0, eval)('import("/martech/index.js")');
  m.initMartech(
    { orgId, datastreamId, edgeDomain: "edge.adobedc.net", defaultConsent: "pending", debugEnabled: false, thirdPartyCookiesEnabled: false, idMigrationEnabled: false, targetMigrationEnabled: false, clickCollectionEnabled: false },
    { analytics: true, personalization: true, performanceOptimized: true, trackPageView: true, dataLayer: false, launchUrls: [], decisionScopes: [scope], ...(window.__armConfig || {}) },
  );
  await m.updateUserConsent({ collect: true, personalize: true, marketing: false, share: false });
  await m.martechEager();
  await m.martechLazy();
  return { offerText: (document.getElementById("offer") || { textContent: "" }).textContent };
};

/**
 * One load in a fresh context: service workers blocked, every request through the strict router. A
 * navigation or journey fault is a harness-invalid sample, not a product negative. A product failure
 * (the expected offer text is absent) stays valid and stays in the denominator.
 */
export const runArm = async ({ browser, arm, router, pageUrl, matrix, params, expectedOffer = EXPECTED_OFFER_TEXT }) => {
  const p = params || { orgId: ORG_ID, datastreamId: DATASTREAM_ID, scope: OWNED_SCOPE };
  const base = () => ({ arm, requests: summarize(router.records), observation: matrix ? matrix.observation() : null });
  let context;
  try {
    context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
    await context.route("**/*", async (route) => {
      const req = route.request();
      const d = router.route({ method: req.method(), url: req.url(), headers: req.headers(), postData: req.postData() });
      if (d.action === "fulfill") await route.fulfill(d.response);
      else await route.abort();
    });
    const page = await context.newPage();
    await page.goto(pageUrl, { waitUntil: "load" });
    const result = await page.evaluate(journey, p);
    await page.click("#act");
    const invalid = router.invalid;
    const text = result && typeof result.offerText === "string" ? result.offerText : "";
    const offer = text.includes(expectedOffer) ? "expected" : text === "default content" ? "default" : "other";
    return {
      ...base(),
      valid: !invalid,
      reason: invalid ? `${invalid.kind}: ${invalid.reason}` : undefined,
      placement: classifyDisplay(router.records),
      offer,
      productFailure: !invalid && offer !== "expected",
    };
  } catch (e) {
    const invalid = router.invalid;
    return { ...base(), valid: false, reason: invalid ? `${invalid.kind}: ${invalid.reason}` : `harness: ${String((e && e.message) || e).split("\n")[0].slice(0, 160)}`, placement: "none", offer: "unobserved", productFailure: false };
  } finally {
    if (context) await context.close().catch(() => {});
  }
};

const hashOf = (s) => sha256(String(s));

/**
 * Orchestration. Blocked before any launch unless: a probe and distinct admission pass the scope checks,
 * the eight pre-Chrome checks pass, every pin hash matches, the locked build outputs match their locks, both
 * arms assemble, and a trusted already-confined launcher is supplied.
 */
export const main = async ({ probe, admission, runnerRevision, probes, paths, launcher, deps = {} } = {}) => {
  const { build, buildLock, toolchain = {}, readFile, approvedOrigin = DEFAULT_ORIGIN, expectedPins = PINS } = deps;
  const blocked = (reason, extra = {}) => ({ status: "blocked", exitCode: 2, evidence: buildEvidence({ revision: runnerRevision, toolchain, stopReason: reason, ...extra }) });
  const v = verifyContainment({ probe, admission, runnerRevision });
  if (!v.ok) return blocked(`containment: ${v.reason}`);
  const pre = runPreChromeChecks(probes);
  if (!pre.ok) return blocked(`pre-chrome check ${pre.failed}: ${pre.detail}`);
  const pins = loadPins({ paths, expected: expectedPins, ...(readFile ? { readFile } : {}) });
  if (!pins.ok) return blocked(`pins ${pins.failed}: ${pins.detail}`);
  if (!build || !buildLock) return blocked("locked build outputs or locks missing");
  for (const k of ["library", "worker"]) {
    if (typeof build[k] !== "string" || !build[k] || hashOf(build[k]) !== buildLock[k]) return blocked(`build output ${k} missing or differs from its lock`);
  }
  const assembled = {};
  for (const arm of ["stock", "library"]) {
    assembled[arm] = assembleArm({ arm, pinBytes: pins.bytes, build });
    if (!assembled[arm].ok) return blocked(`arm assembly ${arm}: ${assembled[arm].reason}`);
  }
  if (!launcher) return blocked("no trusted launcher supplied");
  let browser;
  try {
    browser = await launchBrowser(v.token, { launcher });
  } catch {
    return blocked("trusted launcher failed to start");
  }
  const pinHashes = { ...expectedPins };
  const runLoad = (arm) => {
    const matrix = createMatrix({ approvedOrigin, ownedScope: OWNED_SCOPE });
    const router = createStrictRouter({ approvedOrigin, matrix, serve: assembled[arm].serve });
    return runArm({ browser, arm, router, matrix, pageUrl: `${approvedOrigin}/` });
  };
  try {
    const series = await runSeries({ runLoad });
    return {
      status: series.completed ? "completed" : "stopped",
      exitCode: series.completed ? 0 : 1,
      evidence: buildEvidence({ revision: runnerRevision, toolchain, stopReason: series.stopReason, samples: series.samples, pins: pinHashes, packaging: series.packaging }),
    };
  } catch (e) {
    return { status: "stopped", exitCode: 1, evidence: buildEvidence({ revision: runnerRevision, toolchain, stopReason: `harness fault: ${String((e && e.message) || e).split("\n")[0].slice(0, 160)}`, pins: pinHashes }) };
  } finally {
    await browser.close().catch(() => {});
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await main({});
  process.stdout.write(`${JSON.stringify(r.evidence, null, 2)}\n`);
  process.exitCode = r.exitCode;
}
