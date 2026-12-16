// Spec 064-21 (ADR-0063): the site-side wrapper that lets a page written against stock `alloy(command, options)`,
// such as the `aem-martech` library, run on a `bootAlloy` handle. It is site code in the adapter: it maps each stock
// command onto the handle's own entry points. It adds no capability, reads and writes no page global, and allows no
// command beyond the ADR-0063 allowlist. A site that needs a global `alloy` (the stock `aem-martech` library) installs
// it in its own code, as the test-only rig/alloy-queue-shim.mjs does. ADR-0074 (slice 071-82): the stock `aem-martech` library
// no longer runs over this wrapper, because it always configures with an `onBeforeEventSend` function and `configure` rejects any
// function (the hook belongs in the chamber config file `airlock/chambers/alloy.config.js`). It is meant for a `bootAlloy` handle (every stock
// `sendEvent` is pushed as
// `page_view`, which that handle ignores; a handle that routes by event name would not be a fit). `configure` options
// other than function callbacks are fixed at boot and left inert here (064-31 AC6 and AC7).
//
//   sendEvent         -> handle.sendEvent (else handle.push and `{}`), after the page's onBeforeEventSend, run here on the main
//                        thread by adapters/eds/before-event-send.js
//   setConsent        -> handle.setAdobeConsent (the page's Adobe 2.0 object; the handle derives the seal's vector from it,
//                        ADR-0064), else handle.setConsent(vector) on a handle that has no such method
//   configure         -> boot options are fixed at `bootAlloy`; a function option (`onBeforeEventSend` included) is a rejected promise,
//                        ADR-0074 mode 4; `onBeforeEventSend` is no longer taken from it
//   applyPropositions -> handle.applyPropositions when `propositions` is a non-empty array (with or without `viewName`);
//                        otherwise nothing is rendered or sent and it resolves `{ propositions: [] }`, as stock 2.31.1 does for
//                        the bare `{ viewName }` (the handle and the library render that cached view; the wrapper matches stock)
//   subscribeRulesetItems -> handle.subscribeRulesetItems (main thread; the callback never crosses the airlock; the handle validates
//                        the options like stock and rejects)
//   getLibraryInfo    -> handle.command, with the configured `onBeforeEventSend` source text merged into a copy of the reply
//                        (stock reports top-level function configs as text; the function itself never crosses the airlock)
//   anything else     -> handle.command   (it rejects a name outside the allowlist with a plain Error)

import { plainDataProblem } from "../../connectors/alloy/host-commands.js";
import { collectStockContext, runBeforeEventSend, withConfigFunctionText } from "./before-event-send.js";
import { findConfigFunction, functionInConfigMessage } from "./chamber-config.js";

/**
 * `consent` (Adobe 2.0) -> the host consent vector. `collect` and `personalize.content` are the two purposes the seam
 * governs; `marketing` and `share` have no counterpart in the vector and travel only inside the object (ADR-0064).
 * The Adobe entry is the first `standard: "Adobe"` entry, whatever its version.
 * @param {unknown} consent the `consent` option of a stock `setConsent`
 * @returns {Record<string, "granted" | "denied"> | null}
 */
export function consentToVector(consent) {
  const entries = Array.isArray(consent) ? consent : [];
  const adobe = entries.find((c) => c && c.standard === "Adobe" && c.value && typeof c.value === "object");
  if (!adobe) return null;
  const v = adobe.value;
  const verdict = (x) => (x && x.val === "y" ? "granted" : "denied");
  const out = {};
  if (v.collect) out.analytics_storage = verdict(v.collect);
  if (v.personalize && v.personalize.content) out.personalization = verdict(v.personalize.content);
  return Object.keys(out).length ? out : null;
}

/**
 * ADR-0070: does the call carry an entry the Edge must adjudicate: an `IAB TCF` standard or an Adobe 1.0 entry,
 * alone or beside others, in any position?
 * @param {unknown} consent the `consent` option of a stock `setConsent`
 * @returns {boolean}
 */
