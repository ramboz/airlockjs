// 072-08 S6c-3a: main's hub session: hello with grant-scoped cookies/storage, link, routing, render/flush-ack queue, drop counters.
import { describe, it, expect, vi } from "vitest";
import { createHubSession } from "../adapters/eds/hub-session.js";

function mkWorker() {
  const w = { sent: [], listeners: [], postMessage: (m, t) => w.sent.push({ m, t }), addEventListener: (k, f) => w.listeners.push(f), removeEventListener: (k, f) => { w.listeners = w.listeners.filter((x) => x !== f); } };
  w.emit = (data) => w.listeners.forEach((f) => f({ data }));
  return w;
}
const store = (o) => ({ get length() { return Object.keys(o).length; }, key: (i) => Object.keys(o)[i], getItem: (k) => o[k] ?? null });

function make(extra = {}) {
  const hub = mkWorker(), chamber = mkWorker();
  const channels = [];
  const makeChannel = () => { const c = { port1: { p: 1 }, port2: { p: 2 } }; channels.push(c); return c; };
  const sinks = { onCookieWrite: vi.fn(), onStorageWrite: vi.fn(), onDiag: vi.fn(), onFlushAck: vi.fn() };
  const s = createHubSession({
    hubWorker: hub, chamberWorker: chamber, makeChannel,
    page: { url: "https://s.example/p", ref: "" }, config: { datastreamId: "ds" }, consent: { analytics: "granted" },
    cookieJar: "kndctr_x_AdobeOrg_identity=abc; other=secret; kndctr_x_AdobeOrg_cluster=or2",
    cookieNames: ["kndctr_x_AdobeOrg_identity", "kndctr_x_AdobeOrg_cluster"],
    storages: { localStorage: store({ granted_k: "1", private_k: "2" }), sessionStorage: store({ s_secret: "3" }) },
    storageStock: { localStorage: ["granted_k"] },
    stock: { web: { host: "s.example" } },
    pumpOptions: { fetchImpl: vi.fn() },
    ...sinks, ...extra,
  });
  return { s, hub, chamber, channels, sinks };
}

