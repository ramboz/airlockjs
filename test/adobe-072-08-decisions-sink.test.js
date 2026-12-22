// 072-08 S6f f-4b 4b-1 (review v2 R1/I2): the hub's propositions reach the page's onDecisions through core's one sink,
// and never after dispose; the interact result resolves only after the decisions it answered have been delivered.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const DEC = [{ scope: "hero", content: { items: [{ id: "x" }] } }];

class Worker {
  constructor() { this.handlers = []; }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() {}
  postMessage() {}
}

describe("hub decisions into core", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no fetch"); }));
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const setup = async ({ driveEvent } = {}) => {
    let sink = null;
    const remote = { init: vi.fn(async () => {}), driveEvent: vi.fn(driveEvent || (async () => ({ summary: { ok: 1 }, ready: [] }))), reconsider: vi.fn(), expectEdgeConsent: vi.fn(), expectOptOutConsent: vi.fn(), configSettled: vi.fn(async () => ({})), getState: async () => ({ phases: [], mainDispatch: { requests: [] } }), dispose: vi.fn(async () => {}) };
    const session = { remote, chamber: new Worker(), consent: vi.fn(), onDecisions: vi.fn((fn) => { sink = fn; }), release: vi.fn() };
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true, __airlockHub: session });
    const seen = [];
    const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false, onDecisions: (d) => seen.push(d) });
    return { handle, seen, session, emit: (d) => sink && sink(d) };
  };

  it("delivers hub decisions to the page's onDecisions", async () => {
    const r = await setup();
    await r.emit(DEC);
    await new Promise((x) => setTimeout(x, 5));
    expect(r.seen.length).toBe(1);
  });

  it("R1: nothing is delivered after dispose(), and the sink is cleared", async () => {
    const r = await setup();
    const stale = r.session.onDecisions.mock.calls[0][0];
    await r.handle.dispose();
    stale(DEC);
    await new Promise((x) => setTimeout(x, 5));
    expect(r.seen).toEqual([]);
    expect(r.session.onDecisions).toHaveBeenLastCalledWith(null);
  });

  it("I2: decisions that arrive while an event is in flight are delivered before its result resolves", async () => {
    let r;
    r = await setup({ driveEvent: async () => { r.emit(DEC); return { summary: { ok: 1 }, ready: [] }; } });
    await r.handle.sendEvent({ event: "page_view", xdm: { eventType: "decisioning.propositionFetch" }, renderDecisions: false });
    expect(r.seen.length).toBe(1);
  });
});
