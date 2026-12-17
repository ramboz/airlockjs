// Fail-closed safety layer for the hosted stock-vs-Airlock pair (spec 064-16 live check).
// Pure decisions plus a persisted budget ledger; no browser, no network. The runner calls these before any request
// leaves the browser, and the offline tests drive them directly.
import { createHash } from "node:crypto";
import { chmodSync, closeSync, constants, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, writeSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, resolve, sep } from "node:path";
import { compareBodies } from "./compare.mjs";
import { shapeAlloyBoot } from "../../../connectors/alloy/consent.js";

export const VENDOR_HOSTS = Object.freeze(["adobedc.demdex.net", "edge.adobedc.net"]);
export const STOCK_ALLOY_SHA256 = "7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8";
export const ARMS = Object.freeze(["stock", "airlock"]);

// The frozen request-KIND guard. One stock run (at most one page-driven set-consent plus one interact) and one Airlock
// run (at most one governed privacy set-consent plus one interact); no other POST, no retry, no repeat capture.
// Owner-approved matched consent: both arms perform the same one consent then one interact. The Airlock boot yields an absent
// `defaultConsent` (Alloy's default "in") and one real governed set-consent before the interact; that is observed
// passively through the product's own state and the browser's network, never bypassed, pre-seeded or fulfilled.
// Attribution: the broader recovery was relayed by the coordinator from the owner's standing approval; the exact
// budgets below are an agent interpretation, not a fresh owner human_response.
export const GUARD_DEFINITION = Object.freeze({
  version: 7,
  vendor_hosts: VENDOR_HOSTS,
  vendor_methods: Object.freeze(["POST"]),
  endpoints: Object.freeze(["interact", "set-consent"]),
  budgets: Object.freeze({ stock: Object.freeze({ interact: 2, "set-consent": 1 }), airlock: Object.freeze({ interact: 2, "set-consent": 1 }) }),
  // v5: the journey is one consent, one owned-scope personalization query and exactly one native propositionDisplay.
  journey: "consent+query+display/1",
  journey_scope: "airlock.readiness.2e2319c8",
  journey_slot: "#airlock-readiness-slot",
  // v6 (matched native journey): both arms query the page-wide scope and the SDK renders what it is returned.
  // v7: other activities' propositions are accepted and kept in the record; the OWNED one is bound by its real identity
  // (activity, experience, item) and must be exactly one dom-action setHtml on the slot with an allowlisted offer hash.
  journey_native: Object.freeze({ scope: "__view__", schema: "https://ns.adobe.com/personalization/dom-action", action: "setHtml", activity: "3963431", experience: "0", item: "3963431-2", offer_sha256: "c65f915d72563354d19b043e5a2a9a94046733b25e7f3d9ecf03d04df38f3a6d" }),
  journey_offer_hashes: Object.freeze(["c65f915d72563354d19b043e5a2a9a94046733b25e7f3d9ecf03d04df38f3a6d", "3be4b843a29cf50fe2efb99b1ae6d44230c8ccaec783248bbd9cebd788cb52cf"]),
  retries: 0,
  repeat_captures: 0,
  // v4: the gating baseline is the pinned consented stock capture; the identity-cookie echo is validated then incomparable.
  comparison_policy: "consented-stock-baseline/1+identity-echo-incomparable/1+state-entries-by-governed-key/1",
  display_marker: "propositionEventType={display:1}/1; passive marker + per-arm notifier source + harnessExplicit=0; not proof against explicit product/page notification",
  consented_baseline_sha256: "f568f1c81cac3c3154e1937a92041df983cb02dcbf96e36ad4bd9f9c4d04dcd2",
  attribution: "agent interpretation of the existing one-stock-run/one-Airlock-run grant relayed by the coordinator; not a fresh owner human_response",
});

const canonical = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
export const GUARD_SHA256 = createHash("sha256").update(canonical(GUARD_DEFINITION)).digest("hex");

export function armBudget(arm) {
  if (!ARMS.includes(arm)) throw new Error(`unknown arm ${arm}`);
  return { ...GUARD_DEFINITION.budgets[arm] };
}

const ENDPOINT = /^\/ee\/(?:[^/]+\/)?v1\/(interact|privacy\/set-consent)$/;

// Decide what to do with one browser request. `spent` is the persisted ledger view for the arm.
export function classifyRequest({ url, method, pageOrigin, datastreamId, budget, spent }) {
  const deny = (reason) => ({ action: "abort", reason });
  let u;
  try { u = new URL(url); } catch { return deny("unparseable-url"); }
  if (u.origin === pageOrigin) {
    // The hosted document and its own resources pass through untouched: nothing is substituted or served for the page.
    return method === "GET" || method === "HEAD" ? { action: "continue", kind: "page" } : deny("page-origin-non-get");
  }
  if (VENDOR_HOSTS.includes(u.hostname)) {
    if (u.protocol !== "https:") return deny("vendor-not-https");
    const m = ENDPOINT.exec(u.pathname);
    if (!m) return deny("vendor-unexpected-endpoint");
    if (method !== "POST") return deny("vendor-not-post");
    if (u.searchParams.get("configId") !== datastreamId) return deny("wrong-target-datastream");
    const kind = m[1] === "interact" ? "interact" : "set-consent";
    if ((spent?.[kind] ?? 0) >= (budget?.[kind] ?? 0)) return deny(`budget-exhausted:${kind}`);
    return { action: "continue", kind, spend: true };
  }
  return deny("host-outside-allowlist");
}

