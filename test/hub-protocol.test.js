// Spec 072-08 S4 (ADR-0075): hub worker skeleton -- protocol, seq gaps, consent-before-decide, locked network.
// Offline: the hub is driven in-process with a fake scope; nothing touches the network.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHub, lockHubNetwork, normaliseEvt, validateEnvelope } from "../core/hub.js";

const DTS = readFileSync(new URL("../contracts/bridge-protocol.d.ts", import.meta.url), "utf8");

// Required (non-optional) property names of an interface in the experimental contract.
function requiredKeys(iface) {
  const m = DTS.match(new RegExp(`export interface ${iface} extends [^{]*\\{([\\s\\S]*?)\\n\\}`));
  if (!m) throw new Error("interface not found: " + iface);
  const keys = [];
  for (const line of m[1].split("\n")) {
    const k = line.match(/^ {2}(\w+)(\??):/);
    if (k && !k[2]) keys.push(k[1]);
  }
  return keys;
}

const ENVELOPE = ["v", "t", "ts"];
const hello = (over = {}) => ({
  v: 1, t: "hello", ts: 1,
  page: { url: "https://x.test/", ref: "" }, config: {}, consent: { analytics: true },
  cookies: {}, storage: {}, stock: {}, ...over,
});
const evt = (seq, over = {}) => ({ v: 1, t: "evt", ts: 2, kind: "click", name: "n", data: { a: 1 }, seq, ...over });

function setup(opts = {}) {
  const out = [];
  const hub = createHub({ post: (m) => out.push(m), now: () => 42, ...opts });
  return { hub, out };
}

describe("schema round trip", () => {
  it("contract shapes: required keys of each main->hub message are accepted and survive structuredClone", () => {
    const msgs = { HelloMessage: hello(), EvtMessage: evt(1), ConsentMessage: { v: 1, t: "consent", ts: 3, vector: { analytics: false }, gen: 1 } };
    for (const [iface, msg] of Object.entries(msgs)) {
      const keys = requiredKeys(iface);
      for (const k of [...ENVELOPE, ...keys]) expect(Object.keys(msg), iface + "." + k).toContain(k);
      const cloned = structuredClone(msg);
      expect(cloned).toEqual(msg);
      expect(validateEnvelope(cloned)).toBe(true);
    }
  });

  it("hub->main result/diag carry the contract's required keys and clone cleanly", () => {
    const { hub, out } = setup();
    hub.handle({ v: 1, t: "cmd", ts: 1, id: "c1", sdk: "alloy", name: "sendEvent", args: [] });
    hub.handle({ v: 2, t: "evt", ts: 1 });
    const result = out.find((m) => m.t === "result");
    const diag = out.find((m) => m.t === "diag");
    for (const k of [...ENVELOPE, ...requiredKeys("ResultMessage")]) expect(Object.keys(result)).toContain(k);
    for (const k of [...ENVELOPE, ...requiredKeys("DiagMessage")]) expect(Object.keys(diag)).toContain(k);
    expect(result).toMatchObject({ id: "c1", ok: false });
    for (const m of out) expect(structuredClone(m)).toEqual(m);
  });

  it("rejects malformed envelopes with a diag instead of throwing", () => {
    const { hub, out } = setup();
    for (const bad of [null, 5, {}, { v: 2, t: "evt", ts: 1 }, { v: 1, t: 3, ts: 1 }, { v: 1, t: "evt" }]) {
      expect(() => hub.handle(bad)).not.toThrow();
    }
    expect(out.filter((m) => m.t === "diag" && m.code === "bad-envelope")).toHaveLength(6);
  });

  it("normaliser fills defaults and strips unknown fields", () => {
    expect(normaliseEvt({ ...evt(7), extra: 1 })).toEqual({ kind: "click", name: "n", data: { a: 1 }, critical: false, seq: 7, ts: 2 });
  });
});

