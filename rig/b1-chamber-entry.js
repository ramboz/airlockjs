// Replay-rig wrapper around the UNMODIFIED Alloy chamber worker (spec 064-17).
// It adds two rig-only things and no production surface:
//   - tees every request the chamber hands to the main-thread seam, so the replay can compare what
//     the chamber emitted even when the seam holds it (the edge-host ceiling is 064-18's work);
//   - drives a stock Alloy command (getIdentity, appendIdentityToUrl) that the event path never
//     issues, so S5 runs through the same chamber, cookie cache and intercepted fetch.
import "../connectors/alloy/alloy-chamber.worker.js";

const post = self.postMessage.bind(self);
self.postMessage = (message, ...rest) => {
  if (message && message.type === "intercepted-fetch") {
    post({ type: "rig-observed", request: { url: message.url, method: message.method, headers: message.headers, body: message.body, init: message.init, beacon: message.beacon } });
  }
  return post(message, ...rest);
};

// 072-08 f-3b: behind the hub the chamber talks over a MessagePort, not the worker scope. Tee that port the same way, so the
// rig sees what it saw on the direct transport; rig replies still go to the page over the scope (rig-only, no product surface).
const teePort = (port) => {
  const send = port.postMessage.bind(port);
  port.postMessage = (message, ...rest) => {
    if (message && message.type === "intercepted-fetch") post({ type: "rig-observed", request: { url: message.url, method: message.method, headers: message.headers, body: message.body, init: message.init, beacon: message.beacon } });
    if (message && (message.type === "intercepted-fetch" || message.type === "result" || message.type === "fatal")) post({ type: "rig-bridge", entry: { type: message.type, beacon: !!message.beacon, url: message.url } });
    return send(message, ...rest);
  };
  port.addEventListener("message", (e) => {
    const r = e.data || {};
    if (r.type === "intercepted-fetch-response") post({ type: "rig-response", response: { id: r.id, status: r.status, statusText: r.statusText, headers: r.headers } });
  });
};

self.addEventListener("message", async (event) => {
  const m = event.data || {};
  if (m.type === "connect-port" && event.ports && event.ports[0]) teePort(event.ports[0]);
  if (m.type === "intercepted-fetch-response") post({ type: "rig-response", response: { id: m.id, status: m.status, statusText: m.statusText, headers: m.headers } });
  // 064-26: count the commands that reach stock Alloy, so a test can show a refused name never does.
  if (m.type === "rig-spy") {
    const orig = self.alloy;
    self.__alloyCalls = [];
    self.alloy = (...a) => { self.__alloyCalls.push(a[0]); return orig(...a); };
    // the stub queues onto self.alloy.q, whose push Alloy has swapped for its executor
    self.alloy.q = orig.q;
    return post({ type: "rig-command-result", id: m.id, result: true });
  }
  if (m.type === "rig-spy-calls") return post({ type: "rig-command-result", id: m.id, result: self.__alloyCalls || [] });
  if (m.type !== "rig-command") return;
  try {
    // Rig-only probes for the 064-18 transport: a beacon and an element load made inside the chamber.
    if (m.command === "rig:sendBeacon") return post({ type: "rig-command-result", id: m.id, result: self.window.navigator.sendBeacon(m.options.url, m.options.body) });
    // Bug 007: a scripted run of beacon / fetch calls made back to back in the chamber. `slow` / `reject` shape a Blob-like body.
    if (m.command === "rig:calls") {
      for (const c of m.options.calls) {
        if (c.kind === "fetch") self.fetch(c.url, { method: "POST", body: c.body || "{}" }).catch(() => { /* the rig only orders posts; a refused fetch is visible in the network record */ });
        else {
          let body = c.body || "{}";
          if (c.kind === "plain-text") body = { text: () => c.body || "{}" };
          else if (c.kind === "blob") body = { text: () => new Promise((resolve, reject) => setTimeout(() => (c.reject ? reject(new Error("blob read failed")) : resolve(c.body || "{}")), c.slow || 0)) };
          self.window.navigator.sendBeacon(c.url, body);
        }
      }
      return post({ type: "rig-command-result", id: m.id, result: true });
    }
    // 064-32: Alloy's own Blob body read (the beacon of a documentUnloading event) settles after `ms`, fulfilled or rejected.
    if (m.command === "rig:slowBlob") {
      const real = self.Blob.prototype.text;
      self.Blob.prototype.text = function () { return new Promise((resolve, reject) => setTimeout(() => (m.options.reject ? reject(new Error("blob read failed")) : real.call(this).then(resolve, reject)), m.options.ms)); };
      return post({ type: "rig-command-result", id: m.id, result: true });
    }
    // 064-32: the chamber's drive() catch is reached when routeBatch itself throws. Make Array#entries throw once for a batch holding the marked event, which is the first thing routeBatch does.
    if (m.command === "rig:failBatchOnce") {
      const real = Array.prototype.entries;
      Array.prototype.entries = function () {
        if (this.length === 1 && this[0] && this[0].type === m.options.type) { Array.prototype.entries = real; throw new Error("rig: routeBatch failed"); }
        return real.call(this);
      };
      return post({ type: "rig-command-result", id: m.id, result: true });
    }
    if (m.command === "rig:loadElement") {
      const el = self.document.createElement(m.options.tag);
      el.src = m.options.url;
      return post({ type: "rig-command-result", id: m.id, result: true });
    }
    post({ type: "rig-command-result", id: m.id, result: await self.alloy(m.command, m.options) });
  } catch (error) {
    post({ type: "rig-command-result", id: m.id, error: String((error && error.message) || error) });
  }
});
