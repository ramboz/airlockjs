// Connector-generic unload dispatcher — spec 030-01. Generalizes core/egress.js's
// createCriticalDispatcher to take a connector's own main-thread mapper (DI, default
// GA4 mapToMp = byte-unchanged), so a worker-mapped connector (helix-rum) egresses its
// unload-critical events (INP/late-CLS at page-hide) via mapToRum instead of being
// GA4-mis-mapped/dropped. Synthetic identifiers only.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createCriticalDispatcher } from "../core/egress.js";
import { createAirlock } from "./helpers/create-airlock-mapped.js";
import { createAirlock as rawCreateAirlock } from "../core/airlock.js";
import { mapToRum } from "../connectors/helix-rum/map.js";
import { HELIX_RUM_EGRESS_PURPOSES } from "../connectors/helix-rum/connector.js";
import { createHub } from "../core/hub.js";
import { createRumHandler } from "../core/hub-rum-handler.js";
import { createEgressPump } from "../core/egress-pump.js";

const GA4_CTX = { sessionId: "1724668790", clientId: "1234567890.1700000000" };
const RUM_CTX = { referer: "https://site.example/page" };
const RUM_SAMPLING = { weight: 100, id: "synth-id-0" }; // synthetic per-page sampling
const RUM_ENDPOINT = "https://ot.aem.live/.rum/100";

describe("createCriticalDispatcher — the mapper DI (030-01)", () => {
  it("AC1 — DEFAULT is GA4 mapToMp (byte-unchanged): the body carries the MP session fields", () => {
    const sent = [];
    const d = createCriticalDispatcher({
      ctx: GA4_CTX,
      endpoints: ["https://t0.example/collect"],
      fetchImpl: (url, init) => { sent.push({ url, body: JSON.parse(init.body), method: init.method }); return Promise.resolve({}); },
    });
    d.dispatch({ type: "page_view", params: { page_location: "https://site.example/" } });
    expect(sent).toHaveLength(1);
    expect(sent[0].method).toBe("POST");
    expect(sent[0].body.events[0].params.session_id).toBe("1724668790"); // GA4 MP shape (mapToMp)
    expect(sent[0].body).not.toHaveProperty("checkpoint"); // NOT the RUM shape
  });

  it("AC2 — a mapToRum-closure mapper egresses the RUM shape to ot.aem.live, NOT the GA4 shape", () => {
    const sent = [];
    const d = createCriticalDispatcher({
      ctx: RUM_CTX,
      endpoints: [RUM_ENDPOINT],
      mapper: (event, ctx) => mapToRum(event, ctx, RUM_SAMPLING),
      fetchImpl: (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return Promise.resolve({}); },
    });
    d.dispatch({ type: "cwv", ts: 123, params: { name: "INP", value: 8 } });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(RUM_ENDPOINT);
    // RUM base shape (mapToRum), NOT GA4 (no session_id/engagement_time_msec):
    expect(sent[0].body).toMatchObject({ weight: 100, id: "synth-id-0", referer: "https://site.example/page", checkpoint: "cwv", t: 123 });
    expect(sent[0].body).not.toHaveProperty("session_id");
  });

  it("AC5 — the keepalive budget + drop-count survive the generalization", () => {
    let n = 0;
    const d = createCriticalDispatcher({
      ctx: RUM_CTX,
      endpoints: [RUM_ENDPOINT],
      mapper: (e, c) => mapToRum(e, c, RUM_SAMPLING),
      budgetBytes: 10, // tiny — the first send exceeds it
      fetchImpl: () => { n++; return Promise.resolve({}); },
    });
    d.dispatch({ type: "top", ts: 1, params: {} });
    expect(n).toBe(0); // over budget -> dropped, not sent
    expect(d.stats().fastDropped).toBe(1);
  });
});

// FakeWorker (mirrors test/pixel-seam.test.js) — createAirlock constructs a Worker;
// the unload/pushCritical path is MAIN-THREAD, so the worker is inert here.
class FakeWorker {
  constructor() { FakeWorker.last = this; this.onmessage = null; this.onerror = null; }
  postMessage() {}
  terminate() {}
}

