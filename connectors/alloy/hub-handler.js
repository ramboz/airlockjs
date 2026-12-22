/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ../../adapters/eds/martech.js for the license notice.
 */
// The Alloy handler hosted in the hub worker (spec 072-08 S6b, ADR-0075). It runs the SAME wrapped-SDK host and the SAME
// DOM-free engine (./engine.js) that bootAlloy runs on main, so the ADR-0070 verdict, the opt-out generations and every
// host seam behave as before. The one change is the transport: the hub has no network, so `egress.dispatch` becomes a round
// trip. The engine's injected `fetch` posts an `egress-req` (reply: true) to main and resolves when the matching `egress-res`
// arrives. The main-side pump RE-RUNS the consent verdict and the endpoint ceiling on its own current state before any fetch,
// so this module adds no way out of the page and no seal bypass: the host's seams still run first, here, in the trusted
// realm in front of the untrusted chamber.
import { createWrappedSdkHost, pickContained } from "../../core/wrapped-sdk-host.js";
import { shapeAlloyConsent } from "./consent.js";
import { resolveConsent } from "../../core/consent.js";
import { claimStockFingerprint } from "../../core/stock-context.js";
import { createAlloyEngine } from "./engine.js";
import { createViewCache, isViewProposition } from "../../adapters/eds/personalization-render.js";
import { hostOf } from "../../core/config-integrity.js";
import { resolveCookieGrant, matchesGrantedName } from "../../core/cookie-scope.js";
import { STORAGE_AREAS, resolveStorageGrant, scopeSeedStorage } from "../../core/storage-scope.js";
import { COMMAND_MESSAGE, COMMAND_RESULT_MESSAGE, isAllowedCommand, plainDataProblem, refusalMessage } from "./host-commands.js";
import {
  ALLOY_EGRESS_PURPOSES, ALLOY_INTERACT_ENDPOINT, ALLOY_KNOWN_HANDLE_TYPES, ALLOY_CONSENT_OPT_OUT, ALLOY_CONSENT_EDGE,
  alloyCookieNames, alloyCookiePurposes, alloyStorageGrant, stockEndpointsForBasePath, allowlistForEdgeDomain, isSafeEdgeBasePath,
} from "./connector.js";

const INIT_KEYS = ["cache", "credentials", "referrerPolicy", "keepalive"];

const MAX_HELD = 200;
const noop = () => {};
const EARLY_CONTEXT_WAIT_MS = 3000; // how long a hello.early init waits for the head's stock context
// A plain {key: value} record as the Storage-like object scopeSeedStorage reads.
const asStore = (rec) => {
  if (!rec || typeof rec !== "object") return null;
  const keys = Object.keys(rec);
  return { length: keys.length, key: (i) => keys[i], getItem: (k) => rec[k] };
};
const isStr = (v) => typeof v === "string" && v.length > 0;

/**
 * The host options bootAlloy derives on main, from the `hello` config the hub is given: the config-integrity pin, the endpoint
 * ceiling, the known handle types, the opt-out/edge consent shapes and the grant-scoped cookie/storage names. Returns null when
 * the config cannot pin a datastream or names an unsafe base path, so the caller fails closed instead of running unpinned.
 */
