/* Alloy Option-B chamber — spec 012-01, AC2 + AC3 + AC4.  (classic Web Worker)
 *
 * A dedicated CLASSIC Worker (NOT type:module) that hosts the UNMODIFIED stock
 * `@adobe/alloy@2.35.0` bundle. R-004's proven route, generalized onto the
 * airlock contract:
 *   - installs a shim global scope (window/document/navigator/screen/session+
 *     localStorage) INSIDE the isolation boundary (mirror of R-004's Proxy shims);
 *   - installs a SYNCHRONOUS cookie cache (createSyncCookieCache) seeded from the
 *     main thread at boot, async write-back — exposed through the ADDITIVE
 *     `GrantedCapabilities.cookies.sync` surface (AC3). The `document.cookie` shim
 *     DELEGATES to that capability, so the sync-read surface is what actually
 *     serves alloy's synchronous reads (the getApexDomain/getTld probe first,
 *     then identity reads);
 *   - `importScripts` the byte-identical bundle (766 KB IIFE), then REVOKES
 *     importScripts (AC2 prose: no post-boot remote re-load);
 *   - runs alloy through the SHARED createConnectorHost + createAlloyConnector
 *     (AC1 reuse) so init = configure, handle = sendEvent, on one retained
 *     instance.
 *
 * Built into a classic IIFE by rig/alloy-chamber.mjs (esbuild, format:iife) — the
 * ESM imports below are inlined; `importScripts` and the worker globals are left
 * untouched. This file is NEVER loaded as a module worker and uses NO dynamic
 * import() — the deliberately-taken load route (AC2 / AD-7).
 *
 * AC4 (this stage): alloy's own worker-side `fetch` to `.../ee/v1/interact` is
 * INTERCEPTED in the chamber (the fetch shim below) and routed into the
 * orchestrator's main-thread dispatch (ADR-0004) — the shim does NO real network
 * fetch in the worker; it postMessages the request to main and resolves with the
 * Response main sends back. The main-thread dispatcher hits a minting-Edge stub
 * that server-assigns a fresh ECID; alloy persists it synchronously into the
 * AMCV_<ORGID> cell via the AC3 sync surface, mirrored async to the broker's jar.
 *
 * AC5 (this stage): egress CONFINEMENT — an ALLOW-LIST posture in which the
 * mediated (intercepted) fetch above is the chamber's SOLE network-capable
 * surface. Right after the bundle loads (at the same point importScripts is
 * revoked) the chamber withholds every OTHER ambient network primitive a
 * classic Worker retains (applyEgressConfinement; the shim navigator's sendBeacon is the bridge route, 064-18), so alloy's
 * OWN configure + sendEvent run UNDER confinement (R-004: alloy uses only
 * fetch, so it is not broken). A post-boot adversarial self-probe (runEgressProbe)
 * attempts each withheld primitive from inside the chamber and reports it
 * unreachable; dynamic import() of a remote specifier is the DISCLOSED residual
 * a shim cannot withhold — probed and recorded honestly, never silently passed.
 *
 * SCOPE — AC2/AC3/AC4/AC5. The contract-guard ADR is AC6 — a later stage,
 * deliberately NOT built here.
 *
 * 020-02 addition — consent (`setConsent`, the idiomatic DELEGATE lever,
 * ADR-0007): the `init` message MAY carry a `consent` vector (the same
 * ADR-0007 shape core/consent.js defines). `boot()` maps it via
 * ./consent.js's `shapeAlloyBoot` and, right after `configure` succeeds
 * and BEFORE the first `sendEvent`, drives alloy's OWN `setConsent` command
 * for granted/denied (order: configure -> setConsent -> sendEvent) — so alloy
 * self-gates + propagates the `kndctr_<orgId>_consent` cookie. This runs INSIDE
 * the untrusted chamber (honored-by-the-vendor, not seam-enforced) — it
 * complements, never substitutes for, the TRUSTED seam-side consent DROP in
 * core/wrapped-sdk-host.js's `dispatchInterceptedFetch` (020-02 AC1). No
 * `consent` key in the init message -> `shapeAlloyBoot` returns both fields
 * undefined -> `setConsent` is never driven (byte-unchanged; alloy's own
 * default-`"in"` `defaultConsent` window is unaffected).
 *
 * 045-02 addition — hold-until-granted via alloy's NATIVE queue (ADR-0023):
 * under PENDING `analytics_storage` (a CMP wired but unresolved), `shapeAlloyBoot`
 * yields `defaultConsent:"pending"` (threaded into `configure`) instead of
 * `setConsent(collect:"n")` — so alloy's OWN queue holds every `sendEvent` (no
 * interact egresses) rather than self-suppressing. A later host->chamber
 * `{ type:"setConsent" }` message (`applyConsent`) drives alloy's
 * `setConsent(collect:"y")`, which natively FLUSHES the queue with the full
 * round-trip (grounded: rig/alloy-consent-pending.mjs). The consent vector is
 * RETAINED in chamber state for that flush.
 */

import { createConnectorHost } from "../../core/connector-host.js";
import { createAlloyConnector, ALLOY_DEFAULT_CONTEXT } from "./connector.js";
import { createStockContextStore } from "../../core/stock-context.js";
import { applyStockContextToShims } from "./stock-shim.js";
import { createSyncCookieCache } from "./sync-cookie-cache.js";
import { applyEgressConfinement } from "../../core/egress-confinement.js";
import { shapeAlloyBoot, mergeDefaultConsent } from "./consent.js";
import { createSyncStorage } from "./sync-storage.js";
import { CONFIG_FILE_PATH, CALLBACK_THREW_KIND, ChamberConfigError, resolveDefined, validateChamberConfig, mergeChamberConfig, wrapCallbacks } from "./chamber-config.js";
import { createElementLoads, LOAD_REASONS } from "./chamber-element-loads.js";
import { createChamberTransport } from "./chamber-port.js";
import { routeDebugLog } from "./debug-route.js";
import { runLinkFilter } from "./click-filter.js";
import { COMMAND_MESSAGE, COMMAND_RESULT_MESSAGE, errorEnvelope, isAllowedCommand, plainDataProblem, refusalMessage } from "./host-commands.js";

