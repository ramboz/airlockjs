/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ../../adapters/eds/martech.js for the license notice.
 */
// The Alloy chamber's transport (spec 072-08 S6c-2, ADR-0075). By default it talks to its parent through the worker scope.
// A one-shot `connect-port` message hands it a MessagePort instead; from then on every message in and out goes over that
// port (the hub holds the other end) and the worker scope is closed to commands. Same message protocol either way.
export function createChamberTransport(scope, dispatch) {
  let out = scope;
  let connected = false;
  return {
    post: (m) => out.postMessage(m),
    onMessage(e) {
      const m = (e && e.data) || {};
      if (m.type === "connect-port") {
        const port = e.ports && e.ports[0];
        if (connected || !port) return;
        connected = true;
        out = port;
        port.onmessage = dispatch;
        scope.onmessage = null;
        return;
      }
      dispatch(e);
    },
  };
}