export function isEdgeConsent(consent) {
  try {
    return Array.isArray(consent) && consent.some((c) => c && typeof c === "object" && ((typeof c.standard === "string" && c.standard.startsWith("IAB TCF")) || (c.standard === "Adobe" && c.version === "1.0")));
  } catch { return false; }
}

/**
 * ADR-0064 point 2: may the page's object go to Alloy as given? Only when the adapter can read it with certainty:
 * one Adobe entry, version "2.0", first in the array, with `collect` (`val` exactly "y" or "n"), any
 * `personalize.content` `val` exactly "y" or "n", and plain JSON data. Anything else takes the vector-shaped fallback.
 * @param {unknown} consent the `consent` option of a stock `setConsent`
 * @returns {{ kind: "none" } | { kind: "edge", vector: object|null, consent: object[] } | { kind: "fallback", vector: object, reason: string } | { kind: "send", vector: object, consent: object[] }}
 */
export function classifyAdobeConsent(consent) {
  let plain = null;
  let problem;
  try { problem = plainDataProblem(consent, "consent"); } catch (e) { problem = `consent could not be inspected (${e && e.message})`; }
  if (!problem) {
    try { plain = JSON.parse(JSON.stringify(consent)); } catch (e) { problem = `consent could not be copied (${e && e.message})`; }
  }
  let vector = null;
  try { vector = consentToVector(plain ?? consent); } catch { vector = null; }
  // ADR-0070: a TCF or Adobe 1.0 entry goes whole to the Edge, which decides; the vector (possibly null)
  // is only what the Adobe 2.0 entry beside it says. Needs plain data to be posted.
  // An Adobe 2.0 refusal beside it decides at once (deny-early): the whole array is sent, the Edge cannot grant it.
  if (!problem && isEdgeConsent(plain)) return vector && vector.analytics_storage === "denied" ? { kind: "send", vector, consent: plain } : { kind: "edge", vector, consent: plain };
  if (!vector) return { kind: "none" };
  const fallback = (reason) => ({ kind: "fallback", vector, reason });
  if (problem) return fallback(problem);
  const adobe = plain.filter((c) => c && c.standard === "Adobe");
  if (adobe.length !== 1) return fallback("more than one Adobe consent entry");
  const [entry] = adobe;
  if (plain[0] !== entry) return fallback("the Adobe consent entry is not the first entry");
  if (entry.version !== "2.0") return fallback(`Adobe consent version ${JSON.stringify(entry.version)} is not "2.0"`);
  const yn = (x) => Boolean(x) && typeof x === "object" && (x.val === "y" || x.val === "n");
  const v = entry.value;
  if (!yn(v.collect)) return fallback("collect has no val of exactly \"y\" or \"n\"");
  if (v.personalize && v.personalize.content !== undefined && !yn(v.personalize.content)) return fallback("personalize.content has no val of exactly \"y\" or \"n\"");
  return { kind: "send", vector, consent: plain };
}

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

// 071-35. Stock validates these `personalization` keys; their values are copied as given (structuredClone). Where structuredClone throws on a value stock
// accepts (a Proxy, a nested function or Symbol) the copy falls back to the JSON one, so no rejection is added. A function or Symbol that IS a flag,
// `decisionScopes` or `surfaces` value stays strict: stock rejects it, so the structuredClone DataCloneError does too.
const FLAG_KEYS = new Set(["defaultPersonalizationEnabled", "sendDisplayEvent", "includeRenderedPropositions", "decisionScopes", "surfaces"]);
const opaque = (v) => typeof v === "function" || typeof v === "symbol";
const lenient = (v) => { try { return structuredClone(v); } catch { return clone(v); } };

