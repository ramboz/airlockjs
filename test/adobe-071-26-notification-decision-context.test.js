// 071-26 (R-D(a) of 071-24): a display/interact/dismiss/trigger/suppressDisplay notification carries the page's
// `personalization.decisionContext` to the chamber's Alloy, so Alloy's own validation rejects an invalid one as stock does
// (DataCollector/validateUserEventOptions.js:47 `decisionContext: objectOf({})`, run on every sendEvent by DataCollector/index.js:22-24,
// thrown at core/injectExecuteCommand.js:73-77). A valid value is unused on a no-query event (RulesEngine/createOnResponseHandler.js:35-37),
// so forwarding it adds no query and no wire bytes. The claim stops at the options the connector hands to Alloy's sendEvent; the fake Alloy
// applies stock's `isObject` rule (null/undefined skipped; arrays and non-objects reject; a Date passes). Real-SDK rejection stays held.
// Every R is RED at d3bef3e8 (the notification branch drops the value); every G is green before and after.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { bootAlloy } from "../adapters/eds/index.js";

// Stock's `objectOf({})` on `personalization.decisionContext`, applied to the options Alloy receives.
const stockValid = (v) => v == null || (typeof v === "object" && !Array.isArray(v));

function validatingAlloy() {
  const calls = [];
  const fn = vi.fn((command, options) => {
    calls.push({ command, options });
    if (command === "sendEvent") {
      const pzn = options && options.personalization;
      if (pzn && !stockValid(pzn.decisionContext)) return Promise.reject(new Error("Invalid sendEvent command options: decisionContext must be an object"));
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
const TYPES = ["Display", "Interact", "Dismiss", "Trigger", "SuppressDisplay"];
const notification = (t, params) => event(`decisioning.proposition${t}`, params);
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

const NOTIFICATION_OPTIONS = { defaultPersonalizationEnabled: false, sendDisplayEvent: false };

describe("071-26 R-D(a) RED: a notification forwards decisionContext so Alloy validates it", () => {
  it("R26-1: a string decisionContext on a display notification is rejected by Alloy and nothing is sent", async () => {
    const { alloy, outcomes } = await run({}, notification("Display", { personalization: { decisionContext: "nope" } }));
    expect(outcomes[0].ok).toBe(false);
    expect(outcomes[0].error.message).toMatch(/decisionContext must be an object/);
    expect(alloy.sent).toBe(0);
  });

  it("R26-2: a number, boolean or array decisionContext on an interact notification is rejected and nothing is sent", async () => {
    for (const bad of [5, true, []]) {
      const { alloy, outcomes } = await run({}, notification("Interact", { personalization: { decisionContext: bad } }));
      expect(outcomes[0].ok).toBe(false);
      expect(outcomes[0].error.message).toMatch(/decisionContext must be an object/);
      expect(alloy.sent).toBe(0);
    }
  });

  it("R26-3: a null decisionContext is forwarded as given and the call succeeds (shape pin)", async () => {
    const { outcomes, options } = await run({}, notification("Display", { personalization: { decisionContext: null } }));
    expect(outcomes[0].ok).toBe(true);
    expect(options[0].personalization).toEqual({ ...NOTIFICATION_OPTIONS, decisionContext: null });
  });

  it("R26-4: a valid decisionContext is forwarded with the notification options and no query keys (shape pin)", async () => {
    const { outcomes, options } = await run({}, notification("Display", { personalization: { decisionContext: { k: "v" } } }));
    expect(outcomes[0].ok).toBe(true);
    expect(options[0].personalization).toEqual({ ...NOTIFICATION_OPTIONS, decisionContext: { k: "v" } });
    expect(options[0].decisionScopes).toBeUndefined();
  });

  it("R26-5: warm (boot scopes) and cold (none) boots forward the same options and add no query (does not widen R-D(b))", async () => {
    for (const config of [{ decisionScopes: ["scope-a"] }, {}]) {
      const { options } = await run(config, notification("Display", { personalization: { decisionContext: { k: "v" } } }));
      expect(options[0].personalization).toEqual({ ...NOTIFICATION_OPTIONS, decisionContext: { k: "v" } });
      expect(options[0].decisionScopes).toBeUndefined();
      expect(options[0].personalization.surfaces).toBeUndefined();
    }
  });

  it("R26-6: a Date decisionContext is forwarded as given and the call succeeds (stock isObject accepts it)", async () => {
    const d = new Date(0);
    const { outcomes, options } = await run({}, notification("Display", { personalization: { decisionContext: d } }));
    expect(outcomes[0].ok).toBe(true);
    expect(options[0].personalization.decisionContext).toBe(d);
  });
});

describe("071-26 guards (green before and after)", () => {
  it("G26-a: with no decisionContext every notification type keeps exactly the notification options", async () => {
    for (const t of TYPES) {
      const { options } = await run({}, notification(t), notification(t, { personalization: { decisionContext: undefined } }), notification(t, { personalization: { sendDisplayEvent: true } }));
      expect(options).toHaveLength(3);
      for (const o of options) expect(o.personalization).toStrictEqual(NOTIFICATION_OPTIONS);
    }
  });

  it("G26-b: a non-notification fetch with an invalid value still reaches Alloy as given, and a notification with surfaces is still a query", async () => {
    const fetched = await run({}, event("decisioning.propositionFetch", { personalization: { decisionContext: "nope" } }));
    expect(fetched.options[0].personalization).toEqual({ decisionContext: "nope" });
    const query = await run({}, notification("Display", { personalization: { decisionContext: { k: "v" }, surfaces: ["web://a"] } }));
    expect(query.options[0].personalization).toEqual({ surfaces: ["web://a"], decisionContext: { k: "v" }, sendDisplayEvent: false });
  });
});

// Reachability: the page's sendEvent hands the value to the chamber untouched, and a renderless notification still resolves empty.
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

describe("071-26 reachability guard through bootAlloy", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("G26-c: a display notification's personalization.decisionContext reaches the chamber event message intact and resolves empty", async () => {
    const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
    const result = await handle.sendEvent({ xdm: { eventType: "decisioning.propositionDisplay" }, personalization: { decisionContext: { k: "v" } } });
    expect(result).toEqual({ propositions: [], decisions: [], destinations: [] });
    const sent = Worker.last.messages.filter((m) => m.type === "event" && m.event.params && m.event.params.xdm && m.event.params.xdm.eventType === "decisioning.propositionDisplay");
    expect(sent).toHaveLength(1);
    expect(sent[0].event.params.personalization.decisionContext).toEqual({ k: "v" });
  });
});
