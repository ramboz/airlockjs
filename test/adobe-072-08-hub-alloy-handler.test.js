// Spec 072-08 S6b (ADR-0075): the Alloy handler hosted in the hub. The wrapped-SDK host and the DOM-free engine run in the
// hub; the hub has no network, so every request goes handler -> egress-req(reply) -> main pump (re-check) -> egress-res.
import { describe, expect, it, vi } from "vitest";
import { createHub, lockHubNetwork } from "../core/hub.js";
import { createEgressPump } from "../core/egress-pump.js";
import { createAlloyHubHandler } from "../connectors/alloy/hub-handler.js";
import { createRemoteHost } from "../connectors/alloy/remote-host.js";
import { claimStockFingerprint } from "../core/stock-context.js";

const EDGE = "https://edge.adobedc.net/ee/v2/interact?configId=abc";
const GRANT = { analytics_storage: "granted", personalization: "granted" };

function rig({ pumpOpts = {}, ceilingExtra = [] } = {}) {
  const toMain = [];
  const toChamber = [];
  let chamberCb = null;
  const chamber = { postMessage: (m) => toChamber.push(m), onMessage: (cb) => { chamberCb = cb; } };
  const handler = createAlloyHubHandler({
    chamber,
    hostConfig: { endpointCeiling: [EDGE.split("?")[0] + "?configId=abc", ...ceilingExtra], timeoutMs: 2000 },
  });
  const hub = createHub({ post: (m) => { toMain.push(m); }, handlers: [handler] });
  const fetchImpl = vi.fn(() => Promise.resolve({ ok: true, status: 200, statusText: "OK", headers: new Map([["content-type", "application/json"]]), text: () => Promise.resolve("{\"handle\":[]}") }));
  const replies = [];
  const pump = createEgressPump({ ceiling: [EDGE.split("?")[0] + "?configId=abc"], strict: true, fetchImpl, respond: (m) => replies.push(m), ...pumpOpts });
  const hello = (consent) => hub.handle({ v: 1, t: "hello", ts: 1, consent, config: { datastreamId: "abc" } });
  const chamberFetch = (id = "f1", url = EDGE, init) => chamberCb({ type: "intercepted-fetch", id, url, method: "POST", headers: {}, ...(init ? { init } : {}), body: JSON.stringify({ events: [{ xdm: {} }] }) });
  const chamberMsg = (m) => chamberCb(m);
  return { hub, handler, toMain, toChamber, hello, chamberFetch, chamberMsg, pump, fetchImpl, replies };
}
const tick = () => new Promise((r) => setTimeout(r, 10));

describe("hub Alloy handler: egress only through the main pump", () => {
  it("granted consent: the chamber fetch leaves as one reply-egress-req and its answer returns to the chamber", async () => {
    const r = rig();
    r.hello(GRANT);
    r.chamberFetch();
    await tick();
    const req = r.toMain.find((m) => m.t === "egress-req");
    expect(req).toMatchObject({ url: EDGE, method: "POST", reply: true, purposes: ["analytics_storage", "personalization"] });
    r.pump.setConsent(GRANT, 0);
    expect(r.pump.onEgressReq(req)).toBe("sent");
    await tick();
    expect(r.fetchImpl).toHaveBeenCalledTimes(1);
    expect(r.replies[0]).toMatchObject({ t: "egress-res", id: req.id, status: 200, body: "{\"handle\":[]}" });
    r.hub.handle(r.replies[0]);
    await tick();
    expect(r.toChamber.find((m) => m.type === "intercepted-fetch-response")).toMatchObject({ id: "f1", status: 200 });
  });

  it("pending consent: the host seal holds the request at the hub, nothing is posted to main", async () => {
    const r = rig();
    r.hello({});
    r.chamberFetch();
    await tick();
    expect(r.toMain.some((m) => m.t === "egress-req")).toBe(false);
  });

  it("a consent grant releases the parked request", async () => {
    const r = rig();
    r.hello({});
    r.chamberFetch();
    await tick();
    r.hub.handle({ v: 1, t: "consent", ts: 2, vector: GRANT, gen: 1 });
    await tick();
    expect(r.toMain.filter((m) => m.t === "egress-req")).toHaveLength(1);
  });

  it("the pump still re-checks: a refusal on main answers the chamber with status 0 and sends nothing", async () => {
    const r = rig();
    r.hello(GRANT);
    r.chamberFetch();
    await tick();
    const req = r.toMain.find((m) => m.t === "egress-req");
    r.pump.setConsent({ analytics_storage: "denied", personalization: "denied" }, 1);
    expect(r.pump.onEgressReq(req)).toBe("dropped");
    expect(r.fetchImpl).not.toHaveBeenCalled();
    expect(r.replies[0]).toMatchObject({ t: "egress-res", id: req.id, status: 0 });
  });

  it("the sanitized transport init survives the round trip: the pump fetches with credentials include and no forced keepalive", async () => {
    const r = rig();
    r.hello(GRANT);
    r.chamberFetch("f4", EDGE, { credentials: "include", cache: "no-store", mode: "no-cors", keepalive: false });
    await tick();
    const req = r.toMain.find((m) => m.t === "egress-req");
    expect(req.init).toEqual({ credentials: "include", cache: "no-store", keepalive: false });
    r.pump.setConsent(GRANT, 0);
    r.pump.onEgressReq(req);
    const init = r.fetchImpl.mock.calls[0][1];
    expect(init).toMatchObject({ credentials: "include", cache: "no-store", method: "POST" });
    expect(init.keepalive).toBeUndefined();
    expect(init.mode).toBeUndefined();
  });

  it("the pump never trusts the hub's init: it re-sanitizes it", () => {
    const fetchImpl = vi.fn(() => Promise.resolve({ ok: true }));
    const pump = createEgressPump({ ceiling: [EDGE], fetchImpl, respond: () => {} });
    pump.onEgressReq({ id: "x", url: EDGE, method: "POST", headers: {}, body: "{}", keepalive: true, purposes: [], gen: 0, reply: true, init: { credentials: "include", mode: "no-cors", redirect: "manual", signal: 1, referrerPolicy: "bogus" } });
    const init = fetchImpl.mock.calls[0][1];
    expect(init.credentials).toBe("include");
    expect(init.mode).toBeUndefined();
    expect(init.redirect).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal.aborted).toBe(false);
    expect(init.referrerPolicy).toBeUndefined();
  });

  it("the pump consent re-check at the SAME generation: a denial on main refuses a reply request", async () => {
    const r = rig();
    r.hello(GRANT);
    r.chamberFetch();
    await tick();
    const req = r.toMain.find((m) => m.t === "egress-req");
    r.pump.setConsent({ analytics_storage: "denied", personalization: "denied" }, req.gen);
    expect(r.pump.onEgressReq(req)).toBe("dropped");
    expect(r.fetchImpl).not.toHaveBeenCalled();
    expect(r.replies[0]).toMatchObject({ id: req.id, status: 0 });
  });

  it("the pump ceiling re-check: an off-ceiling reply request is refused with status 0", () => {
    const r = rig();
    r.pump.setConsent(GRANT, 0);
    expect(r.pump.onEgressReq({ id: "alloy-9", url: "https://evil.example/x", method: "POST", headers: {}, body: "{}", keepalive: false, purposes: ["analytics_storage"], gen: 0, reply: true })).toBe("dropped");
    expect(r.fetchImpl).not.toHaveBeenCalled();
    expect(r.replies[0]).toMatchObject({ id: "alloy-9", status: 0 });
  });

  it("under lockHubNetwork a whole round trip makes no real fetch in the hub", async () => {
    // Lock the REAL global scope, as the hub worker does: any ambient fetch the engine reached for would now be counted.
    const NAMES = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "WebTransport", "Worker", "WebSocketStream", "caches"];
    const saved = NAMES.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
    const beacon = globalThis.navigator && Object.getOwnPropertyDescriptor(globalThis.navigator, "sendBeacon");
    const record = lockHubNetwork(globalThis);
    try {
      const r = rig();
      r.hello(GRANT);
      r.chamberFetch();
      await tick();
      const req = r.toMain.find((m) => m.t === "egress-req");
      r.hub.handle({ v: 1, t: "egress-res", ts: 3, id: req.id, status: 200, headers: {}, body: "{}" });
      await tick();
      expect(r.toChamber.find((m) => m.type === "intercepted-fetch-response")).toMatchObject({ status: 200 });
      expect(record.hubRealFetchCalls).toBe(0);
    } finally {
      for (const [n, d] of saved) { if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; }
      if (beacon) Object.defineProperty(globalThis.navigator, "sendBeacon", beacon);
    }
  });

  it("an off-ceiling destination is held at the hub (never an egress-req)", async () => {
    const r = rig();
    r.hello(GRANT);
    r.chamberFetch("f3", "https://evil.example/x");
    await tick();
    expect(r.toMain.some((m) => m.t === "egress-req")).toBe(false);
    expect(r.toChamber.find((m) => m.type === "intercepted-fetch-response")).toMatchObject({ id: "f3", status: 0 });
  });
});