function rejectOpaqueEntries(root) {
  const seen = new Set();
  const walk = (v) => {
    if (opaque(v)) structuredClone(v);
    if (v === null || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) walk(v[i]); return; }
    for (const k of Object.keys(v)) walk(v[k]);
  };
  walk(root);
}

// One cloner for the scope lists (071-54 merged 071-42's `scopesClone` and 071-43's `scopeListClone`). `whole` is false for the top-level `decisionScopes`
// (071-42) and true for `personalization.decisionScopes` / `surfaces` (071-43).
// Per-entry copy (071-42): JSON rewrites some entries stock rejects into ones it accepts (NaN/Infinity -> null; Date, toJSON object, boxed String -> string), so an
// array is copied per entry (`lenient` for each non-string, non-null entry, so a Proxy array is not coerced by the JSON fallback); undefined and holes
// stay undefined (071-44: stock's isUnique keys on String(item), so undefined and null are distinct), the same bytes as the JSON clone once serialized. Entries are read once. An entry whose JSON fallback throws or yields a
// null/string (a Proxy around a Date or toJSON object) is still an object to stock, so it is sent as {}.
// Whole mode (071-43 R1): the array is walked for function and Symbol entries first (DataCloneError, before the hook), then copied whole with structuredClone
// so every array it accepts keeps its payload; only when that throws (a Proxy array or entry) does the per-entry copy run. The top-level mode does no walk here:
// its own walk runs before the hook in `sendEvent`.
const scopeListClone = (arr, whole) => {
  if (whole) {
    rejectOpaqueEntries(arr);
    try { return structuredClone(arr); } catch { /* Proxy array or entry: per-entry copy below */ }
  }
  return Array.from(arr, (e) => e).map((e) => {
    if (e === undefined || e === null || typeof e === "string") return e;
    let c;
    try { c = lenient(e); } catch { return {}; }
    return c === null || typeof c === "string" ? {} : c;
  });
};

// 071-43 (R1): an object or array flag value whose JSON fallback copy changes type (to a primitive, null, or across array/non-array via toJSON) would pass a
// validator that rejects it, so it is sent as {}.
const flagClone = (v) => {
  const c = lenient(v);
  const object = v !== null && typeof v === "object";
  return object && (c === null || typeof c !== "object" || Array.isArray(c) !== Array.isArray(v)) ? {} : c;
};