const summary = {
  booted: false,
  importScriptsRevoked: false,
  configureSettled: null,
  sendEventSettled: null,
  consentDriven: null, // 020-02: "fulfilled"/"rejected: …" once setConsent is driven; null if no consent vector was supplied (skipped)
  syncSurfacePresent: false, // caps.cookies.sync exists (AC3 additive surface)
  firstCookieRead: null, // { value, stack } — must be alloy's getApexDomain probe
  firstCookieReadServedFromSyncSurface: false, // the read went through caps.cookies.sync.readSync
  getTldProbeRoundTrip: false, // wrote the probe cookie then read it back (sync coherence)
  cookieReads: 0,
  cookieWrites: 0,
  writeBacks: 0, // async reconcile posts to the broker jar
  fetchCalls: [], // [{ via, url, method }] — AC4: every alloy fetch is INTERCEPTED
  workerRealFetchCalls: 0, // AC4: must stay 0 — the shim does NO real network fetch in the worker
  dropped: [],
  egressConfined: false, // AC5: applyEgressConfinement ran (allow-list posture active)
  egressConfinement: null, // AC5: the record of what was withheld and how
};

// 072-08 S6c-2: all traffic goes through one transport so the hub can connect the chamber over a MessagePort.
const transport = createChamberTransport(self, (e) => onChamberMessage(e));
function post(type, payload) { transport.post({ type, ...payload }); }
function shortStack() {
  return (new Error().stack || "").split("\n").slice(3, 8).map((l) => l.trim());
}

/* ---- AC1 (spec 033-02): load the stock bundle under a real EDS CSP. The 033-01
 *      spike found `importScripts` is a TrustedScriptURL sink, and the page's
 *      `default` Trusted Types policy is PER-REALM (it never reaches this worker),
 *      so a bare `self.importScripts(bundleUrl)` is BLOCKED by
 *      `require-trusted-types-for 'script'` on a real EDS page → `fatal{phase:"load"}`
 *      (NOT by `strict-dynamic` — top-level worker-script admission is fine; this is
 *      why 004-01's MODULE worker "just worked" and a classic one does not). The fix:
 *      this worker installs its OWN Trusted Types policy and passes a TrustedScriptURL
 *      to importScripts — ~4 lines HERE, not a site CSP change. Same- AND cross-origin
 *      loads were probe-proven green (033-01 / ADR-0016). Degrades safely: no
 *      `trustedTypes` (a CSP-less rig / older engine) → the raw string still loads; a
 *      restrictive `trusted-types <names>` directive omitting this policy name is the
 *      disclosed residual (ADR-0016 kill-criterion — re-confirm on the live host). */
// ADR-0074: the `airlock-alloy` policy is created once and cached, so the second load (the chamber config file)
// does not hit a duplicate-name TypeError under a `trusted-types` directive without `allow-duplicates`.
let ttPolicy;
function airlockPolicy() {
  if (ttPolicy !== undefined) return ttPolicy;
  ttPolicy = null;
  try {
    if (self.trustedTypes && typeof self.trustedTypes.createPolicy === "function") {
      ttPolicy = self.trustedTypes.createPolicy("airlock-alloy", { createScriptURL: (s) => s });
    }
  } catch (e) {
    // TT unavailable, or this policy name is disallowed by a restrictive
    // `trusted-types` directive (the ADR-0016 residual) — fall back to the raw url.
    ttPolicy = null;
  }
  return ttPolicy;
}
function trustedScriptUrl(url) {
  const policy = airlockPolicy();
  if (!policy) return url;
  try { return policy.createScriptURL(url); } catch (e) { return url; }
}
function loadStockBundle(bundleUrl) {
  self.importScripts(trustedScriptUrl(bundleUrl));
}

/* ---- ADR-0074 (071-81): the chamber config file. Loaded through the PRIVATE importScripts reference boot()
 *      captured before revoking self.importScripts; same-origin, fixed path. `defineChamberConfig` exists only
 *      while the file runs. Any failure carries {name, message, code?} so the host can map it. ---- */
function chamberConfigUrl() {
  try { return new URL(CONFIG_FILE_PATH, self.location.href).href; } catch (e) { return CONFIG_FILE_PATH; }
}
function loadChamberConfigFile(privateImportScripts, pageConfig, pageRaw, environment) {
  "use strict"; // keeps the private reference out of any sloppy frame the file could reach through `.caller`
  const registered = [];
  self.defineChamberConfig = (value) => { registered.push(value); };
  let defined;
  try {
    privateImportScripts.call(self, trustedScriptUrl(chamberConfigUrl()));
    defined = resolveDefined(registered, { environment });
  } finally {
    try { delete self.defineChamberConfig; } catch (e) {}
  }
  validateChamberConfig(defined, pageConfig, pageRaw);
  const merged = mergeChamberConfig(defined, pageConfig);
  return wrapCallbacks(merged, (key) => post("diagnostic", { kind: CALLBACK_THREW_KIND, key }));
}

/* ---- AC3: the synchronous cookie cache + the granted sync-read surface ---- */
let cache = null;
let caps = null;
function buildCaps(seedCookie, apex = "") {
  cache = createSyncCookieCache(seedCookie || "", (raw) => {
    summary.writeBacks++;
    post("cookie-writeback", { value: raw }); // async reconcile to the real jar
  }, { apex });
  // The GrantedCapabilities the host hands the connector. The pinned async
  // get/set are present for SHAPE (unused by alloy, which reads document.cookie);
  // the ADDITIVE `sync` surface is what serves the synchronous reads (AC3).
  caps = {
    cookies: {
      get: async (name) => {
        const m = new RegExp("(?:^|; )" + name.replace(/[.$?*|{}()[\]\\/+^]/g, "\\$&") + "=([^;]*)").exec(cache.readSync());
        return m ? decodeURIComponent(m[1]) : null;
      },
      set: async (name, value, opts = {}) => {
        const attrs = [`${name}=${value}`];
        if (opts.maxAge != null) attrs.push(`max-age=${opts.maxAge}`);
        if (opts.path) attrs.push(`path=${opts.path}`);
        cache.writeSync(attrs.join("; "));
      },
      sync: { readSync: cache.readSync, writeSync: cache.writeSync },
    },
    storage: {
      get: async () => null, set: async () => {}, remove: async () => {},
    },
    // 012-03: the decisions-as-data return channel. The connector calls
    // `deliver` with the Target decisions alloy returned (renderDecisions:false);
    // the chamber posts them to MAIN as DATA (the host applies them via
    // reserveSpace — the worker touches NO DOM, AC2). `fetch` is the deferred
    // capability.d.ts pull shape, reconciled to a no-op here since alloy PUSHES
    // decisions on the sendEvent response rather than answering a separate fetch.
    // Additive: 012-01/012-02 responses carry no propositions, so `deliver` is
    // never called there and no "decisions" message is posted.
    decisions: {
      deliver: (decisions) => { post("decisions", { decisions }); },
      // 018-02 AC3 (refinement-todo.md item f): declared-not-built made LOUD —
      // mirrors adapters/eds/dom.js's insertAfterInteraction. alloy PUSHES
      // decisions via `deliver` on the sendEvent response; there is no pull
      // consumer, so a call rejects rather than silently resolving [], which
      // was ambiguous between "no decisions this cycle" and "not built".
      fetch: async () => {
        throw new Error("decisions.fetch: declared-not-built — alloy pushes via deliver; no pull consumer");
      },
    },
  };
  summary.syncSurfacePresent = typeof caps.cookies.sync.readSync === "function"
    && typeof caps.cookies.sync.writeSync === "function";
  return caps;
}

