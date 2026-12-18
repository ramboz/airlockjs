// 071-129 (OD-C57-1 pin): a page `advertising` option on alloy("sendEvent", ...) reaches the connector's Alloy `sendEvent` call unchanged.
// It is not in the bridge's CONSUMED_OPTIONS and not in the connector's UNKNOWN_OPTION_BLOCKED, so it rides `params.unknownOptions` and
// the connector copies it into the options. Stock's own validator accepts or rejects the value; this repo adds no validation.
// Claim boundary: the options the host hands the chamber (stubbed Worker, never a real one) and the options the connector hands to a
// capturing Alloy fake. No real-SDK claim: that pinned Alloy 2.31.1 accepts `advertising` is a source reading, not a run.
// Node only, no fixtures, no traffic: fetch throws and the test asserts it is never called.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { bootAlloy } from "../adapters/eds/index.js";
import { hookedBridge } from "./helpers/hooked-bridge.js";

const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { general: "in" };
const quiet = { onDiagnostic: () => {} };

class Worker {
  constructor() { this.handlers = []; this.messages = []; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0);
  }
}

const VALID = [{ handleAdvertisingData: "auto" }, { handleAdvertisingData: "wait" }, { handleAdvertisingData: "disabled" }];
const INVALID = [{ handleAdvertisingData: "bogus" }, "x"];

describe("071-129 host segment: the page's advertising option rides the worker event message's unknownOptions", () => {
  let fetchStub;
  beforeEach(() => {
    fetchStub = vi.fn(() => { throw new Error("fetch must not be called"); });
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", fetchStub);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const boot = () => bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
  const eventMessages = () => Worker.last.messages.filter((m) => m.type === "event");

  it("R129-1/2: auto, wait and disabled deep-equal the page value and are a structured clone, not the page's object", async () => {
    const handle = await boot();
    const alloy = hookedBridge(handle, quiet);
    for (const advertising of VALID) await alloy("sendEvent", { xdm: {}, advertising });
    const sent = eventMessages();
    expect(sent).toHaveLength(VALID.length);
    VALID.forEach((advertising, i) => {
      const got = sent[i].event.params.unknownOptions.advertising;
      expect(got).toEqual(advertising);
      expect(got).not.toBe(advertising);
    });
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("R129-3: an invalid shape is forwarded as given; the bridge adds no validation", async () => {
    const handle = await boot();
    const alloy = hookedBridge(handle, quiet);
    for (const advertising of INVALID) await alloy("sendEvent", { xdm: {}, advertising });
    const sent = eventMessages();
    expect(sent).toHaveLength(INVALID.length);
    INVALID.forEach((advertising, i) => expect(sent[i].event.params.unknownOptions.advertising).toEqual(advertising));
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("R129-4a: a generic push with a top-level advertising keeps it as a plain param and never makes it a sendEvent option", async () => {
    const handle = await boot();
    const advertising = { handleAdvertisingData: "auto" };
    handle.push({ event: "page_view", page_location: "https://airlock.example/", advertising });
    await new Promise((r) => setTimeout(r, 20));
    const sent = eventMessages();
    expect(sent.length).toBeGreaterThan(0);
    const bad = sent.filter((m) => m.event.params.unknownOptions !== undefined);
    expect(bad).toEqual([]);
    expect(sent.some((m) => JSON.stringify(m.event.params.advertising) === JSON.stringify(advertising))).toBe(true);
    expect(fetchStub).not.toHaveBeenCalled();
  });
});

describe("071-129 chamber segment: the connector hands advertising to Alloy's sendEvent", () => {
  const capturing = () => {
    const calls = [];
    const fn = vi.fn((command, options) => { calls.push({ command, options }); return Promise.resolve(); });
    fn.calls = calls;
    return fn;
  };
  const sendEventOptions = async (params) => {
    const alloy = capturing();
    const connector = createAlloyConnector({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg", alloy });
    await connector.init({});
    await connector.handle({ seq: 1, type: "page_view", ts: 10, params: { page_location: "https://airlock.example/", page_title: "airlock", ...params }, payload: {}, snapshot: {} });
    const sends = alloy.calls.filter((c) => c.command === "sendEvent");
    expect(sends).toHaveLength(1);
    return sends[0].options;
  };

  it("R129-1/2: auto, wait and disabled reach options.advertising deep-equal", async () => {
    for (const advertising of VALID) expect((await sendEventOptions({ unknownOptions: { advertising } })).advertising).toEqual(advertising);
  });

  it("R129-3: an invalid shape reaches Alloy as given, for stock's validator to reject", async () => {
    for (const advertising of INVALID) expect((await sendEventOptions({ unknownOptions: { advertising } })).advertising).toEqual(advertising);
  });

  it("R129-4b: a top-level params.advertising without unknownOptions is not turned into a sendEvent option", async () => {
    const options = await sendEventOptions({ advertising: { handleAdvertisingData: "auto" } });
    expect(options).not.toHaveProperty("advertising");
  });
});