describe("hub routing for the round trip", () => {
  it("routes egress-res to the owning handler, and cmd to the handler named by sdk", async () => {
    const onEgressRes = vi.fn();
    const cmd = vi.fn(() => ({ ok: true, value: 7 }));
    const toMain = [];
    const hub = createHub({ post: (m) => toMain.push(m), handlers: [{ id: "alloy", accepts: [], decide() {}, onEgressRes, cmd }] });
    hub.handle({ v: 1, t: "egress-res", ts: 1, id: "alloy-1", status: 200, headers: {}, body: "" });
    expect(onEgressRes).toHaveBeenCalledTimes(1);
    hub.handle({ v: 1, t: "cmd", ts: 2, id: "c1", sdk: "alloy", name: "x", args: [] });
    await tick();
    expect(toMain.find((m) => m.t === "result")).toMatchObject({ id: "c1", ok: true, value: 7 });
    hub.handle({ v: 1, t: "cmd", ts: 3, id: "c2", sdk: "other", name: "x", args: [] });
    expect(toMain.filter((m) => m.t === "result")[1]).toMatchObject({ id: "c2", ok: false, error: "no-handler" });
  });
});

describe("pump reply mode", () => {
  it("without a reply flag the pump stays fire-and-forget (no egress-res)", () => {
    const replies = [];
    const fetchImpl = vi.fn(() => Promise.resolve({ ok: true }));
    const pump = createEgressPump({ ceiling: [EDGE], fetchImpl, respond: (m) => replies.push(m) });
    pump.onEgressReq({ id: "x", url: EDGE, method: "POST", headers: {}, body: "{}", keepalive: true, purposes: [], gen: 0 });
    expect(replies).toEqual([]);
  });
});

