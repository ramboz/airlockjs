// Fail-closed safety layer for the hosted stock-vs-Airlock pair (spec 064-16 live check).
// Pure decisions plus a persisted budget ledger; no browser, no network. The runner calls these before any request
// leaves the browser, and the offline tests drive them directly.
import { closeSync, constants, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
import { dirname } from "node:path";

export const VENDOR_HOSTS = Object.freeze(["adobedc.demdex.net", "edge.adobedc.net"]);
export const SERVED_ASSET_PREFIX = "/__airlock-pair/";
export const ARMS = Object.freeze(["stock", "airlock"]);

// One interact per arm. The Airlock arm needs a governed grant (the wrapper does not honour `defaultConsent:"in"`,
// ADR-0062/0065), and Alloy sends that as one set-consent request; it is budgeted separately and is off unless the
// caller opts in explicitly.
export function armBudget(arm, { governedConsentRequest = false } = {}) {
  if (!ARMS.includes(arm)) throw new Error(`unknown arm ${arm}`);
  return { interact: 1, "set-consent": arm === "airlock" && governedConsentRequest ? 1 : 0 };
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

export function readLedger(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { arms: {}, aborts: [] };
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
const AIRLOCK_KEYS = ["datastreamId", "orgId", "clickCollectionEnabled", "context", "consent", "bundleUrl", "workerUrl"];

// The two arms must carry the same page input and the same supported Alloy settings; governance must stay on.
export function assertEquivalentArms(stock, airlock) {
  const problems = [];
  for (const k of ["url", "viewport", "locale", "timezone", "headed", "referrer"]) {
    if (JSON.stringify(stock.input?.[k]) !== JSON.stringify(airlock.input?.[k])) problems.push(`input.${k} differs`);
  }
  for (const k of ["datastreamId", "orgId", "clickCollectionEnabled"]) {
    if (stock.config?.[k] !== airlock.config?.[k]) problems.push(`config.${k} differs`);
  }
  if (JSON.stringify(stock.config?.context) !== JSON.stringify(airlock.config?.context)) problems.push("config.context differs");
  if (stock.input?.headed !== true) problems.push("stock arm is not headed");
  if (airlock.input?.headed !== true) problems.push("airlock arm is not headed");
  if (airlock.config?.consentHold === false) problems.push("airlock consent hold is off");
  if (!airlock.config?.consent || typeof airlock.config.consent !== "object") problems.push("airlock arm has no governed consent vector");
  if (airlock.input?.pageReplaced || stock.input?.pageReplaced) problems.push("page document is substituted");
  for (const k of Object.keys(airlock.config ?? {})) {
    if (!AIRLOCK_KEYS.includes(k)) problems.push(`unexpected airlock config key ${k}`);
  }
  return problems;
}

export function assertBaselineUnchanged({ expectedSha, actualSha, writes = [] }) {
  const problems = [];
  if (expectedSha !== actualSha) problems.push("baseline hash mismatch");
  for (const w of writes) if (/test\/fixtures\/adobe-capture\//.test(w)) problems.push(`write into frozen baseline: ${w}`);
  return problems;
}
