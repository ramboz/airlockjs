/*
 * Copyright the Airlock contributors.
 * Portions derive from `adobe-rnd/aem-martech` (Apache-2.0; the upstream file carries no copyright line, the holder is
 * inferred as Adobe Inc. from its package.json: see THIRD_PARTY_NOTICES.md).
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with
 * the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on
 * an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations under the License.
 *
 * NOTICE: this file closely follows `adobe-rnd/aem-martech` (Apache-2.0, pinned at commit 1aa3dee3, `src/index.js`): the
 * exports, and in places the logic (the consent-object build, the proposition-apply loop, the page-activation and display
 * reporting flow, the data-layer state merge), are carried over and adapted to the `bootAlloy` handle. This file was
 * changed from that source: it runs against the handle, not `window.alloy`. See THIRD_PARTY_NOTICES.md at the repository root.
 */

// Spec 069-03 (ADR-0065): the Airlock martech library. The same exports as `aem-martech`, written against the `bootAlloy`
// handle: Alloy runs in the chamber, so this module never reads or writes `window.alloy`, `window.__alloyNS` or
// `window[alloyInstanceName]`, never imports `alloy.min.js` on the main thread, loads no ACDL, and installs no
// `window.adobeDataLayer` unless the site calls `installAdobeDataLayerProxy` itself (a migration aid).
//
// A site that called `window.alloy(...)` directly fails loudly: there is no such global. Reach the other ADR-0063
// commands with `getAirlockHandle().command(name, options)`.
//
// Differences from `aem-martech`, each pinned by a test (test/adobe-069-03-martech.test.js):
//   - `martechConfig.airlock` ({ bundleUrl, workerUrl, reservedPlacements, cookieGrantNarrowing, storageGrantNarrowing } only; the two narrowings (064-18) can only shrink the stock cookie/storage grant, are passed to `bootAlloy` and, with `airlock.hubSession`, also to the hub session; spec 072-02: `reservedPlacements` is the scope -> reserve-handle
//     map of `bootAlloy`, passed on unchanged, and the eager `renderDecisions:false` fetch fills those scopes itself, once) or `martechConfig.handle` is how the chamber is reached;
//     `dataLayerUrl` does not exist. `alloyInstanceName` is inert (other than "alloy" it is diagnosed).
//   - `defaultConsent: "in"` is not honoured (diagnosed `defaultConsent-in-not-honoured`); `"out"` sends nothing and drops
//     events until `updateUserConsent` grants.
//   - `martechDelayed` loads no Launch container (`launch-not-loaded` per URL).
//   - `applyPersonalization(viewName)` renders the cached view; stock 2.31.1 is a no-op for the bare form.
//   - A call queued before the chamber exists shares the data layer's 200-entry pre-attach cap (also without a data
//     layer); an evicted call's promise rejects. If the boot fails, every queued call rejects and later calls reject at once.
//   - A function in `webSDKConfig` (`onBeforeEventSend`, the link filters) makes `initMartech` throw: callbacks live in the
//     chamber config file (ADR-0074). `shouldProcessEvent` was removed and throws too. The library's own hook only merges the data-layer state.
//   - Under `defaultConsent: "out"` a send made right after an unawaited `updateUserConsent` waits for it; a send with no
//     grant is dropped (`consent-out-event-dropped`). Data-layer events are checked against the consent call pending when
//     they drain (not when they were pushed). With overlapping consent calls the last call made decides the grant.
//     Events between two calls are checked against the last call's grant (stock uses an in-order queue); a last call
//     whose `setAdobeConsent` rejects leaves the grant unchanged; a grant/send/revoke sequence drops the send.
//   - A failed boot rethrows from `martechLazy` after restoring body visibility; stock catches it inside its
//     personalization fetch and goes on to schedule the page view (accepted).
//   - Any `webSDKConfig` option the library cannot carry is diagnosed `unsupported-option`. These options stay inert and
//     are not diagnosed: `debugEnabled`, `autoCollectPropositionInteractions`. `targetMigrationEnabled` is carried to `bootAlloy`
//     (071-117): it grants the `mbox`/`mboxEdgeCluster` cookies and uses the `/ee/t34/` path, as stock does.
//
// Diagnostics go to `createMartech(handle, { onDiagnostic })` (default: `console.warn`).

