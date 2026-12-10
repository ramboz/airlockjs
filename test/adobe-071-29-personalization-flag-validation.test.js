// 071-29 (R-F of 071-26, connector subset): a non-boolean `personalization.sendDisplayEvent`, `defaultPersonalizationEnabled` or
// `includeRenderedPropositions` is forwarded to Alloy as given, so its own validation rejects the call as stock does
// (DataCollector/validateUserEventOptions.js:44-46 `boolean()`, run on every sendEvent by DataCollector/index.js:22-24). The claim stops at
// the options the connector hands to Alloy's sendEvent; the fake Alloy applies stock's boolean rule to all three keys. Real-SDK rejection stays held.
// Every R is RED at 81558602 (the value is dropped and the call resolves); every G is green before and after.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { bootAlloy } from "../adapters/eds/index.js";

const FLAGS = ["sendDisplayEvent", "defaultPersonalizationEnabled", "includeRenderedPropositions"];
const stockBoolean = (v) => v === undefined || typeof v === "boolean";

function validatingAlloy() {
  const calls = [];
  const fn = vi.fn((command, options) => {
    calls.push({ command, options });
    if (command === "sendEvent") {
      const pzn = options && options.personalization;
      for (const k of FLAGS) if (pzn && !stockBoolean(pzn[k])) return Promise.reject(new Error(`Invalid sendEvent command options: ${k} must be true or false`));
      fn.sent += 1;
    }
    return Promise.resolve();
  });
  fn.calls = calls;
  fn.sent = 0;
  return fn;
}