describe("a timed-out round trip is cancelled on main", () => {
  it("a cancel gives exactly one reply (status 0) and a cancel for an answered request does nothing", async () => {
    const replies = [];
    const fetchImpl = vi.fn((u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted")))));
    const pump = createEgressPump({ ceiling: [EDGE], strict: true, fetchImpl, respond: (m) => replies.push(m) });
    pump.setConsent(GRANT, 0);
    const base = { url: EDGE, method: "POST", headers: {}, body: "{}", keepalive: false, init: {}, purposes: ["analytics_storage"], gen: 0, reply: true };
    expect(pump.onEgressReq({ ...base, id: "alloy-1" })).toBe("sent");
    pump.onEgressCancel({ id: "alloy-1" });
    await tick();
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ id: "alloy-1", status: 0 });
    pump.onEgressCancel({ id: "alloy-1" });
    await tick();
    expect(replies).toHaveLength(1);
  });

  it("the hub posts egress-cancel on timeout and the pump aborts the in-flight fetch", async () => {
    const toMain = [];
    let chamberCb;
    const chamber = { postMessage() {}, onMessage: (cb) => { chamberCb = cb; } };
    const handler = createAlloyHubHandler({ chamber, hostConfig: { endpointCeiling: [EDGE], timeoutMs: 2000 }, fetchTimeoutMs: 20 });
    const hub = createHub({ post: (m) => toMain.push(m), handlers: [handler] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    chamberCb({ type: "intercepted-fetch", id: "f9", url: EDGE, method: "POST", headers: {}, body: JSON.stringify({ events: [{ xdm: {} }] }) });
    await tick();
    const req = toMain.find((m) => m.t === "egress-req");
    let signal;
    const fetchImpl = vi.fn((u, init) => { signal = init.signal; return new Promise(() => {}); });
    const pump = createEgressPump({ ceiling: [EDGE], strict: true, fetchImpl, respond: () => {} });
    pump.setConsent(GRANT, 0);
    pump.onEgressReq(req);
    expect(signal.aborted).toBe(false);
    await new Promise((r) => setTimeout(r, 40));
    const cancel = toMain.find((m) => m.t === "egress-cancel");
    expect(cancel).toMatchObject({ id: req.id });
    pump.onEgressCancel(cancel);
    expect(signal.aborted).toBe(true);
    pump.onEgressCancel(cancel); // idempotent
  });
});

describe("egress-res routing and RemoteHost timeouts", () => {
  it("routes by the exact handler id, not a shared prefix", () => {
    const a = vi.fn();
    const b = vi.fn();
    const hub = createHub({ post: () => {}, handlers: [{ id: "alloy", accepts: [], decide() {}, onEgressRes: a }, { id: "alloy-x", accepts: [], decide() {}, onEgressRes: b }] });
    hub.handle({ v: 1, t: "egress-res", ts: 1, id: "alloy-x-4", status: 200, headers: {}, body: "" });
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).not.toHaveBeenCalled();
  });

  it("a RemoteHost call that gets no result rejects after its timeout", async () => {
    const remote = createRemoteHost({ post: () => {}, timeoutMs: 20 });
    await expect(remote.init({})).rejects.toThrow(/timed out/);
  });
});

describe("RemoteHost proxy over the bridge", () => {
  it("a main-side call becomes a cmd, runs on the hub-side host, and its result resolves the call", async () => {
    const toChamber = [];
    let remote;
    const chamber = { postMessage: (m) => toChamber.push(m), onMessage() {} };
    const handler = createAlloyHubHandler({ chamber, hostConfig: {} });
    const hub = createHub({ post: (m) => { if (m.t === "result") remote.onResult(m); }, handlers: [handler] });
    remote = createRemoteHost({ post: (m) => hub.handle(m) });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    await remote.init({ config: { a: 1 } });
    expect(toChamber.find((m) => m.type === "init")).toMatchObject({ config: { a: 1 } });
    await expect(remote.call("setConsent", {})).rejects.toThrow();
    await expect(remote.call("nope")).rejects.toThrow();
  });

  it("an unknown method is refused (no generic dispatch onto the host)", async () => {
    const r = rig();
    r.hello(GRANT);
    r.hub.handle({ v: 1, t: "cmd", ts: 1, id: "y", sdk: "alloy", name: "setConsent", args: [] });
    r.hub.handle({ v: 1, t: "cmd", ts: 1, id: "z", sdk: "alloy", name: "__proto__", args: [] });
    await tick();
    const res = r.toMain.filter((m) => m.t === "result");
    expect(res.find((m) => m.id === "z")).toMatchObject({ ok: false });
    expect(res.find((m) => m.id === "y")).toMatchObject({ ok: false });
  });
});

describe("RemoteHost carries the rest of the host's driving surface (S6c-3c-2b-i)", () => {
  function remoteRig() {
    let remote;
    const chamber = { postMessage() {}, onMessage() {} };
    const handler = createAlloyHubHandler({ chamber });
    const hub = createHub({ post: (m) => { if (m.t === "result") remote.onResult(m); }, handlers: [handler] });
    remote = createRemoteHost({ post: (m) => hub.handle(m) });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    return { remote, handler };
  }

  it("getState returns the hub-side host snapshot", async () => {
    const { remote, handler } = remoteRig();
    const state = await remote.getState();
    expect(state).toEqual(JSON.parse(JSON.stringify(handler.host.getState())));
    expect(state.phases).toBeDefined();
  });

  it("configSettled resolves when the chamber reports it configured, and rejects when its config fails", async () => {
    for (const [msg, ok] of [[{ type: "phase", name: "configured" }, true], [{ type: "fatal", phase: "config", message: "bad config" }, false]]) {
      let remote;
      let chamberCb;
      const chamber = { postMessage() {}, onMessage: (cb) => { chamberCb = cb; } };
      const handler = createAlloyHubHandler({ chamber });
      const hub = createHub({ post: (m) => { if (m.t === "result") remote.onResult(m); }, handlers: [handler] });
      remote = createRemoteHost({ post: (m) => hub.handle(m) });
      hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
      const settled = remote.configSettled();
      await tick();
      chamberCb(msg);
      if (ok) await expect(settled).resolves.toBeUndefined();
      else await expect(settled).rejects.toThrow("bad config");
    }
  });

  it("a rejected configSettled keeps its detail across the hub", async () => {
    let remote, chamberCb;
    const chamber = { postMessage() {}, onMessage: (cb) => { chamberCb = cb; } };
    const handler = createAlloyHubHandler({ chamber });
    const hub = createHub({ post: (m) => { if (m.t === "result") remote.onResult(m); }, handlers: [handler] });
    remote = createRemoteHost({ post: (m) => hub.handle(m) });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    const settled = remote.configSettled();
    await tick();
    chamberCb({ type: "fatal", phase: "config", message: "bad", detail: { name: "TypeError", message: "bad" } });
    await expect(settled).rejects.toMatchObject({ detail: { name: "TypeError", message: "bad" } });
  });

  it("dispose answers, then the hub forwards nothing more to the chamber, refuses later commands and cancels pending round trips", async () => {
    const posted = [];
    let remote;
    const chamber = { postMessage: (m) => posted.push(m), onMessage() {} };
    const handler = createAlloyHubHandler({ chamber, fetchTimeoutMs: 60000 });
    const hub = createHub({ post: (m) => { if (m.t === "result") remote.onResult(m); }, handlers: [handler] });
    remote = createRemoteHost({ post: (m) => hub.handle(m) });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    await remote.init({});
    await expect(remote.dispose()).resolves.toBeUndefined();
    const n = posted.length;
    await expect(remote.init({})).rejects.toThrow(/disposed/);
    expect(posted.length).toBe(n);
    expect(handler.stats().pendingRoundTrips).toBe(0);
  });
});

describe("hub Alloy handler: dispose is final", () => {
  it("3c-2c-a N3: a dispose before the host exists is answered, and later commands are refused as disposed", async () => {
    const r = rig();
    await expect(r.handler.cmd({ name: "dispose", args: [] })).resolves.toBeUndefined();
    await expect(r.handler.cmd({ name: "getState", args: [] })).rejects.toThrow(/disposed/);
  });

  it("an egress-req left outstanding at dispose is cancelled: the pending count goes 1 -> 0", async () => {
    const r = rig();
    r.hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    r.chamberFetch();
    await tick();
    expect(r.handler.stats().pendingRoundTrips).toBe(1);
    await r.handler.cmd({ name: "dispose", args: [] });
    expect(r.handler.stats().pendingRoundTrips).toBe(0);
  });

  it("after dispose a consent change posts nothing more to the chamber (it did before)", async () => {
    const r = rig();
    r.hello(GRANT);
    await r.handler.cmd({ name: "init", args: [{}] }).catch(() => {});
    const before = r.toChamber.length;
    r.hub.handle({ v: 1, t: "consent", ts: 2, vector: { analytics_storage: "denied", personalization: "denied" }, gen: 1 });
    expect(r.toChamber.length).toBeGreaterThan(before);
    await r.handler.cmd({ name: "dispose", args: [] });
    const after = r.toChamber.length;
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: GRANT, gen: 2 });
    r.hub.handle({ v: 1, t: "consent", ts: 4, vector: { analytics_storage: "denied", personalization: "denied" }, gen: 3 });
    expect(r.toChamber.length).toBe(after);
  });

  it("f-3b N4: a seal-only consent message moves the seal and posts no setConsent to the chamber; a plain one does", async () => {
    const r = rig();
    r.hello({ analytics_storage: "denied", personalization: "denied" });
    await r.handler.cmd({ name: "init", args: [{}] }).catch(() => {});
    const setConsents = () => r.toChamber.filter((m) => m.type === "setConsent").length;
    const before = setConsents();
    r.hub.handle({ v: 1, t: "consent", ts: 2, vector: GRANT, gen: 0, sealOnly: true });
    expect(setConsents()).toBe(before);
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: { analytics_storage: "denied", personalization: "denied" }, gen: 1 });
    expect(setConsents()).toBe(before + 1);
  });

  it("f-3b v2 N3: a seal-only grant releases a request parked at the seal, with no setConsent to the chamber", async () => {
    const r = rig();
    r.hello({});
    await r.handler.cmd({ name: "init", args: [{}] }).catch(() => {});
    r.chamberFetch();
    await tick();
    expect(r.toMain.some((m) => m.t === "egress-req")).toBe(false);
    const setConsents = () => r.toChamber.filter((m) => m.type === "setConsent").length;
    const before = setConsents();
    r.hub.handle({ v: 1, t: "consent", ts: 2, vector: GRANT, gen: 0, sealOnly: true });
    await tick();
    expect(r.toMain.filter((m) => m.t === "egress-req")).toHaveLength(1);
    expect(setConsents()).toBe(before);
  });

  it("f-3b v2: a seal-only message that is not a grant is treated as a plain update", async () => {
    const r = rig();
    r.hello(GRANT);
    await r.handler.cmd({ name: "init", args: [{}] }).catch(() => {});
    const before = r.toChamber.filter((m) => m.type === "setConsent").length;
    r.hub.handle({ v: 1, t: "consent", ts: 2, vector: { analytics_storage: "denied", personalization: "denied" }, gen: 1, sealOnly: true });
    expect(r.toChamber.filter((m) => m.type === "setConsent").length).toBe(before + 1);
  });

  it("N3: an uncloneable error detail still answers (no hang)", async () => {
    const out = [];
    const handler = { id: "x", accepts: [], attach() {}, cmd: async () => { const c = {}; c.self = c; throw Object.assign(new Error("boom"), { detail: { big: 1n } }); } };
    const hub = createHub({ post: (m) => out.push(m), handlers: [handler] });
    hub.handle({ v: 1, t: "cmd", ts: 1, id: "c1", sdk: "x", name: "n", args: [] });
    await tick();
    expect(out.find((m) => m.t === "result")).toMatchObject({ id: "c1", ok: false, error: "boom" });
  });

  it("N5: a command before the host exists carries a hub-specific code, and a refused hello says so", async () => {
    const r = rig();
    await expect(r.handler.cmd({ name: "init", args: [{}] })).rejects.toMatchObject({ detail: { code: "hub-not-ready" } });
    const bad = rig();
    bad.hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: {} });
    await expect(bad.handler.cmd({ name: "init", args: [{}] })).rejects.toMatchObject({ detail: { code: "hub-hello-config-invalid" } });
  });

  it("N4: configSettled has no timeout on the remote host", async () => {
    vi.useFakeTimers();
    try {
      const sent = [];
      const remote = createRemoteHost({ post: (m) => sent.push(m), timeoutMs: 50 });
      let state = "pending";
      remote.configSettled().then(() => { state = "ok"; }, () => { state = "rejected"; });
      remote.getState().catch(() => {});
      await vi.advanceTimersByTimeAsync(1000);
      expect(state).toBe("pending");
    } finally { vi.useRealTimers(); }
  });
});