// 071-43 (R2): structuredClone, else a copy that drops function and Symbol values (object keys removed, array slots null, as the JSON copy did), keeps cycles,
// keeps what structuredClone can copy, and rebuilds a Proxy or other uncopyable object from its own enumerable keys; stock only asserts isObject.
const isIndex = (k) => { const c = k.charCodeAt(0); return c >= 48 && c <= 57 && /^(0|[1-9]\d*)$/.test(k) && Number(k) < 4294967295; };
// 071-46: a rethrowing frame drops its half-built entry and records the failure (error, st.at, depth), so a later reference to the same object fails as in
// stock without a re-walk; a stack overflow is path-dependent, so a recorded RangeError is replayed only for a reference at least as deep. A swallowing leaf
// caches its fallback so shared references get one copy. Arrays also copy their non-index own keys, as stock's Object.keys walk reads them.
// The array walk and the failure bookkeeping live in non-recursive-frame helpers so the recursive frame stays about its 071-45 size (stack headroom).
const replayFailure = (st, v, depth) => {
  const f = st.failed.get(v);
  if (!f) return;
  if (f.e instanceof RangeError && depth < f.depth) { st.failed.delete(v); return; }
  st.at = f.at;
  throw f.e;
};
const fail = (v, e, seen, st, depth, leaf) => {
  if (!leaf) {
    if (st.at === undefined) st.at = depth;
    seen.delete(v);
    st.failed.set(v, { e, at: st.at, depth });
    throw e;
  }
  st.at = undefined;
  let fallback;
  try { fallback = clone(v); } catch { fallback = {}; }
  seen.set(v, fallback);
  return fallback;
};
const walkArray = (v, out, seen, st, depth) => {
  for (let i = 0; i < v.length; i++) { const e = v[i]; out[i] = opaque(e) ? null : stripOpaque(e, seen, st, depth + 1); }
  for (const k of Object.keys(v)) { if (isIndex(k)) continue; const e = v[k]; if (!opaque(e)) out[k] = stripOpaque(e, seen, st, depth + 1); }
};
const stripOpaque = (v, seen, st, depth) => {
  if (v === null || typeof v !== "object") return v;
  if (st.failed.size) replayFailure(st, v, depth);
  if (seen.has(v)) return seen.get(v);
  try { return structuredClone(v); } catch { /* rebuilt below */ }
  // Stock only descends arrays and plain objects (flattenObject); any other nested object is a leaf it never reads.
  let leaf = false;
  try {
    const plain = depth > 0 && Object.getPrototypeOf(v) === Object.prototype;
    const isArray = Array.isArray(v);
    leaf = depth > 0 && !plain && !isArray;
    const out = isArray ? [] : {};
    seen.set(v, out);
    if (isArray) walkArray(v, out, seen, st, depth);
    else for (const k of Object.keys(v)) { const e = v[k]; if (!opaque(e)) out[k] = stripOpaque(e, seen, st, depth + 1); }
    return out;
  } catch (e) {
    return fail(v, e, seen, st, depth, leaf);
  }
};
// 071-45: stock rejects what its validator or run stage reads and throws on, so errors propagate; only a real stack overflow (RangeError at depth >= 1000,
// which a user-thrown shallow RangeError never reaches) falls back to the JSON copy, so a plain value deeper than stripOpaque can recurse still resolves.
const contextClone = (v) => {
  const st = { at: undefined, failed: new Map() };
  try { return stripOpaque(v, new Map(), st, 0); } catch (e) {
    if (!(e instanceof RangeError) || st.at === undefined || st.at < 1000) throw e;
    return clone(v);
  }
};

// 071-48: the part of stock's sendEvent option validation (DataCollector/validateUserEventOptions.js) that the bridge does not itself reject, mirrored for the
// click spend only: nil is accepted wherever stock's field is optional. It never changes what is sent.
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nil = (v) => v === undefined || v === null;
// Stock's isUnique coerces items to strings (`[null, "null"]` is a duplicate there); only same-value duplicates are mirrored here (a documented residual).
const strList = (v) => nil(v) || (Array.isArray(v) && v.every((x) => nil(x) || typeof x === "string") && new Set(v).size === v.length);
export const identityMapRejected = (m) => {
  if (nil(m)) return false;
  if (!isObj(m)) return true;
  return Object.values(m).some((list) => !Array.isArray(list) || list.some((e) => !nil(e) && (!isObj(e)
    || !(nil(e.authenticatedState) || ["ambiguous", "authenticated", "loggedOut"].includes(e.authenticatedState))
    || !(nil(e.id) || typeof e.id === "string") || !(nil(e.primary) || typeof e.primary === "boolean") || !(nil(e.xid) || typeof e.xid === "string")
    || !(nil(e.namespace) || (isObj(e.namespace) && Object.keys(e.namespace).every((k) => k === "code") && (nil(e.namespace.code) || typeof e.namespace.code === "string")))
    || Object.keys(e).some((k) => !["authenticatedState", "id", "namespace", "primary", "xid"].includes(k)))));
};
/** 071-52: stock puts only non-empty namespace lists on the wire (`addIdentity` per entry); the checked opt-out forward registers that form, or null when nothing is left. */
export function wireIdentityMap(m) {
  if (nil(m) || !isObj(m)) return null;
  const out = {};
  for (const [k, list] of Object.entries(m)) if (Array.isArray(list) && list.length) out[k] = clone(list);
  return Object.keys(out).length ? out : null;
}
const STOCK_OPTION_KEYS = new Set(["type", "xdm", "data", "documentUnloading", "renderDecisions", "decisionScopes", "personalization", "datasetId", "mergeId", "edgeConfigOverrides", "initializePersonalization", "advertising"]);
// 071-51: stock's `advertising: objectOf({handleAdvertisingData: enumOf(disabled, wait, auto)})` has no noUnknownFields, so extra inner keys are accepted.
const advertisingRejected = (a) => !nil(a) && (!isObj(a) || !(nil(a.handleAdvertisingData) || ["disabled", "wait", "auto"].includes(a.handleAdvertisingData)));
const personalizationRejected = (p) => {
  if (nil(p)) return false;
  if (!isObj(p)) return true;
  return ["sendDisplayEvent", "includeRenderedPropositions", "defaultPersonalizationEnabled"].some((k) => !nil(p[k]) && typeof p[k] !== "boolean")
    || !strList(p.decisionScopes) || !strList(p.surfaces) || !(nil(p.decisionContext) || isObj(p.decisionContext));
};