describe("seq gap detection", () => {
  it("reports a gap once with expected/got and resyncs", () => {
    const { hub, out } = setup();
    hub.handle(hello());
    hub.handle(evt(1));
    hub.handle(evt(2));
    hub.handle(evt(5));
    hub.handle(evt(6));
    const gaps = out.filter((m) => m.t === "diag" && m.code === "seq-gap");
    expect(gaps).toHaveLength(1);
    expect(gaps[0].detail).toEqual({ expected: 3, got: 5 });
    expect(hub.stats().seqGaps).toBe(1);
    expect(hub.stats().events).toBe(4);
  });

  it("flags a duplicate/regressing seq", () => {
    const { hub, out } = setup();
    hub.handle(hello());
    hub.handle(evt(1));
    hub.handle(evt(1));
    expect(out.some((m) => m.code === "seq-gap" && m.detail.got === 1 && m.detail.expected === 2)).toBe(true);
  });
});

describe("consent-before-decide", () => {
  it("does not route events before a consent snapshot, then drains in order after hello", () => {
    const decided = [];
    const { hub } = setup({ handlers: [{ id: "h", accepts: ["click"], decide: (e, c) => decided.push([e.seq, c.vector]) }] });
    hub.handle(evt(1));
    hub.handle(evt(2));
    expect(decided).toEqual([]);
    expect(hub.stats()).toMatchObject({ held: 2, decided: 0 });
    hub.handle(hello({ consent: { analytics: true } }));
    expect(decided).toEqual([[1, { analytics: true }], [2, { analytics: true }]]);
    expect(hub.stats()).toMatchObject({ held: 0, decided: 2 });
  });

  it("a consent message alone also provides the snapshot", () => {
    const decided = [];
    const { hub } = setup({ handlers: [{ id: "h", accepts: ["*"], decide: (e) => decided.push(e.seq) }] });
    hub.handle(evt(1));
    hub.handle({ v: 1, t: "consent", ts: 1, vector: {}, gen: 1 });
    expect(decided).toEqual([1]);
  });

  it("decides on the latest consent vector and ignores stale generations", () => {
    const seen = [];
    const { hub, out } = setup({ handlers: [{ id: "h", accepts: ["click"], decide: (e, c) => seen.push(c.gen) }] });
    hub.handle(hello());
    hub.handle({ v: 1, t: "consent", ts: 1, vector: { analytics: false }, gen: 3 });
    hub.handle({ v: 1, t: "consent", ts: 1, vector: { analytics: true }, gen: 2 });
    hub.handle(evt(1));
    expect(seen).toEqual([3]);
    expect(out.some((m) => m.code === "stale-consent")).toBe(true);
  });

  it("routes only to handlers that accept the kind; no handlers means unrouted", () => {
    const hit = [];
    const { hub } = setup({ handlers: [{ id: "a", accepts: ["view"], decide: () => hit.push("a") }, { id: "b", accepts: ["click"], decide: () => hit.push("b") }] });
    hub.handle(hello());
    hub.handle(evt(1));
    expect(hit).toEqual(["b"]);
    const bare = setup();
    bare.hub.handle(hello());
    bare.hub.handle(evt(1));
    expect(bare.hub.stats().unrouted).toBe(1);
  });
});

