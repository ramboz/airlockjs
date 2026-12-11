import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

// Slice 071-37 (R-D(b)): a page-called display notification on a cold view cache makes the connector send stock's
// default personalization query. SYNTHETIC: hermetic fake worker and fake Alloy, no real-SDK run, no acceptance credit.
// AC1/AC3/AC4/AC5 are RED at the slice base; G37-* are green before and after.
const DS = "12345678-1234-1234-1234-123456789012";
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const DISPLAY = "decisioning.propositionDisplay";
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, onDecisions: () => {}, ...extra });
const prop = (id, scope = "s1") => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: {} }] });
const displayOptions = (id = "p1") => ({ xdm: { eventType: DISPLAY, _experience: { decisioning: { propositions: [{ id, scope: "s1", scopeDetails: {} }], propositionEventType: { display: 1 } } } } });
const QUERY_BODY = JSON.stringify({ events: [{ query: { personalization: { decisionScopes: ["__view__"] } } }] });
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

// Plays the real connector with a fake Alloy that, like stock, queries when the default query is on.
class Worker {
  constructor() {
    this.handlers = []; this.messages = []; this.alloyCalls = []; this.n = 0; Worker.last = this;
    const alloy = vi.fn((command, options) => {
      this.alloyCalls.push({ command, options });
      if (command === "sendEvent" && options && options.personalization && options.personalization.defaultPersonalizationEnabled === true) {
        this.n += 1;
        this.emit({ type: "intercepted-fetch", id: `q${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: QUERY_BODY });
      }
      return Promise.resolve();
    });
    this.connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy });
    this.ready = this.connector.init({});
  }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") {
      const e = m.event;
      this.ready.then(() => this.connector.handle({ seq: 1, type: e.type, ts: 10, params: e.params, payload: {}, snapshot: {} }))
        .then(() => setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 5));
    }
  }
}
Worker.last = null;

beforeEach(() => {
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [] }) })));
});
afterEach(() => vi.unstubAllGlobals());

const events = (w) => w.messages.filter((m) => m.type === "event").map((m) => m.event);
const queryOptions = (w) => w.alloyCalls.filter((c) => c.command === "sendEvent").map((c) => c.options.personalization);
const boot = async (extra) => { const handle = await bootAlloy(entry(extra)); return { handle, worker: Worker.last }; };
// A query exchange the host has seen: the host view cache is warm afterwards.
const warmUp = async (worker) => {
  worker.emit({ type: "intercepted-fetch", id: "warm", url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: QUERY_BODY });
  await tick(30);
};

describe("071-37 connector: viewCacheCold on a pure notification turns the default query on", () => {
  const sendNotification = async (params) => {
    const alloyCalls = [];
    const alloy = vi.fn((command, options) => { alloyCalls.push({ command, options }); return Promise.resolve(); });
    const connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy });
    await connector.init({});
    await connector.handle({ seq: 1, type: "page_view", ts: 10, params: { xdm: { eventType: DISPLAY, web: { webPageDetails: { name: "p" } } }, ...params }, payload: {}, snapshot: {} });
    return alloyCalls.filter((c) => c.command === "sendEvent")[0].options.personalization;
  };

  it("AC1+AC2: cold sends defaultPersonalizationEnabled:true and sendDisplayEvent:false; an explicit page false stays false", async () => {
    expect(await sendNotification({ viewCacheCold: true })).toEqual({ defaultPersonalizationEnabled: true, sendDisplayEvent: false });
    expect((await sendNotification({ viewCacheCold: true, personalization: { defaultPersonalizationEnabled: false } })).defaultPersonalizationEnabled).toBe(false);
  });

  it("G37-d: no mark keeps { false, false }", async () => {
    expect(await sendNotification({})).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false });
  });
});

describe("071-37 host: which notifications are marked cold", () => {
  it("AC3: the first page sendEvent display notification carries viewCacheCold:true", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent(displayOptions());
    expect(events(worker)[0].params.viewCacheCold).toBe(true);
    handle.dispose();
  });

  it("AC4: a cold collectEvent display carries viewCacheCold:true", async () => {
    const { handle, worker } = await boot();
    let collect;
    await handle.subscribeRulesetItems({ callback: (_r, c) => { collect = c; } });
    worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: prop("p1"), channel: "ruleset-items" }] });
    await tick(5);
    await collect("display", [prop("p1")]);
    expect(events(worker)[0].params.viewCacheCold).toBe(true);
    handle.dispose();
  });

  it("AC5: the first page display notification reaches Alloy with the default query on; the second does not", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent(displayOptions("p1"));
    await tick(30);
    await handle.sendEvent(displayOptions("p2"));
    await tick(30);
    const [first, second] = queryOptions(worker);
    expect(first).toEqual({ defaultPersonalizationEnabled: true, sendDisplayEvent: false });
    expect(second.defaultPersonalizationEnabled).toBe(false);
    handle.dispose();
  });

  it("G37-a: a notification after the cache is warm is not marked", async () => {
    const { handle, worker } = await boot();
    await warmUp(worker);
    await handle.sendEvent(displayOptions());
    expect(events(worker)[0].params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("G37-b: push and pushCritical notifications are not marked", async () => {
    const { handle, worker } = await boot();
    await handle.push({ event: "page_view", ...displayOptions("a") });
    await handle.pushCritical({ event: "page_view", ...displayOptions("b") });
    await tick(30);
    for (const e of events(worker)) expect(e.params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("G37-c: a notification called while an applyResponse is in flight is not marked", async () => {
    const { handle, worker } = await boot();
    const applied = handle.command("applyResponse", { responseBody: { handle: [] }, renderDecisions: false });
    await tick(20);
    const sending = handle.sendEvent(displayOptions());
    await tick(20);
    expect(events(worker)).toHaveLength(1);
    expect(events(worker)[0].params).not.toHaveProperty("viewCacheCold");
    const cmd = worker.messages.find((m) => m.type === "command");
    worker.emit({ type: "command-result", id: cmd.id, result: { propositions: [] } });
    await applied;
    await sending;
    handle.dispose();
  });

  it("G37-e: a notification that carries its own query (decisionScopes) is not marked cold", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent({ ...displayOptions(), decisionScopes: ["s"] });
    expect(events(worker)[0].params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("G37-f: a page-supplied viewCacheCold on a non-notification event is stripped", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent({ xdm: {}, viewCacheCold: true });
    expect(events(worker)[0].params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });
});