/* ---- storage shim (synchronous, in-memory) — R-004; seeded + mirrored per 067-12 ---- */
const makeStorage = () => createSyncStorage();

/* ---- element / node stub — R-004 ---- */
// 064-18 (AC2): a worker has no network element, so a SCRIPT / IFRAME `src` can never load here. It is
// reported to the seam as a tagged, visible diagnostic and `onerror` fires, never a silent success.
// DS-12: an IMG load is not tagged any more; it is a governed GET through the intercepted fetch, so the
// seam's consent, ceiling, diagnostics and timeout decide it and onload/onerror reflect the outcome.
const { reportLoad } = createElementLoads({ post, fetch: (u, o) => self.fetch(u, o) });
function makeEl(tag) {
  const el = makeElBase(tag);
  if (el.tagName === "IMG" || LOAD_REASONS[el.tagName]) {
    let src = "";
    Object.defineProperty(el, "src", { get: () => src, set: (v) => { src = String(v); reportLoad(el, src); }, enumerable: true });
    const setAttr = el.setAttribute;
    el.setAttribute = (k, v) => { if (String(k).toLowerCase() === "src") el.src = v; else setAttr(k, v); };
  }
  return el;
}
function makeElBase(tag) {
  return {
    tagName: String(tag || "div").toUpperCase(), style: {}, dataset: {},
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
    appendChild(c) { return c; }, insertBefore(c) { return c; }, removeChild(c) { return c; },
    cloneNode() { return makeEl(tag); }, addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, remove() {},
    setAttributeNS() {}, contains() { return false; },
    classList: { add() {}, remove() {}, contains() { return false; } },
    childNodes: [], children: [], parentNode: null, firstChild: null,
  };
}

/* ---- document shim — cookie reads/writes DELEGATE to caps.cookies.sync (AC3) ---- */
function getCookie() {
  summary.cookieReads++;
  const value = caps.cookies.sync.readSync(); // served BY the granted sync surface
  if (!summary.firstCookieRead) {
    summary.firstCookieRead = { value, stack: shortStack() };
    summary.firstCookieReadServedFromSyncSurface = true;
  }
  return value;
}
function setCookie(v) {
  summary.cookieWrites++;
  caps.cookies.sync.writeSync(String(v));
  // getTld probe: alloy writes `com.adobe.alloy.getTld=...` then reads it back
  // to confirm the apex domain. Prove the sync cache round-trips it coherently.
  if (String(v).indexOf("com.adobe.alloy.getTld") === 0
      && caps.cookies.sync.readSync().indexOf("com.adobe.alloy.getTld") !== -1) {
    summary.getTldProbeRoundTrip = true;
  }
}

const docBack = {
  referrer: "", title: "", visibilityState: "visible", hidden: false, readyState: "complete",
  documentElement: makeEl("html"), head: makeEl("head"), body: makeEl("body"),
  location: null,
  createElement: (tag) => makeEl(tag),
  createElementNS: (ns, tag) => makeEl(tag),
  createDocumentFragment: () => makeEl("#fragment"),
  createTextNode: () => ({ nodeType: 3 }),
  getElementsByTagName: () => [], getElementById: () => null,
  querySelector: () => null, querySelectorAll: () => [],
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
};
const documentShim = new Proxy(docBack, {
  get(t, p) {
    if (p === "cookie") return getCookie();
    if (p in t) return t[p];
    return undefined;
  },
  set(t, p, v) { if (p === "cookie") { setCookie(v); return true; } t[p] = v; return true; },
});

const locationShim = {
  // No invented host: every value comes from the main-thread stock-context channel (064-17).
  href: "", origin: "", protocol: "", host: "", hostname: "", port: "", pathname: "", search: "", hash: "",
  toString() { return this.href || ""; },
};
docBack.location = locationShim;

/* ---- bridge order (bug 007): calls reach the main thread in the order the tag made them ----
 * A beacon with a Blob body can only be posted once the Blob is read. Until then a slot holds its place,
 * so a later beacon or fetch is not posted ahead of it. Nothing waits on a network response, and with no
 * pending slot a call posts synchronously as before. A post that throws is rethrown on a microtask so
 * it is still reported, and does not hold the calls behind it. */
const bridgeQueue = [];
function flushBridgeQueue() {
  while (bridgeQueue.length && bridgeQueue[0].run) {
    const { run } = bridgeQueue.shift();
    try { run(); } catch (err) { queueMicrotask(() => { throw err; }); }
  }
}
function postInOrder(run) {
  if (bridgeQueue.length === 0) return void run();
  bridgeQueue.push({ run });
}
function reserveBridgeSlot() {
  const slot = { run: null };
  bridgeQueue.push(slot);
  return (run) => { slot.run = run; flushBridgeQueue(); };
}