function clonePersonalization(p) {
  if (p === undefined || p === null) return undefined;
  // 071-45: stock's objectOf rejects a function or Symbol personalization.
  if (opaque(p)) return structuredClone(p);
  // A non-object (string, number, boolean, BigInt, array) is forwarded as given so Alloy's validation rejects it, as stock does.
  if (typeof p !== "object" || Array.isArray(p)) return structuredClone(p);
  const out = {};
  const copy = {};
  const order = [];
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (v === undefined) continue;
    if (FLAG_KEYS.has(k)) out[k] = opaque(v) ? structuredClone(v) : (k === "decisionScopes" || k === "surfaces") && Array.isArray(v) ? scopeListClone(v, true) : flagClone(v);
    else if (k === "decisionContext") out[k] = opaque(v) ? structuredClone(v) : contextClone(v);
    else {
      // 071-45: stock never inspects an unknown key's value, so one that cannot be serialized (BigInt, cycle, throwing toJSON, revoked Proxy) is dropped, not rejected.
      try { const s = JSON.stringify(v); if (s !== undefined) copy[k] = JSON.parse(s); } catch { /* dropped */ }
    }
    order.push(k);
  }
  // Other nested keys are not validated by stock; each is copied as a JSON subset on its own (a function, Symbol or undefined value is dropped).
  const result = {};
  for (const k of order) {
    if (k in out) result[k] = out[k];
    else if (k in copy) result[k] = copy[k];
  }
  return result;
}

const CONSUMED_OPTIONS = new Set(["xdm", "data", "type", "documentUnloading", "decisionScopes", "personalization", "renderDecisions", "edgeConfigOverrides", "datasetId"]);
function cloneUnknownOptions(options) {
  const extra = {};
  let any = false;
  for (const k of Object.keys(options)) {
    if (CONSUMED_OPTIONS.has(k) || options[k] === undefined) continue;
    Object.defineProperty(extra, k, { value: options[k], enumerable: true, writable: true, configurable: true });
    any = true;
  }
  return any ? structuredClone(extra) : undefined;
}

/**
 * @param {{ push: Function, setConsent: Function, setAdobeConsent?: Function, applyPropositions: Function, command: Function }} handle a `bootAlloy` handle
 * @param {{ onDiagnostic?: (record: object) => void, getContext?: () => object }} [opts] `getContext` returns the collected stock context the `onBeforeEventSend` hook sees merged in (default: the page's)
 * @returns {(command: string, options?: object) => Promise<unknown>} a stock-shaped `alloy(command, options)`
 */
export function createAlloyCommandBridge(handle, opts = {}) {
  // ADR-0074: a page cannot install a hook; the option is ignored here and only the library's own bridge takes one.
  const { onBeforeEventSend: _ignored, ...rest } = opts || {};
  return buildAlloyBridge(handle, rest, null);
}

