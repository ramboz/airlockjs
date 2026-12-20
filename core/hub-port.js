// Hub-side end of the chamber link (spec 072-08 S6c-2, ADR-0075). The hub worker starts before its chamber's MessagePort
// arrives, so chamber-bound messages queue until `attach`, then flow in order. Presents the `{ postMessage, onMessage }`
// chamber shape the wrapped-SDK host expects. DOM-free; the port is injected.
const MAX_QUEUED = 200;

export function createLatePort() {
  let port = null;
  let listener = null;
  let queue = [];
  const wire = () => { if (port && listener) port.onmessage = (e) => listener(e.data); };
  return {
    chamber: {
      postMessage(m) {
        if (port) port.postMessage(m);
        else if (queue.length < MAX_QUEUED) queue.push(m);
      },
      onMessage(cb) { listener = cb; wire(); },
    },
    /** One-shot: a second port is refused so nothing else can redirect the chamber. */
    attach(p) {
      if (port) return false;
      port = p;
      wire();
      const q = queue;
      queue = [];
      for (const m of q) port.postMessage(m);
      return true;
    },
  };
}