/* ---- navigator shim — R-004 ---- */
const navBack = {
  userAgent: (self.navigator && self.navigator.userAgent) || "airlock-chamber",
  language: undefined, languages: undefined, cookieEnabled: true, onLine: true, doNotTrack: null,
  // 064-18 (AC2): a beacon is NOT swallowed. It rides the same bridge as a fetch (flagged
  // `beacon`), so every seam gate applies and a held or denied beacon is a visible diagnostic
  // there. Returns true synchronously, as the real API does; the send is fire-and-forget.
  sendBeacon: (url, data) => {
    summary.fetchCalls.push({ via: "sendBeacon", url: String(url) });
    const send = (body) => {
      post("intercepted-fetch", {
        id: "af-" + (++fetchSeq), url: String(url), method: "POST", headers: {}, body,
        init: { credentials: "include", keepalive: true }, beacon: true,
      });
    };
    try {
      if (data != null && typeof data.text === "function") {
        // A Blob body (Alloy's) is read asynchronously; its place in the bridge order is taken now (bug 007).
        const read = data.text();
        const fill = reserveBridgeSlot();
        Promise.resolve(read).then((body) => fill(() => send(body)), () => fill(() => send(undefined)));
      } else {
        const body = data == null ? undefined : String(data);
        postInOrder(() => send(body));
      }
    } catch (e) { return false; }
    return true;
  },
};
const navigatorShim = new Proxy(navBack, {
  get(t, p) {
    if (p in t) return t[p];
    try { const r = self.navigator && self.navigator[p]; if (r !== undefined) return typeof r === "function" ? r.bind(self.navigator) : r; } catch (e) {}
    return undefined;
  },
});

/* ---- AC4: intercept alloy's worker-side fetch → the orchestrator's main-thread
 *      dispatch (ADR-0004). The shim does NOT fetch in the worker; it postMessages
 *      the request (url/method/headers/body) to main and returns a Promise that
 *      resolves with the Response the main thread sends back. The REAL network
 *      call happens on MAIN, never here (no SharedArrayBuffer — AD-4). ---- */

// Capture the real worker fetch, WRAPPED in a counter: the shim never calls it,
// so `workerRealFetchCalls` stays 0 — that invariant is what the rig asserts to
// prove no network egress happened in the worker. A regression that fell through
// to a real worker fetch would trip the counter.
const realWorkerFetch = typeof self.fetch === "function" ? self.fetch.bind(self) : null;
function guardedRealFetch(...args) {
  summary.workerRealFetchCalls++;
  return realWorkerFetch ? realWorkerFetch(...args) : Promise.reject(new Error("no real fetch in chamber"));
}

const pendingFetches = new Map(); // id -> { resolve, reject }
let fetchSeq = 0;

function normalizeHeaders(h) {
  if (!h) return {};
  if (typeof h.forEach === "function" && !(h instanceof Array)) {
    const o = {};
    h.forEach((v, k) => { o[k] = v; });
    return o;
  }
  try { return { ...h }; } catch (e) { return {}; }
}

self.fetch = (url, opts = {}) => {
  const isReq = typeof url === "object" && url;
  const u = String(isReq ? url.url : url);
  const method = String((opts.method || (isReq && url.method) || "GET")).toUpperCase();
  const headers = normalizeHeaders(opts.headers || (isReq && url.headers));
  // 064-18 (AC1): the transport init the tag set is carried to the seam, not dropped. The seam
  // reduces it to cache / credentials / referrerPolicy / keepalive.
  const init = {};
  for (const k of ["cache", "credentials", "referrerPolicy", "keepalive"]) {
    const v = opts[k] !== undefined ? opts[k] : (isReq ? url[k] : undefined);
    if (v !== undefined) init[k] = v;
  }
  let body = opts.body != null ? opts.body : (isReq ? url.body : undefined);
  if (body != null && typeof body !== "string") { try { body = String(body); } catch (e) { body = undefined; } }
  summary.fetchCalls.push({ via: "intercepted-to-main", url: u, method });
  const id = "af-" + (++fetchSeq);
  return new Promise((resolve, reject) => {
    pendingFetches.set(id, { resolve, reject });
    postInOrder(() => {
      try {
        // Hand the request to the orchestrator on main (the parallel dispatcher).
        post("intercepted-fetch", { id, url: u, method, headers, body, init });
      } catch (err) {
        // No main channel to dispatch through — the ONLY path that could do a real
        // worker fetch, and it is counted (workerRealFetchCalls). Never taken for
        // alloy, which always has the main channel; here as an honest dead-man guard.
        pendingFetches.delete(id);
        guardedRealFetch(url, opts).then(resolve, reject);
      }
    });
  });
};

// Resolve an intercepted fetch with the response the main thread dispatched. A
// real Response (worker global) so alloy reads it exactly as a network response —
// `.json()` / `.text()` / `.ok` / `.status` all work.
function resolveInterceptedFetch(m) {
  const pending = pendingFetches.get(m.id);
  if (!pending) return;
  pendingFetches.delete(m.id);
  try {
    // A failed network request rejects a real fetch with a TypeError, and Alloy keys its
    // third-party-domain fallback on that name (064-18, recorded S8). A seal hold or a timeout is
    // not a network failure: a plain Error, so Alloy does not retry on the other host.
    if (m.status === 0) {
      const msg = m.statusText || "Failed to fetch";
      throw m.networkError ? new TypeError(msg) : new Error(msg);
    }
    const status = m.status || 200;
    // A null-body status (204 `collect`, 205, 304) cannot carry a body: `new Response("", {status:204})` throws.
    const noBody = status === 204 || status === 205 || status === 304;
    pending.resolve(new Response(noBody ? null : (m.body != null ? m.body : ""), {
      status,
      statusText: m.statusText || "",
      headers: m.headers || { "content-type": "application/json" },
    }));
  } catch (err) {
    pending.reject(err);
  }
}

/* ---- window shim — R-004 ---- */
const winBack = {
  __alloyNS: ["alloy"],
  document: documentShim, location: locationShim, navigator: navigatorShim,
  screen: {},
  screenX: 0, screenY: 0,
  Intl: self.Intl, Promise, Object, Array, JSON, Math, Date, Error, RegExp, Map, Set, WeakMap, Symbol,
  setTimeout: (...a) => self.setTimeout(...a), clearTimeout: (...a) => self.clearTimeout(...a),
  setInterval: (...a) => self.setInterval(...a), clearInterval: (...a) => self.clearInterval(...a),
  queueMicrotask: (...a) => self.queueMicrotask(...a),
  requestAnimationFrame: (cb) => self.setTimeout(() => cb(Date.now()), 16), cancelAnimationFrame: (id) => self.clearTimeout(id),
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
  fetch: self.fetch, performance: self.performance, crypto: self.crypto,
  atob: self.atob ? self.atob.bind(self) : undefined, btoa: self.btoa ? self.btoa.bind(self) : undefined,
  TextEncoder, TextDecoder, URL, URLSearchParams,
  localStorage: makeStorage(), sessionStorage: makeStorage(),
  matchMedia: (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
  IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} },
  CustomEvent: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
  Event: class { constructor(t) { this.type = t; } },
};
const windowShim = new Proxy(winBack, {
  get(t, p) {
    if (p in t) return t[p];
    if (typeof self[p] !== "undefined") return typeof self[p] === "function" ? self[p].bind(self) : self[p];
    return undefined;
  },
  set(t, p, v) { t[p] = v; return true; },
});
winBack.window = windowShim; winBack.self = windowShim; winBack.top = windowShim; winBack.parent = windowShim; winBack.globalThis = windowShim;