const baseConfig = () => ({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg" });
const event = (xdmType, params = {}) => ({
  seq: 1,
  type: "page_view",
  ts: 10,
  params: { page_location: "https://airlock.example/", page_title: "airlock", xdm: { eventType: xdmType, web: { webPageDetails: { name: "p" } } }, ...params },
  payload: {},
  snapshot: {},
});
const pageView = (params) => event("web.webpagedetails.pageViews", params);
const display = (params) => event("decisioning.propositionDisplay", params);
const sendEventOptions = (alloy) => alloy.calls.filter((c) => c.command === "sendEvent").map((c) => c.options);

const run = async (config, ...events) => {
  const alloy = validatingAlloy();
  const connector = createAlloyConnector({ ...baseConfig(), alloy, ...config });
  await connector.init({});
  const outcomes = [];
  for (const e of events) {
    try { outcomes.push({ ok: true, value: await connector.handle(e) }); } catch (err) { outcomes.push({ ok: false, error: err }); }
  }
  return { alloy, outcomes, options: sendEventOptions(alloy) };
};

describe("071-29 RED: a non-boolean personalization flag reaches Alloy so it is rejected", () => {
  it("R29-1: sendDisplayEvent 'yes' on a plain page_view rejects and nothing is sent", async () => {
    const { alloy, outcomes } = await run({}, pageView({ personalization: { sendDisplayEvent: "yes" } }));
    expect(outcomes[0].ok).toBe(false);
    expect(outcomes[0].error.message).toMatch(/sendDisplayEvent must be true or false/);
    expect(alloy.sent).toBe(0);
  });

  it("R29-2: a non-boolean defaultPersonalizationEnabled (1, 'true', []) rejects and nothing is sent", async () => {
    for (const bad of [1, "true", []]) {
      const { alloy, outcomes } = await run({}, pageView({ personalization: { defaultPersonalizationEnabled: bad } }));
      expect(outcomes[0].ok).toBe(false);
      expect(outcomes[0].error.message).toMatch(/defaultPersonalizationEnabled must be true or false/);
      expect(alloy.sent).toBe(0);
    }
  });

  it("R29-3: a non-boolean includeRenderedPropositions rejects and nothing is sent", async () => {
    const { alloy, outcomes } = await run({}, pageView({ personalization: { includeRenderedPropositions: "x" } }));
    expect(outcomes[0].ok).toBe(false);
    expect(outcomes[0].error.message).toMatch(/includeRenderedPropositions must be true or false/);
    expect(alloy.sent).toBe(0);
  });

  it("R29-4: an invalid flag beside valid decisionScopes and boot scopes still rejects (no partial send)", async () => {
    const { alloy, outcomes } = await run({ decisionScopes: ["boot-scope"] }, pageView({ decisionScopes: ["page-scope"], personalization: { sendDisplayEvent: 0, decisionScopes: ["other"] } }));
    expect(outcomes[0].ok).toBe(false);
    expect(alloy.sent).toBe(0);
  });

  it("R29-5: an invalid flag on a warm-cache call and on a cold call both reject (the cold override must not mask it)", async () => {
    for (const mark of [{ viewCacheWarm: true }, { viewCacheCold: true }]) {
      const { alloy, outcomes } = await run({}, pageView({ ...mark, personalization: { defaultPersonalizationEnabled: "no" } }));
      expect(outcomes[0].ok).toBe(false);
      expect(alloy.sent).toBe(0);
    }
  });

  it("R29-6: a propositionDisplay that carries decisionScopes and sendDisplayEvent 'yes' rejects and sends nothing", async () => {
    const { alloy, outcomes } = await run({}, display({ decisionScopes: ["page-scope"], personalization: { sendDisplayEvent: "yes" } }));
    expect(outcomes[0].ok).toBe(false);
    expect(outcomes[0].error.message).toMatch(/sendDisplayEvent must be true or false/);
    expect(alloy.sent).toBe(0);
  });
});

describe("071-29 guards (green before and after)", () => {
  it("G29-a: boolean sendDisplayEvent and defaultPersonalizationEnabled are forwarded exactly as before", async () => {
    const { outcomes, options } = await run({}, pageView({ personalization: { sendDisplayEvent: false, defaultPersonalizationEnabled: true } }), pageView({ personalization: { sendDisplayEvent: true, defaultPersonalizationEnabled: false } }));
    expect(outcomes.every((o) => o.ok)).toBe(true);
    expect(options[0].personalization).toEqual({ sendDisplayEvent: false, defaultPersonalizationEnabled: true });
    expect(options[1].personalization).toEqual({ sendDisplayEvent: true, defaultPersonalizationEnabled: false });
  });

  it("G29-b: a boolean includeRenderedPropositions is still not forwarded and the call succeeds (R-A unchanged)", async () => {
    for (const v of [true, false]) {
      const { outcomes, options } = await run({}, pageView({ personalization: { includeRenderedPropositions: v } }));
      expect(outcomes[0].ok).toBe(true);
      expect(options[0].personalization).toBeUndefined();
    }
  });

  it("G29-c: null or absent flags are not forwarded and the call succeeds", async () => {
    const { outcomes, options } = await run({}, pageView({ personalization: { sendDisplayEvent: null, defaultPersonalizationEnabled: null, includeRenderedPropositions: null } }), pageView());
    expect(outcomes.every((o) => o.ok)).toBe(true);
    expect(options[0].personalization).toBeUndefined();
    expect(options[1].personalization).toBeUndefined();
  });

  it("G29-d: a pure notification keeps its notification options, and decisionContext and surfaces forward as before", async () => {
    const pure = await run({}, display({ personalization: { sendDisplayEvent: true, decisionContext: { k: "v" } } }));
    expect(pure.outcomes[0].ok).toBe(true);
    expect(pure.options[0].personalization).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false, decisionContext: { k: "v" } });
    const fetched = await run({}, pageView({ personalization: { surfaces: ["web://a"], decisionContext: { k: "v" } } }));
    expect(fetched.options[0].personalization).toEqual({ surfaces: ["web://a"], decisionContext: { k: "v" } });
  });

  it("G29-f: a propositionDisplay carrying decisionScopes with sendDisplayEvent absent, true or false still sends sendDisplayEvent false", async () => {
    for (const pzn of [{}, { sendDisplayEvent: true }, { sendDisplayEvent: false }]) {
      const { outcomes, options } = await run({}, display({ decisionScopes: ["page-scope"], personalization: pzn }));
      expect(outcomes[0].ok).toBe(true);
      expect(options[0].personalization.sendDisplayEvent).toBe(false);
    }
  });
});

const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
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

describe("071-29 reachability guard through bootAlloy", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("G29-e: a string sendDisplayEvent reaches the chamber event message intact", async () => {
    const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
    await handle.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews" }, personalization: { sendDisplayEvent: "yes" } });
    const sent = Worker.last.messages.filter((m) => m.type === "event");
    expect(sent.length).toBeGreaterThan(0);
    expect(sent[sent.length - 1].event.params.personalization.sendDisplayEvent).toBe("yes");
  });
});