describe("3c-3: stock-context relay", () => {
  it("a stock-context message reaches the chamber as its own stock-context message; a malformed one is refused", () => {
    const r = rig();
    r.hello(GRANT);
    r.hub.handle({ v: 1, t: "stock-context", ts: 2, context: { web: { url: "https://s.test/" } } });
    expect(r.toChamber.find((x) => x.type === "stock-context")).toEqual({ type: "stock-context", context: { web: { url: "https://s.test/" } } });
    const n = r.toChamber.length;
    r.hub.handle({ v: 1, t: "stock-context", ts: 3, context: "x" });
    expect(r.toChamber.length).toBe(n);
    expect(r.toMain.some((m) => m.t === "diag" && /stock-context-rejected/.test(JSON.stringify(m)))).toBe(true);
  });
});

describe("3c-2c-b: consent object in, consent outcome out", () => {
  it("adobe-consent reaches the chamber as the chamber's own adobeConsent message, ahead of any later vector", () => {
    const r = rig();
    r.hello(GRANT);
    r.hub.handle({ v: 1, t: "adobe-consent", ts: 2, id: 7, consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }], edgeConfigOverrides: { a: 1 } });
    const m = r.toChamber.find((x) => x.type === "adobeConsent");
    expect(m).toMatchObject({ id: 7, edgeConfigOverrides: { a: 1 } });
  });

  it("a malformed adobe-consent (non-integer id) is refused with a diagnostic and posts nothing", () => {
    const r = rig();
    r.hello(GRANT);
    r.hub.handle({ v: 1, t: "adobe-consent", ts: 2, id: "x", consent: [] });
    expect(r.toChamber.find((x) => x.type === "adobeConsent")).toBeUndefined();
    expect(r.toMain.some((m) => m.t === "diag" && /adobe-consent-rejected/.test(JSON.stringify(m)))).toBe(true);
  });

  it("the chamber's consent-outcome is relayed to main with a bounded message, and a malformed one is not", () => {
    const r = rig();
    r.hello(GRANT);
    r.chamberMsg({ type: "consent-outcome", id: 3, ok: true });
    r.chamberMsg({ type: "consent-outcome", id: 4, ok: false, message: "x".repeat(900) });
    r.chamberMsg({ type: "consent-outcome", id: "5", ok: true });
    r.chamberMsg({ type: "consent-outcome", id: 6, ok: "yes" });
    const out = r.toMain.filter((m) => m.t === "consent-outcome");
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ id: 3, ok: true });
    expect(out[1].message).toHaveLength(300);
  });

  it("an edge-flagged round trip leaves as exempt:edge, a plain one does not", async () => {
    const SETC = "https://edge.adobedc.net/ee/v1/privacy/set-consent?configId=abc";
    const TCF = [{ standard: "IAB TCF", version: "2.0", value: "CPA", gdprApplies: true }];
    const r = rig({ ceilingExtra: [SETC] });
    r.hello({ analytics_storage: "pending", personalization: "pending" });
    await r.handler.cmd({ name: "init", args: [{}] }).catch(() => {});
    await r.handler.cmd({ name: "expectEdgeConsent", args: [[TCF]] });
    r.chamberFetch("e1", SETC, undefined);
    r.chamberMsg({ type: "intercepted-fetch", id: "e2", url: SETC, method: "POST", headers: {}, body: JSON.stringify({ consent: TCF, meta: { state: { entries: [] } } }) });
    await tick();
    const reqs = r.toMain.filter((m) => m.t === "egress-req");
    expect(reqs.filter((m) => m.exempt === "edge")).toHaveLength(1);
    expect(JSON.parse(reqs.find((m) => m.exempt === "edge").body).consent).toEqual(TCF);
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: GRANT, gen: 0 });
    r.chamberFetch("p1");
    await tick();
    expect(r.toMain.filter((m) => m.t === "egress-req" && m.url === EDGE).every((m) => m.exempt === undefined)).toBe(true);
  });
});

describe("f-4a G14: a refusal's opt-out set-consent leaves as exempt:optout", () => {
  const SETC = "https://edge.adobedc.net/ee/v1/privacy/set-consent?configId=abc";
  const OPT = [{ standard: "Adobe", version: "1.0", value: { collect: { val: "n" } } }];
  it("on a denied vector the registered opt-out is claimed exempt:optout; a plain request is not", async () => {
    const r = rig({ ceilingExtra: [SETC] });
    r.hello({ analytics_storage: "denied", personalization: "denied" });
    await r.handler.cmd({ name: "init", args: [{ consent: {} }] }).catch(() => {});
    await r.handler.cmd({ name: "expectOptOutConsent", args: [[OPT]] });
    r.chamberMsg({ type: "intercepted-fetch", id: "o1", url: SETC, method: "POST", headers: {}, body: JSON.stringify({ consent: OPT, meta: {} }) });
    r.chamberFetch("p1");
    await tick();
    const reqs = r.toMain.filter((m) => m.t === "egress-req");
    expect(reqs.filter((m) => m.exempt === "optout")).toHaveLength(1);
    expect(reqs.find((m) => m.exempt === "optout").url).toBe(SETC);
    expect(reqs.filter((m) => m.url === EDGE)).toHaveLength(0);
  });
});