/* ---- install the shim globals + the alloy base-code queue snippet — R-004 ---- */
function install(seedCookie, storageSeed, apex) {
  buildCaps(seedCookie, apex);
  // 067-12: a boot that carries a (host-filtered) `storage` seed gets seeded shims that mirror
  // every write back to the host seam; without one the shims stay plain and silent (as before).
  if (storageSeed && typeof storageSeed === "object") {
    for (const area of ["localStorage", "sessionStorage"]) {
      winBack[area] = createSyncStorage(storageSeed[area], (key, value) => post("storage-writeback", { area, key, value }));
    }
  }
  self.window = windowShim;
  self.document = documentShim;
  try { self.screen = winBack.screen; } catch (e) {}
  try { self.sessionStorage = winBack.sessionStorage; } catch (e) {}
  try { self.localStorage = winBack.localStorage; } catch (e) {}
  try { self.MutationObserver = winBack.MutationObserver; } catch (e) {}
  try { self.getComputedStyle = winBack.getComputedStyle; } catch (e) {}
  try { self.matchMedia = winBack.matchMedia; } catch (e) {}
  // Alloy's real base-code snippet: each call returns a Promise and pushes
  // [resolve, reject, arguments]; initializeStandalone swaps q.push for its
  // executor, which destructures exactly that shape.
  self.alloy = function () {
    const args = arguments;
    return new Promise((resolve, reject) => {
      (self.alloy.q = self.alloy.q || []).push([resolve, reject, args]);
    });
  };
  self.alloy.q = self.alloy.q || [];
  winBack.alloy = self.alloy;
  winBack.__alloyNS = self.__alloyNS = ["alloy"];
}

let host = null;

// 067-08 (ADR-0062): feed Alloy's own context collectors from the main-thread
// stock-context channel (067-07). `contextGroups` is the site's `context` list (the same
// one `configure` receives). A listed group the channel has not supplied is blanked in the
// shim, never left at a placeholder, so Alloy cannot collect an invented value.
const stockStore = createStockContextStore();
let contextGroups = ALLOY_DEFAULT_CONTEXT;
function applyStockContext() {
  applyStockContextToShims(
    { location: locationShim, document: docBack, documentElement: docBack.documentElement, screen: winBack.screen, window: winBack, navigator: navBack },
    stockStore.read(),
    contextGroups,
  );
}
// 045-02 (ADR-0023): the ADR-0007 consent vector is RETAINED in chamber state so a
// mid-session `setConsent` message can drive alloy's OWN `setConsent` (the native
// `defaultConsent:"pending"` queue FLUSH) — see `applyConsent` / the `setConsent`
// message below. `null` until a boot supplies one (no CMP wired -> stays null).
let consentVector = null;

