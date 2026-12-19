/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ./martech.js for the license notice.
 */
// The real RUM boot (spec 030-02), served as `eds-rum.js` beside the `eds.js` sampling stub (spec 072-08 S1).
// It holds only the helix-rum pieces, so a selected page does not download Alloy, GA4 or the other connectors.
import { createAirlock } from "../../core/airlock.js";
import { startCwvCapture } from "../../connectors/helix-rum/cwv-capture.js";
import { rumUrl, resolveWeight } from "../../connectors/helix-rum/map.js";
import { DEFAULT_COLLECT_BASE_URL, HELIX_RUM_EGRESS_PURPOSES } from "../../connectors/helix-rum/connector.js";
import { unloadMapper } from "../../connectors/helix-rum/unload-mapper.js";
import { onLCP, onCLS, onINP } from "web-vitals/attribution";

/**
 * Boot airlock as the page's GOVERNED RUM authority (spec 030-02) — *"airlock
 * replaces your RUM tag: off-thread, governed, already measuring."* Emits the
 * core RUM checkpoints (`top`/`error`/`cwv`, incl. INP at page-hide via 030-01's
 * connector-generic unload dispatcher), confined to `ot.aem.live`, **NOT**
 * consent-gated (RUM's governance class, spec 022).
 *
 * SAMPLING is minted ONCE here on the MAIN thread (`{weight, id, isSelected}`)
 * and passed to (a) the worker connector (via `connectorConfig`, so the chamber
 * maps the SAME id/weight) and (b) the endpoint ceiling + the unload mapper — so
 * main and worker agree byte-for-byte (the 030-01/030-02 endpoint-ceiling
 * coupling the frame-critique flagged). An UNSELECTED page emits nothing
 * (sampleRUM parity).
 *
 * SCOPED replace: covers `top`/`error`/`cwv` only — NOT the enhancer's
 * interaction/lifecycle checkpoints (deferred — spec 030 § honest bounds); a real
 * production cutover is gated on the creds-gated live `ot.aem.live` wire-shape
 * check (030-04). `web-vitals/attribution` subscribers are DI'd (overridable) so
 * this boots headlessly in tests.
 *
 * @param {object} [opts]
 * @param {string} [opts.collectBaseURL] RUM collector base (default `ot.aem.live`)
 * @param {string} [opts.rate]           a sampleRUM rate name (on/high/medium/low/off)
 * @param {number} [opts.weight]         a raw sampling weight (wins over `rate`)
 * @param {string} [opts.referer]        host-sourced page ref (default `document.referrer`)
 * @param {Record<string,string>} [opts.consent] consent vector; only a denied measurement entry affects RUM (granted by default)
 * @param {boolean} [opts.consentStrict] strict regime: drops RUM if measurement is explicitly denied
 * @param {boolean} [opts.forceSelect]   test seam: force `isSelected` past the random gate
 * @param {Function} [opts.onLCP] [opts.onCLS] [opts.onINP] web-vitals subscriber overrides (tests inject stubs)
 * @returns {{ push, pushCritical, setConsent, getState, flushNow, stats, dispose, sampled: boolean }}
 */
export function bootHelixRum(opts = {}) {
  const {
    collectBaseURL = DEFAULT_COLLECT_BASE_URL,
    rate,
    weight: weightOverride,
    referer = (typeof document !== "undefined" && document.referrer) || "",
    forceSelect,
    id: idOverride, // additive: the sampling stub (./helix-rum-stub.js) mints the id and hands it over
    consent,
    consentStrict,
    onLCP: onLCPImpl = onLCP,
    onCLS: onCLSImpl = onCLS,
    onINP: onINPImpl = onINP,
    onDiagnostic,
  } = opts;

  // Mint the per-page sampling ONCE on the MAIN thread — the worker connector, the
  // endpoint ceiling, and the unload dispatcher (mapToRum) all use THESE values.
  const weight = resolveWeight({ rate, weight: weightOverride });
  const id = idOverride || crypto.randomUUID().slice(-9);
  const isSelected = forceSelect !== undefined ? !!forceSelect : weight > 0 && Math.random() * weight < 1;
  const endpoint = rumUrl(collectBaseURL, weight);

  // Unselected page-load: emit NOTHING (sampleRUM parity — an unsampled page fires no beacon).
  if (!isSelected) {
    const noop = () => {};
    return { push: noop, pushCritical: noop, setConsent: noop, getState: () => undefined, flushNow: noop, stats: () => ({}), dispose: noop, sampled: false };
  }

  const ctx = { referer };
  const airlock = createAirlock({
    connector: "helix-rum",
    unloadMapper,
    // The worker connector gets the SAME sampling (id/weight/isSelected) so its
    // steady-state beacons match; `sampling` also drives the main-thread unload
    // mapper (mapToRum) via core/airlock.js's 030-01 criticalMapper selection.
    connectorConfig: { collectBaseURL, weight, id, isSelected: true, ctx, sampling: { weight, id } },
    endpoints: [endpoint], // host-owned ceiling (ADR-0006) — byte-matches the connector's endpoint
    ctx,
    // 067-11: the measurement purpose is granted by default (no consent input -> sends, as stock EDS does);
    // an explicit `denied` holds the beacon at the seal. Still confined to `ot.aem.live`.
    egressPurposes: HELIX_RUM_EGRESS_PURPOSES,
    holdOnDenied: true,
    consent,
    consentStrict,
    trackers: 1,
    onDiagnostic, // spec 028: inspector diagnostic sink pass-through (see bootGa4Core)
  });

  const push = (evt) => airlock.push(evt);

  // Capture wiring — the one-call-site changes 022-01/02/04 deferred to "a production adapter".
  push({ event: "top" }); // page-view on load
  if (typeof addEventListener === "function") {
    addEventListener("error", (e) => push({ event: "error", source: e && e.filename, target: e && e.message }));
    addEventListener("unhandledrejection", (e) => push({ event: "error", source: "unhandledrejection", target: e && String(e.reason) }));
    addEventListener("securitypolicyviolation", (e) => push({ event: "error", source: e && e.blockedURI, target: e && e.violatedDirective }));
  }
  startCwvCapture({ push, onLCP: onLCPImpl, onCLS: onCLSImpl, onINP: onINPImpl }); // LCP/CLS/INP (incl. INP at page-hide)

  return {
    push,
    pushCritical: (evt) => airlock.pushCritical(evt),
    setConsent: (v) => airlock.setConsent(v),
    getState: (p) => airlock.getState(p),
    flushNow: () => airlock.flushNow(),
    stats: () => airlock.stats(),
    dispose: () => airlock.dispose(),
    sampled: true,
  };
}
