// Fail-closed safety layer for the hosted stock-vs-Airlock pair (spec 064-16 live check).
// Pure decisions plus a persisted budget ledger; no browser, no network. The runner calls these before any request
// leaves the browser, and the offline tests drive them directly.
import { createHash } from "node:crypto";
import { closeSync, constants, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, writeSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";

export const VENDOR_HOSTS = Object.freeze(["adobedc.demdex.net", "edge.adobedc.net"]);
export const SERVED_ASSET_PREFIX = "/__airlock-pair/";
export const ARMS = Object.freeze(["stock", "airlock"]);

// The frozen request-KIND guard. One renewed stock run (at most one interact) and one renewed Airlock run (at most one
// governed set-consent plus one interact); no other POST, no retry, no repeat capture. The Airlock wrapper does not
// honour `defaultConsent:"in"` (ADR-0062/0065); its governed grant makes Alloy send one real set-consent first, which
// is observed, never bypassed or pre-seeded. Attribution: this reading of the existing one-stock-run/one-Airlock-run
// grant is an agent interpretation relayed by parent29, NOT a fresh owner human_response.
export const GUARD_DEFINITION = Object.freeze({
  version: 2,
  vendor_hosts: VENDOR_HOSTS,
  vendor_methods: Object.freeze(["POST"]),
  endpoints: Object.freeze(["interact", "set-consent"]),
  budgets: Object.freeze({ stock: Object.freeze({ interact: 1, "set-consent": 0 }), airlock: Object.freeze({ interact: 1, "set-consent": 1 }) }),
  retries: 0,
  repeat_captures: 0,
  attribution: "agent interpretation relayed by parent29 of the existing one-stock-run/one-Airlock-run grant; not a fresh owner human_response",
});

const canonical = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
export const GUARD_SHA256 = createHash("sha256").update(canonical(GUARD_DEFINITION)).digest("hex");

export function armBudget(arm) {
  if (!ARMS.includes(arm)) throw new Error(`unknown arm ${arm}`);
  return { ...GUARD_DEFINITION.budgets[arm] };
}

const ENDPOINT = /^\/ee\/(?:[^/]+\/)?v1\/(interact|privacy\/set-consent)$/;

// Decide what to do with one browser request. `spent` is the persisted ledger view for the arm.
export function classifyRequest({ url, method, arm, pageOrigin, datastreamId, servedAssets = [], budget, spent }) {
  const deny = (reason) => ({ action: "abort", reason });
  let u;
  try { u = new URL(url); } catch { return deny("unparseable-url"); }
  if (u.origin === pageOrigin) {
    if (u.pathname.startsWith(SERVED_ASSET_PREFIX)) {
      if (arm !== "airlock") return deny("served-asset-on-stock-arm");
      return servedAssets.includes(u.pathname) && method === "GET" ? { action: "serve-asset", asset: u.pathname } : deny("unlisted-served-asset");
    }
    // The hosted document and its own resources pass through untouched: nothing is substituted for the page.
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

const STOCK_KEYS = ["datastreamId", "orgId", "defaultConsent", "clickCollectionEnabled", "context", "thirdPartyCookiesEnabled", "edgeDomain", "edgeBasePath", "idMigrationEnabled"];
const AIRLOCK_CONFIG_KEYS = ["datastreamId", "orgId", "context", "clickCollectionEnabled"];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Effective SDK configuration and consent, checked BEFORE any dispatch. `baseline` is the frozen S1 library info
// (`configs`); `stock` is the stock arm's effective `getLibraryInfo().configs`; `airlock` is the init message the main
// thread posts to the chamber (config, consent). A stock `defaultConsent` of anything but "in" never maps to a granted
// governed vector, and a vector that does not grant analytics never maps to "in".
export function assertEffectiveConfig({ baseline, stock, airlock }) {
  const p = [];
  if (!baseline) return ["no frozen baseline configs"];
  if (baseline.defaultConsent !== "in") p.push("baseline defaultConsent is not in");
  if (stock) {
    for (const k of STOCK_KEYS) if (!same(stock[k], baseline[k])) p.push(`stock effective ${k} differs from the frozen baseline`);
    if (stock.defaultConsent !== "in") p.push("stock defaultConsent is not in");
  }
  if (airlock) {
    const c = airlock.config ?? {};
    for (const k of Object.keys(c)) if (!AIRLOCK_CONFIG_KEYS.includes(k)) p.push(`unexpected airlock config key ${k}`);
    for (const k of AIRLOCK_CONFIG_KEYS) if (!same(c[k], baseline[k])) p.push(`airlock effective ${k} differs from the frozen baseline`);
    const v = airlock.consent;
    if (!v || typeof v !== "object" || Array.isArray(v)) p.push("airlock has no governed consent vector");
    else if (v.analytics_storage !== "granted") p.push("airlock consent vector does not grant analytics (stock defaultConsent is in)");
    if (airlock.consentHold === false) p.push("airlock consent hold is off");
  }
  if (stock && airlock && (stock.defaultConsent === "in") !== (airlock.consent?.analytics_storage === "granted")) p.push("stock and airlock consent are not equivalent");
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

// A vendor request on the Airlock arm must be exactly one the chamber asked the host to fetch (same url and body).
export function findCorrelatedFetch(fetches, used, url, body) {
  const norm = (b) => (b == null || b === "" ? "" : String(b));
  return fetches.findIndex((f, i) => !used.has(i) && f.url === url && norm(f.body) === norm(body));
}

const NEGATIVE = new Set(["held", "dropped", "overridden", "skipped", "not-bridged"]);
const EDGE_PATH = { "set-consent": /^\/ee\/(?:[^/]+\/)?v1\/privacy\/set-consent$/, interact: /^\/ee\/(?:[^/]+\/)?v1\/interact$/ };
const kindOfUrl = (u) => { const path = new URL(u).pathname; return Object.keys(EDGE_PATH).find((k) => EDGE_PATH[k].test(path)) ?? null; };

// The chamber's diagnostics channel only reports NEGATIVE outcomes (held, dropped, overridden, skipped, not-bridged), so a
// positive decision cannot be read from it and an empty diagnostics list proves nothing. Positive evidence is assembled
// per vendor request from independent, correlated, passive observations, and a missing piece is a failure:
//   allowlist  the request is a known Adobe edge endpoint on a vendor host, and the host answered the chamber's fetch;
//   seal       the same chamber fetch (same url and body) was posted to the host, and the host reply carries the same id
//              and the status the network observed, while the worker reported its egress confinement active;
//   consent    the governed grant was delivered at boot, the set-consent body itself grants collection, and it was the
//              first request, ahead of the event.
export function buildDecisions({ vendorRequests, chamber, init }) {
  const fetches = chamber?.fetches ?? [], replies = chamber?.replies ?? [];
  const used = new Set();
  const out = [];
  for (const r of vendorRequests) {
    const i = findCorrelatedFetch(fetches, used, r.url, r.body);
    if (i >= 0) used.add(i);
    const f = i >= 0 ? fetches[i] : null;
    const reply = f ? replies.find((x) => x.id === f.id) : null;
    let kind = null, vendorHost = false;
    try { kind = kindOfUrl(r.url); vendorHost = VENDOR_HOSTS.includes(new URL(r.url).hostname); } catch { /* malformed url stays unclassified */ }
    let grants = null;
    if (kind === "set-consent") { try { grants = JSON.parse(r.body)?.consent?.[0]?.value?.collect?.val === "y"; } catch { grants = false; } }
    out.push({
      kind, fetch_index: i, allowlist: Boolean(kind && vendorHost && reply), seal: Boolean(f && reply && reply.status === r.status),
      consent_grants: grants, reply_status: reply?.status ?? null, observed_status: r.status ?? null,
    });
  }
  return { decisions: out, delivered_grant: init?.consent?.analytics_storage === "granted", confined: chamber?.result?.summary?.egressConfined === true };
}

export function assertDecisions({ vendorRequests, chamber, budget, init }) {
  const p = [];
  const { decisions, delivered_grant, confined } = buildDecisions({ vendorRequests, chamber, init });
  decisions.forEach((d, n) => {
    if (d.fetch_index < 0) p.push("vendor request without a chamber fetch");
    else if (d.reply_status === null) p.push("chamber fetch without a host reply");
    else if (!d.seal) p.push("host reply status differs from the observed response");
    if (!d.kind) p.push("vendor request is not a known edge endpoint");
    else if (!d.allowlist && d.fetch_index >= 0 && d.reply_status !== null) p.push("vendor request outside the allowlist");
    if (d.kind === "set-consent") {
      if (n !== 0) p.push("set-consent was not the first vendor request");
      if (d.consent_grants !== true) p.push("set-consent body does not grant collection");
    }
  });
  const total = (budget?.interact ?? 0) + (budget?.["set-consent"] ?? 0);
  if (vendorRequests.length !== total) p.push(`expected ${total} vendor requests, observed ${vendorRequests.length}`);
  const want = Object.keys(budget ?? {}).flatMap((k) => Array(budget[k]).fill(k)).sort().join();
  if (decisions.map((d) => d.kind).sort().join() !== want) p.push("observed request kinds differ from the arm budget");
  if (!delivered_grant) p.push("no granted governed consent was delivered to the chamber");
  if (!confined) p.push("no worker report of active egress confinement");
  for (const d of chamber?.diag ?? []) if (NEGATIVE.has(d.disposition)) p.push(`${d.kind} diagnostic ${d.disposition}`);
  return p;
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
// Fresh, private, real (no symlink anywhere on the path), outside the repository and never a baseline destination.
export function preparePrivateRun(out, { repo }) {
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
  if (realpathSync(target) !== target) throw new Error("run location resolved through a symlink");
  if (inside(realpathSync(target))) throw new Error("run location is inside the repository");
  return target;
}

// The readiness receipt authorizes exactly this head, source tree, guard, executable assets, approved target and run
// location, once.
export function checkReadiness(receipt, { head, tree, guardSha, out, assets, target }) {
  const p = [];
  if (!receipt || receipt.verdict !== "pass") p.push("readiness verdict is not pass");
  if (receipt?.head !== head) p.push("readiness receipt is for another head");
  if (receipt?.tree !== tree) p.push("readiness receipt is for another source tree");
  if (receipt?.guard_sha256 !== guardSha) p.push("readiness receipt is for another guard");
  if (receipt?.run_location_sha256 !== sha256(out)) p.push("readiness receipt is bound to another run location");
  if (JSON.stringify(receipt?.assets_sha256 ?? null) !== JSON.stringify(assets ?? undefined)) p.push("readiness receipt is for other executable assets");
  if (receipt?.target_sha256 !== target) p.push("readiness receipt is for another approved page target");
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
  [/timeout/i, "E_TIMEOUT"], [/arm deadline/, "E_DEADLINE"], [/readiness/, "E_READINESS"],
  [/run location|symlink|not empty|private to this user/i, "E_CUSTODY"], [/working tree|source tree|not clean/i, "E_SOURCE_NOT_CLEAN"],
  [/hosted EDS|EDS bootstrap/, "E_NOT_HOSTED_EDS"], [/approved page target|page target/i, "E_TARGET"], [/sdk call failed/, "E_SDK_CALL"],
  [/effective .*config/i, "E_CONFIG"], [/alloy bytes/, "E_ASSET_PIN"], [/capture gate/, "E_CAPTURE_GATE"],
  [/net::|navigat|ERR_/i, "E_NAVIGATION"], [/launch|executable|browserType/i, "E_BROWSER"],
];
export function errCode(e) {
  const m = String(e?.message ?? e ?? "");
  return (CODES.find(([re]) => re.test(m)) ?? [null, "E_UNCLASSIFIED"])[1];
}

export function consumeAuthorization(receiptPath) {
  const fd = openSync(`${receiptPath}.consumed`, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  writeSync(fd, new Date().toISOString()); fsyncSync(fd); closeSync(fd);
}
