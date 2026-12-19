/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ./martech.js for the license notice.
 */
// The page's RUM entry (served as `eds.js`, spec 072-08 S1): only the per-page sampling decision. An unselected
// page stops here and loads nothing else. A selected page imports the real boot (./eds-rum.js: airlock, the
// helix-rum chamber, web-vitals) once, with the weight and id minted here. Calls made before it arrives are
// queued and replayed in order; the return shape matches bootHelixRum's.
import { resolveWeight } from "../../connectors/helix-rum/map.js";

const CALLS = ["push", "pushCritical", "setConsent", "flushNow", "dispose"];

export function bootHelixRum(opts = {}) {
  const { rate, weight: weightOverride, forceSelect, load = () => import("./eds-rum.js"), ...rest } = opts;
  // Same sampling as eds-rum.js's bootHelixRum (sampleRUM parity).
  const weight = resolveWeight({ rate, weight: weightOverride });
  const id = crypto.randomUUID().slice(-9);
  const isSelected = forceSelect !== undefined ? !!forceSelect : weight > 0 && Math.random() * weight < 1;

  if (!isSelected) {
    const noop = () => {};
    return { push: noop, pushCritical: noop, setConsent: noop, getState: () => undefined, flushNow: noop, stats: () => ({}), dispose: noop, sampled: false };
  }

  let real = null;
  let failed = false;
  let queue = [];
  Promise.resolve()
    .then(load)
    .then((m) => {
      real = m.bootHelixRum({ ...rest, weight, id, forceSelect: true });
      const pending = queue;
      queue = [];
      for (const [name, args] of pending) real[name](...args);
    })
    .catch((e) => {
      failed = true;
      queue = [];
      console.warn("airlock RUM boot failed (page unaffected):", e);
    });

  const call = (name) => (...args) => {
    if (real) return real[name](...args);
    if (!failed) queue.push([name, args]);
    return undefined;
  };
  const out = { sampled: true, getState: (p) => (real ? real.getState(p) : undefined), stats: () => (real ? real.stats() : {}) };
  for (const name of CALLS) out[name] = call(name);
  return out;
}