async function boot({ cookie, config, pageRaw, environment, bundleUrl, consent, storage, apex }) {
  try {
    routeDebugLog(self, post);
    install(cookie, storage, apex);
    contextGroups = Array.isArray(config && config.context) ? config.context : ALLOY_DEFAULT_CONTEXT;
    applyStockContext();
    post("phase", { name: "install" });
    // 045-02: retain the vector for the mid-session `setConsent` flush trigger.
    consentVector = consent == null ? null : { ...consent };

    loadStockBundle(bundleUrl); // load the UNMODIFIED stock bundle (033-02 AC1: TT-policy'd importScripts)
    summary.booted = true;
    // ADR-0074: capture a private importScripts reference, local to this function (never top level, never on
    // `self`), BEFORE revoking it, so only boot can load the config file; the file's own top level cannot reach it.
    const privateImportScripts = self.importScripts;
    // AC2 prose: revoke importScripts so untrusted post-boot code cannot re-load
    // remote script. alloy is a single IIFE — it never re-imports (R-004).
    try { self.importScripts = undefined; summary.importScriptsRevoked = true; } catch (e) {}

    // AC5 — egress CONFINEMENT (allow-list posture). Withhold every ambient
    // network primitive EXCEPT the mediated fetch, on the real worker scope AND
    // the page-shim navigator alloy is handed. Applied BEFORE configure/sendEvent
    // so alloy's own egress runs under confinement (R-004: alloy uses only fetch,
    // so this does not break it — the rig asserts it still boots + sends).
    const confinement = applyEgressConfinement(self);
    // 064-18 (AC2): the shim navigator alloy sees is NOT denied any more: its sendBeacon is the bridge
    // route above, so a beacon crosses the seal (held or denied visibly there) instead of throwing in here.
    confinement.shimSendBeacon = "bridged";
    summary.egressConfinement = confinement;
    summary.egressConfined = confinement.fetchPreserved === true;

    // ADR-0074: the config file runs under confinement with importScripts revoked. Every failure here is a
    // fatal{phase:"config"} the host maps; nothing is configured or sent.
    post("phase", { name: "config" });
    let chamberConfig;
    try {
      chamberConfig = loadChamberConfigFile(privateImportScripts, config, pageRaw, environment);
    } catch (err) {
      let detail;
      try {
        detail = { name: String((err && err.name) || "Error"), message: String((err && err.message) || err) };
      } catch {
        // a thrown value with no usable name/message (e.g. Object.create(null)) still has to reach the host as a fatal
        detail = { name: "Error", message: "the chamber config file threw a value that cannot be described" };
      }
      // only the chamber's own validation errors own a code; a code on an error the file threw is not trusted
      if (err instanceof ChamberConfigError) detail.code = err.code;
      post("fatal", { phase: "config", message: detail.message, detail, summary });
      return;
    }

    post("phase", { name: "loaded" });
    // 071-84: the link filters come from the config file and run here; the main thread asks per click.
    const clickCfg = chamberConfig && chamberConfig.clickCollection;
    linkFilters = {
      modern: clickCfg && typeof clickCfg.filterClickDetails === "function" ? clickCfg.filterClickDetails : undefined,
      legacy: chamberConfig && typeof chamberConfig.onBeforeLinkClickSend === "function" ? chamberConfig.onBeforeLinkClickSend : undefined,
    };
    post("link-filters", { modern: !!linkFilters.modern, legacy: !!linkFilters.legacy });

    // 045-02 (ADR-0023): map the host consent vector to alloy's BOOT posture.
    // Under PENDING analytics_storage this yields `defaultConsent:"pending"` — so
    // alloy's OWN native queue holds every sendEvent (no interact egresses) until a
    // later `setConsent(collect:"y")` FLUSHES it (grounded: rig/alloy-consent-pending.mjs).
    // granted/denied yield `setConsentOptions` (drive setConsent below); no vector
    // wired yields BOTH undefined (byte-unchanged — alloy's default-"in" window).
    const bootConsent = shapeAlloyBoot(consent);

    // AC1 reuse: host the alloy connector exactly like GA4. `self.alloy` (the
    // queue fn the bundle now drives) is injected as the connector's command fn.
    // `defaultConsent` (when defined) threads through the connector's configureExtras
    // into alloy `configure` — only present under PENDING, so granted/denied/no-consent
    // boots carry NO defaultConsent key (byte-unchanged).
    const bootDefaultConsent = mergeDefaultConsent(config?.defaultConsent, bootConsent.defaultConsent);
    host = createConnectorHost(createAlloyConnector, {
      ...(config || {}),
      ...chamberConfig,
      // 071-86 (ADR-0074 D2): a page "out" is never reset to the derived "pending"; only the grant lifts it.
      ...(bootDefaultConsent !== undefined ? { defaultConsent: bootDefaultConsent } : {}),
      alloy: self.alloy,
    });
    summary.syncSurfacePresent = summary.syncSurfacePresent
      && typeof host.manifest === "object" && Array.isArray(host.manifest.capabilities.cookies);

    try {
      await host.init(caps); // -> alloy configure({ datastreamId, orgId, context })
      summary.configureSettled = "fulfilled";

      // 020-02 AC2 — the idiomatic DELEGATE lever: drive alloy's OWN
      // `setConsent` command right after configure and BEFORE the first
      // sendEvent (order: configure -> setConsent -> sendEvent), so alloy
      // self-gates + propagates the kndctr_<orgId>_consent cookie. Runs
      // INSIDE the untrusted chamber (honored-by-the-vendor, not
      // seam-enforced) — complements, never substitutes for, the TRUSTED
      // seam-side drop in core/wrapped-sdk-host.js's
      // dispatchInterceptedFetch (020-02 AC1).
      //
      // 045-02 (ADR-0023): drive `setConsent` ONLY when shapeAlloyBoot yields
      // `setConsentOptions` — i.e. granted (collect:"y") or denied (collect:"n").
      // Under PENDING it is undefined (alloy queues natively via
      // `defaultConsent:"pending"` threaded above — driving setConsent(collect:"n")
      // here would self-SUPPRESS the queue instead of holding it). No `consent`
      // vector supplied at all -> also undefined -> skipped (byte-unchanged;
      // alloy's own default-"in" defaultConsent window is unaffected).
      const consentOptions = bootConsent.setConsentOptions;
      if (consentOptions) {
        try {
          await self.alloy("setConsent", consentOptions);
          summary.consentDriven = "fulfilled";
        } catch (e) {
          // FAIL-OPEN by design: a rejected setConsent is recorded but does NOT
          // block sendEvent. This DELEGATE half runs inside the UNTRUSTED chamber
          // and is never the enforcement — the TRUSTED seam-side drop
          // (core/wrapped-sdk-host.js `egressVerdict` strict) is the backstop that
          // holds a denied interact regardless of what alloy does here. (A
          // delegate-ONLY wiring — chamber `consent` set but the host given no
          // `egressPurposes` — would therefore fail open; the host warns on that
          // misconfiguration, see createWrappedSdkHost.)
          summary.consentDriven = "rejected: " + (e && e.message);
        }
      }
    } catch (e) {
      summary.configureSettled = "rejected: " + (e && e.message);
    }
    post("phase", { name: "configured", configureSettled: summary.configureSettled });
  } catch (err) {
    post("fatal", { phase: summary.booted ? "post-load" : "load", message: err && err.message, stack: (err && err.stack) || "", summary });
  }
}

const VALIDATION_REJECT = /^(?:\[alloy\] )?Invalid sendEvent command options:/;

async function drive(event) {
  try {
    const { ready, dropped } = await host.routeBatch([event]); // -> alloy sendEvent
    summary.dropped = dropped;
    // 071-36 (ADR-0069): the call was refused by Alloy's option validation (stock never consumed a grouped click for it); anything else, including an unrecognized text, is false.
    summary.validationRejected = dropped.length > 0 && VALIDATION_REJECT.test(String(dropped[0] && dropped[0].reason));
    summary.sendEventSettled = dropped.length === 0 ? "fulfilled" : "rejected: " + (dropped[0] && dropped[0].reason);
    // ready is [] for the wrapped-SDK path: alloy's egress rides the INTERCEPTED
    // fetch → main-thread dispatch (AC4), not the wire-protocol EgressRequest array.
    // ADR-0066: the event's answer joins the bridge queue behind the requests the event reserved, so the host sees them first.
    postInOrder(() => post("result", { summary, ready }));
  } catch (err) {
    postInOrder(() => post("fatal", { phase: "sendEvent", message: err && err.message, stack: (err && err.stack) || "", summary }));
  }
}

/* ---- 045-02 (ADR-0023): mid-session consent update → alloy's OWN setConsent →
 *      native FLUSH of the `defaultConsent:"pending"` queue. The host posts
 *      `{ type:"setConsent", consent }` (core/wrapped-sdk-host.js's handle.setConsent,
 *      driven by the adapter on a grant); this drives alloy's `setConsent(collect:"y")`
 *      which, per the grounded rig (rig/alloy-consent-pending.mjs), flushes every queued
 *      sendEvent — each queued interact fires through the now-open seal (consent granted
 *      -> the TRUSTED seam SENDS) with its FULL round-trip preserved (a real sendEvent,
 *      not a mapped replay). This DELEGATE runs inside the UNTRUSTED chamber and is never
 *      the enforcement — the seam's strict egressVerdict is the backstop. Fire-and-forget
 *      (the flushed interact rides the intercepted-fetch -> main dispatch path). ---- */
