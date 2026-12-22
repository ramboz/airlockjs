/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ./martech.js for the license notice.
 */
// The lean main-thread loader of the Airlock martech library (spec 072-08). It is what a page imports (served as
// `martech.js`): the aem-martech-shaped exports as thin forwarders. The full library (./martech-core.js: boot,
// host, bridge, render, data layer) is fetched in parallel as one extra request, so the JS awaited before the
// reveal is only this file (the library is modulepreloaded and still runs on the main thread right after). The main thread still only captures and enqueues: a call made before the library has
// arrived waits for it and is replayed in call order, then the library's own held queue and consent gate apply.
let loaded = null;
let core = null;
let personalization = false;
const load = () => loaded || (loaded = import("./martech-core.js").then((m) => (core = m)));
// Once the library is loaded a call goes straight to it (synchronously), so order holds across every export, and
// the library's own synchronous state (the pending consent gate) is seen by the next call.
// With the hub session on, `initMartech` waits for the hub; `gate` holds that wait so a call made right after the unawaited init keeps its call order behind it.
let gate = null;
const forward = (name) => (...args) => (gate ? gate.then(() => forward(name)(...args)) : core ? core[name](...args) : load().then((m) => m[name](...args)));
const report = (e) => console.warn(e);
// Opt-in (`airlock.hubSession`, default off; dev/rig-only, and the default flips no earlier than after S6d (owner decision pending); core's bootAlloy adopts the session; the page's head snippet starts the hub worker only when `window.__airlockHubOptIn` is truthy before it runs): start the prestarted hub and post it the consent before the library initializes. S6c-3b replays
// consent only; sendEvent/push replay into the session moves to S6c-3c (see docs/refinement-todo.md, adapters/eds/hub-start.js).
let hub = null;
let settledSession = null; // the settled session: a later consent call reaches it synchronously, before core can claim its early id
let initCalled = false;
let preInitConsent = []; // consent calls made before initMartech, drained into the hub in call order once it starts

// With a head early boot running or declared (`__airlockEarly` is set synchronously, before the boot module loads), the library is not needed until the page calls in (initMartech or a consent/event call), so its fetch no longer competes with the first request.
if (!(typeof window !== "undefined" && (window.__airlockEarlyHub || (window.__airlockHubOptIn === true && window.__airlockEarly)))) load().catch(() => {});

export const initMartech = (webSDKConfig, martechConfig = {}) => {
  personalization = (martechConfig.personalization ?? true) !== false;
  initCalled = true;
  const { hubSession, ...airlock } = martechConfig.airlock || {};
  if (hubSession === true) {
    // f-4b: a head early boot already started the hub; initMartech takes that session instead of starting a second one.
    const earlyHub = typeof window !== "undefined" && window.__airlockEarlyHub && window.__airlockEarlyHub.session ? window.__airlockEarlyHub : null;
    hub = earlyHub ? Promise.resolve(earlyHub) : import("./hub-start.js").then((m) => m.startHubSession(webSDKConfig, { ...martechConfig, airlock: { cookieGrantNarrowing: airlock.cookieGrantNarrowing, storageGrantNarrowing: airlock.storageGrantNarrowing } }), () => { try { window.__airlockHubFallback = "hub-start.js failed to load"; } catch { /* no window or frozen window */ } return null; });
    // Calls made before init are rejected by core, so they carry the vector only (no early object for core to claim).
    for (const c of preInitConsent) hub = hub.then((s) => { if (s) s.consent(c, { vectorOnly: true }); return s; });
    hub = hub.then((s) => { settledSession = s; return s; });
    martechConfig = { ...martechConfig, airlock };
    preInitConsent = [];
    // Core adopts the session, so it initializes only once the session is published (the hub itself is already running).
    const cfg = martechConfig;
    const run = hub.then(() => (core ? core.initMartech(webSDKConfig, cfg) : load().then((m) => m.initMartech(webSDKConfig, cfg))));
    const mine = run.catch(() => {});
    gate = mine;
    mine.then(() => { if (gate === mine) gate = null; });
    return run;
  }
  preInitConsent = [];
  // The head declaration alone never opts core into the hub: without `hubSession: true` the early hub is released and core boots the ordinary way.
  // A head boot that finishes after this call must not start either, so the decline is recorded for earlyBoot to read.
  if (typeof window !== "undefined" && window.__airlockHubOptIn === true) { try { window.__airlockEarlyDeclined = true; } catch (e) { /* frozen window */ } }
  if (typeof window !== "undefined" && window.__airlockEarlyHub) {
    const m = window.__airlockHub;
    if (m) {
      try { if (m.chamber && typeof m.chamber.terminate === "function") m.chamber.terminate(); } catch (e) { /* already gone */ }
      try { m.release(); } catch (e) { /* already gone */ }
    }
    try { delete window.__airlockEarlyHub; } catch (e) { window.__airlockEarlyHub = undefined; }
  }
  return forward("initMartech")(webSDKConfig, martechConfig);
};
export const sendEvent = forward("sendEvent");
export const sendAnalyticsEvent = forward("sendAnalyticsEvent");
const forwardConsent = forward("updateUserConsent");
export const updateUserConsent = (consent) => {
  if (settledSession) settledSession.consent(consent);
  else if (hub) hub = hub.then((s) => { if (s) s.consent(consent); return s; });
  else if (!initCalled) {
    // With an early hub the vector goes straight to it (vector only, as the replay would); the call is not held for initMartech.
    const early = typeof window !== "undefined" && window.__airlockEarlyHub && window.__airlockEarlyHub.session ? window.__airlockEarlyHub : null;
    if (early) early.consent(consent, { vectorOnly: true }); else preInitConsent.push(consent);
  }
  return forwardConsent(consent);
};
export const getPersonalizationForView = forward("getPersonalizationForView");
export const applyPersonalization = forward("applyPersonalization");
export const martechEager = forward("martechEager");
export const martechLazy = forward("martechLazy");
export const martechDelayed = forward("martechDelayed");

const enqueue = (name) => (...args) => {
  if (gate) { gate.then(() => enqueue(name)(...args)).catch(report); return undefined; }
  if (core) return core[name](...args);
  load().then((m) => m[name](...args)).catch(report);
  return undefined;
};
export const pushToDataLayer = enqueue("pushToDataLayer");
export const pushEventToDataLayer = enqueue("pushEventToDataLayer");

export const isPersonalizationEnabled = () => (core ? core.isPersonalizationEnabled() : personalization);
export const initRumTracking = (...args) => (core ? core.initRumTracking(...args) : (ev, cb) => load().then((m) => m.initRumTracking(...args)(ev, cb)));
export const getAirlockHandle = (...args) => {
  if (core) return core.getAirlockHandle(...args);
  throw new Error("getAirlockHandle: the Airlock library is still loading (await initMartech first)");
};
export const installAdobeDataLayerProxy = (...args) => {
  if (core) return core.installAdobeDataLayerProxy(...args);
  throw new Error("installAdobeDataLayerProxy: the Airlock library is still loading (await initMartech first)");
};
