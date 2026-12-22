// Early hub start (spec 072-08 S6c-3b, ADR-0075). The lean loader imports this ONLY when a page opts in with
// `martechConfig.airlock.hubSession: true`. It claims the prestarted hub + chamber, links them, and posts `hello`
// (grant-scoped cookies and storage only, 064-18) so consent can reach the hub before martech-core initializes.
// Event/push replay into the session is S6c-3c (3b replays consent only). The page marker below makes bootAlloy adopt this chamber and RemoteHost instead of starting its own.
import { createHubSession } from "./hub-session.js";
import { buildConsentObject, EARLY_CONSENT_ID_BASE } from "./consent-object.js";
import { resolveCookieGrant, isValidCookieName, matchesGrantedName } from "../../core/cookie-scope.js";
import { resolveStorageGrant, storageKeyGranted } from "../../core/storage-scope.js";
import { storedAlloyConsentIn } from "../../connectors/alloy/consent.js";
import { ALLOY_CONSENT_OPT_OUT, ALLOY_EGRESS_PURPOSES, alloyCookieNames, alloyStorageGrant, stockEndpointsForBasePath, allowlistForEdgeDomain, isSafeEdgeBasePath } from "../../connectors/alloy/connector.js";

const BASE = "/scripts/airlock/";
const PURPOSES = { collect: "analytics_storage", personalize: "personalization" };

/** The page's `{ collect, personalize }` consent as the seal vector (the same mapping the handle derives from the Adobe 2.0 object). */
export const consentVectorOf = (consent) => {
  const out = {};
  for (const [k, p] of Object.entries(PURPOSES)) out[p] = consent && consent[k] === true ? "granted" : "denied";
  return out;
};

// The options the library carries into the Alloy boot (martech.js CARRIED_WEBSDK). `defaultConsent` is deliberately absent: "in" is
// not honoured (consent stays pending until a call grants it) and "out" is the library's own gate.
const HELLO_KEYS = ["orgId", "datastreamId", "edgeConfigId", "edgeDomain", "thirdPartyCookiesEnabled", "clickCollectionEnabled", "targetMigrationEnabled", "personalizationStorageEnabled"];

/** The `hello` config: carried keys only, the library's default context, and the `edgeBasePath` string. */
export function helloConfigOf(webSDKConfig = {}, narrowings = {}) {
  const out = {};
  for (const k of ["cookieGrantNarrowing", "storageGrantNarrowing"]) if (narrowings[k] !== undefined) out[k] = narrowings[k];
  for (const k of HELLO_KEYS) if (webSDKConfig[k] !== undefined) out[k] = webSDKConfig[k];
  out.context = Array.isArray(webSDKConfig.context) ? [...webSDKConfig.context] : ["web", "device", "environment"];
  // An unsafe value is passed on as-is so the hub diagnoses it and fails closed; the main-side ceiling below only uses a safe one.
  if (typeof webSDKConfig.edgeBasePath === "string") out.edgeBasePath = webSDKConfig.edgeBasePath;
  return JSON.parse(JSON.stringify(out));
}

const storageOf = (name) => { try { return globalThis[name]; } catch { return undefined; } };