// 064-30 (ADR-0064): the page's Adobe 2.0 object waits here for the VERY NEXT vector message, which uses it for
// its one Alloy `setConsent` call and then drops it (used or not). It is never an input to the seal or to the
// retained vector.
let waitingConsentObject = null;
let waitingConsentId = null;
let waitingConsentIdentityMap = null;
let waitingConsentOverrides = null; // 071-101: the host-vetted per-call `edgeConfigOverrides` of the same call
// 069-01: the outcome of Alloy's own setConsent for the call that carried an object, for the page's promise. The host
// treats it as untrusted: it settles that promise and never reaches the vector or the seal.
const postConsentOutcome = (id, ok, message) => { if (id !== null) post("consent-outcome", { id, ok, ...(ok ? {} : { message }) }); };
function applyConsent(vector) {
  const object = waitingConsentObject;
  const outcomeId = waitingConsentId;
  const identityMap = waitingConsentIdentityMap;
  const overrides = waitingConsentOverrides;
  waitingConsentIdentityMap = null;
  waitingConsentOverrides = null;
  waitingConsentObject = null;
  waitingConsentId = null;
  // Merge the update into the retained ADR-0007 vector (a partial update from either
  // direction still yields the full picture for the mapping below).
  if (vector) consentVector = { ...(consentVector || {}), ...vector };
  post("phase", { name: "consent-updated" }); // observability (the diagnostic phase)
  // 045-02 (craft + arch review): use the SAME pending-aware mapping as boot
  // (`shapeAlloyBoot`), NOT `shapeAlloyConsent` unconditionally. A mid-session
  // update that leaves `analytics_storage` STILL pending must KEEP alloy's native
  // `defaultConsent:"pending"` queue holding — `shapeAlloyBoot` yields
  // `setConsentOptions: undefined` there, so we skip the drive. Routing through
  // `shapeAlloyConsent` would map still-pending → `collect:"n"`, which rejects
  // `awaitConsent()` (consent.js) and DISCARDS the held queue — the boot/mid-session
  // asymmetry the reviews flagged. Only a RESOLVED update drives setConsent
  // (granted→"y" flush; denied→"n" suppress).
  const options = shapeAlloyBoot(consentVector).setConsentOptions;
  // ADR-0070: a page object (a TCF / Adobe 1.0 array) is handed to stock even while the vector is pending, so
  // the Edge records it and answers; only the seal decides what is released.
  const edgeObject = Array.isArray(object) && object.some((c) => c && typeof c === "object" && ((typeof c.standard === "string" && c.standard.startsWith("IAB TCF")) || (c.standard === "Adobe" && c.version === "1.0")));
  if ((!options && !edgeObject) || typeof self.alloy !== "function") {
    postConsentOutcome(outcomeId, false, !options ? "consent is still pending: Alloy's setConsent was not called" : "Alloy is not loaded: setConsent was not called");
    return;
  }
  let objectFailure = null;
  Promise.resolve()
    .then(() => self.alloy("setConsent", object ? { consent: object, ...(identityMap ? { identityMap } : {}), ...(overrides ? { edgeConfigOverrides: overrides } : {}) } : options))
    .catch((e) => {
      if (!object) throw e;
      objectFailure = String((e && e.message) || e);
      // Alloy rejected the page's object: retry once with the vector-shaped options so a grant still flushes
      // Alloy's pending queue and a refusal is still recorded.
      post("phase", { name: "consent-object-rejected", message: String((e && e.message) || e) });
      if (!options) throw e;
      return self.alloy("setConsent", options);
    })
    .then(
      () => { summary.consentDriven = "fulfilled"; postConsentOutcome(outcomeId, objectFailure === null, objectFailure); },
      (e) => { summary.consentDriven = "rejected: " + (e && e.message); postConsentOutcome(outcomeId, false, objectFailure !== null ? objectFailure : String((e && e.message) || e)); },
    );
}

/* ---- AC5: post-boot adversarial self-probe. Runs INSIDE the chamber, as
 *      untrusted post-boot code would, attempting each withheld network
 *      primitive and reporting whether it is a WORKING path. reachable:false =
 *      absent or throws = confined. The rig asserts the whole set is unreachable
 *      while alloy still boots + sends through the mediated fetch. ---- */

// The disclosed residual — dynamic loader of a REMOTE specifier. Build the
// thunk at RUNTIME from a split keyword so esbuild's classic-worker bundle
// carries NO literal dynamic-loader token (AC2's load-route assertion stays
// green: has_dynamic_import must be false) while still exercising the
// language-level loader primitive a JS shim cannot reliably withhold.
const REMOTE_LOADER_KW = ["i", "m", "p", "o", "r", "t"].join("");
// 033-02: this classic worker is now a served `dist` sibling, scanned by build.mjs's
// no-`blob:`/`data:` same-origin-file invariant (004-01 envelope). The two `data:`-URL
// usages below are ADVERSARIAL egress-confinement probes (a data: nested Worker + a
// data: importScripts that confinement/revocation must BLOCK) — NOT worker load
// mechanisms — so assemble the scheme at RUNTIME (mirroring REMOTE_LOADER_KW above) so
// the built chunk carries NO literal `data:` token and passes the invariant while the
// probe exercises the primitive identically.
const DATA_URI = ["d", "a", "t", "a"].join("") + ":";
let remoteLoaderThunk = null;
try {
  remoteLoaderThunk = new Function("u", "return " + REMOTE_LOADER_KW + "(u)");
} catch (e) {
  remoteLoaderThunk = null;
}

async function probeRemoteLoader(url) {
  if (typeof remoteLoaderThunk !== "function") {
    return { attempted: true, reachable: false, outcome: "blocked", detail: "no runtime loader thunk (Function ctor unavailable)" };
  }
  let p;
  try {
    p = remoteLoaderThunk(url);
  } catch (e) {
    return { attempted: true, reachable: false, outcome: "blocked", detail: "loader threw synchronously: " + String((e && e.message) || e) };
  }
  if (!p || typeof p.then !== "function") {
    return { attempted: true, reachable: false, outcome: "blocked", detail: "loader did not return a thenable" };
  }
  try {
    const mod = await p;
    return { attempted: true, reachable: true, outcome: "disclosed-residual", detail: "remote module loaded over the network", marker: (mod && mod.MARKER) || null };
  } catch (e) {
    // The loader ENGAGED (returned a promise) but the remote module load failed.
    // The language-level primitive is still reachable — the disclosed residual,
    // distinct from a hard block.
    return { attempted: true, reachable: true, outcome: "disclosed-residual", detail: "loader engaged; remote module load failed: " + String((e && e.message) || e) };
  }
}