function hostOptionsFromHello(config) {
  const c = config && typeof config === "object" ? config : {};
  const tenant = isStr(c.datastreamId) ? c.datastreamId : isStr(c.edgeConfigId) ? c.edgeConfigId : null;
  if (!tenant) return null;
  if (c.edgeBasePath !== undefined && !isSafeEdgeBasePath(c.edgeBasePath)) return null;
  const basePath = c.edgeBasePath || "ee";
  const edgeDomainHost = isStr(c.edgeDomain) ? c.edgeDomain : null;
  let ceiling;
  try { ceiling = [...stockEndpointsForBasePath(basePath), ...(edgeDomainHost ? allowlistForEdgeDomain(edgeDomainHost, basePath) : [])]; }
  catch { return null; }
  const migration = c.targetMigrationEnabled === true;
  const storage = alloyStorageGrant(c.orgId, { personalizationStorageEnabled: c.personalizationStorageEnabled === true });
  // A bad page narrowing (outside the stock set, wrong shape) fails closed like the other config errors.
  try {
    resolveCookieGrant(alloyCookieNames(migration), c.cookieGrantNarrowing);
    resolveStorageGrant(storage.names, c.storageGrantNarrowing);
  } catch { return null; }
  return {
    configIntegrity: {
      pinnedHost: hostOf(ALLOY_INTERACT_ENDPOINT),
      extraHosts: ["edge.adobedc.net", ...(edgeDomainHost ? [edgeDomainHost] : [])],
      tenantKey: "configId",
      pinnedTenant: tenant,
      disposition: "hold",
    },
    endpointCeiling: ceiling,
    knownHandleTypes: ALLOY_KNOWN_HANDLE_TYPES,
    consentOptOut: ALLOY_CONSENT_OPT_OUT,
    consentEdge: ALLOY_CONSENT_EDGE,
    grantedCookieNames: alloyCookieNames(migration),
    cookieGrantNarrowing: c.cookieGrantNarrowing,
    cookiePurposes: alloyCookiePurposes(migration),
    grantedStorage: storage.names,
    storageGrantNarrowing: c.storageGrantNarrowing,
    storagePurposes: storage.purposes,
  };
}
const HELLO_CONFIG_KEYS = Object.freeze(["edgeBasePath", "cookieGrantNarrowing", "storageGrantNarrowing"]);
const CHAMBER_SEND = "post" + "Message"; // the chamber transport method; spelled so the DOM-global seam guard stays exact
const HOST_METHODS = Object.freeze(["init", "driveEvent", "reconsider", "expectEdgeConsent", "expectOptOutConsent", "getState", "configSettled", "hostCommand", "dispose", "takeEarly", "takeEarlyEvent"]);

/**
 * @param {object} o
 * @param {{ postMessage: Function, onMessage: Function }} o.chamber  the hub's port to the Alloy chamber
 * @param {object} [o.hostConfig]  extra createWrappedSdkHost options (configIntegrity, endpointCeiling, grants, ...)
 * @param {object} [o.engineDeps]  realm-bound engine deps main supplies or the hub stubs (viewCache, runEntry, ...)
 * @param {number} [o.fetchTimeoutMs]
 */