export function startHubSession(webSDKConfig = {}, martechConfig = {}, env = {}) {
  const win = env.win || (typeof window !== "undefined" ? window : undefined);
  const loc = env.location || (typeof location !== "undefined" ? location : undefined);
  const doc = env.document || (typeof document !== "undefined" ? document : undefined);
  const prestart = win && win.__airlockPrestart;
  // A visible marker for every fallback to the old path, so a measurement run can assert it measured the hub path.
  const fall = (reason) => { if (win) { try { win.__airlockHubFallback = reason; } catch { /* frozen window */ } } return null; };
  if (!prestart || typeof prestart.claim !== "function" || !loc) return fall("no prestart snippet (set window.__airlockHubOptIn before it)");
  // Everything that can throw is checked before a worker is claimed: a malformed edgeDomain or an invalid page narrowing fails
  // closed (no session; bootAlloy then reports it as before) instead of throwing with the marker set and the workers taken.
  const air = (martechConfig && martechConfig.airlock) || {};
  const config = helloConfigOf(webSDKConfig, air);
  const basePath = isSafeEdgeBasePath(config.edgeBasePath) ? config.edgeBasePath : "ee";
  const edgeDomain = config.edgeDomain;
  const cookieNames = alloyCookieNames(config.targetMigrationEnabled === true);
  const storageStock = alloyStorageGrant(config.orgId, { personalizationStorageEnabled: config.personalizationStorageEnabled === true }).names;
  let ceiling;
  let grantedCookies;
  let grantedStorage;
  try {
    grantedCookies = resolveCookieGrant(cookieNames, config.cookieGrantNarrowing).names;
    grantedStorage = resolveStorageGrant(storageStock, config.storageGrantNarrowing).areas;
    ceiling = [...stockEndpointsForBasePath(basePath), ...(edgeDomain ? allowlistForEdgeDomain(edgeDomain, basePath) : [])];
  } catch { return fall("invalid hub config"); }
  // A returning visitor's stored grant stays in the jar until Alloy has seen a plain consent choice (it removes the cookie when it starts without one, and core's own read would then miss it).
  const storedGrant = !!(doc && storedAlloyConsentIn(doc.cookie, config.orgId));
  const consentCookie = typeof config.orgId === "string" ? `kndctr_${config.orgId.replace(/@/g, "_")}_consent` : "";
  let alloyHasChoice = false;
  const abs = (f) => new URL(BASE + f, loc.href).href;
  const hubWorker = prestart.claim(abs("hub.worker.js"));
  if (!hubWorker) return fall("hub worker not prestarted (set window.__airlockHubOptIn before the prestart snippet)");
  // Claimed only once the hub is in hand: a failed hub spawn leaves the chamber for bootAlloy.
  const chamberWorker = prestart.claim(abs("alloy-chamber.worker.js"));
  if (!chamberWorker) { try { hubWorker.terminate(); } catch (e) { /* already gone */ } return fall("chamber worker already claimed"); }
  win.__airlockHubSession = true;
  // bootAlloy adopts exactly this chamber, RemoteHost and consent entry: it never claims a second chamber.

  let gen = 0;
  let last = {};
  let sent = false;
  let pairNext = false;
  let earlySeq = 0;
  const early = []; // the Adobe objects the loader already sent, in order: { id, key, claimed }
  const session = createHubSession({
    hubWorker, chamberWorker,
    page: { url: loc.href, ref: (doc && doc.referrer) || "" },
    config,
    cookieJar: (doc && doc.cookie) || "",
    cookieNames,
    cookieGrantNarrowing: config.cookieGrantNarrowing,
    storages: { localStorage: storageOf("localStorage"), sessionStorage: storageOf("sessionStorage") },
    storageStock,
    storageGrantNarrowing: config.storageGrantNarrowing,
    ...(air.early ? { early: air.early } : {}),
    // The hub's wrapped host already filters write-backs by grant and consent; main re-checks the grant before touching the page.
    onCookieWrite: (m) => {
      try {
        const name = typeof m.value === "string" ? m.value.split("=")[0].trim() : "";
        if (!doc || !isValidCookieName(name) || !matchesGrantedName(name, grantedCookies)) return;
        if (storedGrant && !alloyHasChoice && name === consentCookie && /^[^=]*=\s*(;|$)/.test(m.value)) return;
        const secure = win.isSecureContext === true;
        doc.cookie = secure && typeof m.withAttrs === "string" ? m.withAttrs : m.value;
      } catch { /* the jar self-guards */ }
    },
    onStorageWrite: (m) => {
      try {
        if (typeof m.key !== "string" || !(typeof m.value === "string" || m.value === null) || !storageKeyGranted(grantedStorage, m.area, m.key)) return;
        const store = storageOf(m.area);
        if (!store) return;
        if (m.value === null) store.removeItem(m.key); else store.setItem(m.key, m.value);
      } catch { /* the page Storage self-guards */ }
    },
    // Main's own purpose registry: every ceiling endpoint here is Alloy's, and the pump refuses a request that claims fewer than the connector's egress purposes.
    pumpOptions: { strict: true, diagnose: (d) => { if (d && d.disposition === "opt-out-forwarded") { try { console.warn(d); } catch (_) { /* a sink never breaks the page */ } } }, consentOptOut: ALLOY_CONSENT_OPT_OUT, ceiling, requiredPurposes: ceiling.map((endpoint) => ({ endpoint, purposes: [...ALLOY_EGRESS_PURPOSES] })) },
  });
  // One consent entry for the loader and for bootAlloy's session host: the generation bumps on any move to denied from a state that was not denied.
  // A seal-only update is only ever a grant (a stored cookie of `in`); anything else is a plain update Alloy must see.
  let lastSealOnly = false;
  const sendVector = (vector, opts = {}) => {
    const sealOnly = opts.sealOnly === true && Object.values(vector).length > 0 && Object.values(vector).every((v) => v === "granted");
    if (Object.keys(vector).some((p) => last[p] !== undefined && last[p] !== "denied" && vector[p] === "denied")) gen++;
    const merged = { ...last, ...vector };
    // A plain repeat after a seal-only grant is still sent: Alloy has not seen that choice yet.
    const unchanged = !pairNext && sent && JSON.stringify(merged) === JSON.stringify(last) && !(lastSealOnly && !sealOnly);
    lastSealOnly = sealOnly;
    if (!sealOnly) alloyHasChoice = true;
    last = merged;
    sent = true;
    pairNext = false;
    // The loader and core both announce the same consent; a repeat of what the hub already holds is not sent again.
    if (!unchanged) session.sendConsent(merged, gen, sealOnly);
  };
  // The one narrowing core may send once it resolves the chamber file; the base path it was started with is fixed (the pump's ceiling).
  let helloConfigSent = false;
  let released = false;
  const helloConfig = (update) => {
    if (helloConfigSent) return false;
    helloConfigSent = true;
    session.sendHelloConfig(update);
    return true;
  };
  let stockResolve = () => {};
  const stockReady = new Promise((resolve) => { stockResolve = resolve; setTimeout(() => resolve(null), 4000); });
  const marker = {
    disposing: false,
    // Set the moment the handle's dispose begins: a boot that starts before release() must not adopt this dying session.
    beginDispose: () => { marker.disposing = true; },
    remote: session.remote, chamber: chamberWorker, consent: sendVector,
    // The early init the hub was asked to start in hello (R4), if any: core compares the key before it adopts.
    // `stockReady` settles with the head's stock-context fingerprint (null when the head could not collect it): core claims the hub-fired first request only against its own.
    early: air.early ? { key: air.early.key, eventFp: air.early.event && typeof air.early.event.fp === "string" ? air.early.event.fp : null, stockReady, setStock: (r) => { stockResolve(r ? r.fp : null); session.sendStockContext(r ? r.context : {}); } } : null,
    // Main-side only: the page's Adobe consent object to the hub, the outcome sink, and the pump's edge declaration and registrations.
    // The chamber applies the object with the very next vector message, so that message is sent even if it repeats the held vector.
    stockContext: (context) => session.sendStockContext(context),
    adobeConsent: (m) => { pairNext = true; session.sendAdobeConsent(m); },
    // Core's setAdobeConsent maps onto an early id when the object is the very one the loader already sent (FIFO among equals): one set-consent, no second round trip.
    // Core could not take the early id (the call carries a map or override): that entry would be claimed by an unrelated later call.
    dropEarlyConsent: (key) => {
      const i = early.findIndex((x) => !x.claimed && x.key === key);
      if (i >= 0) early.splice(i, 1);
    },
    claimEarlyConsent: (key) => {
      const e = early.find((x) => !x.claimed && x.key === key);
      if (!e) return null;
      e.claimed = true;
      return e.id;
    },
    onConsentOutcome: (fn) => session.setConsentOutcomeSink(fn),
    onDecisions: (fn) => session.setDecisionsSink(fn),
    dropHeldDecisions: () => session.dropHeldDecisions(),
    configureEdge: (o) => session.pump.configureEdge(o),
    expectEdge: (values) => session.pump.expectEdge(values), expectOptOut: (values, companions) => session.pump.expectOptOut(values, companions), helloConfig, edgeBasePath: basePath,
    narrowing: { cookieGrantNarrowing: config.cookieGrantNarrowing, storageGrantNarrowing: config.storageGrantNarrowing },
    // The hub worker's lifetime ends here: bootAlloy's dispose calls this once the hub has answered (the chamber is terminated by bootAlloy itself).
    // It also clears the marker, so a later boot starts fresh instead of adopting a dead session.
    release: () => {
      if (released) return;
      released = true;
      try { session.close(); } catch (e) { /* nothing left to close */ }
      try { hubWorker.terminate(); } catch (e) { /* already gone */ }
      // Only the session that set the marker clears it: a newer boot's marker is not this one's to delete.
      if (win.__airlockHub === marker) { delete win.__airlockHub; delete win.__airlockHubSession; }
    },
  };
  win.__airlockHub = marker;
  return {
    session,
    /** A consent call (before or after martech-core loads). */
    consent: (consent, { vectorOnly = false } = {}) => {
      // The object goes first and the vector right behind it (the chamber applies the object with the next vector message). An object that cannot be built (malformed input) leaves the vector alone, as before.
      let object = null;
      try { object = buildConsentObject(consent || {}); } catch { /* vector only */ }
      if (object && !vectorOnly) {
        const id = EARLY_CONSENT_ID_BASE + (earlySeq += 1);
        early.push({ id, key: JSON.stringify(object), claimed: false });
        while (early.length > 16) early.shift();
        marker.adobeConsent({ id, consent: object });
      }
      sendVector(consentVectorOf(consent));
    },
  };
}