describe("hub Alloy handler: write-backs keep the grant and consent filters (G2)", () => {
  const KEY = "com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0";
  const writes = (consent) => {
    const r = rig();
    r.hub.handle({ v: 1, t: "hello", ts: 1, consent, config: { datastreamId: "abc", orgId: "ORG@AdobeOrg" } });
    r.chamberMsg({ type: "storage-writeback", area: "localStorage", key: KEY, value: "h" });
    r.chamberMsg({ type: "storage-writeback", area: "localStorage", key: "evil", value: "h" });
    r.chamberMsg({ type: "cookie-writeback", value: "kndctr_ORG_AdobeOrg_identity=a" });
    r.chamberMsg({ type: "cookie-writeback", value: "evil=1" });
    return r.toMain.filter((m) => m.t === "cookie-write" || m.t === "storage-write").map((m) => m.key || m.value);
  };
  it("forwards only granted names; a name outside the grant never leaves the hub", () => {
    const out = writes(GRANT);
    expect(out).toContain("kndctr_ORG_AdobeOrg_identity=a");
    expect(out).not.toContain("evil=1");
    expect(out).not.toContain("evil");
  });
  it("under denied consent the grant still filters (stock storage is functional-only, as on the flag-off path)", () => {
    const out = writes({ analytics_storage: "denied", personalization: "denied" });
    expect(out).not.toContain("evil");
    expect(out).not.toContain("evil=1");
  });
});

