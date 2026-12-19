/**
 * Hub worker core (spec 072-08 S4, ADR-0075): the trusted, vendor-neutral hub's
 * protocol skeleton -- envelope validation, event normaliser, router and the
 * hello / evt / consent / cmd->result messages. No handlers ship yet; callers
 * (later steps) inject them. Pure and DOM-free so it runs in Node against a
 * fake scope. Wire shapes: contracts/bridge-protocol.d.ts (experimental).
 *
 * The hub never decides on an event before it holds a consent snapshot (from
 * `hello` or `consent`); earlier events are held and drained in order. The hub
 * has no network: `lockHubNetwork` withholds every ambient network API and
 * counts attempted `fetch` calls (same invariant as the Alloy chamber's
 * `workerRealFetchCalls`), so the main-thread pump stays the only egress.
 */

const NET_CTORS = ["XMLHttpRequest", "WebSocket", "EventSource", "WebTransport", "Worker"];
const LOCK_MESSAGE = "withheld in the hub -- the main-thread egress pump is the only network path (ADR-0075)";

export function lockHubNetwork(scope) {
  const record = { hubRealFetchCalls: 0, withheld: [] };
  const realFetch = typeof scope.fetch === "function" ? scope.fetch.bind(scope) : null;
  scope.fetch = function guardedHubFetch(...args) {
    record.hubRealFetchCalls++;
    return realFetch ? realFetch(...args) : Promise.reject(new Error("no real fetch in hub"));
  };
  for (const name of NET_CTORS) {
    if (!(name in scope)) continue;
    const stub = function () { throw new Error(name + " is " + LOCK_MESSAGE); };
    try { scope[name] = stub; record.withheld.push(name); } catch (e) { /* non-writable: leave */ }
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

  function decide(evt) {
    const targets = handlers.filter((h) => h.accepts.includes("*") || h.accepts.includes(evt.kind));
    if (!targets.length) { stat.unrouted++; return; }
    for (const h of targets) h.decide(evt, consent);
    stat.decided++;
  }

  function drain() {
    const q = held;
    held = [];
    stat.held = 0;
    for (const e of q) decide(e);
  }

  function setConsent(vector, gen) {
    if (consent && gen < consent.gen) { diag("stale-consent", { gen, current: consent.gen }); return; }
    consent = { vector, gen };
    drain();
  }

  function onEvt(m) {
    stat.events++;
    if (lastSeq !== null && m.seq !== lastSeq + 1) {
      stat.seqGaps++;
      diag("seq-gap", { expected: lastSeq + 1, got: m.seq });
    }
    lastSeq = m.seq;
    const evt = normaliseEvt(m);
    if (!consent) { held.push(evt); stat.held++; return; }
    decide(evt);
  }

  function handle(m) {
    if (!validateEnvelope(m)) { diag("bad-envelope"); return; }
    switch (m.t) {
      case "hello": setConsent(m.consent || {}, 0); break;
      case "consent": setConsent(m.vector || {}, m.gen | 0); break;
      case "evt": onEvt(m); break;
      case "cmd": send("result", { id: m.id, ok: false, error: "no-handler" }); break;
      default: diag("unknown-type", { t: m.t });
    }
  }

  return {
    handle,
    stats: () => ({ ...stat, hubRealFetchCalls: record ? record.hubRealFetchCalls : 0 }),
  };
}