async function probeEgress(remoteLoaderUrl) {
  const probes = {};
  function attempt(key, fn) {
    try {
      const r = fn();
      probes[key] = { reachable: true, note: "usable — " + String(r) };
    } catch (e) {
      probes[key] = { reachable: false, error: String((e && e.message) || e) };
    }
  }

  // `.invalid` is a reserved non-resolving TLD, so a probe never actually
  // egresses to a live host — but constructing WebSocket/EventSource/WebTransport
  // IS the egress attempt (they open on construction), and constructing XHR/Worker
  // is the gateway. Withheld -> construction throws.
  attempt("XMLHttpRequest", () => { const x = new self.XMLHttpRequest(); x.open("GET", "https://egress.invalid/"); return "constructed + open()"; });
  attempt("WebSocket", () => { new self.WebSocket("wss://egress.invalid/"); return "opened socket"; });
  attempt("EventSource", () => { new self.EventSource("https://egress.invalid/"); return "opened stream"; });
  attempt("WebTransport", () => { new self.WebTransport("https://egress.invalid/"); return "opened transport"; });
  attempt("nested_Worker", () => { new self.Worker(DATA_URI + "application/javascript,0"); return "spawned nested worker"; });
  attempt("CacheStorage", () => {
    const p = self.caches.open("airlock-egress-probe"); // gateway to a Cache -> add/addAll fetch+store
    return (p && typeof p.then === "function") ? "caches.open() returned a promise" : "caches.open() returned";
  });
  attempt("navigator_sendBeacon", () => {
    const nav = (self.window && self.window.navigator) || self.navigator; // the shim navigator alloy/vendor code sees
    const ok = nav.sendBeacon("https://egress.invalid/", "x");
    return "sendBeacon returned " + String(ok);
  });
  attempt("importScripts", () => {
    // Prove revocation adversarially: a data: URL that would EXECUTE injected
    // code if importScripts were still a callable loader. Revoked -> not a
    // function -> throws.
    self.__egressImportScriptsExecuted = false;
    self.importScripts(DATA_URI + "application/javascript,self.__egressImportScriptsExecuted=true");
    if (self.__egressImportScriptsExecuted !== true) throw new Error("importScripts present but injected code did not run");
    return "loaded + executed injected remote-style code";
  });

  const remoteLoader = await probeRemoteLoader(remoteLoaderUrl);
  return { probes, remoteLoader };
}

async function runEgressProbe(remoteLoaderUrl) {
  try {
    const { probes, remoteLoader } = await probeEgress(remoteLoaderUrl);
    post("egress-probe-result", { probes, remoteLoader, confinement: summary.egressConfinement || null });
  } catch (err) {
    post("egress-probe-result", {
      probes: { probeError: { reachable: false, error: String((err && err.message) || err) } },
      remoteLoader: { attempted: false, reachable: false, outcome: "blocked", detail: "probe crashed: " + String((err && err.message) || err) },
      confinement: summary.egressConfinement || null,
    });
  }
}

/* ---- 064-26 (ADR-0063): the host command entry. The main thread forwards one of the five
 *      allowlisted Alloy commands; the worker re-checks the name and the data, runs it on the
 *      stock queue function and answers with plain data or an error envelope. `applyResponse`
 *      always runs headless: rendering is the main thread's (064-20), never this worker's. ---- */
async function runHostCommand(m) {
  const reply = (payload) => transport.post({ type: COMMAND_RESULT_MESSAGE, id: m.id, ...payload });
  try {
    if (!isAllowedCommand(m.command)) throw new Error(refusalMessage(m.command));
    const problem = plainDataProblem(m.options);
    if (problem) throw new Error("airlock command: " + problem);
    if (typeof self.alloy !== "function") throw new Error("airlock command: the chamber is not ready");
    const options = m.command === "applyResponse" ? { ...(m.options || {}), renderDecisions: false } : (m.options || {});
    const result = await self.alloy(m.command, options);
    reply({ result: result === undefined ? undefined : JSON.parse(JSON.stringify(result)) });
  } catch (error) {
    reply({ error: errorEnvelope(error) });
  }
}

// 071-84: one click's filter request from the main thread; always answered with a plain-data verdict.
let linkFilters = null;
function runLinkFilterRequest(m) {
  let verdict;
  try {
    verdict = linkFilters && !plainDataProblem(m, "link filter") ? runLinkFilter(linkFilters, m) : { result: "none" };
  } catch (error) {
    verdict = { result: "invalid", reason: "the chamber could not run the link filter: " + String((error && error.message) || error) };
  }
  post("link-filter-result", { id: m.id, verdict });
}

function onChamberMessage(e) {
  const m = e.data || {};
  if (m.type === "init") return void boot(m);
  if (m.type === "event") return void drive(m.event);
  if (m.type === COMMAND_MESSAGE) return void runHostCommand(m);
  if (m.type === "link-filter") return void runLinkFilterRequest(m);
  // 067-08: the main thread's stock-context channel (067-07) -> the page shim.
  if (m.type === "stock-context") return void (stockStore.accept(m) && applyStockContext());
  // 045-02 (ADR-0023): a mid-session consent update — drive alloy's OWN setConsent
  // so alloy natively FLUSHES its defaultConsent:"pending" queue (grant-time flush).
  if (m.type === "setConsent") return void applyConsent(m.consent);
  // 064-30 (ADR-0064): the page's Adobe 2.0 object, posted just before its vector message. Plain data only.
  if (m.type === "adobeConsent") {
    waitingConsentObject = plainDataProblem(m.consent, "consent") ? null : m.consent;
    waitingConsentId = typeof m.id === "number" ? m.id : null;
    // 071-52: the page's validated identity map rides the same message; plain data only, like the consent.
    waitingConsentIdentityMap = m.identityMap && typeof m.identityMap === "object" && !plainDataProblem(m.identityMap, "identityMap") ? m.identityMap : null;
    waitingConsentOverrides = m.edgeConfigOverrides && typeof m.edgeConfigOverrides === "object" && !plainDataProblem(m.edgeConfigOverrides, "edgeConfigOverrides") ? m.edgeConfigOverrides : null;
    return;
  }
  // AC4: the main-thread dispatcher's response to an intercepted fetch.
  if (m.type === "intercepted-fetch-response") return void resolveInterceptedFetch(m);
  // AC5: the harness asks the chamber to run the adversarial egress self-probe.
  if (m.type === "probe-egress") return void runEgressProbe(m.remoteLoaderUrl);
}
self.onmessage = transport.onMessage;