/**
 * Module-internal (not re-exported by `index.js`): the bridge `aem-martech` drives, with the library's own `onBeforeEventSend` hook.
 * @param {object} handle a `bootAlloy` handle
 * @param {{ onBeforeEventSend?: Function, onDiagnostic?: Function, getContext?: Function }} [opts]
 */
export function createLibraryAlloyBridge(handle, opts = {}) {
  const { onBeforeEventSend, ...rest } = opts || {};
  return buildAlloyBridge(handle, rest, typeof onBeforeEventSend === "function" ? onBeforeEventSend : null);
}

function buildAlloyBridge(handle, opts, libraryHook) {
  let onBeforeEventSend = libraryHook;
  const getContext = typeof opts.getContext === "function" ? opts.getContext : () => collectStockContext();
  const diagnose = typeof opts.onDiagnostic === "function" ? opts.onDiagnostic : (r) => console.warn(r);

  // Alloy's `context` option (which groups its default context adds); undefined means all four.
  let contextGroups;
  // ADR-0074 failure mode 4: a site callback is a rejected promise (never a synchronous throw), and nothing is sent.
  const configure = (options = {}) => {
    const fn = findConfigFunction(options);
    if (fn) return Promise.reject(new Error(functionInConfigMessage(fn)));
    if (Array.isArray(options.context)) contextGroups = options.context.filter((g) => typeof g === "string");
    return Promise.resolve({});
  };

  const sendEvent = async (options = {}) => {
    // 071-45: stock rejects non-object options before anything runs; the text follows host-command.js (the real-SDK text is held to H2).
    if (typeof options === "function" || typeof options === "symbol") structuredClone(options);
    if (options === null || typeof options !== "object" || Array.isArray(options)) throw new Error("airlock sendEvent: options must be a plain object");
    const { xdm, data, type, documentUnloading, decisionScopes, personalization, renderDecisions, edgeConfigOverrides, datasetId } = options;
    // 071-47/071-51: stock's objectOf rejects a non-nil `xdm`/`data`/`edgeConfigOverrides` that is not an object (isObject negated: a string, number, boolean, BigInt or array) before anything runs.
    const notObject = (v) => v != null && (typeof v !== "object" || Array.isArray(v));
    if (notObject(xdm) || notObject(data) || notObject(edgeConfigOverrides)) throw new Error("airlock sendEvent: xdm, data and edgeConfigOverrides must be objects");
    // Per-event config overrides are carried on the event for the handle, which applies the HOST's opt-in (`allowEdgeConfigOverrides`, ADR-0071):
    // by default it drops them with an `unsupported-option` diagnostic. The page can never opt in from here.
    // `datasetId` is carried as given; the SDK's own command validation and mapping handle it.
    // 071-35: the stock-validated `personalization` values and the unknown top-level options are copied with structuredClone (a Date, NaN, Infinity or BigInt
    // reaches Alloy as given) before any hook runs, so a value stock rejects fails the call here as a rejected promise (DataCloneError) and the hook never sees it.
    const pznOut = clonePersonalization(personalization);
    const unknownOptions = cloneUnknownOptions(options);
    // 071-39: a top-level `decisionScopes`, `renderDecisions`, `documentUnloading` or `type` of the wrong type reaches Alloy as given (structuredClone) so its validation
    // rejects the call, as stock does. `null`/`undefined` pass. Copied before any hook runs, like the values above.
    // 071-41: a function or Symbol entry (also nested) in an array `decisionScopes` would become null in the JSON payload, which stock accepts but its
    // arrayOf(string()) rejects, so the entries are walked and the offending value goes through structuredClone (DataCloneError). Not a whole-array
    // structuredClone: that would reject Proxy arrays/entries, which stock accepts.
    if (Array.isArray(decisionScopes)) rejectOpaqueEntries(decisionScopes);
    const badScopes = decisionScopes != null && !Array.isArray(decisionScopes) ? structuredClone(decisionScopes) : undefined;
    const invalidOptions = {};
    if (type != null && typeof type !== "string") invalidOptions.type = structuredClone(type);
    if (renderDecisions != null && typeof renderDecisions !== "boolean") invalidOptions.renderDecisions = structuredClone(renderDecisions);
    if (documentUnloading != null && typeof documentUnloading !== "boolean") invalidOptions.documentUnloading = structuredClone(documentUnloading);
    const content = { xdm: clone(xdm) || {}, ...(data === undefined ? {} : { data: clone(data) }) };
    // 071-44: stock validates the options first, and its object validator reads `xdm.eventType` with a full property read and writes it back as an own key, so an
    // own enumerable, inherited, non-enumerable or Proxy-`get` eventType (even "", null, 0, false) beats `type`. Read it once from the original xdm: the clone drops
    // own undefined and anything not an own enumerable key. A value that was not an own key is carried into the cloned xdm so the hook and the handle see it.
    const objXdm = xdm !== null && typeof xdm === "object";
    const ownEventType = objXdm && Object.keys(xdm).includes("eventType");
    const readEventType = objXdm && !ownEventType ? xdm.eventType : undefined;
    const userSetsEventType = ownEventType || readEventType !== undefined;
    if (objXdm && !ownEventType && readEventType !== undefined) {
      const carried = clone({ eventType: readEventType }).eventType;
      if (carried !== undefined) content.xdm.eventType = carried;
    }
    if (typeof type === "string" && type && !userSetsEventType) content.xdm.eventType = type;
    // 071-48: stock validates the options before it creates the event, so a call Alloy rejects never recalls the click. The bridge forwards these to Alloy and
    // runs the hook first, so a drop spends the click only when the options pass what is checkable here (not nested personalization; a non-object edgeConfigOverrides already rejected above, 071-51).
    const clickReachable = () => {
      try {
        if (Object.keys(invalidOptions).length || badScopes !== undefined || !strList(decisionScopes)) return false;
        if (!nil(datasetId) && typeof datasetId !== "string") return false;
        if (personalizationRejected(personalization) || advertisingRejected(options.advertising)) return false;
        if (identityMapRejected(objXdm ? xdm.identityMap : undefined)) return false;
        const userEventType = ownEventType ? xdm.eventType : readEventType;
        if (!nil(userEventType) && typeof userEventType !== "string") return false;
        // Stock's noUnknownFields counts a key even when its value is undefined (cloneUnknownOptions skips those), so the keys of `options` are checked.
        for (const k of Object.keys(options)) {
          if (STOCK_OPTION_KEYS.has(k)) continue;
          return false;
        }
        if (!nil(options.mergeId) && typeof options.mergeId !== "string") return false;
        if (!nil(options.initializePersonalization) && typeof options.initializePersonalization !== "boolean") return false;
        return true;
      } catch { return false; }
    };
    const ran = runBeforeEventSend(content, { hook: onBeforeEventSend, context: onBeforeEventSend ? getContext() : undefined, contextGroups, diagnose });
    if (ran.dropped) {
      // 071-48: stock recalls the saved click before the hook runs, so a dropped named call still spends it.
      if (clickReachable() && typeof handle.consumeClick === "function") handle.consumeClick(content.xdm);
      // Stock rejects the sendEvent promise with the hook's error wrapped like any command failure; `false` resolves empty.
      if (ran.error !== undefined) throw new Error(`[alloy] [DataCollector] An error occurred while executing the sendEvent command.\nCaused by: ${String((ran.error && ran.error.message) || ran.error)}`);
      return {};
    }
    // A value that cannot be copied (circular, BigInt, function) is diagnosed and dropped; the event itself is never rejected for it.
    let overridesOut;
    if (edgeConfigOverrides && Object.keys(edgeConfigOverrides).length) {
      const copy = {};
      for (const k of Object.keys(edgeConfigOverrides)) {
        const v = edgeConfigOverrides[k];
        if (v === undefined) continue;
        let c;
        try { c = clone(v); } catch { c = undefined; }
        if (c === undefined) diagnose({ level: "warn", kind: "unsupported-option", option: "edgeConfigOverrides", reason: `the per-event config override "${k}" is not serialisable and was not carried`, keys: [k] });
        else Object.defineProperty(copy, k, { value: c, enumerable: true, writable: true, configurable: true });
      }
      if (Object.keys(copy).length) overridesOut = copy;
    }
    const event = {
      event: "page_view",
      xdm: ran.xdm,
      ...(ran.data === undefined ? {} : { data: ran.data }),
      ...(documentUnloading === true ? { documentUnloading: true } : {}),
      ...(Array.isArray(decisionScopes) ? { decisionScopes: scopeListClone(decisionScopes, false) } : decisionScopes != null ? { decisionScopes: badScopes } : {}),
      ...(Object.keys(invalidOptions).length ? { invalidOptions } : {}),
      ...(pznOut !== undefined ? { personalization: pznOut } : {}),
      ...(unknownOptions ? { unknownOptions } : {}),
      ...(datasetId !== undefined ? { datasetId } : {}),
      ...(overridesOut ? { edgeConfigOverrides: overridesOut } : {}),
      renderDecisions: renderDecisions === true, // stock defaults to false; the host default would render
    };
    if (typeof handle.sendEvent === "function") return handle.sendEvent(event);
    handle.push(event);
    return {};
  };

  const setConsent = async (options = {}) => {
    // 071-52: stock validates the options (identityMap included) before anything runs: a bad map rejects before any consent is applied.
    let mapBad;
    try { mapBad = identityMapRejected(options.identityMap); } catch { mapBad = true; }
    if (mapBad) throw new Error("setConsent: identityMap is not a valid identity map");
    // 071-101 (SR-12.4): a per-call `edgeConfigOverrides` goes to the handle, which applies the HOST's opt-in (`allowEdgeConfigOverrides`, ADR-0071).
    const hasOverrides = !nil(options.edgeConfigOverrides);
    const mapOpts = nil(options.identityMap) && !hasOverrides ? undefined : { ...(nil(options.identityMap) ? {} : { identityMap: clone(options.identityMap) }), ...(hasOverrides ? { edgeConfigOverrides: options.edgeConfigOverrides } : {}) };
    let vector;
    try { vector = consentToVector(options.consent); } catch { vector = null; }
    if (!vector && !isEdgeConsent(options.consent)) diagnose({ level: "warn", kind: "unsupported-consent", reason: "setConsent carried no Adobe 2.0 collect/personalize value; nothing was applied" });
    else if (!vector) await (mapOpts ? handle.setAdobeConsent?.(options.consent, mapOpts) : handle.setAdobeConsent?.(options.consent));
    else if (typeof handle.setAdobeConsent === "function") await (mapOpts ? handle.setAdobeConsent(options.consent, mapOpts) : handle.setAdobeConsent(options.consent));
    else handle.setConsent(vector);
    return {};
  };

  return function alloy(command, options) {
    switch (command) {
      case "configure": return configure(options);
      case "sendEvent": return sendEvent(options);
      case "setConsent": return setConsent(options);
      case "applyPropositions":
        if (!options || !Array.isArray(options.propositions) || options.propositions.length === 0) return Promise.resolve({ propositions: [] });
        return handle.applyPropositions(options);
      case "subscribeRulesetItems": return handle.subscribeRulesetItems(options);
      // Bug 009: report the page's configured onBeforeEventSend as stock does, merged host-side into a copy of the reply.
      case "getLibraryInfo": return handle.command(command, options).then((r) => withConfigFunctionText(r, { onBeforeEventSend }));
      default: return handle.command(command, options);
    }
  };
}