import { bootAlloy } from "./index.js";
import { htmlOfDecision } from "../../connectors/alloy/decisions.js";
import { createLibraryAlloyBridge } from "./alloy-bridge.js";
import { shouldProcessEventError, findConfigFunction, functionInConfigMessage } from "./chamber-config.js";
import { collectStockContext } from "./before-event-send.js";
import { createDataLayer, MAX_HELD_EVENTS } from "./martech-datalayer.js";

export const DEFAULT_CONFIG = {
  analytics: true,
  alloyInstanceName: "alloy",
  trackPageView: true,
  dataLayer: true,
  dataLayerInstanceName: "adobeDataLayer",
  includeDataLayerState: true,
  launchUrls: [],
  personalization: true,
  performanceOptimized: true,
  personalizationTimeout: 1000,
  decisionScopes: [],
};

const AIRLOCK_KEYS = new Set(["bundleUrl", "workerUrl", "reservedPlacements", "cookieGrantNarrowing", "storageGrantNarrowing"]);
// Passed on to `bootAlloy`, or consumed by the library itself.
const CARRIED_WEBSDK = new Set(["orgId", "datastreamId", "edgeConfigId", "edgeDomain", "context", "thirdPartyCookiesEnabled", "clickCollectionEnabled", "defaultConsent", "targetMigrationEnabled"]);
const INERT_WEBSDK = new Set(["debugEnabled", "autoCollectPropositionInteractions"]);
const FORBIDDEN_NAMES = ["alloy", "__alloyNS"];
const DOM_ACTION = "https://ns.adobe.com/personalization/dom-action";