describe("createAirlock — a helix-rum instance's critical dispatch is RUM-shaped (030-01 AC3/AC4 witness)", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("AC3/AC4 — pushCritical('cwv') on a helix-rum instance egresses the RUM shape to ot.aem.live (never GA4-mis-mapped)", () => {
    const handle = createAirlock({
      connector: "helix-rum",
      connectorConfig: { sampling: RUM_SAMPLING },
      endpoints: [RUM_ENDPOINT],
      ctx: RUM_CTX,
      trackers: 1,
      unloadCritical: [],
    });
    handle.pushCritical({ event: "cwv", name: "INP", value: 8 });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = globalThis.fetch.mock.calls[0];
    expect(url).toBe(RUM_ENDPOINT);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ weight: 100, id: "synth-id-0", checkpoint: "cwv" }); // RUM shape (mapToRum)
    expect(body).not.toHaveProperty("client_id"); // NOT GA4 — the witness: under the old GA4-hardcoded mapper this would be {client_id, events:[…]}
    expect(body).not.toHaveProperty("events");
  });

  it("AC3/AC4 — the REAL ring-tail unload path (visibilitychange→hidden) egresses a RUM cwv with a NON-ZERO t", () => {
    const listeners = {};
    vi.stubGlobal("addEventListener", (type, fn) => { listeners[type] = fn; });
    vi.stubGlobal("removeEventListener", () => {});
    vi.stubGlobal("document", { visibilityState: "hidden" });
    vi.stubGlobal("requestIdleCallback", () => {}); // no-op -> the pushed event stays in the ring (not drained)

    const handle = createAirlock({
      connector: "helix-rum",
      connectorConfig: { sampling: RUM_SAMPLING },
      endpoints: [RUM_ENDPOINT],
      ctx: RUM_CTX,
      trackers: 1,
      unloadCritical: [],
    });
    handle.push({ event: "cwv", name: "INP", value: 8 }); // steady-state push -> ring (rIC no-op, so undrained)
    expect(globalThis.fetch).not.toHaveBeenCalled(); // not sent yet

    listeners.visibilitychange(); // fire the REAL unload path -> unloadFlush -> mapToRum
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body.checkpoint).toBe("cwv");
    expect(typeof body.t).toBe("number");
    expect(body.t).toBeGreaterThan(0); // the ts-forwarding fix — NOT t:0 (which the dropped-ts bug produced)
  });

  it("AC (fail-loud) — a helix-rum instance WITHOUT connectorConfig.sampling is surfaced loudly (never silently GA4-degraded)", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    createAirlock({ connector: "helix-rum", endpoints: [RUM_ENDPOINT], ctx: RUM_CTX, trackers: 1, unloadCritical: [] });
    expect(errSpy).toHaveBeenCalledWith(expect.stringMatching(/helix-rum.*without connectorConfig\.sampling/i));
    errSpy.mockRestore();
  });

  it("AC1 (regression) — a GA4 instance's pushCritical stays GA4 MP-shaped (byte-unchanged; no mapper passed)", () => {
    const handle = createAirlock({
      trackers: 1,
      endpoints: ["https://t0.example/collect"],
      ctx: GA4_CTX,
      unloadCritical: [],
    });
    handle.pushCritical({ event: "page_view", page_location: "https://site.example/" });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body.events[0].params.session_id).toBe("1724668790"); // GA4 MP shape (mapToMp default) — unchanged
    expect(body).not.toHaveProperty("checkpoint");
  });
});

// 072-08 S2: core/airlock.js no longer imports vendor connectors; each adapter injects its connector's unload mapper.
describe("createAirlock — per-connector unload-mapper injection (072-08 S2)", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("core/airlock.js statically imports no vendor connector", () => {
    const src = readFileSync(join(import.meta.dirname, "../core/airlock.js"), "utf8");
    expect(src.match(/^import .* from "\.\.\/connectors\/.*$/gm) || []).toEqual([]);
  });

  it("unload still sends the RUM shape with the injected mapper", async () => {
    const { unloadMapper } = await import("../connectors/helix-rum/unload-mapper.js");
    const handle = createAirlock({
      connector: "helix-rum",
      connectorConfig: { sampling: RUM_SAMPLING },
      unloadMapper,
      endpoints: [RUM_ENDPOINT],
      ctx: RUM_CTX,
      trackers: 1,
      unloadCritical: [],
    });
    handle.pushCritical({ event: "cwv", name: "INP", value: 8 });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body).toMatchObject({ weight: 100, id: "synth-id-0", checkpoint: "cwv" });
    expect(body).not.toHaveProperty("events");
  });

  it("a vendor connector with no injected mapper is surfaced loudly, never GA4-mis-mapped silently", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    rawCreateAirlock({ connector: "helix-rum", connectorConfig: { sampling: RUM_SAMPLING }, endpoints: [RUM_ENDPOINT], ctx: RUM_CTX, trackers: 1, unloadCritical: [] });
    expect(errSpy).toHaveBeenCalledWith(expect.stringMatching(/helix-rum.*no unloadMapper/i));
    errSpy.mockRestore();
  });
});

