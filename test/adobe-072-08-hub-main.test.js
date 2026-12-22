// 072-08 S6c-2: main's side of the hub link: every hub -> main message lands on the pump or a named sink, never anywhere else.
import { describe, it, expect, vi } from "vitest";
import { createHubMainRouter } from "../core/hub-main.js";

function rig() {
  const pump = { onEgressReq: vi.fn(() => "sent"), onEgressCancel: vi.fn(), onUnloadCache: vi.fn() };
  const remoteHost = { onResult: vi.fn() };
  const sinks = { onCookieWrite: vi.fn(), onStorageWrite: vi.fn(), onDiag: vi.fn() };
  return { pump, remoteHost, sinks, router: createHubMainRouter({ pump, remoteHost, ...sinks }) };
}
const env = (t, rest = {}) => ({ v: 1, t, ts: 1, ...rest });

describe("createHubMainRouter", () => {
  it("routes egress-req, egress-cancel and unload-cache to the pump", () => {
    const { pump, router } = rig();
    router.handle(env("egress-req", { id: "alloy-1" }));
    router.handle(env("egress-cancel", { id: "alloy-1" }));
    router.handle(env("unload-cache", { handler: "rum" }));
    expect(pump.onEgressReq).toHaveBeenCalledTimes(1);
    expect(pump.onEgressCancel).toHaveBeenCalledWith(expect.objectContaining({ id: "alloy-1" }));
    expect(pump.onUnloadCache).toHaveBeenCalledTimes(1);
  });

  it("routes host command results to the RemoteHost and write-backs / diagnostics to their sinks", () => {
    const { remoteHost, sinks, router } = rig();
    router.handle(env("result", { id: "alloy-cmd-1", ok: true }));
    router.handle(env("cookie-write", { value: "a=1", withAttrs: false }));
    router.handle(env("storage-write", { area: "localStorage", key: "k", value: null }));
    router.handle(env("diag", { code: "x" }));
    expect(remoteHost.onResult).toHaveBeenCalledTimes(1);
    expect(sinks.onCookieWrite).toHaveBeenCalledWith(expect.objectContaining({ value: "a=1" }));
    expect(sinks.onStorageWrite).toHaveBeenCalledWith(expect.objectContaining({ key: "k" }));
    expect(sinks.onDiag).toHaveBeenCalledTimes(1);
  });

  it("drops malformed and unknown messages instead of acting on them (and a throwing sink cannot break the router)", () => {
    const { pump, sinks, router } = rig();
    router.handle(null);
    router.handle({ t: "egress-req" });
    router.handle(env("fetch-now", { url: "https://evil.example" }));
    expect(pump.onEgressReq).not.toHaveBeenCalled();
    sinks.onCookieWrite.mockImplementation(() => { throw new Error("boom"); });
    expect(() => router.handle(env("cookie-write", { value: "a=1" }))).not.toThrow();
    expect(sinks.onDiag).toHaveBeenCalledWith(expect.objectContaining({ code: "main-sink-error" }));
  });

  it("routes render and flush-ack to their sinks, stats to the stats sink, and counts every silent drop", () => {
    const pump = { onEgressReq: vi.fn(), onEgressCancel: vi.fn(), onUnloadCache: vi.fn() };
    const k = { onRender: vi.fn(), onFlushAck: vi.fn(), onStats: vi.fn() };
    const router = createHubMainRouter({ pump, remoteHost: { onResult: vi.fn() }, ...k });
    router.handle(env("render", { id: "r" }));
    router.handle(env("flush-ack", { id: "f" }));
    router.handle(env("stats", { snapshot: {} }));
    router.handle(env("nope"));
    router.handle(null);
    router.handle({ v: 9, t: "diag" });
    expect([k.onRender, k.onFlushAck, k.onStats].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
    expect(router.drops()).toEqual({ unknown: 1, malformed: 2 });
  });
});

describe("3c-2c-b: the hub's consent outcome", () => {
  it("routes consent-outcome to its sink only, never to the pump", () => {
    const pump = { onEgressReq: vi.fn(), onEgressCancel: vi.fn(), onUnloadCache: vi.fn() };
    const onConsentOutcome = vi.fn();
    const router = createHubMainRouter({ pump, remoteHost: { onResult: vi.fn() }, onConsentOutcome });
    router.handle(env("consent-outcome", { id: 4, ok: false, message: "no" }));
    expect(onConsentOutcome).toHaveBeenCalledWith(expect.objectContaining({ id: 4, ok: false, message: "no" }));
    expect(pump.onEgressReq).not.toHaveBeenCalled();
  });
});

describe("4b: decisions are hub -> main data", () => {
  it("routes decisions to the decisions sink only", () => {
    const pump = { onEgressReq: vi.fn(), onEgressCancel: vi.fn(), onUnloadCache: vi.fn() };
    const onDecisions = vi.fn();
    const router = createHubMainRouter({ pump, remoteHost: { onResult: vi.fn() }, onDecisions });
    router.handle(env("decisions", { decisions: [{ id: "p" }] }));
    expect(onDecisions).toHaveBeenCalledWith(expect.objectContaining({ decisions: [{ id: "p" }] }));
    expect(pump.onEgressReq).not.toHaveBeenCalled();
  });
});