describe("locked network", () => {
  function fakeScope() {
    const calls = [];
    const scope = {
      fetch: (...a) => { calls.push(a); return Promise.resolve("real"); },
      XMLHttpRequest: function () {}, WebSocket: function () {}, EventSource: function () {},
      WebTransport: function () {}, Worker: function () {},
      navigator: { sendBeacon: () => true },
    };
    return { scope, calls };
  }

  it("hubRealFetchCalls is 0 after a full event run and every ambient network API throws", () => {
    const { scope, calls } = fakeScope();
    const record = lockHubNetwork(scope);
    const { hub, out } = setup({ record });
    hub.handle(hello());
    for (let i = 1; i <= 20; i++) hub.handle(evt(i));
    hub.handle({ v: 1, t: "consent", ts: 1, vector: {}, gen: 1 });
    hub.handle({ v: 1, t: "cmd", ts: 1, id: "c", sdk: "s", name: "n", args: [] });
    expect(hub.stats().hubRealFetchCalls).toBe(0);
    expect(calls).toHaveLength(0);
    expect(out.length).toBeGreaterThan(0);
    for (const n of ["XMLHttpRequest", "WebSocket", "EventSource", "WebTransport", "Worker"]) expect(() => new scope[n]()).toThrow();
    expect(() => scope.navigator.sendBeacon("u", "d")).toThrow();
  });

  it("an attempted fetch is counted AND blocked: it rejects and never reaches the real fetch", async () => {
    const { scope, calls } = fakeScope();
    const record = lockHubNetwork(scope);
    await expect(scope.fetch("https://x.test/")).rejects.toThrow(/hub/);
    expect(record.hubRealFetchCalls).toBe(1);
    expect(calls).toHaveLength(0);
  });

  it("a handler that tries fetch/XHR/caches during decide is counted and blocked", async () => {
    const { scope, calls } = fakeScope();
    scope.caches = { open() {} };
    scope.WebSocketStream = function () {};
    const record = lockHubNetwork(scope);
    const errors = [];
    const handler = {
      id: "evil", accepts: ["*"],
      decide: () => {
        scope.fetch("https://evil.test/").catch((e) => errors.push(e));
        try { new scope.XMLHttpRequest(); } catch (e) { errors.push(e); }
        try { scope.caches.open("x"); } catch (e) { errors.push(e); }
        try { new scope.WebSocketStream("wss://x"); } catch (e) { errors.push(e); }
      },
    };
    const { hub } = setup({ handlers: [handler], record });
    hub.handle(hello());
    hub.handle(evt(1));
    await Promise.resolve();
    expect(errors).toHaveLength(4);
    expect(hub.stats().hubRealFetchCalls).toBe(1);
    expect(calls).toHaveLength(0);
  });
});

describe("robustness", () => {
  it("caps the pre-consent hold queue at 200, dropping the oldest with a diag", () => {
    const seen = [];
    const { hub, out } = setup({ handlers: [{ id: "h", accepts: ["*"], decide: (e) => seen.push(e.seq) }] });
    for (let i = 1; i <= 205; i++) hub.handle(evt(i));
    expect(hub.stats().held).toBe(200);
    expect(out.filter((m) => m.code === "held-overflow")).toHaveLength(5);
    hub.handle(hello());
    expect(seen).toHaveLength(200);
    expect(seen[0]).toBe(6);
  });

  it("a throwing handler is isolated with a diag and does not lose the held batch", () => {
    const seen = [];
    const { hub, out } = setup({ handlers: [
      { id: "bad", accepts: ["*"], decide: () => { throw new Error("boom"); } },
      { id: "ok", accepts: ["*"], decide: (e) => seen.push(e.seq) },
    ] });
    hub.handle(evt(1));
    hub.handle(evt(2));
    hub.handle(hello());
    expect(seen).toEqual([1, 2]);
    expect(out.filter((m) => m.code === "handler-error")).toHaveLength(2);
  });

  it("rejects an evt with a non-numeric seq or non-string kind and keeps seq tracking intact", () => {
    const { hub, out } = setup();
    hub.handle(hello());
    hub.handle(evt(1));
    hub.handle(evt("x"));
    hub.handle(evt(undefined));
    hub.handle(evt(2, { kind: 5 }));
    hub.handle(evt(2));
    expect(out.filter((m) => m.code === "bad-evt")).toHaveLength(3);
    expect(out.some((m) => m.code === "seq-gap")).toBe(false);
  });
});

describe("handler attach (S5)", () => {
  it("hands each handler the hub's send/diag at creation, so it can emit hub->main messages but has no network", () => {
    const seen = [];
    const { out } = setup({ handlers: [{ id: "h", accepts: ["click"], attach: (io) => { seen.push(io); io.send("diag", { code: "attached" }); }, decide() {} }] });
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0]).sort()).toEqual(["diag", "send"]);
    expect(out[0]).toMatchObject({ t: "diag", code: "attached", v: 1, ts: 42 });
  });
});