// Spec 072-08 S5 (ADR-0075): unload sends come from the hub-pre-mapped cache, byte-identical to the main-thread
// dispatcher's own mapping, and leave through the pump (which re-checks ceiling + consent at send time).
describe("unload cache via the hub (072-08 S5)", () => {
  const cwv = { type: "cwv", ts: 123, params: { name: "INP", value: 8 } };

  function rig() {
    const out = [];
    const hub = createHub({
      post: (m) => out.push(m),
      handlers: [createRumHandler({ purposes: HELIX_RUM_EGRESS_PURPOSES, accepts: ["cwv"], ceiling: [RUM_ENDPOINT], cacheUnload: (e) => !e.critical, unloadKey: (e) => `${e.kind}:${e.name}`, map: (e) => [{ url: RUM_ENDPOINT, body: JSON.stringify(mapToRum(e, RUM_CTX, RUM_SAMPLING)) }] })],
    });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: {} });
    return { hub, out };
  }
  const critical = (seq, over = {}) => ({ v: 1, t: "evt", ts: 123, kind: "cwv", name: "INP", data: cwv.params, critical: true, seq, ...over });

  const dispatcherArgs = () => {
    const viaDispatcher = [];
    createCriticalDispatcher({ ctx: RUM_CTX, endpoints: [RUM_ENDPOINT], mapper: (e, c) => mapToRum(e, c, RUM_SAMPLING), fetchImpl: (url, init) => { viaDispatcher.push([url, init]); return Promise.resolve({}); } }).dispatch(cwv);
    return viaDispatcher;
  };
  const pumpOver = (out) => {
    const fetched = [];
    const pump = createEgressPump({ ceiling: [RUM_ENDPOINT], fetchImpl: (url, init) => { fetched.push([url, init]); return Promise.resolve({}); } });
    for (const m of out) { if (m.t === "egress-req") pump.onEgressReq(m); else if (m.t === "unload-cache") pump.onUnloadCache(m); }
    return { pump, fetched };
  };

  it("a critical event sends now and is NOT cached: exactly one fetch across send-now and flushUnload", () => {
    const { hub, out } = rig();
    hub.handle(critical(1));
    expect(out.filter((m) => m.t === "egress-req")).toHaveLength(1);
    expect(out.filter((m) => m.t === "unload-cache")).toHaveLength(0);
    const { pump, fetched } = pumpOver(out);
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 0 });
    expect(fetched).toHaveLength(1);
  });

  it("a non-critical (ring-tail) event is cached only: nothing sent now, one fetch at unload equal to the dispatcher's args", () => {
    const { hub, out } = rig();
    hub.handle(critical(1, { critical: false }));
    expect(out.filter((m) => m.t === "egress-req")).toHaveLength(0);
    const cache = out.filter((m) => m.t === "unload-cache").pop();
    expect(cache).toMatchObject({ handler: "rum", gen: 0, purposes: ["measurement"] });
    const { pump, fetched } = pumpOver(out);
    expect(fetched).toHaveLength(0);
    expect(pump.flushUnload()).toEqual({ sent: 1, dropped: 0 });
    expect(fetched).toEqual(dispatcherArgs());
  });

  it("a normal critical send equals today's airlock pushCritical pipeline fetch args byte-for-byte", () => {
    const fetchMock = vi.fn(() => Promise.resolve({}));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("Worker", FakeWorker);
    createAirlock({ connector: "helix-rum", connectorConfig: { sampling: RUM_SAMPLING }, endpoints: [RUM_ENDPOINT], ctx: RUM_CTX, trackers: 1, unloadCritical: [] })
      .pushCritical({ event: "cwv", name: "INP", value: 8 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { hub, out } = rig();
    hub.handle(critical(1, { data: { name: "INP", value: 8 } }));
    const viaPump = [];
    const pump = createEgressPump({ ceiling: [RUM_ENDPOINT], fetchImpl: (u, i) => { viaPump.push([u, i]); return Promise.resolve({}); } });
    for (const m of out.filter((x) => x.t === "egress-req")) pump.onEgressReq(m);
    const [url, init] = fetchMock.mock.calls[0];
    expect(viaPump).toHaveLength(1);
    expect(viaPump[0][0]).toBe(url);
    expect(viaPump[0][1].method).toBe(init.method);
    const strip = ({ t, ...rest }) => rest; // the pipeline stamps its own elapsed t
    expect(strip(JSON.parse(viaPump[0][1].body))).toEqual(strip(JSON.parse(init.body)));
  });

  it("a newer critical event for the same kind+name replaces the cached one (latest INP wins)", () => {
    const { hub, out } = rig();
    hub.handle(critical(1, { critical: false }));
    hub.handle(critical(2, { critical: false, data: { name: "INP", value: 99 } }));
    const cache = out.filter((m) => m.t === "unload-cache").pop();
    expect(cache.requests).toHaveLength(1);
    expect(JSON.parse(cache.requests[0].body).value).toBe(99);
  });

  it("a cached send after a revoke is dropped by the pump", () => {
    const { hub, out } = rig();
    hub.handle(critical(1, { critical: false }));
    const pump = createEgressPump({ ceiling: [RUM_ENDPOINT], fetchImpl: () => { throw new Error("must not send"); } });
    pump.onUnloadCache(out.filter((m) => m.t === "unload-cache").pop());
    pump.setConsent({ measurement: "denied" }, 1);
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 1 });
  });

  it("an unrelated opt-out bump does not suppress the cached RUM (measurement still granted)", () => {
    const { hub, out } = rig();
    hub.handle(critical(1, { critical: false }));
    const sent = [];
    const pump = createEgressPump({ ceiling: [RUM_ENDPOINT], fetchImpl: (u, i) => { sent.push([u, i]); return Promise.resolve({}); } });
    pump.onUnloadCache(out.filter((m) => m.t === "unload-cache").pop());
    pump.setConsent({ analytics_storage: "denied" }, 1);
    expect(pump.flushUnload()).toEqual({ sent: 1, dropped: 0 });
  });

  const heldRig = () => {
    const out = [];
    const hub = createHub({ post: (m) => out.push(m), handlers: [createRumHandler({ purposes: HELIX_RUM_EGRESS_PURPOSES, accepts: ["cwv"], ceiling: [RUM_ENDPOINT], map: (e) => [{ url: RUM_ENDPOINT, body: JSON.stringify(mapToRum(e, RUM_CTX, RUM_SAMPLING)) }] })] });
    return { hub, out, reqs: () => out.filter((m) => m.t === "egress-req") };
  };

  it("an explicit measurement deny holds a critical and a non-critical event; re-granting releases both through egress-req", () => {
    const { hub, reqs } = heldRig();
    hub.handle({ v: 1, t: "hello", ts: 1, consent: { measurement: "denied" } });
    hub.handle(critical(1));
    hub.handle(critical(2, { critical: false }));
    expect(reqs()).toHaveLength(0);
    hub.handle({ v: 1, t: "consent", ts: 2, vector: { measurement: "granted" }, gen: 0 });
    expect(reqs()).toHaveLength(2);
  });

  it("caps held requests at 200 with a held-overflow diag", () => {
    const { hub, out, reqs } = heldRig();
    hub.handle({ v: 1, t: "hello", ts: 1, consent: { measurement: "denied" } });
    for (let i = 1; i <= 205; i++) hub.handle(critical(i));
    hub.handle({ v: 1, t: "consent", ts: 2, vector: { measurement: "granted" }, gen: 0 });
    expect(reqs()).toHaveLength(200);
    expect(out.some((m) => m.t === "diag" && m.code === "held-overflow")).toBe(true);
  });

  it("the unload cache is bounded when no unloadKey is given", () => {
    const out = [];
    const hub = createHub({ post: (m) => out.push(m), handlers: [createRumHandler({ purposes: HELIX_RUM_EGRESS_PURPOSES, accepts: ["cwv"], ceiling: [RUM_ENDPOINT], cacheUnload: () => true, map: (e) => [{ url: RUM_ENDPOINT, body: String(e.ts) }] })] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: {} });
    for (let i = 1; i <= 80; i++) hub.handle(critical(i, { ts: i }));
    const last = out.filter((m) => m.t === "unload-cache").pop();
    expect(last.requests.length).toBeLessThanOrEqual(50);
    expect(last.requests.at(-1).body).toBe("80");
  });

  it("a handler without purposes drops the event (fail closed) with a diag", () => {
    const out = [];
    const hub = createHub({ post: (m) => out.push(m), handlers: [createRumHandler({ accepts: ["cwv"], ceiling: [RUM_ENDPOINT], map: () => [{ url: RUM_ENDPOINT, body: "x" }] })] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: {} });
    hub.handle(critical(1));
    expect(out.filter((m) => m.t === "egress-req")).toHaveLength(0);
    expect(out.some((m) => m.t === "diag" && m.code === "rum-no-purposes")).toBe(true);
  });
});