function promiseWithTimeout(promise, timeout = 1000) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Operation timed out after ${timeout}ms`)), timeout); }),
  ]).finally(() => clearTimeout(timer));
}

function handleRejectedPromise(error) {
  try {
    const [, file, line] = error.stack.split("\n")[1].trim().split(" ")[1].match(/(.*):(\d+):(\d+)/);
    error.sourceURL = file;
    error.line = line;
  } catch (err) { /* decorating never fails the call */ }
  throw error;
}

function onPageActivation(cb) {
  if (document.prerendering) document.addEventListener("prerenderingchange", cb, { once: true });
  else cb();
}

function onDecoratedElement(fn) {
  if (document.querySelector('[data-block-status="loaded"],[data-section-status="loaded"]')) fn();
  const observer = new MutationObserver((mutations) => {
    if (mutations.some((m) => m.target.tagName === "BODY" || m.target.dataset.sectionStatus === "loaded" || m.target.dataset.blockStatus === "loaded")) fn();
  });
  const main = document.querySelector("main");
  if (main) observer.observe(main, { subtree: true, attributes: true, attributeFilter: ["data-block-status", "data-section-status"] });
  observer.observe(document.body, { childList: true });
  return () => observer.disconnect();
}

/** The Adobe 2.0 consent object `aem-martech`'s `updateUserConsent` builds. */
export function buildConsentObject(consent) {
  let marketingConfig;
  if (typeof consent.marketing === "boolean") {
    marketingConfig = { any: { val: consent.marketing ? "y" : "n" }, preferred: "email" };
  } else if (typeof consent.marketing === "object") {
    marketingConfig = {
      preferred: consent.marketing.preferred || "email",
      any: { val: (consent.marketing.email || consent.marketing.push || consent.marketing.sms) ? "y" : "n" },
      email: { val: consent.marketing.email ? "y" : "n" },
      push: { val: consent.marketing.push ? "y" : "n" },
      sms: { val: consent.marketing.sms ? "y" : "n" },
    };
  }
  return [{
    standard: "Adobe",
    version: "2.0",
    value: {
      collect: { val: consent.collect ? "y" : "n" },
      marketing: marketingConfig,
      personalize: { content: { val: consent.personalize ? "y" : "n" } },
      share: { val: consent.share ? "y" : "n" },
    },
  }];
}

/**
 * @param {object} [handle] a `bootAlloy` handle; without one `initMartech` boots the chamber from `martechConfig.airlock`
 * @param {{ onDiagnostic?: (record: object) => void, boot?: Function }} [opts] `boot` replaces `bootAlloy` (tests)
 */
export function createMartech(handle, opts = {}) {
  if (handle !== undefined && handle !== null) assertHandle(handle);
  const diagnose = typeof opts.onDiagnostic === "function" ? opts.onDiagnostic : (r) => console.warn(r);
  const boot = typeof opts.boot === "function" ? opts.boot : bootAlloy;
  const say = (kind, option, reason) => safeDiagnose({ level: "warn", kind, ...(option ? { option } : {}), reason });
  // A throwing sink never breaks the page; every diagnostic path (library, bridge, data layer, boot) goes through it.
  function safeDiagnose(record) { try { diagnose(record); } catch (e) { /* ignore */ } }

  let config;
  let theHandle = handle || null;
  let alloy = null;
  let dl = null;
  let booting = null;
  let booted = false;
  let bootError = null;
  let outstanding = 0;
  const pending = new Set();
  const direct = [];
  let consentOut = false;
  let granted = false;
  let consentSeq = 0;
  // The latest `updateUserConsent` call, set the moment it is made so a send made right after it waits for it.
  let pendingConsent = null;
  let viewScopesWarned = false;

  let response;
  let domActionPropositionIds = new Set();
  const renderedPropositionIds = new Set();
  const reportedPropositionIds = new Set();
  let initialDisplayReported = false;
  let personalizationTimedOut = false;
  let reservedMap = null;
  const filledReserved = new Set();

  function assertInitialized(method) {
    if (!config) throw new Error(`Martech needs to be initialized before the \`${method}\` method is called`);
  }

  // A call made before the chamber exists is queued in the data layer's queue (so it keeps push order with data-layer
  // events and shares its cap), or in `direct` without a data layer (same cap); once booted and drained, calls run at once.
  // `run` receives the consent call in flight when the call was made, so a grant made just before it is waited for.
  function whenReady(run) {
    if (bootError) return Promise.reject(bootError);
    const gate = pendingConsent;
    if (booted && outstanding === 0) return run(gate);
    return new Promise((resolve, reject) => {
      outstanding += 1;
      let live = true;
      const entry = {
        fail(err) { if (live) { live = false; outstanding -= 1; pending.delete(entry); reject(err); } },
      };
      pending.add(entry);
      const call = () => {
        if (!live) return;
        live = false;
        outstanding -= 1;
        pending.delete(entry);
        try { Promise.resolve(run(gate)).then(resolve, reject); } catch (e) { reject(e); }
      };
      call.onDrop = () => entry.fail(new Error("airlock: a call made before the chamber was ready was dropped (the held queue is full)"));
      if (dl) dl.enqueue(call);
      else {
        direct.push(call);
        while (direct.length > MAX_HELD_EVENTS) {
          direct.shift().onDrop();
          say("held-call-overflow", undefined, `held-call queue full (cap ${MAX_HELD_EVENTS}) before the chamber exists: oldest held call dropped`);
        }
      }
    });
  }

  function failQueued(err) {
    bootError = err;
    for (const entry of [...pending]) entry.fail(err);
    direct.length = 0;
  }

  const sendEvent = async (payload, gate = null) => {
    if (consentOut) {
      if (gate) await gate;
      if (!granted) {
        say("consent-out-event-dropped", "defaultConsent", 'defaultConsent "out": the event was dropped because no updateUserConsent grant had landed');
        return {};
      }
    }
    return alloy("sendEvent", payload);
  };

  // The library's own hook (ADR-0074): data-layer state only; a site hook lives in the chamber config file.
  const hook = (payload) => {
    if (config.dataLayer && config.includeDataLayerState && dl) payload.xdm = { ...payload.xdm, ...dl.getStateSnapshot() };
    return true;
  };

  async function sendAnalyticsEvent(xdmData, dataMapping = {}, configOverrides = {}) {
    assertInitialized("sendAnalyticsEvent");
    console.assert(config.analytics, "Analytics tracking is disabled in the martech config");
    if (!config.analytics) return undefined;
    try {
      return await whenReady((gate) => sendEvent({ documentUnloading: true, xdm: xdmData, data: dataMapping, edgeConfigOverrides: configOverrides }, gate));
    } catch (err) {
      return handleRejectedPromise(err instanceof Error ? err : new Error(err));
    }
  }

  // The data layer drains only after the chamber exists, in push order: its events send at once (no second queueing).
  async function sendDataLayerEvent(xdmData, dataMapping = {}, configOverrides = {}) {
    try {
      return await sendEvent({ documentUnloading: true, xdm: xdmData, data: dataMapping, edgeConfigOverrides: configOverrides }, pendingConsent);
    } catch (err) {
      return handleRejectedPromise(err instanceof Error ? err : new Error(err));
    }
  }

  function publicSendEvent(payload) {
    return (async () => {
      assertInitialized("sendEvent");
      if (!viewScopesWarned && payload && Array.isArray(payload.decisionScopes) && payload.decisionScopes.includes("__view__") && config.decisionScopes && config.decisionScopes.length) {
        viewScopesWarned = true;
        say("unsupported-option", "decisionScopes", "a page `__view__` scope next to named scopes is decided by the chamber's Alloy; the scopes it sends can differ from live Alloy's");
      }
      return whenReady((gate) => sendEvent(payload, gate));
    })();
  }

  function reportDisplayedPropositions(propositions) {
    return sendAnalyticsEvent({
      eventType: "decisioning.propositionDisplay",
      _experience: { decisioning: { propositions, propositionEventType: { display: 1 } } },
    });
  }

  function reportLateDisplayedPropositions(propositionIds) {
    if (!initialDisplayReported) return;
    const newlyDisplayed = ((response && response.propositions) || [])
      .filter((p) => propositionIds.includes(p.id) && !reportedPropositionIds.has(p.id))
      .map((p) => ({ id: p.id, scope: p.scope, scopeDetails: p.scopeDetails }));
    if (!newlyDisplayed.length) return;
    newlyDisplayed.forEach((p) => reportedPropositionIds.add(p.id));
    onPageActivation(() => { reportDisplayedPropositions(newlyDisplayed).catch(() => {}); });
  }

  // Spec 072-02: the eager fetch sends `renderDecisions:false`, and `bootAlloy` fills a reserved scope only on a rendering call, so
  // the library delivers a proposition aimed at a reserved scope to that scope's handle itself (the sanitizing `fill`, once per scope).
  // A reserved scope with no html item, or whose handle rejects, is dropped with a diagnostic: it is never applied or lazily reserved.
  // Either way its id stays out of the display report unless it was filled (domActionPropositionIds is "reported only once rendered").
  async function fillReservedPropositions(propositions) {
    for (const p of propositions) {
      const scope = p.scope;
      const drop = (reason) => { domActionPropositionIds.add(p.id); safeDiagnose({ level: "warn", kind: "decisions", disposition: "dropped", reason, scope }); };
      if (filledReserved.has(scope)) { drop("the reserved placement is already filled"); continue; }
      const html = htmlOfDecision(p);
      if (!html) { drop("the decision for the reserved placement carried no renderable html-content-item"); continue; }
      let handle;
      try { handle = await reservedMap[scope]; } catch (e) { drop("the reserved placement handle rejected (the prehide backstop reveals the box)"); continue; }
      filledReserved.add(scope);
      try { handle.fill(html); } catch (e) { drop("the reserved placement fill threw"); continue; }
      renderedPropositionIds.add(p.id);
    }
  }

  async function applyPropositions() {
    const renderDecisionResponse = await whenReady((gate) => sendEvent({
      type: "decisioning.propositionFetch",
      renderDecisions: false,
      personalization: { sendDisplayEvent: false, ...(config.decisionScopes && config.decisionScopes.length && { decisionScopes: config.decisionScopes }) },
    }, gate));
    response = renderDecisionResponse;
    if (!renderDecisionResponse || !renderDecisionResponse.propositions) return [];
    if (personalizationTimedOut) return renderDecisionResponse;
    const all = structuredClone(renderDecisionResponse.propositions);
    // Started here and awaited before returning, so a slow reserved handle never delays the unreserved placements below.
    const filling = reservedMap ? fillReservedPropositions(all.filter((p) => Object.prototype.hasOwnProperty.call(reservedMap, p.scope))) : null;
    let propositions = all
      .filter((p) => !(reservedMap && Object.prototype.hasOwnProperty.call(reservedMap, p.scope)))
      .filter((p) => p.items.some((i) => i.schema === DOM_ACTION));
    for (const p of propositions) domActionPropositionIds.add(p.id);
    if (filling) filling.catch(() => {});
    let disconnect;
    let isApplying = false;
    let pendingRun = false;
    const run = async () => {
      if (!propositions.length || personalizationTimedOut) {
        if (disconnect) disconnect();
        return;
      }
      if (isApplying) { pendingRun = true; return; }
      isApplying = true;
      try {
        const applied = await whenReady(() => alloy("applyPropositions", { propositions }));
        const newlyRendered = [];
        ((applied && applied.propositions) || []).forEach((item) => {
          if (item.renderAttempted) {
            renderedPropositionIds.add(item.id);
            newlyRendered.push(item.id);
            propositions = propositions.filter((p) => p.id !== item.id);
          }
        });
        reportLateDisplayedPropositions(newlyRendered);
        if (!propositions.length && disconnect) disconnect();
      } finally {
        isApplying = false;
        if (pendingRun) { pendingRun = false; runSafe(); }
      }
    };
    const runSafe = () => run().catch((e) => say("apply-propositions-failed", "applyPropositions", `applying the propositions failed (${String((e && e.message) || e)})`));
    disconnect = onDecoratedElement(runSafe);
    if (filling) await filling;
    return renderDecisionResponse;
  }

  function checkAirlockKeys(airlock) {
    if (airlock === undefined) return;
    if (!airlock || typeof airlock !== "object") throw new Error("martechConfig.airlock must be an object with bundleUrl and workerUrl");
    if (airlock.reservedPlacements !== undefined && (!airlock.reservedPlacements || typeof airlock.reservedPlacements !== "object" || Array.isArray(airlock.reservedPlacements))) {
      throw new Error("martechConfig.airlock.reservedPlacements must be an object mapping a decision scope to its reserved placement handle promise");
    }
    for (const key of Object.keys(airlock)) {
      if (!AIRLOCK_KEYS.has(key)) throw new Error(`martechConfig.airlock.${key} is not allowed: only bundleUrl, workerUrl, reservedPlacements, cookieGrantNarrowing and storageGrantNarrowing can be set (consent is decided by updateUserConsent, never at boot)`);
    }
  }

  function bootOptions(webSDKConfig, martechConfig, prebooted) {
    const cc = webSDKConfig.clickCollection && typeof webSDKConfig.clickCollection === "object" ? webSDKConfig.clickCollection : null;
    // Only the explicit grouping flag (071-08 transient grouping) is carried; everything else stays diagnosed. Callbacks are refused in initMartech.
    const guard = cc?.eventGroupingEnabled === true;
    const ignoredNested = cc ? Object.keys(cc).filter((k) => !(k === "eventGroupingEnabled" && guard) && !(k === "sessionStorageEnabled" && guard && cc.sessionStorageEnabled === true)) : [];
    for (const key of Object.keys(webSDKConfig)) {
      if (CARRIED_WEBSDK.has(key) || INERT_WEBSDK.has(key)) continue;
      if (key === "clickCollection" && cc) {
        if (!ignoredNested.length && guard) continue;
        if (guard) {
          say("unsupported-option", key, `webSDKConfig.clickCollection.${ignoredNested.join(", ")} cannot be carried by the airlock library and ${ignoredNested.length > 1 ? "are" : "is"} ignored`);
          continue;
        }
      }
      say("unsupported-option", key, `webSDKConfig.${key} cannot be carried by the airlock library and is ignored`);
    }
    if (martechConfig.alloyInstanceName !== undefined && martechConfig.alloyInstanceName !== "alloy") {
      say("unsupported-option", "alloyInstanceName", "the library has no page global: alloyInstanceName is inert");
    }
    if (martechConfig.dataLayerUrl !== undefined) say("unsupported-option", "dataLayerUrl", "no ACDL file is loaded: dataLayerUrl does not exist");
    if (webSDKConfig.defaultConsent === "in") {
      say("defaultConsent-in-not-honoured", "defaultConsent", 'defaultConsent "in" would grant before any consent call; the boot stays pending');
    }
    const out = { ...(martechConfig.airlock || {}) };
    for (const key of ["orgId", "edgeDomain", "thirdPartyCookiesEnabled", "clickCollectionEnabled", "targetMigrationEnabled"]) {
      if (webSDKConfig[key] !== undefined) out[key] = webSDKConfig[key];
    }
    if (webSDKConfig.datastreamId !== undefined) out.datastreamId = webSDKConfig.datastreamId;
    if (webSDKConfig.edgeConfigId !== undefined) out.edgeConfigId = webSDKConfig.edgeConfigId;
    // A prebooted handle never receives them (diagnosed in initMartech).
    if (!prebooted) {
      if (guard) out.clickCollection = { eventGroupingEnabled: true, ...(cc.sessionStorageEnabled === true ? { sessionStorageEnabled: true } : {}) };
    }
    out.context = Array.isArray(webSDKConfig.context) ? webSDKConfig.context : ["web", "device", "environment"];
    out.onDiagnostic = safeDiagnose;
    // Wires the decisions capability so sendEvent resolves the propositions (the sink itself needs no work).
    out.onDecisions = () => {};
    return out;
  }

  function ensureBooted() {
    if (booting) return booting;
    booting = (async () => {
      try {
        if (!theHandle) theHandle = await boot(config.bootOptions);
        assertHandle(theHandle);
        alloy = createLibraryAlloyBridge(theHandle, { onBeforeEventSend: hook, onDiagnostic: safeDiagnose, getContext: () => collectStockContext() });
        await alloy("configure", { context: config.bootOptions.context });
        booted = true;
        // The queued calls run now; the data layer's events stay held until martechLazy attaches it.
        if (dl) dl.flushCalls();
        else direct.splice(0).forEach((call) => call());
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        failQueued(error);
        handleRejectedPromise(error);
      }
    })();
    return booting;
  }

  async function initMartech(webSDKConfig, martechConfig = {}) {
    if (config) throw new Error("Martech is already initialized.");
    // ADR-0074 failure modes 7 and 4: refused before anything is set, so a failed call can be retried.
    if (martechConfig.shouldProcessEvent !== undefined || (webSDKConfig && webSDKConfig.shouldProcessEvent !== undefined)) throw shouldProcessEventError();
    const callback = findConfigFunction(webSDKConfig);
    if (callback) throw new Error(functionInConfigMessage(callback));
    if (!webSDKConfig || (!webSDKConfig.datastreamId && !webSDKConfig.edgeConfigId)) throw new Error('Please set your "datastreamId" for the WebSDK config.');
    if (!webSDKConfig.orgId) throw new Error('Please set your "orgId" for the WebSDK config.');
    checkAirlockKeys(martechConfig.airlock);
    const given = martechConfig.handle || handle;
    if (given) assertHandle(given);
    else if (!martechConfig.airlock || typeof martechConfig.airlock.bundleUrl !== "string") throw new Error("Please set martechConfig.airlock.bundleUrl (or pass martechConfig.handle) so the Alloy chamber can be booted.");

    reservedMap = martechConfig.airlock && martechConfig.airlock.reservedPlacements ? martechConfig.airlock.reservedPlacements : null;
    const next = { ...DEFAULT_CONFIG, ...martechConfig };
    const { airlock, handle: ignored, ...rest } = next;
    config = rest;
    if (given) {
      for (const key of ["edgeDomain", "thirdPartyCookiesEnabled", "clickCollectionEnabled", "targetMigrationEnabled"]) {
        if (webSDKConfig[key] !== undefined) say("unsupported-option", key, `webSDKConfig.${key} is a boot option and the given handle is already booted: it is ignored`);
      }
      if (martechConfig.airlock !== undefined) say("unsupported-option", "airlock", "martechConfig.airlock is ignored when a handle is given");
    }
    config.bootOptions = bootOptions(webSDKConfig, { ...martechConfig, airlock }, !!given);
    consentOut = webSDKConfig.defaultConsent === "out";
    theHandle = given || null;
    if (config.dataLayer) {
      dl = createDataLayer({
        onEvent: (...args) => sendDataLayerEvent(...args),
        diagnose: safeDiagnose,
      });
    }
    if (config.personalization) await ensureBooted();
    return undefined;
  }

  function pushToDataLayer(payload) {
    assertInitialized("pushToDataLayer");
    if (!config.dataLayer || !dl) throw new Error("The data layer is disabled in the martech config");
    dl.push(payload);
  }

  function pushEventToDataLayer(event, xdm, data, configOverrides) {
    pushToDataLayer({ event, xdm, data, configOverrides });
  }

  async function updateUserConsent(consent) {
    assertInitialized("updateUserConsent");
    const object = buildConsentObject(consent);
    const wantsGrant = consent.collect === true;
    const mine = ++consentSeq;
    const result = whenReady(async () => {
      await theHandle.setAdobeConsent(object);
      // overlapping calls settle in any order: only the last call made decides `granted`
      if (mine === consentSeq) granted = wantsGrant;
      return {};
    });
    // Set at once (before any await) so a send made right after it, unawaited, waits for it.
    const settled = result.then(() => {}, () => {}).then(() => { if (pendingConsent === settled) pendingConsent = null; });
    pendingConsent = settled;
    return result;
  }

  function initRumTracking(sampleRUM, options = {}) {
    if (options.withRumEnhancer) say("unsupported-option", "withRumEnhancer", "the RUM enhancer is a main-thread script and is not loaded by the airlock library");
    if (sampleRUM.always) {
      return (ev, cb) => sampleRUM.always.on(ev, (data) => cb(data));
    }
    return (ev, cb) => document.addEventListener("rum", (event) => {
      const data = event.detail || {};
      if (data.checkpoint !== ev) return;
      cb(data);
    });
  }

  function isPersonalizationEnabled() {
    return !!(config && config.personalization);
  }

  async function getPersonalizationForView(viewName) {
    assertInitialized("getPersonalizationForView");
    if (!viewName) throw new Error("The `viewName` parameter needs to be defined");
    return whenReady((gate) => sendEvent({ renderDecisions: true, xdm: { web: { webPageDetails: { viewName } } } }, gate));
  }

  async function applyPersonalization(viewName) {
    assertInitialized("applyPersonalization");
    if (!viewName) throw new Error("The `viewName` parameter needs to be defined");
    // The handle directly: the stock-shaped wrapper would match stock and render nothing for the bare form.
    return whenReady(() => theHandle.applyPropositions({ viewName }));
  }

  async function martechEager() {
    assertInitialized("martechEager");
    if (config.personalization && config.performanceOptimized) {
      return promiseWithTimeout(applyPropositions(), config.personalizationTimeout)
        .catch(() => { personalizationTimedOut = true; })
        .finally(() => {
          onPageActivation(() => {
            const propositions = ((response && response.propositions) || [])
              .filter((p) => !domActionPropositionIds.has(p.id) || renderedPropositionIds.has(p.id))
              .map((p) => ({ id: p.id, scope: p.scope, scopeDetails: p.scopeDetails }));
            propositions.forEach((p) => reportedPropositionIds.add(p.id));
            initialDisplayReported = true;
            if (!config.trackPageView && !propositions.length) return;
            sendAnalyticsEvent({
              eventType: config.trackPageView ? "web.webpagedetails.pageViews" : "decisioning.propositionDisplay",
              ...(propositions.length && { _experience: { decisioning: { propositions, propositionEventType: { display: 1 } } } }),
            }).catch(() => {});
          });
        });
    }
    if (config.personalization) document.body.style.visibility = "hidden";
    return undefined;
  }

  async function martechLazy() {
    assertInitialized("martechLazy");
    if (config.dataLayer && dl) dl.scanBlocks(document);
    if (!config.personalization) {
      await ensureBooted();
      if (dl) dl.attach({ analytics: config.analytics });
      if (config.trackPageView) {
        onPageActivation(() => { sendAnalyticsEvent({ eventType: "web.webpagedetails.pageViews" }).catch(() => {}); });
      }
      return;
    }
    try { await ensureBooted(); } catch (err) {
      // stock's finally: a failed boot must not leave the body hidden
      if (!config.performanceOptimized) document.body.style.visibility = null;
      throw err;
    }
    if (dl) dl.attach({ analytics: config.analytics });
    if (!config.performanceOptimized) {
      try {
        response = await promiseWithTimeout(
          whenReady((gate) => sendEvent({ renderDecisions: true, decisionScopes: [...new Set(["__view__", ...(config.decisionScopes || [])])] }, gate)),
          config.personalizationTimeout,
        );
      } catch (err) { /* the page shows its default content */ } finally {
        document.body.style.visibility = null;
      }
      if (config.trackPageView) {
        onPageActivation(() => { sendAnalyticsEvent({ eventType: "web.webpagedetails.pageViews" }).catch(() => {}); });
      }
    }
  }

  async function martechDelayed() {
    assertInitialized("martechDelayed");
    for (const url of config.launchUrls || []) say("launch-not-loaded", "launchUrls", `${url}: a Launch container is a main-thread script and is not loaded by the airlock library`);
    return [];
  }

  function getAirlockHandle() {
    if (!theHandle || !booted) throw new Error("getAirlockHandle: the Airlock handle does not exist yet (it is booted by initMartech with personalization on, or by martechLazy with it off)");
    return theHandle;
  }

  function installAdobeDataLayerProxy(options = {}) {
    assertInitialized("installAdobeDataLayerProxy");
    if (!dl) throw new Error("The data layer is disabled in the martech config");
    const instanceName = options.instanceName === undefined ? config.dataLayerInstanceName : options.instanceName;
    if (FORBIDDEN_NAMES.includes(instanceName) || instanceName === config.alloyInstanceName) {
      throw new Error(`installAdobeDataLayerProxy: "${String(instanceName)}" would write a global Alloy name`);
    }
    return dl.installAdobeDataLayerProxy({ instanceName });
  }

  return {
    initMartech,
    sendEvent: publicSendEvent,
    sendAnalyticsEvent,
    pushToDataLayer,
    pushEventToDataLayer,
    updateUserConsent,
    initRumTracking,
    isPersonalizationEnabled,
    getPersonalizationForView,
    applyPersonalization,
    martechEager,
    martechLazy,
    martechDelayed,
    getAirlockHandle,
    installAdobeDataLayerProxy,
  };
}

