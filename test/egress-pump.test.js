// Spec 072-08 S5 (ADR-0075): the main-thread egress pump -- the only egress. It RE-RUNS the consent verdict and the
// endpoint ceiling on every send (including unload sends from the cache) and drops a stale opt-out generation.
import { describe, expect, it, vi } from "vitest";
import { createEgressPump } from "../core/egress-pump.js";

const URL_OK = "https://ot.aem.live/.rum/100";
const req = (over = {}) => ({ v: 1, t: "egress-req", ts: 1, id: "e1", url: URL_OK, method: "POST", headers: {}, body: "{\"a\":1}", keepalive: true, purposes: [], gen: 0, ...over });

function make(opts = {}) {
  const fetchImpl = vi.fn(() => Promise.resolve({ ok: true }));
  const diags = [];
  const pump = createEgressPump({ ceiling: [URL_OK], fetchImpl, diagnose: (d) => diags.push(d), ...opts });
  return { pump, fetchImpl, diags };
}

describe("egress-req", () => {
  it("sends one keepalive POST with the exact url/body (same init shape as the steady-state seam)", () => {
    const { pump, fetchImpl } = make();
    expect(pump.onEgressReq(req())).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(URL_OK, { method: "POST", body: "{\"a\":1}", keepalive: true });
  });

  it("a GET carries no body", () => {
    const { pump, fetchImpl } = make({ ceiling: ["https://px.example/c"] });
    pump.onEgressReq(req({ url: "https://px.example/c?x=1", method: "GET", body: undefined }));
    expect(fetchImpl).toHaveBeenCalledWith("https://px.example/c?x=1", { method: "GET", keepalive: true });
  });

  it("drops an off-ceiling url even though the hub approved it", () => {
    const { pump, fetchImpl, diags } = make();
    expect(pump.onEgressReq(req({ url: "https://evil.example/collect" }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(diags[0]).toMatchObject({ kind: "endpoint-ceiling", disposition: "dropped" });
    expect(pump.stats().dropped).toBe(1);
  });

  it("fails closed when no ceiling is declared", () => {
    const { pump, fetchImpl } = make({ ceiling: [] });
    expect(pump.onEgressReq(req())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("drops a stale opt-out generation, accepts the current one", () => {
    const { pump, fetchImpl, diags } = make();
    pump.setConsent({ measurement: "denied" }, 3);
    expect(pump.onEgressReq(req({ gen: 2, purposes: ["measurement"] }))).toBe("dropped");
    expect(diags[0]).toMatchObject({ kind: "stale-gen" });
    pump.setConsent({}, 3);
    expect(pump.onEgressReq(req({ gen: 3 }))).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a gated (not default-granted) purpose is dropped on a stale gen even if it is granted again", () => {
    const { pump } = make();
    pump.setConsent({ analytics_storage: "granted" }, 5);
    expect(pump.onEgressReq(req({ gen: 4, purposes: ["analytics_storage"] }))).toBe("dropped");
    expect(pump.onEgressReq(req({ gen: 5, purposes: ["analytics_storage"] }))).toBe("sent");
  });

  it("a request without a numeric gen is dropped, not exempt from the stale check", () => {
    const { pump, fetchImpl, diags } = make();
    expect(pump.onEgressReq(req({ gen: undefined }))).toBe("dropped");
    expect(diags[0]).toMatchObject({ kind: "bad-gen" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("an opt-out bump drops a stale request only if a purpose it governs is no longer granted (RUM survives while measurement is granted)", () => {
    const { pump } = make();
    pump.setConsent({ analytics_storage: "denied" }, 4);
    expect(pump.onEgressReq(req({ gen: 3, purposes: ["measurement"] }))).toBe("sent");
    expect(pump.onEgressReq(req({ gen: 3, purposes: ["analytics_storage"] }))).toBe("dropped");
  });

  it("re-runs the consent verdict on the pump's own current vector (strict drop after revoke; pending never sends)", () => {
    const { pump, fetchImpl } = make({ strict: true });
    pump.setConsent({ analytics_storage: "granted" }, 0);
    expect(pump.onEgressReq(req({ purposes: ["analytics_storage"] }))).toBe("sent");
    pump.setConsent({ analytics_storage: "denied" }, 0);
    expect(pump.onEgressReq(req({ purposes: ["analytics_storage"] }))).toBe("dropped");
    pump.setConsent({}, 0);
    expect(pump.onEgressReq(req({ purposes: ["analytics_storage"] }))).toBe("dropped"); // hold verdict: the pump has no buffer
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a purpose-less (ungated, RUM) request is not consent-gated", () => {
    const { pump } = make({ strict: true });
    expect(pump.onEgressReq(req({ purposes: [] }))).toBe("sent");
  });

  it("a synchronously throwing fetch is a drop, not an exception", () => {
    const { pump } = make({ fetchImpl: () => { throw new Error("boom"); } });
    expect(pump.onEgressReq(req())).toBe("dropped");
  });
});

describe("unload cache", () => {
  const cache = (requests, handler = "rum") => ({ v: 1, t: "unload-cache", ts: 1, handler, requests, gen: 0, purposes: ["measurement"] });

  it("sends the cached bodies synchronously on flushUnload, once, byte-for-byte", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache(cache([{ url: URL_OK, body: "A" }, { url: URL_OK, body: "B" }]));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(pump.flushUnload()).toEqual({ sent: 2, dropped: 0 });
    expect(fetchImpl.mock.calls.map((c) => c[1].body)).toEqual(["A", "B"]);
    expect(fetchImpl).toHaveBeenCalledWith(URL_OK, { method: "POST", body: "A", keepalive: true });
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 0 });
  });

  it("a later cache message replaces the earlier one for the same handler", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache(cache([{ url: URL_OK, body: "old" }]));
    pump.onUnloadCache(cache([{ url: URL_OK, body: "new" }]));
    pump.flushUnload();
    expect(fetchImpl.mock.calls.map((c) => c[1].body)).toEqual(["new"]);
  });

  it("fails closed for a handler whose purposes are unknown", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache({ v: 1, t: "unload-cache", ts: 1, handler: "x", requests: [{ url: URL_OK, body: "A" }], gen: 0 });
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 1 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("re-checks the ceiling and the consent verdict at send time for cached requests too", () => {
    const { pump, fetchImpl } = make({ strict: true, purposesFor: { rum: ["analytics_storage"] } });
    pump.setConsent({ analytics_storage: "granted" }, 0);
    pump.onUnloadCache(cache([{ url: URL_OK, body: "A" }, { url: "https://evil.example/x", body: "B" }]));
    pump.setConsent({ analytics_storage: "denied" }, 1); // revoked after caching
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 2 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a cached off-ceiling url is dropped while an on-ceiling sibling still goes", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache(cache([{ url: "https://evil.example/x", body: "B" }, { url: URL_OK, body: "A" }]));
    expect(pump.flushUnload()).toEqual({ sent: 1, dropped: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
