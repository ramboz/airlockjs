// 071-30 (R-F remainder of 071-29): a non-boolean `personalization.sendDisplayEvent`, `defaultPersonalizationEnabled` or
// `includeRenderedPropositions` on a pure notification sendEvent is forwarded to Alloy as given, so its own validation rejects the call
// as stock does (validateUserEventOptions.js:44-46 `boolean()`, run on every sendEvent by DataCollector/index.js:22-24). The claim stops at
// the options the connector hands to Alloy's sendEvent; the fake Alloy applies stock's boolean rule to all three keys. Real-SDK rejection stays held.
// Every R is RED at the base (the notification branch drops the value and the call resolves); every G is green before and after.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAlloyConnector, carriesPersonalizationQuery } from "../connectors/alloy/connector.js";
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

const TYPES = ["Display", "Interact", "Dismiss", "Trigger", "SuppressDisplay"];
const NOTIFICATION_OPTIONS = { defaultPersonalizationEnabled: false, sendDisplayEvent: false };
const notif = (kind, params) => event(`decisioning.proposition${kind}`, params);

describe("071-30 RED: a non-boolean flag on a pure notification reaches Alloy so it is rejected", () => {
  it("R30-1: sendDisplayEvent 'yes' on a propositionDisplay rejects and nothing is sent", async () => {
    const { alloy, outcomes } = await run({}, display({ personalization: { sendDisplayEvent: "yes" } }));
    expect(outcomes[0].ok).toBe(false);
    expect(outcomes[0].error.message).toMatch(/sendDisplayEvent must be true or false/);
    expect(alloy.sent).toBe(0);
  });

  it("R30-2: a non-boolean defaultPersonalizationEnabled rejects, stays a notification and adds no query", async () => {
    for (const bad of [1, "true", []]) {
      const params = { personalization: { defaultPersonalizationEnabled: bad } };
      expect(carriesPersonalizationQuery(params)).toBe(false);
      const { alloy, outcomes, options } = await run({}, display(params));
      expect(outcomes[0].ok).toBe(false);
      expect(outcomes[0].error.message).toMatch(/defaultPersonalizationEnabled must be true or false/);
      expect(alloy.sent).toBe(0);
      expect(options[0].decisionScopes).toBeUndefined();
    }
  });

  it("R30-3: a non-boolean includeRenderedPropositions rejects and nothing is sent", async () => {
    const { alloy, outcomes } = await run({}, display({ personalization: { includeRenderedPropositions: "x" } }));
    expect(outcomes[0].ok).toBe(false);
    expect(outcomes[0].error.message).toMatch(/includeRenderedPropositions must be true or false/);
    expect(alloy.sent).toBe(0);
  });

  it("R30-4: interact, dismiss, trigger and suppressDisplay reject the same way", async () => {
    for (const kind of TYPES) {
      const { alloy, outcomes } = await run({}, notif(kind, { personalization: { sendDisplayEvent: "yes" } }));
      expect(outcomes[0].ok, kind).toBe(false);
      expect(alloy.sent, kind).toBe(0);
    }
  });

  it("R30-5: an invalid flag beside a valid decisionContext still rejects", async () => {
    const { alloy, outcomes } = await run({}, display({ personalization: { sendDisplayEvent: 0, decisionContext: { k: "v" } } }));
    expect(outcomes[0].ok).toBe(false);
    expect(alloy.sent).toBe(0);
  });
});

describe("071-30 guards (green before and after)", () => {
  it("G30-a: sendDisplayEvent true/false and defaultPersonalizationEnabled false keep exactly the notification options", async () => {
    for (const pzn of [{ sendDisplayEvent: true }, { sendDisplayEvent: false }, { defaultPersonalizationEnabled: false }]) {
      const { outcomes, options } = await run({}, display({ personalization: pzn }));
      expect(outcomes[0].ok).toBe(true);
      expect(options[0].personalization).toEqual(NOTIFICATION_OPTIONS);
    }
  });

  it("G30-b: null and absent flags are not forwarded", async () => {
    for (const pzn of [{}, { sendDisplayEvent: null, defaultPersonalizationEnabled: null, includeRenderedPropositions: null }]) {
      const { outcomes, options } = await run({}, display({ personalization: pzn }));
      expect(outcomes[0].ok).toBe(true);
      expect(options[0].personalization).toEqual(NOTIFICATION_OPTIONS);
    }
  });

  it("G30-c: decisionContext still forwards on a notification", async () => {
    const { options } = await run({}, display({ personalization: { decisionContext: { k: "v" } } }));
    expect(options[0].personalization).toEqual({ ...NOTIFICATION_OPTIONS, decisionContext: { k: "v" } });
  });

  it("G30-d: a boolean includeRenderedPropositions is still not forwarded (R-A)", async () => {
    const { options } = await run({}, display({ personalization: { includeRenderedPropositions: true } }));
    expect(options[0].personalization).toEqual(NOTIFICATION_OPTIONS);
  });

  it("G30-e: the query-carrying path still rejects a non-boolean flag (071-29)", async () => {
    const { alloy, outcomes } = await run({}, pageView({ personalization: { sendDisplayEvent: "yes" } }));
    expect(outcomes[0].ok).toBe(false);
    expect(alloy.sent).toBe(0);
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

describe("071-30 reachability guard through bootAlloy", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("G30-f: a string sendDisplayEvent on a propositionDisplay reaches the chamber event message intact", async () => {
    const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
    await handle.sendEvent({ xdm: { eventType: "decisioning.propositionDisplay" }, personalization: { sendDisplayEvent: "yes" } });
    const sent = Worker.last.messages.filter((m) => m.type === "event");
    expect(sent.length).toBeGreaterThan(0);
    expect(sent[sent.length - 1].event.params.personalization.sendDisplayEvent).toBe("yes");
  });
});
