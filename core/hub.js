/**
 * Hub worker core (spec 072-08 S4, ADR-0075): the trusted, vendor-neutral hub's
 * protocol skeleton -- envelope validation, event normaliser, router and the
 * hello / evt / consent / cmd->result messages. No handlers ship yet; callers
 * (later steps) inject them. Pure and DOM-free so it runs in Node against a
 * fake scope. Wire shapes: contracts/bridge-protocol.d.ts (experimental).
 *
 * The hub never decides on an event before it holds a consent snapshot (from
 * `hello` or `consent`); earlier events are held and drained in order. The hub
 * has no network: `lockHubNetwork` withholds every ambient network API; an
 * attempted `fetch` is counted AND rejected (the real fetch is never called),
 * so the main-thread pump stays the only egress.
 */

const NET_CTORS = ["XMLHttpRequest", "WebSocket", "EventSource", "WebTransport", "Worker"];
// Same cap as the main-thread consent hold ring (MAX_HELD_BEACONS in core/airlock.js).
const MAX_HELD = 200;
const LOCK_MESSAGE = "withheld in the hub -- the main-thread egress pump is the only network path (ADR-0075)";

export function lockHubNetwork(scope) {
  const record = { hubRealFetchCalls: 0, withheld: [] };
  scope.fetch = function guardedHubFetch() {
    record.hubRealFetchCalls++;
    return Promise.reject(new Error("fetch is " + LOCK_MESSAGE));
  };
  for (const name of NET_CTORS) {
    if (!(name in scope)) continue;
    const stub = function () { throw new Error(name + " is " + LOCK_MESSAGE); };
    try { scope[name] = stub; record.withheld.push(name); } catch (e) { /* non-writable: leave */ }
  }
  // WebSocketStream is a constructor; `caches` (Cache.add/addAll fetch) is an object whose every member throws.
  if ("WebSocketStream" in scope) {
    try { scope.WebSocketStream = function () { throw new Error("WebSocketStream is " + LOCK_MESSAGE); }; record.withheld.push("WebSocketStream"); } catch (e) { /* non-writable: leave */ }
  }
  if ("caches" in scope) {
    try {
      scope.caches = new Proxy({}, { get() { throw new Error("caches is " + LOCK_MESSAGE); } });
      record.withheld.push("caches");
    } catch (e) { /* non-writable: leave */ }
  }
  const nav = scope.navigator;
  if (nav && "sendBeacon" in nav) {
    try {
      nav.sendBeacon = function () { throw new Error("sendBeacon is " + LOCK_MESSAGE); };
      record.withheld.push("sendBeacon");
    } catch (e) { /* non-writable: leave */ }
  }
  return record;
}

export function validateEnvelope(m) {
  return !!m && typeof m === "object" && m.v === 1 && typeof m.t === "string" && typeof m.ts === "number";
}

export function normaliseEvt(m) {
  return { kind: m.kind, name: m.name, data: m.data, critical: m.critical === true, seq: m.seq, ts: m.ts };
}

