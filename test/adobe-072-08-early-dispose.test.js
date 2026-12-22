// 072-08 f-4c R7': a dispose before the early request goes out means the host never drives it. The spy sits on the real host's driveEvent,
// because the chamber port goes quiet after dispose and would hide a call.
import { describe, expect, it, vi } from "vitest";

const driveEvent = vi.fn();
vi.mock("../core/wrapped-sdk-host.js", async (orig) => {
  const real = await orig();
  return {
    ...real,
    createWrappedSdkHost: (o) => {
      const h = real.createWrappedSdkHost(o);
      const d = h.driveEvent;
      h.driveEvent = (...a) => { driveEvent(...a); return d.apply(h, a); };
      return h;
    },
  };
});

const { createHub } = await import("../core/hub.js");
const { createAlloyHubHandler } = await import("../connectors/alloy/hub-handler.js");

const EDGE = "https://edge.adobedc.net/ee/v2/interact?configId=abc";
const GRANT = { analytics_storage: "granted", personalization: "granted" };
const DESC = { type: "page_view", params: { xdm: { eventType: "decisioning.propositionFetch" }, renderDecisions: false } };
const tick = () => new Promise((r) => setTimeout(r, 10));

function mk(consent) {
  const toMain = [];
  let chamberCb = null;
  const chamber = { postMessage: () => undefined, onMessage: (cb) => { chamberCb = cb; } };
  const handler = createAlloyHubHandler({ chamber, hostConfig: { endpointCeiling: [EDGE], timeoutMs: 2000 } });
  const hub = createHub({ post: (m) => { toMain.push(m); }, handlers: [handler] });
  hub.handle({
    v: 1, t: "hello", ts: 1, consent, config: { datastreamId: "abc" },
    early: { key: "k1", init: { bundleUrl: "https://s.test/alloy.js", config: { datastreamId: "abc", orgId: "o@AdobeOrg" } }, awaitContext: true, event: { descriptor: DESC, fp: JSON.stringify(DESC) } },
  });
  hub.handle({ v: 1, t: "stock-context", ts: 2, context: {} });
  const dispose = () => hub.handle({ v: 1, t: "cmd", ts: 9, id: "d", sdk: "alloy", name: "dispose", args: [] });
  return { hub, toMain, dispose, configured: () => chamberCb({ type: "phase", name: "configured" }) };
}

describe("f-4c R7': a dispose stops the early request", () => {
  it("a grant, then a dispose in the same tick: the host is never asked to drive the event", async () => {
    driveEvent.mockClear();
    const r = mk({ analytics_storage: "denied", personalization: "denied" });
    await tick();
    r.configured();
    await tick();
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: GRANT, gen: 1 });
    r.dispose();
    await tick();
    expect(driveEvent).not.toHaveBeenCalled();
    expect(r.toMain.some((m) => m.t === "diag" && /early-event-unclaimed/.test(JSON.stringify(m)))).toBe(false);
  });

  it("sanity: without a dispose the same sequence does drive it once", async () => {
    driveEvent.mockClear();
    const r = mk({ analytics_storage: "denied", personalization: "denied" });
    await tick();
    r.configured();
    await tick();
    r.hub.handle({ v: 1, t: "consent", ts: 3, vector: GRANT, gen: 1 });
    await tick();
    expect(driveEvent).toHaveBeenCalledTimes(1);
  });
});