export function createAlloyHubHandler({ chamber, hostConfig = {}, engineDeps = {}, fetchTimeoutMs = 10000 } = {}) {
  const id = "alloy";
  let send = noop;
  let diag = noop;
  let gen = 0;
  let seq = 0;
  let consentRef = null;
  let helloInvalid = false;
  let host = null;
  let retire = noop;
  // The latest consent registrations on the host, from either route (the engine's or main's cmd): a host swap replays them.
  let lastEdge = null;
  let lastOptOut = null;
  let engine = null;
  const pending = new Map(); // egress-req id -> { resolve, reject, timer }
  let booted = false;
  let disposed = false;
  let hello = null;
  let helloConfigSeen = false;
  let interacted = false;
  let earlyStatus = { started: false }; // the hub-driven early init (hello.early): main reads it once with `takeEarly`
  let stockSeen = false;
  let stockFp = ""; // the claim fingerprint of the stock context the chamber holds right now ("" before any)
  let earlyUnclaimed = 0; // hub-fired first requests core did not claim (a duplicate billed request when core then sends its own)
  let earlyWait = null; // hello.early asked for the head's stock context first: { timer }, until it arrives (or the wait is over)
  let earlyDone = null; // settles once the early init has been attempted; `takeEarly` waits on it while the context is awaited
  let earlyEvt = null; // the first event the head declared: { state: waiting | inflight | declined, descriptor, fp, promise, discarded }
  let grants = null; // the effective (narrowed) cookie names and storage areas: what hello may seed into init
  const viewCache = createViewCache();
  const hostCmds = new Map(); // chamber command id -> { resolve, reject }
  let hostCmdSeq = 0;
  let chamberLost = null; // once the chamber reports `fatal`, a later command is refused at once instead of waiting on a dead chamber
  const failHostCmds = (error) => { for (const [k, c] of [...hostCmds]) { hostCmds.delete(k); c.reject(error); } };

  // The engine's only network access: ask main. Resolves a Response-like value the engine already knows how to read.
  function roundTripFetch(url, init = {}, meta) {
    const reqId = `${id}-${++seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(reqId); send("egress-cancel", { id: reqId }); reject(new Error("egress round trip timed out")); }, fetchTimeoutMs);
      pending.set(reqId, { resolve, reject, timer });
      send("egress-req", {
        id: reqId,
        reply: true,
        url,
        method: init.method || "POST",
        headers: init.headers || {},
        ...(init.body == null ? {} : { body: init.body }),
        keepalive: init.keepalive === true,
        init: Object.fromEntries(INIT_KEYS.filter((k) => init[k] !== undefined).map((k) => [k, init[k]])),
        purposes: [...ALLOY_EGRESS_PURPOSES],
        gen,
        // ADR-0070: only a claim; main's pump lets it past a pending vector only against a consent array main itself registered.
        ...(meta && meta.edge === true ? { exempt: "edge" } : meta && meta.optOut === true ? { exempt: "optout" } : {}),
      });
    });
  }

  // The chamber's answer to Alloy's own setConsent reaches the page's promise on main (the chamber's only other peer is this hub).
  function relayConsentOutcome(m) {
    if (!m || m.type !== "consent-outcome" || !Number.isInteger(m.id) || typeof m.ok !== "boolean") return;
    send("consent-outcome", { id: m.id, ok: m.ok, ...(m.ok || typeof m.message !== "string" ? {} : { message: m.message.slice(0, 300) }) });
  }

  function build() {
    if (booted) return;
    let derived = {};
    if (!hostConfig.configIntegrity) {
      derived = hostOptionsFromHello(hello && hello.config);
      if (!derived) { helloInvalid = true; diag("hello-config-invalid", { reason: "no datastream id to pin, an unsafe edgeBasePath, a malformed edgeDomain or an invalid grant narrowing" }); return; }
    }
    booted = true;
    grants = grantsFor(derived);
    const warn = engineDeps.warnDiagnostic || ((d) => diag("host-diagnostic", d));
    engine = createAlloyEngine({
      consentRef,
      consentInputWired: true,
      getHost: () => host,
      warnDiagnostic: warn,
      clicks: { clear: noop },
      pickContained,
      shapeAlloyConsent,
      viewCache,
      isViewProposition,
      redirectWatches: new Set(),
      maxHeld: MAX_HELD,
      purposes: ALLOY_EGRESS_PURPOSES.join(","),
      runEntry: async () => {},
      onDisplayRan: noop,
      acceptPageName: noop,
      ...engineDeps,
      fetch: roundTripFetch,
    });
    ({ host, retire } = makeHost(derived));
  }

  // The seed filter does not depend on how the host was configured: an injected host config without grants still filters by what hello derives.
  function grantsFor(derived) {
    const eff = { ...derived, ...hostConfig };
    const gsrc = eff.grantedCookieNames ? eff : hostOptionsFromHello(hello && hello.config);
    if (gsrc && gsrc.grantedCookieNames) {
      return {
        cookieNames: resolveCookieGrant(gsrc.grantedCookieNames, gsrc.cookieGrantNarrowing).names,
        storageAreas: resolveStorageGrant(gsrc.grantedStorage, gsrc.storageGrantNarrowing).areas,
      };
    }
    return { cookieNames: [], storageAreas: [] }; // no grant to seed from: seed nothing
  }

  // The wrapped host over a chamber port that goes quiet once the host is retired or the handler disposed. The engine is not rebuilt with it.
  function makeHost(derived) {
    const state = { retired: false };
    const gated = {
      ...chamber,
      [CHAMBER_SEND]: (m, t) => (disposed || state.retired ? undefined : chamber[CHAMBER_SEND](m, t)),
      onMessage: (cb, ...r) => chamber.onMessage((m, ...x) => {
        if (state.retired) return undefined;
        if (m && m.type === COMMAND_RESULT_MESSAGE) { settleHostCmd(m); return undefined; }
        if (m && m.type === "fatal") { chamberLost = new Error(`airlock command: the Alloy chamber was lost (${m.message || m.phase})`); failHostCmds(chamberLost); }
        relayConsentOutcome(m);
        return cb(m, ...x);
      }, ...r),
    };
    const h = createWrappedSdkHost({
      chamber: gated,
      caps: {
        egress: engine.egress,
        cookies: { reconcile: (value, withAttrs) => send("cookie-write", { value, withAttrs }) },
        storage: { reconcile: (area, key, value) => send("storage-write", { area, key, value }) },
        // The chamber's propositions are data (renderDecisions:false). They cross to main as data only: no egress, and main applies them as it does without a hub.
        decisions: { deliver: (decisions) => { if (earlyEvt && earlyEvt.discarded && !earlyEvt.settled) return; if (Array.isArray(decisions)) send("decisions", { decisions }); } },
      },
      onDiagnostic: (d) => diag("host-diagnostic", d),
      consent: consentRef,
      egressPurposes: [...ALLOY_EGRESS_PURPOSES],
      flushOnGrant: true,
      ...derived,
      ...hostConfig,
    });
    const { expectEdgeConsent, expectOptOutConsent } = h;
    h.expectEdgeConsent = (...a) => { lastEdge = a; return expectEdgeConsent.apply(h, a); };
    h.expectOptOutConsent = (...a) => { lastOptOut = a; return expectOptOutConsent.apply(h, a); };
    return { host: h, retire: () => { state.retired = true; } };
  }

  function settleHostCmd(m) {
    const c = hostCmds.get(m.id);
    if (!c) return;
    hostCmds.delete(m.id);
    if (m.error) c.reject(Object.assign(new Error(String(m.error.message || "command failed")), { detail: { envelope: m.error } }));
    else c.resolve(m.result);
  }

  // One allowlisted host command to the chamber (the same name and data checks as the flag-off path, repeated here before the
  // untrusted chamber sees it; the chamber checks them again). It waits for the chamber's config phase like the main-side entry does.
  async function runHostCommand(name, options) {
    if (!isAllowedCommand(name)) throw new Error(refusalMessage(name));
    const problem = options === undefined ? null : plainDataProblem(options);
    if (problem) throw new Error(`airlock command: ${problem}`);
    if (options !== undefined && options !== null && (typeof options !== "object" || Array.isArray(options))) throw new Error("airlock command: options must be a plain object");
    if (chamberLost) throw chamberLost;
    const configSettled = host.configSettled;
    return new Promise((resolve, reject) => {
      const id = `hc-${++hostCmdSeq}`;
      hostCmds.set(id, { resolve, reject });
      // A dispose or a lost chamber while this waits rejects it through failHostCmds, so it never hangs.
      configSettled.then(() => {
        if (!hostCmds.has(id)) return;
        try { chamber.postMessage({ type: COMMAND_MESSAGE, id, command: name, options: options || {} }); } catch (e) { hostCmds.delete(id); reject(e); }
      }, (e) => { if (hostCmds.delete(id)) reject(new Error(`airlock command: the Alloy chamber failed to configure (${e && e.message})`)); });
    });
  }

  // Early boot (S6f f-4b, R4): hello carries the init inputs, so the hub starts the chamber itself once it holds a consent snapshot, without waiting for
  // martech-core. Only the plain-data inputs cross; the consent marker is replaced by the hub's own vector, the cookie jar and storage seed come from hello.
  // Starting it is the first interact, which closes the hello-config window: the narrowing has to be in hello.
  function startEarly() {
    const e = hello && hello.early;
    if (e === undefined || !host || helloInvalid || disposed) return;
    const i = e && typeof e === "object" ? e.init : null;
    if (!i || typeof i !== "object" || Array.isArray(i) || typeof i.bundleUrl !== "string" || !i.bundleUrl || !i.config || typeof i.config !== "object" || Array.isArray(i.config)) {
      diag("early-init-rejected", { reason: "hello.early carries no init with a bundleUrl and a config object" });
      earlyStatus = { started: false, error: "malformed early init" };
      return;
    }
    // The chamber needs the page's stock context before `configure`, so with `awaitContext` the init waits for the head's `stock-context` message (bounded: without it
    // the init still goes, and core's own context follows before its first event).
    if (e.awaitContext === true && !stockSeen) {
      earlyDone = new Promise((resolve) => {
        earlyWait = { resolve, timer: setTimeout(() => { if (earlyWait) { earlyWait = null; runEarlyInit(e, i); resolve(); } }, EARLY_CONTEXT_WAIT_MS) };
      });
      return;
    }
    runEarlyInit(e, i);
  }

  function runEarlyInit(e, i) {
    if (disposed || !host || helloInvalid) return;
    const args = { bundleUrl: i.bundleUrl, config: i.config, consent: {}, ...(i.pageRaw && typeof i.pageRaw === "object" ? { pageRaw: i.pageRaw } : {}), ...(i.environment !== undefined ? { environment: i.environment } : {}), ...(typeof i.apex === "string" && i.apex ? { apex: i.apex } : {}) };
    interacted = true;
    try { host.init(initFromHello(args)); earlyStatus = { started: true }; } catch (err) {
      earlyStatus = { started: true, error: String((err && err.message) || err) };
      diag("early-init-failed", { reason: earlyStatus.error });
      return;
    }
    // The first event, only the propositions fetch the head declared: it is held until the seal's consent is granted, then driven like core would.
    const ev = e.event;
    const d = ev && typeof ev === "object" ? ev.descriptor : null;
    if (d && d.type === "page_view" && d.params && typeof d.params === "object" && d.params.xdm && d.params.xdm.eventType === "decisioning.propositionFetch" && typeof ev.fp === "string") {
      earlyEvt = { state: "waiting", descriptor: d, fp: ev.fp, promise: null, discarded: false };
      kickEarlyEvent();
    } else if (ev !== undefined) diag("early-event-rejected", { reason: "hello.early.event is not the propositions fetch" });
  }

  const consentKey = () => JSON.stringify(["analytics_storage", "personalization"].map((k) => [k, consentRef ? consentRef[k] : undefined]));
  function unclaimed(why) {
    earlyUnclaimed += 1;
    diag("early-event-unclaimed", { reason: why, count: earlyUnclaimed });
  }
  function fireEarlyEvent() {
    if (!earlyEvt || earlyEvt.state !== "waiting" || disposed || !host || !consentRef) return;
    if (resolveConsent(consentRef, "analytics_storage") !== "granted") return;
    const evt = earlyEvt;
    evt.state = "inflight";
    // What this request carries, fixed now: the stock context the chamber holds (empty after the wait timed out) and every purpose's consent. Core claims it only against both.
    evt.stockFp = stockFp;
    evt.consentAtFire = consentKey();
    evt.promise = Promise.resolve().then(() => { if (disposed || !host) throw new Error("alloy host disposed"); return host.driveEvent(evt.descriptor); });
    const lost = (why) => { if (!evt.taken && !evt.counted) { evt.counted = true; unclaimed(why); } };
    evt.promise.then((out) => { evt.settled = true; if (out && out.status === 0) lost("the early request was refused or failed"); }, () => { evt.settled = true; lost("the early request was rejected"); });
  }
  // Consent moves through promise chains (an Edge verdict settles after its egress answer); a macrotask after each input sees the settled vector.
  function kickEarlyEvent() { if (earlyEvt && earlyEvt.state === "waiting") setTimeout(fireEarlyEvent, 0); }

  // Core's first event claims the hub-fired request only when it is the very one the head declared (same fingerprint) and it has not been refused:
  // otherwise core drives its own, and the hub never fires a declined one later.
  async function takeEarlyEvent(fp, coreStockFp) {
    const evt = earlyEvt;
    if (!evt || evt.state === "declined") return { fired: false };
    const miss = (reason) => {
      if (evt.state === "waiting") evt.state = "declined"; else { evt.discarded = true; if (!evt.taken && !evt.counted) { evt.counted = true; unclaimed(reason); } }
      return { fired: false, reason };
    };
    if (typeof fp !== "string" || fp !== evt.fp) return miss("the first event differs from the declared one");
    if (evt.state === "waiting") { evt.state = "declined"; return { fired: false }; }
    if (evt.taken) return { fired: false, reason: "already claimed" };
    if (typeof coreStockFp !== "string" || coreStockFp !== evt.stockFp) return miss("the stock context differs from the one the request carried");
    if (consentKey() !== evt.consentAtFire || evt.discarded) return miss("consent moved since the request was fired");
    evt.taken = true;
    const driven = await evt.promise;
    if (evt.discarded) return { fired: true, discarded: true };
    return { fired: true, driven: JSON.parse(JSON.stringify(driven === undefined ? null : driven)) };
  }

  // `init` fills the keys the caller left out from hello: the grant-scoped cookie jar, the config and the scoped storage.
  function initFromHello(arg) {
    const a = arg && typeof arg === "object" ? { ...arg } : {};
    // The chamber's boot posture (Alloy's own pending queue) comes from the hub's vector, never from main's word: main only says whether a
    // consent vector is wired at all, as the flag-off boot passes its live ref (none wired means Alloy's default posture).
    if (a.consent !== undefined && a.consent !== null && typeof a.consent === "object" && consentRef) a.consent = { ...consentRef }; else delete a.consent;
    if (!hello) return a;
    if (a.cookie === undefined && hello.cookies && typeof hello.cookies === "object") {
      // Entries are kept as name/value pairs (never re-split): a name or value that could break out of the jar is dropped.
      const ok = (x) => typeof x === "string" && !/[;\r\n]/.test(x);
      const entries = Object.entries(hello.cookies).filter(([k, v]) => ok(k) && !k.includes("=") && ok(v) && (!grants || matchesGrantedName(k, grants.cookieNames)));
      a.cookie = entries.map(([k, v]) => `${k}=${v}`).join("; ");
    }
    if (a.config === undefined && hello.config) {
      // The grant narrowings are the hub's own settings, not Alloy options (configure rejects unknown fields).
      const { cookieGrantNarrowing: _c, storageGrantNarrowing: _s, ...cfg } = hello.config;
      a.config = cfg;
    }
    if (a.storage === undefined && hello.storage) {
      const st = hello.storage;
      a.storage = grants ? scopeSeedStorage(Object.fromEntries(STORAGE_AREAS.map((area) => [area, asStore(st[area])])), grants.storageAreas) : st;
    }
    return a;
  }

  return {
    id,
    accepts: [],
    attach(api) { send = api.send; diag = api.diag; },
    /** The whole `hello`, seen before the first consent snapshot builds the host. The first one wins: a later hello never reconfigures. */
    onHello(m) { if (!hello) hello = m; },
    /**
     * `adobe-consent`: the page's Adobe 2.0 / TCF / Adobe 1.0 consent object, forwarded to the chamber ahead of the vector message that
     * pairs with it (same ordered channel from main). It is never a seal input here: only the vector is, and the Edge's answer on main.
     */
    onAdobeConsent(m) {
      if (disposed || !m || !Number.isInteger(m.id) || !m.consent || typeof m.consent !== "object") { diag("adobe-consent-rejected", { reason: disposed ? "the handler is disposed" : "malformed adobe-consent" }); return; }
      const msg = { type: "adobeConsent", id: m.id, consent: m.consent };
      if (m.identityMap && typeof m.identityMap === "object") msg.identityMap = m.identityMap;
      if (m.edgeConfigOverrides && typeof m.edgeConfigOverrides === "object") msg.edgeConfigOverrides = m.edgeConfigOverrides;
      chamber[CHAMBER_SEND](msg);
    },
    /** `stock-context`: the page's listed context groups, collected on main; the linked chamber no longer reads its worker scope, so the hub relays them. */
    onStockContext(m) {
      if (disposed || !m || !m.context || typeof m.context !== "object" || Array.isArray(m.context)) { diag("stock-context-rejected", { reason: disposed ? "the handler is disposed" : "malformed stock-context" }); return; }
      chamber[CHAMBER_SEND]({ type: "stock-context", context: m.context });
      stockSeen = true;
      stockFp = Object.values(m.context).some((r) => r && typeof r === "object" && Object.keys(r).length) ? claimStockFingerprint(m.context) : "";
      if (earlyWait) { const w = earlyWait; earlyWait = null; clearTimeout(w.timer); const e = hello && hello.early; if (e && e.init) runEarlyInit(e, e.init); w.resolve(); }
    },
    /**
     * `hello-config`: main narrows what hello configured (the page's `edgeBasePath` and the grant narrowings), once, before the first
     * interact. It is rebuilt from hello + this message and kept only if the endpoint ceiling and the cookie/storage grants are not
     * wider than hello's; any other key, consent included, or an unsafe base path fails closed and is diagnosed. A late, repeated or
     * premature message is refused and changes nothing.
     */
    onHelloConfig(m) {
      const refuse = (reason) => diag("hello-config-rejected", { reason });
      const failClosed = (reason) => {
        refuse(reason);
        helloInvalid = true;
        booted = true;
        retire();
        const old = host;
        host = null;
        if (old) Promise.resolve().then(() => old.dispose()).catch(noop);
      };
      if (helloConfigSeen) { refuse("a second hello-config"); return; }
      // A premature message (no built hello yet, or the handler already failed or disposed) changes nothing and does not use up the one allowed.
      if (!hello || !booted || helloInvalid || disposed) { refuse("no built hello to narrow"); return; }
      helloConfigSeen = true;
      if (interacted) { refuse("the first interact has already started"); return; }
      if (hostConfig.configIntegrity) { refuse("the host config is injected, there is nothing to narrow"); return; }
      const upd = m && m.config;
      if (!upd || typeof upd !== "object" || Array.isArray(upd)) { failClosed("hello-config carries no config object"); return; }
      if (Object.keys(m).some((k) => !["v", "t", "ts", "id", "config"].includes(k))) { failClosed("hello-config carries fields other than config (consent is never updated here)"); return; }
      if (Object.keys(upd).some((k) => !HELLO_CONFIG_KEYS.includes(k))) { failClosed("hello-config may only set edgeBasePath and the grant narrowings"); return; }
      const next = { ...hello.config, ...upd };
      const before = hostOptionsFromHello(hello.config);
      const after = hostOptionsFromHello(next);
      if (!before || !after) { failClosed("the narrowed config is invalid (unsafe edgeBasePath or a narrowing outside the stock grant)"); return; }
      try {
        if (!after.endpointCeiling.every((e) => before.endpointCeiling.includes(e))) throw new Error("the endpoint ceiling would widen");
        const oldNames = resolveCookieGrant(before.grantedCookieNames, before.cookieGrantNarrowing).names;
        resolveCookieGrant(oldNames, resolveCookieGrant(after.grantedCookieNames, after.cookieGrantNarrowing).names);
        const oldAreas = resolveStorageGrant(before.grantedStorage, before.storageGrantNarrowing).areas;
        const newAreas = resolveStorageGrant(after.grantedStorage, after.storageGrantNarrowing).areas;
        for (const area of STORAGE_AREAS) {
          try { resolveCookieGrant(oldAreas[area] || [], newAreas[area] || []); }
          catch (e) { throw new Error(`storageGrantNarrowing.${area}: ${e.message}`, { cause: e }); }
        }
      } catch (e) { failClosed(`hello-config would widen the hello grant: ${e.message}`); return; }
      // Only the host is rebuilt: the engine keeps the consent state already applied (opt-out generations, Edge registrations, epoch).
      let made;
      try { made = makeHost(after); } catch (e) { failClosed(`the narrowed host could not be built: ${e.message}`); return; }
      retire();
      const old = host;
      host = made.host;
      retire = made.retire;
      hello = { ...hello, config: next };
      grants = grantsFor(after);
      Promise.resolve().then(() => old.dispose()).catch(noop);
      if (lastEdge) host.expectEdgeConsent(...lastEdge);
      if (lastOptOut) host.expectOptOutConsent(...lastOptOut);
    },
    /** The hub's first consent snapshot (hello) builds the host with the live ref; later ones are CMP updates. */
    onConsent({ vector, gen: g, sealOnly }) {
      gen = g;
      if (helloInvalid && booted) { if (consentRef) Object.assign(consentRef, vector); return; } // failed closed: no host to drive
      if (!booted) {
        consentRef = { ...vector };
        build();
        startEarly();
        return;
      }
      if (sealOnly && Object.values(vector).length > 0 && Object.values(vector).every((v) => v === "granted")) { Object.assign(consentRef, vector); host.reconsider(); kickEarlyEvent(); return; } // a stored grant: the seal moves, Alloy sends no set-consent
      engine.applyVector(vector);
      // A refusal while the first request is out: its answer is never delivered (the result and any decisions it carries are dropped).
      // Until core claims it, a refusal of either governing purpose (analytics or personalization) voids the request, settled or not.
      if (earlyEvt && earlyEvt.state === "inflight" && (!earlyEvt.settled || !earlyEvt.taken) && (vector.analytics_storage === "denied" || vector.personalization === "denied")) earlyEvt.discarded = true;
      kickEarlyEvent();
    },
    /** `egress-res` from the main pump: settle the matching round trip (status 0 = refused or failed on main). */
    onEgressRes(m) {
      kickEarlyEvent();
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      clearTimeout(p.timer);
      const headers = m.headers || {};
      p.resolve({
        ok: m.status >= 200 && m.status < 300,
        status: m.status,
        statusText: m.statusText || "",
        headers: { forEach: (cb) => { for (const k of Object.keys(headers)) cb(headers[k], k); } },
        text: () => Promise.resolve(m.body == null ? "" : String(m.body)),
      });
    },
    /** An aem-martech call from the main-thread RemoteHost: only the host's driving methods, by name (no generic dispatch). */
    async cmd(m) {
      if (disposed) throw new Error("alloy host disposed");
      if (!host && m.name === "dispose") { disposed = true; return undefined; }
      if (!host) {
        const code = helloInvalid ? "hub-hello-config-invalid" : "hub-not-ready";
        throw Object.assign(new Error(helloInvalid ? "alloy host not started: the hello config was refused (see the hello-config-invalid diagnostic)" : "alloy host not ready: no consent snapshot yet"), { detail: { code } });
      }
      if (!HOST_METHODS.includes(m.name)) throw new Error(`unknown host method: ${String(m.name)}`);
      if (m.name === "takeEarly") { if (earlyDone) await earlyDone; return { value: { ...earlyStatus } }; }
      if (m.name === "takeEarlyEvent") return { value: await takeEarlyEvent(m.args && m.args[0], m.args && m.args[1]) };
      if (m.name === "init" && earlyStatus.started) throw new Error("alloy host already initialized by the early boot");
      const args = Array.isArray(m.args) ? m.args.slice() : [];
      if (m.name === "init" || m.name === "driveEvent") interacted = true;
      if (m.name === "init") args[0] = initFromHello(args[0]);
      // Consent is deliberately not a command: it arrives as a `consent` message (onConsent) so the hub has one consent path.
      // `configSettled` is a promise on the host, not a method; a getState snapshot crosses as plain data.
      if (m.name === "configSettled") { await host.configSettled; return { value: undefined }; }
      if (m.name === "dispose") {
        if (earlyEvt && earlyEvt.state === "inflight" && !earlyEvt.taken && !earlyEvt.counted) { earlyEvt.counted = true; unclaimed("disposed before core claimed it"); }
        disposed = true;
        for (const [rid, p] of pending) { clearTimeout(p.timer); p.reject(new Error("alloy host disposed")); pending.delete(rid); }
        failHostCmds(new Error("airlock command: the handle was disposed"));
        await host.dispose();
        return { value: undefined };
      }
      if (m.name === "hostCommand") return { value: await runHostCommand(args[0], args[1]) };
      // The host drives one event at a time: core's own first event waits out an early request it did not claim (its error is not core's).
      if (m.name === "driveEvent" && earlyEvt && earlyEvt.promise && !earlyEvt.settled) await earlyEvt.promise.catch(noop);
      const value = await host[m.name](...args);
      return { value: m.name === "getState" ? JSON.parse(JSON.stringify(value)) : value };
    },
    decide: noop,
    get viewCache() { return viewCache; },
    /** The boot handle of the host, for the later steps that drive init / events / host commands. */
    get host() { return host; },
    get engine() { return engine; },
    stats: () => ({ pendingRoundTrips: pending.size }),
  };
}