export function createHub({ post, handlers = [], record = null, now = Date.now } = {}) {
  const stat = { events: 0, held: 0, decided: 0, unrouted: 0, seqGaps: 0 };
  let consent = null; // { vector, gen } once a snapshot arrives
  let lastSeq = null;
  let held = [];

  const send = (t, payload) => post({ v: 1, t, ts: now(), ...payload });
  const diag = (code, detail) => send("diag", detail === undefined ? { code } : { code, detail });

  // A handler may expose `attach({ send, diag })` to emit hub -> main messages (egress-req, unload-cache); it never gets the network.
  for (const h of handlers) if (typeof h.attach === "function") h.attach({ send, diag });

  function decide(evt) {
    const targets = handlers.filter((h) => h.accepts.includes("*") || h.accepts.includes(evt.kind));
    if (!targets.length) { stat.unrouted++; return; }
    for (const h of targets) {
      try { h.decide(evt, consent); } catch (e) { diag("handler-error", { handler: h.id, message: String(e && e.message) }); }
    }
    stat.decided++;
  }

  function drain() {
    const q = held;
    held = [];
    stat.held = 0;
    for (const e of q) decide(e);
  }

  function setConsent(vector, gen, sealOnly = false) {
    if (consent && gen < consent.gen) { diag("stale-consent", { gen, current: consent.gen }); return; }
    consent = sealOnly ? { vector, gen, sealOnly: true } : { vector, gen };
    drain();
    for (const h of handlers) {
      if (typeof h.onConsent !== "function") continue;
      try { h.onConsent(consent); } catch (e) { diag("handler-error", { handler: h.id, message: String(e && e.message) }); }
    }
  }

  function onEvt(m) {
    if (typeof m.seq !== "number" || typeof m.kind !== "string") { diag("bad-evt"); return; }
    stat.events++;
    if (lastSeq !== null && m.seq !== lastSeq + 1) {
      stat.seqGaps++;
      diag("seq-gap", { expected: lastSeq + 1, got: m.seq });
    }
    lastSeq = m.seq;
    const evt = normaliseEvt(m);
    if (!consent) {
      held.push(evt);
      if (held.length > MAX_HELD) { const dropped = held.shift(); diag("held-overflow", { dropped: dropped.seq, cap: MAX_HELD }); }
      stat.held = held.length;
      return;
    }
    decide(evt);
  }

  // A round-trip answer goes to the handler that issued the request: ids are the handler id plus "-N" ("alloy-3"), matched exactly.
  function routeEgressRes(m) {
    const h = handlers.find((x) => typeof x.onEgressRes === "function" && typeof m.id === "string" && m.id.slice(0, m.id.lastIndexOf("-")) === x.id);
    if (!h) { diag("unrouted-egress-res", { id: m.id }); return; }
    try { h.onEgressRes(m); } catch (e) { diag("handler-error", { handler: h.id, message: String(e && e.message) }); }
  }

  // An aem-martech API call goes to the handler named by `sdk`; no such handler is an error result, never a throw.
  // The detail is plain data when it clones; an uncloneable one is dropped rather than turning the error reply into a hang.
  function errDetail(e) {
    if (!e || !e.detail || typeof e.detail !== "object") return {};
    try { return { detail: JSON.parse(JSON.stringify(e.detail)) }; } catch { return {}; }
  }

  function routeCmd(m) {
    const h = handlers.find((x) => x.id === m.sdk && typeof x.cmd === "function");
    if (!h) { send("result", { id: m.id, ok: false, error: "no-handler" }); return; }
    Promise.resolve().then(() => h.cmd(m)).then(
      (r) => send("result", { id: m.id, ok: true, ...(r && r.value !== undefined ? { value: r.value } : {}) }),
      (e) => send("result", { id: m.id, ok: false, error: String((e && e.message) || e), ...errDetail(e) }),
    );
  }

  function handle(m) {
    if (!validateEnvelope(m)) { diag("bad-envelope"); return; }
    switch (m.t) {
      case "hello":
        // A handler sees the whole hello (config, scoped cookies and storage) before the first consent snapshot builds its seams.
        for (const h of handlers) {
          if (typeof h.onHello !== "function") continue;
          try { h.onHello(m); } catch (e) { diag("handler-error", { handler: h.id, message: String(e && e.message) }); }
        }
        setConsent(m.consent || {}, 0);
        break;
      case "hello-config":
        // A one-shot narrowing of what hello configured; the handler owns the guards (narrow-only, once, before the first interact).
        for (const h of handlers) {
          if (typeof h.onHelloConfig !== "function") continue;
          try { h.onHelloConfig(m); } catch (e) { diag("handler-error", { handler: h.id, message: String(e && e.message) }); }
        }
        break;
      case "adobe-consent":
        for (const h of handlers) {
          if (typeof h.onAdobeConsent !== "function") continue;
          try { h.onAdobeConsent(m); } catch (e) { diag("handler-error", { handler: h.id, message: String(e && e.message) }); }
        }
        break;
      case "stock-context":
        for (const h of handlers) {
          if (typeof h.onStockContext !== "function") continue;
          try { h.onStockContext(m); } catch (e) { diag("handler-error", { handler: h.id, message: String(e && e.message) }); }
        }
        break;
      case "consent": setConsent(m.vector || {}, m.gen | 0, m.sealOnly === true); break;
      case "evt": onEvt(m); break;
      case "egress-res": routeEgressRes(m); break;
      case "cmd": routeCmd(m); break;
      default: diag("unknown-type", { t: m.t });
    }
  }

  return {
    handle,
    stats: () => ({ ...stat, hubRealFetchCalls: record ? record.hubRealFetchCalls : 0 }),
  };
}
