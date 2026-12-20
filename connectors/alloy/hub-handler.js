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
import { createAlloyEngine } from "./engine.js";
import { ALLOY_EGRESS_PURPOSES } from "./connector.js";

const INIT_KEYS = ["cache", "credentials", "referrerPolicy", "keepalive"];

const MAX_HELD = 200;
const noop = () => {};
const HOST_METHODS = Object.freeze(["init", "driveEvent", "reconsider", "expectEdgeConsent", "expectOptOutConsent"]);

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
  let host = null;
  let engine = null;
  const pending = new Map(); // egress-req id -> { resolve, reject, timer }
  let booted = false;

  // The engine's only network access: ask main. Resolves a Response-like value the engine already knows how to read.
  function roundTripFetch(url, init = {}) {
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
      });
    });
  }

  function build() {
    if (booted) return;
    booted = true;
    const warn = engineDeps.warnDiagnostic || ((d) => diag("host-diagnostic", d));
    engine = createAlloyEngine({
      consentRef,
      consentInputWired: true,
      getHost: () => host,
      warnDiagnostic: warn,
      clicks: { clear: noop },
      pickContained,
      shapeAlloyConsent,
      viewCache: { store: noop },
      isViewProposition: () => false,
      redirectWatches: new Set(),
      maxHeld: MAX_HELD,
      purposes: ALLOY_EGRESS_PURPOSES.join(","),
      runEntry: async () => {},
      onDisplayRan: noop,
      acceptPageName: noop,
      ...engineDeps,
      fetch: roundTripFetch,
    });
    host = createWrappedSdkHost({
      chamber,
      caps: {
        egress: engine.egress,
        cookies: { reconcile: (value, withAttrs) => send("cookie-write", { value, withAttrs }) },
        storage: { reconcile: (area, key, value) => send("storage-write", { area, key, value }) },
      },
      onDiagnostic: (d) => diag("host-diagnostic", d),
      consent: consentRef,
      egressPurposes: [...ALLOY_EGRESS_PURPOSES],
      flushOnGrant: true,
      ...hostConfig,
    });
  }

  return {
    id,
    accepts: [],
    attach(api) { send = api.send; diag = api.diag; },
    /** The hub's first consent snapshot (hello) builds the host with the live ref; later ones are CMP updates. */
    onConsent({ vector, gen: g }) {
      gen = g;
      if (!booted) {
        consentRef = { ...vector };
        build();
        return;
      }
      engine.applyVector(vector);
    },
    /** `egress-res` from the main pump: settle the matching round trip (status 0 = refused or failed on main). */
    onEgressRes(m) {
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
      if (!host) throw new Error("alloy host not ready: no consent snapshot yet");
      if (!HOST_METHODS.includes(m.name)) throw new Error(`unknown host method: ${String(m.name)}`);
      const args = Array.isArray(m.args) ? m.args : [];
      // Consent is deliberately not a command: it arrives as a `consent` message (onConsent) so the hub has one consent path.
      return { value: await host[m.name](...args) };
    },
    decide: noop,
    /** The boot handle of the host, for the later steps that drive init / events / host commands. */
    get host() { return host; },
    get engine() { return engine; },
    stats: () => ({ pendingRoundTrips: pending.size }),
  };
}