describe("createHubSession", () => {
  it("posts hello first, then links the hub and the chamber", () => {
    const { hub, chamber } = make();
    expect(hub.sent[0].m.t).toBe("hello");
    expect(hub.sent[1].m).toEqual({ t: "chamber-port" });
    expect(chamber.sent[0].m).toEqual({ type: "connect-port" });
  });

  it("hello carries only the grant-scoped cookies and storage plus config and consent", () => {
    const { hub } = make();
    const hello = hub.sent[0].m;
    expect(hello.cookies).toEqual({ kndctr_x_AdobeOrg_identity: "abc", kndctr_x_AdobeOrg_cluster: "or2" });
    expect(JSON.stringify(hello)).not.toMatch(/secret|private_k|s_secret/);
    expect(hello.storage).toEqual({ localStorage: { granted_k: "1" }, sessionStorage: {} });
    expect(hello.config).toEqual({ datastreamId: "ds" });
    expect(hello.consent).toEqual({ analytics: "granted" });
    expect(hello.stock).toEqual({ web: { host: "s.example" } });
  });

  it("no cookie grant and no storage stock sends nothing", () => {
    const { hub } = make({ cookieNames: undefined, storageStock: undefined });
    const hello = hub.sent[0].m;
    expect(hello.cookies).toEqual({});
    expect(hello.storage).toEqual({ localStorage: {}, sessionStorage: {} });
  });

  it("consent goes to the hub and keeps the pump's own consent current", () => {
    const { s, hub } = make();
    s.sendConsent({ analytics: "denied" }, 2);
    const m = hub.sent.at(-1).m;
    expect(m).toMatchObject({ t: "consent", vector: { analytics: "denied" }, gen: 2 });
  });

  it("host commands post cmd messages to the hub and settle on the hub's result", async () => {
    const { s, hub } = make();
    const p = s.remote.init({});
    const cmd = hub.sent.at(-1).m;
    expect(cmd).toMatchObject({ t: "cmd", sdk: "alloy", name: "init" });
    hub.emit({ v: 1, t: "result", ts: 1, id: cmd.id, ok: true, value: 7 });
    await expect(p).resolves.toBe(7);
  });

  it("queues render messages for the applier and routes flush-ack and write-backs to sinks", () => {
    const { s, hub, sinks } = make();
    hub.emit({ v: 1, t: "render", ts: 1, id: "r1", view: "home", ops: [] });
    expect(s.takeRenders()).toEqual([expect.objectContaining({ id: "r1" })]);
    expect(s.takeRenders()).toEqual([]);
    hub.emit({ v: 1, t: "flush-ack", ts: 1, id: "f1", sent: 1, dropped: 0 });
    expect(sinks.onFlushAck).toHaveBeenCalledTimes(1);
    hub.emit({ v: 1, t: "cookie-write", ts: 1, value: "a=1" });
    expect(sinks.onCookieWrite).toHaveBeenCalledTimes(1);
  });

  it("counts silently dropped hub messages by reason", () => {
    const { s, hub } = make();
    hub.emit({ v: 1, t: "mystery", ts: 1 });
    hub.emit("junk");
    hub.emit({ v: 2, t: "diag" });
    expect(s.drops()).toEqual({ unknown: 1, malformed: 2 });
  });

  const reqMsg = (url) => ({ v: 1, t: "egress-req", ts: 1, id: "alloy-1", gen: 0, purposes: [], url, method: "POST", headers: {}, body: "{}", keepalive: true });

  it("an allowed egress-req reaches fetch through hub-main and the pump", () => {
    const fetchImpl = vi.fn(() => Promise.resolve({ ok: true }));
    const { hub } = make({ pumpOptions: { fetchImpl, ceiling: ["https://px.example/c"] } });
    hub.emit(reqMsg("https://px.example/c"));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("an off-ceiling egress-req never reaches fetch, and the pump drop is counted", () => {
    const fetchImpl = vi.fn();
    const { s, hub } = make({ pumpOptions: { fetchImpl, ceiling: ["https://px.example/c"] } });
    hub.emit(reqMsg("https://evil.example/x"));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(Object.keys(s.drops()).some((k) => k.startsWith("pump:"))).toBe(true);
  });

  it("counts render-queue overflow", () => {
    const { s, hub } = make();
    for (let i = 0; i < 101; i++) hub.emit({ v: 1, t: "render", ts: 1, id: `r${i}`, view: "v", ops: [] });
    expect(s.takeRenders()).toHaveLength(100);
    expect(s.drops()["render-overflow"]).toBe(1);
  });

  it("a bad grant narrowing throws before anything is wired", () => {
    const hub = mkWorker(), chamber = mkWorker();
    expect(() => createHubSession({ hubWorker: hub, chamberWorker: chamber, cookieNames: ["a"], cookieGrantNarrowing: ["not_in_stock"] })).toThrow();
    expect(() => createHubSession({ hubWorker: hub, chamberWorker: chamber, storageStock: { localStorage: ["a"] }, storageGrantNarrowing: { localStorage: ["b"] } })).toThrow();
    expect(hub.sent).toEqual([]);
    expect(chamber.sent).toEqual([]);
    expect(hub.listeners).toEqual([]);
  });
});

describe("3c-3: stock-context out", () => {
  it("sendStockContext posts one stock-context envelope to the hub", () => {
    const { s, hub } = make();
    s.sendStockContext({ web: { url: "https://s.test/" } });
    expect(hub.sent.at(-1).m).toMatchObject({ v: 1, t: "stock-context", context: { web: { url: "https://s.test/" } } });
  });
});

describe("3c-2c-b: adobe-consent out, consent-outcome in", () => {
  it("sendAdobeConsent posts one adobe-consent envelope to the hub, and the outcome reaches the sink set later", () => {
    const { s, hub } = make();
    s.sendAdobeConsent({ id: 2, consent: [{ a: 1 }] });
    expect(hub.sent.at(-1).m).toMatchObject({ v: 1, t: "adobe-consent", id: 2, consent: [{ a: 1 }] });
    const seen = [];
    s.setConsentOutcomeSink((m) => seen.push(m));
    hub.emit({ v: 1, t: "consent-outcome", ts: 1, id: 2, ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ id: 2, ok: true });
  });
});

describe("f-4a: close at release", () => {
  const req = { v: 1, t: "egress-req", id: "r1", url: "https://edge.adobedc.net/ee/v1/interact", method: "POST", headers: {}, body: "{}", keepalive: false, purposes: ["analytics_storage"], gen: 0 };
  it("a request the hub posts after close is never fetched, and the listener is removed", () => {
    const fetchImpl = vi.fn(async () => ({ status: 200, text: async () => "" }));
    const { s, hub } = make({ pumpOptions: { fetchImpl, ceiling: ["https://edge.adobedc.net/ee/v1/interact"] }, consent: { analytics_storage: "granted" } });
    s.close();
    hub.emit(req);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(hub.listeners).toEqual([]);
    expect(() => s.close()).not.toThrow();
  });
  it("the pump itself refuses everything after close, including the unload cache, and aborts in-flight fetches", () => {
    const fetchImpl = vi.fn(() => new Promise(() => {}));
    const { s } = make({ pumpOptions: { fetchImpl, ceiling: ["https://edge.adobedc.net/ee/v1/interact"] }, consent: { analytics_storage: "granted" } });
    const signals = [];
    fetchImpl.mockImplementation((u, init) => { signals.push(init.signal); return new Promise(() => {}); });
    s.pump.onEgressReq({ ...req, reply: true });
    expect(signals[0] && signals[0].aborted).toBe(false);
    s.pump.onUnloadCache({ handler: "h", requests: [req], purposes: ["analytics_storage"] });
    s.close();
    expect(signals[0].aborted).toBe(true);
    expect(s.pump.flushUnload()).toEqual({ sent: 0, dropped: 0 });
    expect(s.pump.onEgressReq(req)).toBe("dropped");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("4b: decisions sink", () => {
  it("decisions arriving before a sink exists are held (bounded) and replayed in order to the first sink", () => {
    const { s, hub } = make();
    hub.emit({ v: 1, t: "decisions", ts: 1, decisions: [{ id: "a" }] });
    hub.emit({ v: 1, t: "decisions", ts: 2, decisions: [{ id: "b" }] });
    const got = [];
    s.setDecisionsSink((d) => got.push(d.map((x) => x.id).join()));
    expect(got).toEqual(["a", "b"]);
    hub.emit({ v: 1, t: "decisions", ts: 3, decisions: [{ id: "c" }] });
    expect(got).toEqual(["a", "b", "c"]);
  });
  it("the held backlog is bounded", () => {
    const { s, hub } = make();
    for (let i = 0; i < 40; i++) hub.emit({ v: 1, t: "decisions", ts: i, decisions: [{ id: `d${i}` }] });
    const got = [];
    s.setDecisionsSink((d) => got.push(d));
    expect(got.length).toBeLessThanOrEqual(16);
  });
  it("I1: replayed decisions are emptied, so a second sink gets none of them again", () => {
    const { s, hub } = make();
    hub.emit({ v: 1, t: "decisions", ts: 1, decisions: [{ id: "a" }] });
    s.setDecisionsSink(() => {});
    const second = [];
    s.setDecisionsSink((d) => second.push(d));
    expect(second).toEqual([]);
  });
  it("R2: close() forgets held decisions and a sink set afterwards gets nothing", () => {
    const { s, hub } = make();
    hub.emit({ v: 1, t: "decisions", ts: 1, decisions: [{ id: "a" }] });
    s.close();
    const got = [];
    s.setDecisionsSink((d) => got.push(d));
    expect(got).toEqual([]);
    hub.emit({ v: 1, t: "decisions", ts: 2, decisions: [{ id: "b" }] });
    expect(got).toEqual([]);
  });
  it("dropHeldDecisions forgets what no sink claimed", () => {
    const { s, hub } = make();
    hub.emit({ v: 1, t: "decisions", ts: 1, decisions: [{ id: "a" }] });
    s.dropHeldDecisions();
    const got = [];
    s.setDecisionsSink((d) => got.push(d));
    expect(got).toEqual([]);
  });
  it("a refusal takes back held decisions; a grant does not", () => {
    const { s, hub } = make();
    hub.emit({ v: 1, t: "decisions", ts: 1, decisions: [{ id: "a" }] });
    s.sendConsent({ analytics_storage: "granted" }, 1);
    const kept = [];
    s.setDecisionsSink((d) => kept.push(d));
    expect(kept.length).toBe(1);
    const m = make();
    m.hub.emit({ v: 1, t: "decisions", ts: 1, decisions: [{ id: "b" }] });
    m.s.sendConsent({ analytics_storage: "denied" }, 2);
    const gone = [];
    m.s.setDecisionsSink((d) => gone.push(d));
    expect(gone).toEqual([]);
  });
});
