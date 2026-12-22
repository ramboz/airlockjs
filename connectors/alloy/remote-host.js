/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ../../adapters/eds/martech.js for the license notice.
 */
// Main-side proxy for the wrapped-SDK host that now lives in the hub (spec 072-08 S6b, ADR-0075). Each call is one `cmd`
// message to the hub's Alloy handler; the matching `result` (id echoed) settles it. DOM-free: the transport is injected.
const METHODS = ["init", "driveEvent", "reconsider", "expectEdgeConsent", "expectOptOutConsent", "getState", "configSettled", "hostCommand", "dispose", "takeEarly", "takeEarlyEvent"];

export function createRemoteHost({ post, sdk = "alloy", now = Date.now, timeoutMs = 30000 } = {}) {
  let seq = 0;
  let closed = false;
  const pending = new Map();
  const call = (name, ...args) => new Promise((resolve, reject) => {
    if (closed) { reject(new Error(`host command ${name} refused: the host is disposed`)); return; }
    const id = `${sdk}-cmd-${++seq}`;
    // `configSettled` waits on the chamber's config phase, which has no timeout on the old path either.
    const timer = name === "configSettled" ? null : setTimeout(() => { pending.delete(id); reject(new Error(`host command ${name} timed out`)); }, timeoutMs);
    pending.set(id, { resolve, reject, timer, name });
    post({ v: 1, t: "cmd", ts: now(), id, sdk, name, args });
  });
  const remote = {
    call,
    /** Feed every hub `result` message here. */
    onResult(m) {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (p.timer) clearTimeout(p.timer);
      if (m.ok) p.resolve(m.value); else p.reject(Object.assign(new Error(m.error || "host command failed"), m.detail ? { detail: m.detail } : {}));
    },
  };
  for (const name of METHODS) remote[name] = (...args) => call(name, ...args);
  // Whatever is still in flight when dispose goes out settles with a clear reason instead of hanging until its timeout (or forever, for configSettled);
  // the dispose call itself still settles from the hub's answer.
  remote.dispose = (...args) => {
    const done = call("dispose", ...args);
    closed = true;
    for (const [id, p] of pending) {
      if (p.name === "dispose") continue;
      pending.delete(id);
      if (p.timer) clearTimeout(p.timer);
      p.reject(new Error(`host command ${p.name} abandoned: the host was disposed`));
    }
    return done;
  };
  return remote;
}