function assertHandle(h) {
  if (!h || typeof h.setAdobeConsent !== "function") {
    throw new Error("The Airlock handle must provide setAdobeConsent (a bootAlloy handle): the library never calls setConsent");
  }
  for (const method of ["sendEvent", "applyPropositions", "command"]) {
    if (typeof h[method] !== "function") throw new Error(`The Airlock handle must provide ${method} (a bootAlloy handle)`);
  }
}

let defaultInstance = null;
const instance = () => {
  if (!defaultInstance) defaultInstance = createMartech();
  return defaultInstance;
};

export const initMartech = (...args) => instance().initMartech(...args);
export const sendEvent = (...args) => instance().sendEvent(...args);
export const sendAnalyticsEvent = (...args) => instance().sendAnalyticsEvent(...args);
export const pushToDataLayer = (...args) => instance().pushToDataLayer(...args);
export const pushEventToDataLayer = (...args) => instance().pushEventToDataLayer(...args);
export const updateUserConsent = (...args) => instance().updateUserConsent(...args);
export const initRumTracking = (...args) => instance().initRumTracking(...args);
export const isPersonalizationEnabled = (...args) => instance().isPersonalizationEnabled(...args);
export const getPersonalizationForView = (...args) => instance().getPersonalizationForView(...args);
export const applyPersonalization = (...args) => instance().applyPersonalization(...args);
export const martechEager = (...args) => instance().martechEager(...args);
export const martechLazy = (...args) => instance().martechLazy(...args);
export const martechDelayed = (...args) => instance().martechDelayed(...args);
export const getAirlockHandle = (...args) => instance().getAirlockHandle(...args);
export const installAdobeDataLayerProxy = (...args) => instance().installAdobeDataLayerProxy(...args);