describe("hub Alloy handler: host commands through the hub (G1)", () => {
  function cmdRig() {
    let remote;
    let chamberCb;
    const toChamber = [];
    const chamber = { postMessage: (m) => toChamber.push(m), onMessage: (cb) => { chamberCb = cb; } };
    const handler = createAlloyHubHandler({ chamber });
    const hub = createHub({ post: (m) => { if (m.t === "result") remote.onResult(m); }, handlers: [handler] });
    remote = createRemoteHost({ post: (m) => hub.handle(m) });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    return { remote, toChamber, configured: () => chamberCb({ type: "phase", name: "configured" }), chamberMsg: (m) => chamberCb(m) };
  }
  const cmds = (r) => r.toChamber.filter((m) => m.type === "command");

  it("a known command waits for the config phase, reaches the chamber and returns its answer", async () => {
    const r = cmdRig();
    const p = r.remote.hostCommand("getLibraryInfo", { a: 1 });
    await tick();
    expect(cmds(r)).toEqual([]);
    r.configured();
    await tick();
    expect(cmds(r)).toEqual([{ type: "command", id: expect.any(String), command: "getLibraryInfo", options: { a: 1 } }]);
    r.chamberMsg({ type: "command-result", id: cmds(r)[0].id, result: { version: "2.31.1" } });
    await expect(p).resolves.toEqual({ version: "2.31.1" });
  });

  it("a chamber error keeps its name and message across the hub", async () => {
    const r = cmdRig();
    r.configured();
    const p = r.remote.hostCommand("getIdentity", {});
    await tick();
    r.chamberMsg({ type: "command-result", id: cmds(r)[0].id, error: { name: "TypeError", message: "boom" } });
    await expect(p).rejects.toMatchObject({ message: "boom", detail: { envelope: { name: "TypeError", message: "boom" } } });
  });

  it("an unknown, forbidden or non-plain command is refused in the hub and never reaches the chamber", async () => {
    const r = cmdRig();
    r.configured();
    for (const [name, options] of [["sendEvent", {}], ["configure", {}], ["setConsent", {}], ["constructor", {}], [undefined, {}], ["getIdentity", () => 1], ["getIdentity", [1]]]) {
      await expect(r.remote.hostCommand(name, options)).rejects.toThrow(/airlock command/);
    }
    expect(cmds(r)).toEqual([]);
  });

  it("a command after dispose is refused and one waiting for the config phase is rejected, not left hanging", async () => {
    const r = cmdRig();
    const waiting = r.remote.hostCommand("getIdentity", {});
    const settled = waiting.then(() => "ok", (e) => e.message);
    await tick();
    await r.remote.dispose();
    expect(await settled).toMatch(/disposed/);
    await expect(r.remote.hostCommand("getIdentity", {})).rejects.toThrow(/disposed/);
    expect(cmds(r)).toEqual([]);
  });

  it("f-3b N5: after the chamber is lost a new command is refused at once and never posted", async () => {
    const r = cmdRig();
    r.configured();
    r.chamberMsg({ type: "fatal", phase: "post-load", message: "gone" });
    const before = cmds(r).length;
    await expect(r.remote.hostCommand("getIdentity", {})).rejects.toThrow(/lost \(gone\)/);
    expect(cmds(r).length).toBe(before);
  });

  it("f-3b N6: the hub's own dispose rejects a command already posted to the chamber (the RemoteHost is bypassed)", async () => {
    const out = [];
    let chamberCb;
    const toChamber = [];
    const handler = createAlloyHubHandler({ chamber: { postMessage: (m) => toChamber.push(m), onMessage: (cb) => { chamberCb = cb; } } });
    const hub = createHub({ post: (m) => out.push(m), handlers: [handler] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    chamberCb({ type: "phase", name: "configured" });
    hub.handle({ v: 1, t: "cmd", ts: 1, id: "d1", sdk: "alloy", name: "hostCommand", args: ["getIdentity", {}] });
    await tick();
    expect(toChamber.filter((m) => m.type === "command")).toHaveLength(1);
    hub.handle({ v: 1, t: "cmd", ts: 2, id: "d2", sdk: "alloy", name: "dispose", args: [] });
    await tick();
    expect(out.find((m) => m.t === "result" && m.id === "d1")).toMatchObject({ ok: false });
    expect(JSON.stringify(out.find((m) => m.t === "result" && m.id === "d1"))).toMatch(/disposed/);
  });

  it("f-3b N6: the hub itself refuses non-plain options on a raw cmd, without the RemoteHost checks", async () => {
    const out = [];
    let chamberCb;
    const toChamber = [];
    const handler = createAlloyHubHandler({ chamber: { postMessage: (m) => toChamber.push(m), onMessage: (cb) => { chamberCb = cb; } } });
    const hub = createHub({ post: (m) => out.push(m), handlers: [handler] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" } });
    chamberCb({ type: "phase", name: "configured" });
    hub.handle({ v: 1, t: "cmd", ts: 1, id: "p1", sdk: "alloy", name: "hostCommand", args: ["getIdentity", { fn() {} }] });
    hub.handle({ v: 1, t: "cmd", ts: 1, id: "p2", sdk: "alloy", name: "hostCommand", args: ["getIdentity", [1]] });
    await tick();
    expect(out.find((m) => m.t === "result" && m.id === "p1")).toMatchObject({ ok: false });
    expect(out.find((m) => m.t === "result" && m.id === "p2")).toMatchObject({ ok: false });
    expect(toChamber.filter((m) => m.type === "command")).toEqual([]);
  });

  it("an in-flight command is rejected when the chamber is lost, including during the config phase", async () => {
    const r = cmdRig();
    r.configured();
    const p = r.remote.hostCommand("getIdentity", {});
    await tick();
    r.chamberMsg({ type: "fatal", phase: "post-load", message: "gone" });
    await expect(p).rejects.toThrow(/lost \(gone\)/);
    const r2 = cmdRig();
    const q = r2.remote.hostCommand("getIdentity", {});
    await tick();
    r2.chamberMsg({ type: "fatal", phase: "config", message: "bad" });
    await expect(q).rejects.toThrow(/lost \(bad\)/);
  });
});


describe("f-4a G14: the chamber boots with the hub's own consent posture", () => {
  const initMsg = (r) => r.toChamber.find((m) => m.type === "init");
  it("pending at hello: the chamber's init carries the pending vector (Alloy's own defaultConsent queue), so it attempts no request", async () => {
    const r = rig();
    r.hello({});
    await r.handler.cmd({ name: "init", args: [{ consent: {} }] });
    expect(initMsg(r).consent).toEqual({});
  });
  it("a granted vector at init reaches the chamber as the hub holds it, never as main states it", async () => {
    const r = rig();
    r.hello({});
    await r.handler.cmd({ name: "init", args: [{ consent: GRANT }] });
    expect(initMsg(r).consent).toEqual({});
  });
  it("no consent wired on main (consentHold:false): the init carries none, as flag-off", async () => {
    const r = rig();
    r.hello(GRANT);
    await r.handler.cmd({ name: "init", args: [{}] });
    expect(initMsg(r).consent).toBeUndefined();
  });
  it("a denied vector at init boots the chamber denied and the seal still holds its request", async () => {
    const DENY = { analytics_storage: "denied", personalization: "denied" };
    const r = rig();
    r.hello(DENY);
    await r.handler.cmd({ name: "init", args: [{ consent: {} }] });
    expect(initMsg(r).consent).toEqual(DENY);
    r.chamberFetch();
    await tick();
    expect(r.toMain.some((m) => m.t === "egress-req")).toBe(false);
  });
});

describe("f-4b R4: the hub starts the chamber itself from hello.early", () => {
  const early = { key: "k1", init: { bundleUrl: "https://s.test/alloy.js", config: { datastreamId: "abc", orgId: "o@AdobeOrg" } } };
  const mk = (e) => {
    const r = rig();
    r.hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: { datastreamId: "abc" }, ...(e === undefined ? {} : { early: e }) });
    return r;
  };
  const ask = (r, name, args = []) => {
    const rh = createRemoteHost({ post: (m) => r.hub.handle(m), timeoutMs: 500 });
    const tm = r.toMain;
    const orig = tm.push.bind(tm);
    tm.push = (m) => { if (m.t === "result") rh.onResult(m); return orig(m); };
    return rh[name](...args);
  };
  it("posts init to the chamber with no martech-core command, consent replaced by the hub's own vector", async () => {
    const r = mk(early);
    await tick();
    const init = r.toChamber.find((m) => m.type === "init");
    expect(init).toBeTruthy();
    expect(JSON.stringify(init)).toContain("https://s.test/alloy.js");
  });
  it("takeEarly reports the start; a later core init is refused (no second chamber init)", async () => {
    const r = mk(early);
    await expect(ask(r, "takeEarly")).resolves.toEqual({ started: true });
    await expect(ask(r, "init", [{ bundleUrl: "x", config: {} }])).rejects.toThrow(/already initialized/);
  });
  it("no hello.early: nothing starts and takeEarly says so", async () => {
    const r = mk();
    await tick();
    expect(r.toChamber).toEqual([]);
    await expect(ask(r, "takeEarly")).resolves.toEqual({ started: false });
  });
  it("a malformed early init is refused with a diagnostic and starts nothing", async () => {
    const r = mk({ key: "k", init: { config: {} } });
    await tick();
    expect(r.toChamber).toEqual([]);
    expect(r.toMain.some((m) => m.t === "diag" && /early-init-rejected/.test(JSON.stringify(m)))).toBe(true);
    await expect(ask(r, "takeEarly")).resolves.toMatchObject({ started: false, error: expect.any(String) });
  });
});

describe("4b G3: the chamber's decisions reach main as data", () => {
  it("a decisions message from the chamber is relayed as a plain-data decisions message, and nothing else is sent for it", () => {
    const r = rig();
    r.hello(GRANT);
    const decisions = [{ id: "p1", scope: "hero", items: [{ data: { content: "<b>x</b>" } }] }];
    r.chamberMsg({ type: "decisions", decisions });
    const out = r.toMain.filter((m) => m.t === "decisions");
    expect(out).toHaveLength(1);
    expect(out[0].decisions).toEqual(decisions);
    expect(r.toMain.filter((m) => m.t === "egress-req")).toHaveLength(0);
  });
  it("a non-array payload is not relayed", () => {
    const r = rig();
    r.hello(GRANT);
    r.chamberMsg({ type: "decisions", decisions: "nope" });
    expect(r.toMain.filter((m) => m.t === "decisions")).toHaveLength(0);
  });
});

describe("f-4b stage 4: the hub-fired first request", () => {
  const DESC = { type: "page_view", params: { xdm: { eventType: "decisioning.propositionFetch" }, renderDecisions: false } };
  const FP = JSON.stringify(DESC);
  const base = { key: "k1", init: { bundleUrl: "https://s.test/alloy.js", config: { datastreamId: "abc", orgId: "o@AdobeOrg" } } };
  const mk = ({ consent = GRANT, early = {} } = {}) => {
    const r = rig();
    r.hub.handle({ v: 1, t: "hello", ts: 1, consent, config: { datastreamId: "abc" }, early: { ...base, awaitContext: true, event: { descriptor: DESC, fp: FP }, ...early } });
    const events = () => r.toChamber.filter((m) => m.type === "event");
    const configure = () => r.chamberMsg({ type: "phase", name: "configured" });
    const ask = (name, args = []) => {
      const rh = createRemoteHost({ post: (m) => r.hub.handle(m), timeoutMs: 500 });
      const orig = r.toMain.push.bind(r.toMain);
      r.toMain.push = (m) => { if (m.t === "result") rh.onResult(m); return orig(m); };
      return rh[name](...args);
    };
    return { ...r, events, configure, ask };
  };
  it("fires the first event when the context and a grant are in, once, and takeEarlyEvent hands back its answer", async () => {
    const r = mk();
    await tick();
    expect(r.toChamber.some((m) => m.type === "init")).toBe(false); // waits for the head's context
    r.hub.handle({ v: 1, t: "stock-context", ts: 2, context: { web: { host: "a" } } });
    await tick();
    expect(r.toChamber.some((m) => m.type === "init")).toBe(true);
    r.configure();
    await tick();
    expect(r.events()).toHaveLength(1);
    expect(r.events()[0].event).toEqual(DESC);
    r.chamberMsg({ type: "result", summary: { ok: 1 }, ready: [] });
    await expect(r.ask("takeEarlyEvent", [FP, claimStockFingerprint({ web: { host: "a" } })])).resolves.toMatchObject({ fired: true, driven: { summary: { ok: 1 } } });
  });
  it("never fires while consent is pending, then fires when it is granted", async () => {
    const r = mk({ consent: { analytics_storage: "pending", personalization: "pending" } });
    r.hub.handle({ v: 1, t: "stock-context", ts: 2, context: {} });
    await tick();
    r.configure();
    await tick();
    expect(r.events()).toHaveLength(0);
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: GRANT, gen: 1 });
    await tick();
    expect(r.events()).toHaveLength(1);
  });
  it("a refusal while the request is out discards its answer: no decisions relayed, takeEarlyEvent says discarded", async () => {
    const r = mk();
    r.hub.handle({ v: 1, t: "stock-context", ts: 2, context: {} });
    await tick();
    r.configure();
    await tick();
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: { analytics_storage: "denied", personalization: "denied" }, gen: 1 });
    r.chamberMsg({ type: "decisions", decisions: [{ id: "p" }] });
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await tick();
    expect(r.toMain.filter((m) => m.t === "decisions")).toHaveLength(0);
    await expect(r.ask("takeEarlyEvent", [FP, ""])).resolves.toMatchObject({ fired: false });
  });
  it("a different fingerprint is declined: nothing fires later, and an in-flight answer is dropped", async () => {
    const r = mk({ consent: { analytics_storage: "pending", personalization: "pending" } });
    r.hub.handle({ v: 1, t: "stock-context", ts: 2, context: {} });
    await tick();
    r.configure();
    await expect(r.ask("takeEarlyEvent", ["other"])).resolves.toMatchObject({ fired: false });
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: GRANT, gen: 1 });
    await tick();
    expect(r.events()).toHaveLength(0);
  });
  it("a different fingerprint while the request is out: not claimed, and its propositions are never relayed", async () => {
    const r = mk();
    r.hub.handle({ v: 1, t: "stock-context", ts: 2, context: {} });
    await tick();
    r.configure();
    await tick();
    expect(r.events()).toHaveLength(1);
    await expect(r.ask("takeEarlyEvent", ["other"])).resolves.toMatchObject({ fired: false });
    r.chamberMsg({ type: "decisions", decisions: [{ id: "p" }] });
    expect(r.toMain.filter((m) => m.t === "decisions")).toHaveLength(0);
  });
  it("takeEarly waits for the deferred init, then reports the start", async () => {
    const r = mk();
    const p = r.ask("takeEarly");
    await tick();
    r.hub.handle({ v: 1, t: "stock-context", ts: 2, context: {} });
    await expect(p).resolves.toEqual({ started: true });
  });
  it("without the context within the wait, the init still starts (the head's chunk failed)", async () => {
    vi.useFakeTimers();
    try {
      const r = mk();
      await vi.advanceTimersByTimeAsync(3100);
      expect(r.toChamber.some((m) => m.type === "init")).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});

describe("f-4b A': the claim is bound to what the request carried", () => {
  const DESC = { type: "page_view", params: { xdm: { eventType: "decisioning.propositionFetch" }, renderDecisions: false } };
  const FP = JSON.stringify(DESC);
  const CTX = { web: { host: "a" }, environment: { viewportWidth: 1000, visibilityState: "visible", language: "en" } };
  const base = { key: "k1", init: { bundleUrl: "https://s.test/alloy.js", config: { datastreamId: "abc", orgId: "o@AdobeOrg" } } };
  const mk = ({ consent = GRANT } = {}) => {
    const r = rig();
    r.hub.handle({ v: 1, t: "hello", ts: 1, consent, config: { datastreamId: "abc" }, early: { ...base, awaitContext: true, event: { descriptor: DESC, fp: FP } } });
    const events = () => r.toChamber.filter((m) => m.type === "event");
    const ask = (name, args = []) => {
      const rh = createRemoteHost({ post: (m) => r.hub.handle(m), timeoutMs: 500 });
      const orig = r.toMain.push.bind(r.toMain);
      r.toMain.push = (m) => { if (m.t === "result") rh.onResult(m); return orig(m); };
      return rh[name](...args);
    };
    const ctx = (context) => r.hub.handle({ v: 1, t: "stock-context", ts: 2, context });
    const go = async (context = CTX) => { ctx(context); await tick(); r.chamberMsg({ type: "phase", name: "configured" }); await tick(); };
    const consent2 = (vector) => r.hub.handle({ v: 1, t: "consent", ts: 3, vector, gen: 1 });
    return { ...r, events, ask, go, ctx, consent2, unclaimed: () => r.toMain.filter((m) => m.t === "diag" && /early-event-unclaimed/.test(JSON.stringify(m))) };
  };
  const CLAIM = claimStockFingerprint(CTX);

  it("B2: a context that arrives after the wait timed out is not what the request carried, so core's claim with it fails", async () => {
    vi.useFakeTimers();
    try {
      const r = mk();
      await vi.advanceTimersByTimeAsync(3100);
      r.chamberMsg({ type: "phase", name: "configured" });
      await vi.advanceTimersByTimeAsync(10);
      expect(r.events()).toHaveLength(1);
      r.ctx(CTX); // 3-4 s: core would now hold this fingerprint
      const out = await r.ask("takeEarlyEvent", [FP, CLAIM]);
      expect(out).toMatchObject({ fired: false });
      expect(r.unclaimed()).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
  it("B3: a claim miss while the early request is in flight: core's own driveEvent waits for it, then resolves and its decisions are relayed", async () => {
    const MISSES = {
      "stock fp": () => [FP, claimStockFingerprint({ web: { host: "b" } })],
      "refusal": () => { return [FP, CLAIM]; },
    };
    for (const [name, args] of Object.entries(MISSES)) {
      const r = mk();
      await r.go();
      expect(r.events()).toHaveLength(1);
      if (name === "refusal") r.consent2({ analytics_storage: "granted", personalization: "denied" });
      const miss = await r.ask("takeEarlyEvent", args());
      expect(miss.fired, name).toBe(false);
      let err = null;
      const p = r.ask("driveEvent", [{ type: "page_view", params: {} }]).catch((e) => { err = e; });
      await tick();
      expect(r.events(), name).toHaveLength(1); // not yet: the host is still busy with the early one
      r.chamberMsg({ type: "decisions", decisions: [{ id: "early" }] });
      r.chamberMsg({ type: "result", summary: {}, ready: [] });
      await tick();
      expect(r.events(), name).toHaveLength(2);
      r.chamberMsg({ type: "decisions", decisions: [{ id: "core" }] });
      r.chamberMsg({ type: "result", summary: {}, ready: [] });
      await p;
      expect(err, name).toBeNull();
      const ids = r.toMain.filter((m) => m.t === "decisions").map((m) => JSON.stringify(m));
      expect(ids.some((x) => x.includes('"core"')), name).toBe(true);
      expect(ids.some((x) => x.includes('"early"')), name).toBe(false);
    }
  });
  it("B3: a consent change between fire and claim is a miss that core's driveEvent survives", async () => {
    const r = mk();
    await r.go();
    r.consent2({ analytics_storage: "granted", personalization: "denied" });
    r.consent2({ analytics_storage: "granted", personalization: "granted" });
    const miss = await r.ask("takeEarlyEvent", [FP, CLAIM]);
    expect(miss.fired).toBe(false);
    const p = r.ask("driveEvent", [{ type: "page_view", params: {} }]);
    await tick();
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await tick();
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await expect(p).resolves.toBeDefined();
  });
  it("R7: a dispose in the same tick as the grant, before the timer, drives nothing", async () => {
    const r = mk({ consent: { analytics_storage: "denied", personalization: "denied" } });
    await r.go();
    r.consent2(GRANT);
    await r.ask("dispose");
    await tick();
    expect(r.events()).toHaveLength(0);
  });
  it("R12: a request counted on reject is not counted again by a later miss; one counted on dispose is not counted by a miss either", async () => {
    const r = mk();
    await r.go();
    r.chamberMsg({ type: "fatal", phase: "run", message: "boom" });
    await tick(); await tick();
    expect(r.unclaimed()).toHaveLength(1);
    await r.ask("takeEarlyEvent", [FP, claimStockFingerprint({ web: { host: "b" } })]);
    expect(r.unclaimed()).toHaveLength(1);
    const d = mk();
    await d.go();
    await d.ask("dispose");
    expect(d.unclaimed()).toHaveLength(1);
  });
  it("R16: a request counted on reject is not counted again when the handler is then disposed", async () => {
    const r = mk();
    await r.go();
    r.chamberMsg({ type: "fatal", phase: "run", message: "boom" });
    await tick(); await tick();
    expect(r.unclaimed()).toHaveLength(1);
    await r.ask("dispose");
    expect(r.unclaimed()).toHaveLength(1);
  });
  it("R8: a consent change on a non-governing purpose does not void the claim", async () => {
    const r = mk();
    await r.go();
    r.consent2({ ...GRANT, ad_storage: "granted" });
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await expect(r.ask("takeEarlyEvent", [FP, CLAIM])).resolves.toMatchObject({ fired: true });
  });
  it("R9: a rejected early request is counted in the unclaimed diagnostic", async () => {
    const r = mk();
    await r.go();
    r.chamberMsg({ type: "fatal", phase: "run", message: "boom" });
    await tick(); await tick();
    expect(r.unclaimed().length).toBeGreaterThanOrEqual(1);
  });
  it("B2: with an equal fingerprint the claim succeeds (so the mismatch above is the context, not the harness)", async () => {
    const r = mk();
    await r.go();
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await expect(r.ask("takeEarlyEvent", [FP, CLAIM])).resolves.toMatchObject({ fired: true });
    expect(r.unclaimed()).toHaveLength(0);
  });
  it("R2: the viewport and visibility do not break the claim, a different URL does (a measured policy)", async () => {
    const moved = { ...CTX, environment: { ...CTX.environment, viewportWidth: 390, visibilityState: "hidden" } };
    expect(claimStockFingerprint(moved)).toBe(CLAIM);
    const r1 = mk();
    await r1.go();
    r1.chamberMsg({ type: "result", summary: {}, ready: [] });
    await expect(r1.ask("takeEarlyEvent", [FP, claimStockFingerprint(moved)])).resolves.toMatchObject({ fired: true });
    const r2 = mk();
    await r2.go();
    await expect(r2.ask("takeEarlyEvent", [FP, claimStockFingerprint({ ...CTX, web: { host: "a", url: "https://a.test/#x" } })])).resolves.toMatchObject({ fired: false });
    expect(r2.unclaimed()).toHaveLength(1);
  });
  it("R1: a personalization denial while the request is out voids it", async () => {
    const r = mk();
    await r.go();
    r.consent2({ analytics_storage: "granted", personalization: "denied" });
    r.chamberMsg({ type: "decisions", decisions: [{ id: "p" }] });
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await tick();
    expect(r.toMain.filter((m) => m.t === "decisions")).toHaveLength(0);
    await expect(r.ask("takeEarlyEvent", [FP, CLAIM])).resolves.toMatchObject({ fired: false });
  });
  it("R1: a denial after the answer settled but before core claimed it still voids it", async () => {
    const r = mk();
    await r.go();
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await tick();
    r.consent2({ analytics_storage: "denied", personalization: "denied" });
    await expect(r.ask("takeEarlyEvent", [FP, CLAIM])).resolves.toMatchObject({ fired: false });
  });
  it("R1: personalization pending at fire time and granted before the claim is not claimed (the request went out without it)", async () => {
    const r = mk({ consent: { analytics_storage: "granted", personalization: "pending" } });
    await r.go();
    expect(r.events()).toHaveLength(1);
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    r.consent2({ analytics_storage: "granted", personalization: "granted" });
    await expect(r.ask("takeEarlyEvent", [FP, CLAIM])).resolves.toMatchObject({ fired: false });
    expect(r.unclaimed()).toHaveLength(1);
  });
  it("R4: a denial after core claimed it but before it settled still discards the answer", async () => {
    const r = mk();
    await r.go();
    const p = r.ask("takeEarlyEvent", [FP, CLAIM]);
    await tick();
    r.consent2({ analytics_storage: "denied", personalization: "granted" });
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await expect(p).resolves.toEqual({ fired: true, discarded: true });
  });
  it("R4: an analytics-only denial voids it too", async () => {
    const r = mk();
    await r.go();
    r.consent2({ analytics_storage: "denied", personalization: "granted" });
    r.chamberMsg({ type: "result", summary: {}, ready: [] });
    await expect(r.ask("takeEarlyEvent", [FP, CLAIM])).resolves.toMatchObject({ fired: false });
  });
  it("R4: nothing fires after dispose, whether the context or the grant is what arrives", async () => {
    const a = mk({ consent: { analytics_storage: "pending", personalization: "pending" } });
    a.ctx(CTX);
    await tick();
    a.chamberMsg({ type: "phase", name: "configured" });
    await a.ask("dispose");
    a.consent2(GRANT);
    await tick();
    expect(a.events()).toHaveLength(0);
    const b = mk();
    await b.ask("dispose");
    b.ctx(CTX);
    await tick();
    expect(b.toChamber.some((m) => m.type === "init")).toBe(false);
  });
  it("R4: the context wait is bounded, and the unclaimed count is diagnosed on dispose", async () => {
    vi.useFakeTimers();
    try {
      const r = mk();
      await vi.advanceTimersByTimeAsync(2900);
      expect(r.toChamber.some((m) => m.type === "init")).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      expect(r.toChamber.some((m) => m.type === "init")).toBe(true);
      r.chamberMsg({ type: "phase", name: "configured" });
      await vi.advanceTimersByTimeAsync(10);
      await r.ask("dispose");
      expect(r.unclaimed()).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
});