// ---- persisted ledger: the spend is written (and synced) BEFORE the request is allowed to continue ----
function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.tmp`;
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o600);
  writeSync(fd, text); fsyncSync(fd); closeSync(fd);
  renameSync(tmp, path);
}

// The ledger is created once with the run; a missing ledger is a refusal, never a fresh budget.
export function initLedger(path, { guardSha = GUARD_SHA256, runSha = null } = {}) {
  if (existsSync(path)) throw new Error("ledger refuses: already initialised");
  writeAtomic(path, JSON.stringify({ guard_sha256: guardSha, run_location_sha256: runSha, arms: {}, aborts: [] }, null, 2));
}

export function readLedger(path) {
  if (!existsSync(path)) throw new Error("ledger refuses: missing (a run location is never reset)");
  return JSON.parse(readFileSync(path, "utf8"));
}

export function startArm(path, arm) {
  const l = readLedger(path);
  if (l.arms[arm]) throw new Error(`ledger refuses: ${arm} already ${l.arms[arm].state}`);
  l.arms[arm] = { state: "STARTED", spent: { interact: 0, "set-consent": 0 }, at: new Date().toISOString() };
  writeAtomic(path, JSON.stringify(l, null, 2));
}

export function spendRequest(path, arm, kind, budget) {
  const l = readLedger(path);
  const a = l.arms[arm];
  if (!a || a.state !== "STARTED") throw new Error(`ledger refuses: ${arm} not started`);
  if ((a.spent[kind] ?? 0) >= (budget[kind] ?? 0)) throw new Error(`ledger refuses: ${arm} ${kind} budget exhausted`);
  a.spent[kind] += 1;
  writeAtomic(path, JSON.stringify(l, null, 2));
}

export function recordAbort(path, arm, reason) {
  const l = readLedger(path);
  l.aborts.push({ arm, reason, at: new Date().toISOString() });
  writeAtomic(path, JSON.stringify(l, null, 2));
}

export function finishArm(path, arm, outcome) {
  const l = readLedger(path);
  if (!l.arms[arm]) throw new Error(`ledger refuses: ${arm} not started`);
  l.arms[arm] = { ...l.arms[arm], state: "FINISHED", outcome, finished_at: new Date().toISOString() };
  writeAtomic(path, JSON.stringify(l, null, 2));
}

export function spentFor(path, arm) {
  return readLedger(path).arms[arm]?.spent ?? { interact: 0, "set-consent": 0 };
}

// ---- preconditions ----
const sha256 = (t) => createHash("sha256").update(t).digest("hex");

// The two arms must carry the same page input; governance must stay on and the page must be the hosted one.
export function assertEquivalentArms(stock, airlock) {
  const problems = [];
  for (const k of ["url", "viewport", "locale", "timezone", "headed", "referrer"]) {
    if (JSON.stringify(stock.input?.[k]) !== JSON.stringify(airlock.input?.[k])) problems.push(`input.${k} differs`);
  }
  if (stock.input?.headed !== true) problems.push("stock arm is not headed");
  if (airlock.input?.headed !== true) problems.push("airlock arm is not headed");
  if (airlock.input?.pageReplaced || stock.input?.pageReplaced) problems.push("page document is substituted");
  return problems;
}

const CONFIG_REQUIRED = ["datastreamId", "orgId", "context", "clickCollectionEnabled"];
const CONFIG_OPTIONAL = ["edgeDomain", "edgeBasePath", "thirdPartyCookiesEnabled", "idMigrationEnabled"];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fail = (code, detail) => `${code}: ${detail}`;
export const GRANTED_VECTOR = Object.freeze({ analytics_storage: "granted", personalization: "granted" });
// The settled Airlock controls the hosted pair must find in force; a state that differs is refused before any vendor spend.
export const EXPECTED_CONTROLS = Object.freeze({
  egressPurposes: Object.freeze(["analytics_storage", "personalization"]),
  denylist: Object.freeze(["password", "passwd", "pwd", "cvv", "cvv2", "cvc", "ssn", "social_security_number", "card_number", "cardnumber", "credit_card", "creditcard", "cc_number"]),
  pinnedHosts: Object.freeze(["adobedc.demdex.net", "edge.adobedc.net"]),
  disposition: "hold",
  endpointCeiling: Object.freeze([
    "https://adobedc.demdex.net/ee/v1/interact", "https://adobedc.demdex.net/ee/v1/identity/acquire", "https://adobedc.demdex.net/ee/v1/privacy/set-consent",
    "https://edge.adobedc.net/ee/v1/interact", "https://edge.adobedc.net/ee/v1/collect", "https://edge.adobedc.net/ee/v1/privacy/set-consent",
    "https://adobedc.demdex.net/ee/{hint}/v1/interact",
    "https://edge.adobedc.net/ee/{hint}/v1/interact", "https://edge.adobedc.net/ee/{hint}/v1/collect", "https://edge.adobedc.net/ee/{hint}/v1/identity/acquire", "https://edge.adobedc.net/ee/{hint}/v1/privacy/set-consent",
    "https://cm.everesttech.net/cm/dd",
    "https://dpm.demdex.net/ibs:dpid=411&dpuuid={id}",
  ]),
});

// Passive effective-configuration check from the product's own resolved snapshot (`getState().controls`/`.sdkConfig`),
// read after the real governed boot. `baseline` is the stock arm's effective `getLibraryInfo().configs` (frozen S1 shape).
// The granted vector must resolve to an ABSENT defaultConsent (Alloy then defaults to "in", like stock); every other
// effective key must equal the stock one. Nothing is invented, injected or pre-seeded.
export function assertEffectiveConfig({ baseline, state, expected, native = false }) {
  const p = [];
  if (!baseline) return [fail("config-divergence", "no stock effective configs to compare")];
  if (baseline.defaultConsent !== "in") p.push(fail("config-divergence", "stock defaultConsent is not in"));
  const c = state?.controls;
  if (!c || typeof c !== "object") return [...p, fail("controls-unwired", "no resolved controls snapshot")];
  if (c.consentHold === false || c.consentGateWired !== true) p.push(fail("consent-bypass", "consent hold is off or the consent gate is not wired"));
  if (!same(c.consentAtBoot, GRANTED_VECTOR)) p.push(fail("consent-bypass", "consent at boot is not the governed granted vector"));
  else if (shapeAlloyBoot(c.consentAtBoot).defaultConsent !== undefined) p.push(fail("config-divergence", "the granted vector would not leave defaultConsent absent"));
  if (!Array.isArray(c.endpointCeiling) || c.endpointCeiling.length === 0) p.push(fail("controls-unwired", "endpoint ceiling is not set"));
  if (!c.configIntegrity || c.configIntegrity.pinComplete !== true) p.push(fail("controls-unwired", "config integrity pin is not complete"));
  const want = { ...EXPECTED_CONTROLS, ...(expected ?? {}) };
  if (!same(c.endpointCeiling, want.endpointCeiling)) p.push(fail("controls-unwired", "endpoint ceiling differs from the approved one"));
  if (!same(c.configIntegrity?.pinnedHosts, want.pinnedHosts)) p.push(fail("controls-unwired", "pinned hosts differ from the approved ones"));
  if (c.configIntegrity?.disposition !== want.disposition) p.push(fail("controls-unwired", "config integrity disposition differs"));
  if (!same(c.egressPurposes, want.egressPurposes)) p.push(fail("controls-unwired", "egress purposes differ"));
  if (c.denylist?.overridden !== false || !same(c.denylist?.list, want.denylist)) p.push(fail("controls-unwired", "the sensitive-field denylist is overridden or differs from the default"));
  const tenant = expected?.pinnedTenant ?? baseline.datastreamId;
  if (c.configIntegrity?.pinnedTenant !== tenant) p.push(fail("controls-unwired", "the pinned tenant is not the approved datastream"));
  const cfg = state?.sdkConfig;
  if (!cfg || typeof cfg !== "object") return [...p, fail("config-divergence", "no effective sdk config")];
  if ("defaultConsent" in cfg) p.push(fail("config-divergence", "airlock sdk config carries defaultConsent; the governed grant must leave it absent"));
  for (const k of CONFIG_REQUIRED) if (!(k in cfg) || !same(cfg[k], baseline[k])) p.push(fail("config-divergence", `effective ${k} is missing or differs from stock`));
  for (const k of Object.keys(cfg)) {
    if (CONFIG_REQUIRED.includes(k)) continue;
    // The product derives the declared placement scope into the effective config; it must be exactly one approved journey scope
    // (the wire query is separately held to the mode's scope by assertJourney).
    if (k === "decisionScopes") {
      if (!(Array.isArray(cfg[k]) && cfg[k].length === 1 && cfg[k][0] === (native ? GUARD_DEFINITION.journey_native.scope : GUARD_DEFINITION.journey_scope))) p.push(fail("config-divergence", "effective decisionScopes is not exactly one approved journey scope"));
      continue;
    }
    if (!CONFIG_OPTIONAL.includes(k)) p.push(fail("config-divergence", `unexpected effective config key ${k}`));
    else if (!same(cfg[k], baseline[k])) p.push(fail("config-divergence", `effective ${k} differs from stock`));
  }
  return p;
}

// In-page collector (serialised into the page, so it must stay self-contained). It reports whether the page's own EDS
// bootstrap has COMPLETED: the bootstrap script ran, the body is revealed (`body.appear`), every section and every block
// reached status "loaded", and nothing is still "loading". It only reads the DOM; it sends nothing.
export function collectEdsEvidence(w) {
  const d = w.document;
  const scripts = [...d.scripts].map((s) => { try { return new URL(s.src, w.location.href).pathname; } catch { return ""; } }).filter(Boolean);
  const status = (sel, attr) => { const all = [...d.querySelectorAll(sel)]; return { total: all.length, loaded: all.filter((e) => e.getAttribute(attr) === "loaded").length, loading: all.filter((e) => e.getAttribute(attr) === "loading").length }; };
  return {
    scripts, hasMain: Boolean(d.querySelector("main")), hasHlx: typeof w.hlx === "object" && w.hlx !== null,
    bodyAppear: Boolean(d.body && d.body.classList.contains("appear")), readyState: d.readyState,
    sections: status("main .section", "data-section-status"), blocks: status(".block", "data-block-status"),
  };
}

// Evidence that the loaded document is a real, fully booted hosted EDS page, not a substitute or a half-booted shell.
export function assertHostedEds(e) {
  const p = [];
  if (!e || typeof e !== "object") return ["no hosted-page evidence"];
  if (!(e.scripts ?? []).some((s) => /\/scripts\/(aem|scripts|lib-franklin)\.js(\?|$)/.test(s))) p.push("no EDS bootstrap script (aem.js / scripts.js)");
  if (!e.hasMain) p.push("no <main> block container");
  if (!e.hasHlx && !e.bodyAppear) p.push("no EDS runtime marker (window.hlx / body.appear)");
  if (e.pageReplaced) p.push("page document is substituted");
  if (e.readyState !== "complete") p.push("EDS bootstrap not complete: document not loaded");
  if (!e.bodyAppear) p.push("EDS bootstrap not complete: body not revealed");
  const sec = e.sections ?? {}, blk = e.blocks ?? {};
  if (!(sec.total >= 1)) p.push("EDS bootstrap not complete: no decorated section");
  else if (sec.loaded !== sec.total) p.push("EDS bootstrap not complete: a section is not loaded");
  if (blk.loaded !== blk.total || blk.loading > 0) p.push("EDS bootstrap not complete: a block is not loaded");
  return p;
}

// The page-native stock `alloy` must stay silent on the Airlock arm; dispatching commands would spend the allowance.
export const DISPATCHING_COMMANDS = Object.freeze(["sendEvent", "setConsent", "sendMediaEvent", "applyPropositions", "sendConversationEvent", "sendPushSubscription"]);
export function assertNoNativeDispatch(calls = []) {
  return calls.filter((c) => DISPATCHING_COMMANDS.includes(c)).map((c) => `page-native stock alloy called ${c} on the airlock arm`);
}

const bodyText = (b) => (b == null ? "" : String(b));
const vendorKind = (url) => {
  try {
    const u = new URL(url);
    if (!VENDOR_HOSTS.includes(u.hostname)) return null;
    return ENDPOINT.exec(u.pathname)?.[1] === "interact" ? "interact" : ENDPOINT.exec(u.pathname) ? "set-consent" : "other";
  } catch { return null; }
};

// Airlock-boundary governance, decided from passive evidence only (no per-request gate inference):
//   every vendor request seen on the wire (page and auto-attached worker CDP targets, plus sockets) must correspond 1:1
//   to one trusted `mainDispatch` serialisation and have a main-frame initiator whose script is the digest-verified
//   Airlock bundle; a worker-originated vendor request, a socket, the stock alloy on the main thread, an uncorrelated or
//   unsent dispatch all fail. Budget is checked against the cap with set-consent first.
export function assertGovernance({ state, wire = [], sockets = [], budget, bundleSha, scriptSha = {}, alloyShas = [], mainScripts = [], frozenConsent = null, stockAlloyPath = "/tools/airlock-stock/vendor/aem-martech/alloy.min.js" }) {
  const p = [];
  const vendor = wire.filter((w) => vendorKind(w.url) !== null);
  const dispatch = (state?.mainDispatch?.requests ?? []).slice();
  const used = new Set();
  for (const w of vendor) {
    if (w.target !== "page") { p.push(fail("chamber-direct-egress", `vendor request from a ${w.target} target`)); continue; }
    const i = dispatch.findIndex((d, n) => !used.has(n) && d.url === w.url && (d.method ?? "POST") === w.method && bodyText(d.body) === bodyText(w.body));
    if (i < 0) { p.push(fail("uncorrelated-wire", `vendor ${w.method} request without a trusted serialised dispatch`)); continue; }
    used.add(i);
    if (!(w.initiatorScripts ?? []).some((u) => bundleSha && scriptSha[u] === bundleSha)) p.push(fail("uncorrelated-egress", "vendor request initiator is not the digest-verified Airlock bundle"));
  }
  for (const k of ["held", "consentHeld", "overridden", "ceilingHeld", "cookieScopeHeld", "cookieConsentHeld", "storageScopeHeld", "storageConsentHeld"]) {
    if (state?.[k] !== 0) p.push(fail("governance-counter", `${k} is not zero`));
  }
  if (state?.mainDispatch?.count !== dispatch.length) p.push(fail("governance-counter", "the dispatch count does not match the recorded requests"));
  dispatch.forEach((d, n) => { if (!used.has(n)) p.push(fail("dispatch-not-on-wire", "a trusted dispatch never reached the wire")); });
  if (sockets.length) p.push(fail("socket-opened", `${sockets.length} websocket(s) opened`));
  if (!alloyShas.includes(STOCK_ALLOY_SHA256)) p.push(fail("asset-pin", "the chamber alloy digest is not the stock pin"));
  if (mainScripts.some((u) => u.endsWith(stockAlloyPath))) p.push(fail("stock-alloy-on-main-thread", "the stock alloy loaded on the Airlock main thread"));

  const kinds = vendor.map((w) => vendorKind(w.url));
  if (kinds.includes("other")) p.push(fail("vendor-unexpected-endpoint", "a vendor request is not interact or set-consent"));
  const count = (k) => kinds.filter((x) => x === k).length;
  for (const k of ["interact", "set-consent"]) {
    if (count(k) > (budget?.[k] ?? 0)) p.push(fail("over-budget", `${k} exceeds the cap`));
    else if (count(k) < (budget?.[k] ?? 0)) p.push(fail("scenario-incomplete", `${k} below the scenario minimum`));
  }
  const firstConsent = kinds.indexOf("set-consent"), firstInteract = kinds.indexOf("interact");
  if (firstConsent >= 0 && firstInteract >= 0 && firstConsent > firstInteract) p.push(fail("scenario-incomplete", "set-consent was not ahead of the interact"));
  if (frozenConsent) {
    const sc = vendor.find((w) => vendorKind(w.url) === "set-consent");
    if (sc) {
      const d = compareBodies(frozenConsent, sc.body);
      if (d.different.length) p.push(fail("consent-divergence", "set-consent body differs from the frozen governed request"));
    }
  }
  return p;
}

// Run outcome: any rejected or unsettled SDK step, fatal/chamber error, HTTP >= 400, failed/lost request or failed
// consent drive fails the arm. Evidence is never success-shaped when something is missing.
export function assertRunOutcome({ arm, steps = [], state = null, wire = [], settled = true }) {
  const p = [];
  if (!settled) p.push(fail("unsettled", "the event did not settle before the deadline"));
  for (const s of steps) if (s.status !== "fulfilled") p.push(fail("sdk-step-failed", `${s.name} ${s.status ?? "unsettled"}`));
  if (arm === "airlock") {
    if (!state) p.push(fail("evidence-lost", "no airlock state was read"));
    else {
      if (state.fatal) p.push(fail("fatal", "the chamber reported a fatal"));
      const sum = state.summary;
      if (!sum) p.push(fail("evidence-lost", "no chamber summary"));
      else {
        if (sum.configureSettled !== "fulfilled") p.push(fail("sdk-step-failed", "the chamber configure did not fulfil"));
        if (sum.consentDriven !== "fulfilled") p.push(fail("consent-failed", "the governed consent drive did not fulfil"));
        if (sum.sendEventSettled !== "fulfilled") p.push(fail("sdk-step-failed", "the chamber sendEvent did not fulfil"));
      }
    }
  }
  for (const w of wire) {
    if (vendorKind(w.url) === null) continue;
    if (w.failed || !(w.status >= 100)) p.push(fail("wire-failed", "a vendor request failed or lost its response"));
    else if (w.status >= 400) p.push(fail("http-error", `vendor status ${w.status}`));
  }
  return p;
}

// Stock arm: one consent then one interact from the page target; the page's own configure -> getLibraryInfo ->
// setConsent -> sendEvent. The consent body must equal the frozen governed consent request.
export function assertStockRun({ wire = [], steps = [], frozenConsent = null }) {
  const p = [];
  const vendor = wire.filter((w) => vendorKind(w.url) !== null);
  const kinds = vendor.map((w) => vendorKind(w.url));
  if (kinds.filter((k) => k === "interact").length !== 2) p.push(fail("scenario-incomplete", "stock arm needs exactly two interacts (query + display)"));
  if (kinds.filter((k) => k === "set-consent").length !== 1) p.push(fail("scenario-incomplete", "stock arm needs exactly one set-consent"));
  if (kinds.some((k) => k !== "interact" && k !== "set-consent")) p.push(fail("over-budget", "stock arm sent a vendor request that is neither interact nor set-consent"));
  const firstConsent = kinds.indexOf("set-consent"), firstInteract = kinds.indexOf("interact");
  if (firstConsent >= 0 && firstInteract >= 0 && firstConsent > firstInteract) p.push(fail("scenario-incomplete", "set-consent was not ahead of the interact"));
  if (vendor.some((w) => w.target !== "page")) p.push(fail("chamber-direct-egress", "stock vendor request from a worker target"));
  if (steps.map((s) => s.name).join() !== "configure,getLibraryInfo,setConsent,query,render,display") p.push(fail("scenario-incomplete", "stock steps are not configure, getLibraryInfo, setConsent, query, render, display"));
  if (frozenConsent) {
    const sc = vendor.find((w) => vendorKind(w.url) === "set-consent");
    if (sc && compareBodies(frozenConsent, sc.body).different.length) p.push(fail("consent-divergence", "set-consent body differs from the frozen governed request"));
  }
  return p;
}

// Journey (v5): consent, then one query for the owned scope whose returned offer is a known hash and was rendered
// safely, then exactly ONE native propositionDisplay for the returned proposition. Decided from passive wire + render evidence.
const parseJson = (t) => { try { return JSON.parse(bodyText(t)); } catch { return null; } };
const isDisplay = (j) => j?.events?.some((e) => e?.xdm?.eventType === "decisioning.propositionDisplay");
// The owned proposition inside a page-wide response: identified by activity + experience (+ correlation), never by hash or
// selector alone (other activities share those). Returns { ok, code, proposition, content }; code names the exact failure.
export function selectOwned(propositions, native = GUARD_DEFINITION.journey_native, slot = GUARD_DEFINITION.journey_slot) {
  const mine = (Array.isArray(propositions) ? propositions : []).filter((x) => x?.scope === native.scope && x?.scopeDetails?.activity?.id === native.activity && x?.scopeDetails?.experience?.id === native.experience
    && typeof x?.scopeDetails?.correlationID === "string" && x.scopeDetails.correlationID.startsWith(`${native.activity}:${native.experience}:`));
  if (mine.length !== 1) return { ok: false, code: mine.length ? "own-offer-ambiguous" : "own-offer-missing", count: mine.length };
  const [proposition] = mine, it = proposition.items ?? [], d = it[0]?.data;
  const shaped = it.length === 1 && it[0]?.id === native.item && it[0]?.schema === native.schema && d?.type === native.action && d?.selector === slot && typeof d?.content === "string";
  return shaped ? { ok: true, code: null, count: 1, proposition, content: d.content } : { ok: false, code: "own-offer-shape", count: 1, proposition };
}

// Passive display provenance from the wire alone. The marker `_experience.decisioning.propositionEventType = {display: 1}` is
// consistent with each arm's automatic post-render notifier: stock = pinned SDK notificationHandler -> collect -> mergeDecisionsMeta;
// Airlock = deployed eds render -> notifyDisplayed -> displayNotificationXdm (host-built; the worker sends no display). The harness
// sent none (runner.harnessExplicit). It is NOT proof against an explicit notification from the product or the page, which can carry it too.
export function displayProvenance({ wire = [], ownId = null, scope = null }) {
  const evs = wire.filter((w) => vendorKind(w.url) === "interact").map((w) => parseJson(w.body)).filter(isDisplay)
    .flatMap((j) => j.events ?? []).filter((e) => e?.xdm?.eventType === "decisioning.propositionDisplay");
  const props = evs.flatMap((e) => e.xdm?._experience?.decisioning?.propositions ?? []);
  const markerPresent = evs.length > 0 && evs.every((e) => { const f = e.xdm?._experience?.decisioning?.propositionEventType; return f && Object.keys(f).length === 1 && f.display === 1; });
  return { displayEvents: evs.length, markerPresent, propositions: props.length, ownedRefs: ownId === null ? 0 : props.filter((x) => x?.id === ownId && x?.scope === scope).length };
}

export function assertJourney({ wire = [], scope, expectedOfferHashes = [], rendered = [], native = null }) {
  const p = [];
  const vendor = wire.filter((w) => vendorKind(w.url) !== null);
  const kinds = vendor.map((w) => vendorKind(w.url));
  const interacts = vendor.filter((w, i) => kinds[i] === "interact");
  if (kinds.filter((k) => k === "set-consent").length !== 1) p.push(fail("scenario-incomplete", "journey needs exactly one set-consent"));
  const firstConsent = kinds.indexOf("set-consent"), firstInteract = kinds.indexOf("interact");
  if (firstConsent < 0 || (firstInteract >= 0 && firstConsent > firstInteract)) p.push(fail("scenario-incomplete", "consent was not ahead of the query"));
  const parsed = interacts.map((w) => parseJson(w.body));
  const displays = interacts.filter((_, i) => isDisplay(parsed[i]));
  const queries = interacts.filter((_, i) => !isDisplay(parsed[i]));
  if (interacts.length !== 2) p.push(fail("over-budget", "journey needs exactly two interacts"));
  if (displays.length !== 1) p.push(fail("scenario-incomplete", `journey needs exactly one propositionDisplay (saw ${displays.length})`));
  if (queries.length !== 1) p.push(fail("scenario-incomplete", `journey needs exactly one query (saw ${queries.length})`));
  if (kinds.some((k) => k === "other")) p.push(fail("over-budget", "journey sent an unexpected vendor request"));
  if (interacts.some((w) => w.target !== "page")) p.push(fail("chamber-direct-egress", "journey vendor request from a worker target"));
  if (queries.length === 1) {
    const q = parseJson(queries[0].body), scopes = (q?.events ?? []).flatMap((e) => e?.query?.personalization?.decisionScopes ?? []);
    if (scopes.length !== 1 || scopes[0] !== scope) p.push(fail("scope-mismatch", "query is not for exactly the owned scope"));
    const props = (parseJson(queries[0].responseBody)?.handle ?? []).filter((h) => h?.type === "personalization:decisions").flatMap((h) => h.payload ?? []);
    let ownedProp = null;
    const mine = native ? [] : props.filter((x) => x?.scope === scope);
    if (native) {
      const o = selectOwned(props, native);
      if (!o.ok) p.push(fail("unrelated-proposition", `the page-wide response does not carry exactly the one owned dom-action for the readiness slot (${o.code})`));
      ownedProp = o.ok ? o.proposition : null;
    }
    const html = native ? (ownedProp?.items?.[0]?.data?.content) : mine[0]?.items?.[0]?.data?.content;
    const hash = typeof html === "string" ? createHash("sha256").update(html).digest("hex") : null;
    const expected = native ? [native.offer_sha256] : expectedOfferHashes;
    if (native && [queries[0], ...displays].some((w) => !(w.status >= 200 && w.status < 300))) p.push(fail("scenario-incomplete", "a journey request has no successful response"));
    if (native ? !ownedProp : mine.length !== 1) p.push(fail("offer-mismatch", "returned offer hash is not an expected offer hash"));
    else if (!hash || !expected.includes(hash)) p.push(fail("offer-mismatch", "returned offer hash is not an expected offer hash"));
    else if (!rendered.some((r) => r?.scope === scope && r.ok === true && r.hash === hash)) p.push(fail("render-missing", "no safe render evidence for the returned offer"));
    const own = native ? ownedProp : mine.length === 1 ? mine[0] : null;
    if (displays.length === 1 && own) {
      const shown = parseJson(displays[0].body).events.flatMap((e) => e?.xdm?._experience?.decisioning?.propositions ?? []);
      // Native: the SDK notifies the whole returned set, so unrelated references are accepted but the owned one must appear exactly once.
      const refs = shown.filter((x) => x?.id === own.id && x?.scope === scope);
      if (native ? refs.length !== 1 : shown.length !== 1 || refs.length !== 1) p.push(fail("display-mismatch", "display does not reference the returned proposition"));
      else if (native && !displayProvenance({ wire: [displays[0]], ownId: own.id, scope }).markerPresent) p.push(fail("display-provenance", "the display lacks the propositionEventType display marker, so it is not consistent with an automatic post-render notification"));
    }
  }
  if (displays.length === 1 && queries.length === 1 && interacts.indexOf(displays[0]) < interacts.indexOf(queries[0])) p.push(fail("scenario-incomplete", "display preceded the query"));
  return p;
}

// Offer HTML allowlist (the POC stock-site's own): only div/p/button[type=button]/span[data-airlock-readiness], no other
// attribute or markup, bounded size. Decided before any DOM write, never by parsing.
export function validateOfferHtml(html) {
  if (typeof html !== "string" || !html.length || html.length > 4096) return false;
  const tags = html.match(/<[^>]*>/g) ?? [];
  if (!tags.length || html.replace(/<[^>]*>/g, "").includes("<") || tags.length > 40) return false;
  return tags.every((t) => /^<(?:div|p|button(?: type="button")?|span(?: data-airlock-readiness="[A-Za-z0-9_-]{1,100}")?)>$/.test(t) || /^<\/(?:div|p|button|span)>$/.test(t));
}

// The page_view the Airlock arm pushes: the supported top-level `xdm` (the adapter nests everything else under params
// itself, so a pre-nested `params.xdm` would be double-nested and the connector would fall back to a minimal XDM).
export function pageViewEvent(xdm) {
  return { event: "page_view", xdm };
}

export function assertBaselineUnchanged({ expectedSha, actualSha, writes = [] }) {
  const problems = [];
  if (expectedSha !== actualSha) problems.push("baseline hash mismatch");
  for (const w of writes) if (/test\/fixtures\//.test(w)) problems.push(`write into frozen fixtures: ${w}`);
  return problems;
}

// ---- custody: one immutable private run location ----
export const ledgerPath = (out) => resolve(out, "ledger.json");
export const profilePath = (out, arm) => resolve(out, arm ? `profile-${arm}` : "profile");

// Every ancestor must be a real directory owned by root or this user, and not writable by anyone else (a root-owned
// sticky directory such as /tmp is the one allowed exception).
export function assertAncestors(target, { uid = process.getuid(), lstat = lstatSync } = {}) {
  let d = dirname(target);
  for (;;) {
    const st = lstat(d);
    if (st.isSymbolicLink()) throw new Error(`run location ancestor is a symlink`);
    if (!st.isDirectory()) throw new Error("run location ancestor is not a directory");
    if (st.uid !== 0 && st.uid !== uid) throw new Error("run location ancestor is owned by another user");
    if ((st.mode & 0o022) !== 0 && !(st.uid === 0 && (st.mode & 0o1000) !== 0)) throw new Error("run location ancestor is writable by other users");
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
}

// Fresh, private, real (no symlink anywhere on the path), outside the repository and never a baseline destination.
export function preparePrivateRun(out, { repo, lstat = lstatSync, uid = process.getuid() }) {
  const target = resolve(out);
  if (target !== out) throw new Error("run location must be an absolute normalized path");
  const repoReal = realpathSync(repo);
  const inside = (p) => p === repoReal || p.startsWith(repoReal + sep);
  if (inside(target)) throw new Error("run location is inside the repository (baseline and fixtures are never a destination)");
  let anc = target;
  while (!existsSync(anc)) anc = dirname(anc);
  if (realpathSync(anc) !== anc) throw new Error("run location has a symlinked ancestor; pass the real path");
  if (existsSync(target)) {
    const st = lstatSync(target);
    if (st.isSymbolicLink() || !st.isDirectory()) throw new Error("run location is not a real directory");
    if ((st.mode & 0o077) !== 0 || st.uid !== process.getuid()) throw new Error("run location is not private to this user (0700)");
    if (readdirSync(target).length) throw new Error("run location is not empty: a run location is used once and never reset");
  } else mkdirSync(target, { recursive: true, mode: 0o700 });
  assertAncestors(target, { uid, lstat });
  if (realpathSync(target) !== target) throw new Error("run location resolved through a symlink");
  if (inside(realpathSync(target))) throw new Error("run location is inside the repository");
  return target;
}

// The whole run tree (ledger, profile, evidence): this user, 0700 directories, 0600 files, no symlinks, and the browser
// profile lives inside it (never the OS temp directory).
export function assertPrivateTree(root, { profile = profilePath(root), uid = process.getuid() } = {}) {
  const real = realpathSync(root);
  if (real !== root) throw new Error("run location resolved through a symlink");
  const pr = resolve(profile);
  if (pr !== root && !pr.startsWith(root + sep)) throw new Error("run location does not contain the browser profile");
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const f = resolve(d, name);
      const st = lstatSync(f);
      if (st.isSymbolicLink()) throw new Error(`run location contains a symlink`);
      if (st.uid !== uid) throw new Error("run location entry is not private to this user");
      if (st.isDirectory()) { if ((st.mode & 0o777) !== 0o700) throw new Error("run location directory is not 0700"); walk(f); }
      else if (st.isFile()) { if ((st.mode & 0o777) !== 0o600) throw new Error("run location file is not 0600"); }
      else throw new Error("run location contains a special file");
    }
  };
  walk(root);
}

// Chromium writes parts of its profile (Last Version, Variations, ChromeFeatureState, DevToolsActivePort, Default/*)
// with default 0644 modes. After the browser has exited, tighten owner-only entries to 0700/0600 so the strict
// assertPrivateTree check judges the final state. Only restricts, never follows a symlink and never touches an entry
// owned by another user; links and special files are left for the check to refuse.
export function tightenPrivateTree(root, { uid = process.getuid() } = {}) {
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const f = resolve(d, name);
      const st = lstatSync(f);
      if (st.uid !== uid || st.isSymbolicLink()) continue;
      if (st.isDirectory()) { if ((st.mode & 0o777) !== 0o700) chmodSync(f, 0o700); walk(f); }
      else if (st.isFile() && (st.mode & 0o777) !== 0o600) chmodSync(f, 0o600);
    }
  };
  walk(root);
}

// Source custody, checked before ANY browser, ledger or network work: the exact clean head and tree the readiness
// receipt names. `git` failures are reported, never treated as clean.
export function gitPreflight(repo, { head, tree, run = (args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }) } = {}) {
  const p = [];
  const out = (args) => run(args).trim();
  let h, t, dirty;
  try { h = out(["rev-parse", "HEAD"]); t = out(["rev-parse", "HEAD^{tree}"]); dirty = run(["status", "--porcelain", "--untracked-files=all"]); }
  catch { return [fail("git-failed", "git could not report the head, tree or working tree state")]; }
  if (dirty.trim() !== "") p.push(fail("dirty-tree", "the working tree is not clean"));
  if (head !== undefined && h !== head) p.push(fail("head-mismatch", "HEAD is not the head the receipt names"));
  if (tree !== undefined && t !== tree) p.push(fail("tree-mismatch", "the source tree is not the tree the receipt names"));
  return p;
}

// The readiness receipt authorizes exactly this head, source tree, guard, executable assets, approved target and run
// location, once.
export function checkReadiness(receipt, { head, tree, guardSha, out, assets, target, journey }) {
  const p = [];
  if (!receipt || receipt.verdict !== "pass") p.push("readiness verdict is not pass");
  if (receipt?.head !== head) p.push("readiness receipt is for another head");
  if (receipt?.tree !== tree) p.push("readiness receipt is for another source tree");
  if (receipt?.guard_sha256 !== guardSha) p.push("readiness receipt is for another guard");
  if (receipt?.run_location_sha256 !== sha256(out)) p.push("readiness receipt is bound to another run location");
  if (JSON.stringify(receipt?.assets_sha256 ?? null) !== JSON.stringify(assets ?? undefined)) p.push("readiness receipt is for other executable assets");
  if (receipt?.target_sha256 !== target) p.push("readiness receipt is for another approved page target");
  if (receipt?.journey !== journey) p.push("readiness receipt is for another journey mode");
  return p;
}

// The approved page target is the baseline page URL (origin, path and every parameter) minus only the per-run marker.
export function normalizeTarget(url) {
  const u = new URL(url);
  u.searchParams.delete("run");
  u.searchParams.sort();
  u.hash = "";
  return sha256(`${u.origin}${u.pathname}?${u.searchParams.toString()}`);
}

// Public failure codes only: raw browser/runtime errors can carry the page URL, the datastream or a profile path, so they
// stay in the sealed run directory and only a code is ever printed.
const CODES = [
  [/cancelled by signal|terminated by/i, "E_SIGNAL"], [/timeout/i, "E_TIMEOUT"], [/arm deadline/, "E_DEADLINE"], [/readiness/, "E_READINESS"], [/activation window/, "E_WINDOW"],
  [/run location|symlink|not empty|private to this user/i, "E_CUSTODY"], [/working tree|source tree|not clean/i, "E_SOURCE_NOT_CLEAN"],
  [/hosted EDS|EDS bootstrap/, "E_NOT_HOSTED_EDS"], [/approved page target|page target/i, "E_TARGET"], [/sdk call failed/, "E_SDK_CALL"],
  [/effective .*config/i, "E_CONFIG"], [/alloy bytes/, "E_ASSET_PIN"], [/capture gate/, "E_CAPTURE_GATE"],
  [/own-offer-/, "E_OWN_OFFER"], [/slot-(absent|empty|mismatch)/, "E_SLOT"], [/offer hash unknown/, "E_OFFER_HASH"], [/^no-display$/, "E_NO_DISPLAY"],
  [/net::|navigat|ERR_/i, "E_NAVIGATION"], [/launch|executable|browserType/i, "E_BROWSER"],
];
// Known assertion messages only (codes, never payloads): the boundary detail recorded beside the public code.
const SAFE_DETAIL = /^(own-offer-(?:missing|ambiguous|shape)|slot-(?:absent|empty|mismatch)|offer hash unknown|no-display)$/;
export const safeDetail = (e) => { const m = String(e?.message ?? ""); return SAFE_DETAIL.test(m) ? m : null; };
export function errCode(e) {
  const m = String(e?.message ?? e ?? "");
  return (CODES.find(([re]) => re.test(m)) ?? [null, "E_UNCLASSIFIED"])[1];
}

export function consumeAuthorization(receiptPath) {
  const fd = openSync(`${receiptPath}.consumed`, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  writeSync(fd, new Date().toISOString()); fsyncSync(fd); closeSync(fd);
}
