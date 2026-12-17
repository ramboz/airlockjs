import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

// Slice 071-49 (H1, owner decision 1): a page-called display notification on a COLD view cache sends stock's default
// query AND returns the answer's propositions, as stock does (071-37 D5 reversed). SYNTHETIC: hermetic fake worker and
// fake Alloy that, like stock 2.21.1 (probes/h1-cold-display-stock-differential.mjs), queries and returns propositions
// when the default query is on. No real-SDK run, no acceptance credit. R49-* are RED at the slice base; G49-* are green before and after.
const DS = "12345678-1234-1234-1234-123456789012";
const INTERACT = `https://adobedc.demdex.net/ee/v1/interact?configId=${DS}`;
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const DISPLAY = "decisioning.propositionDisplay";
const QUERY_BODY = JSON.stringify({ events: [{ query: { personalization: { decisionScopes: ["__view__"] } } }] });
const sd = (id) => ({ decisionProvider: "TGT", activity: { id: `act-${id}` } });
const jsonProp = (id, scope = "__view__") => ({ id, scope, scopeDetails: sd(id), items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: { content: { a: 1 } } }] });
const htmlProp = (id, selector) => ({ id, scope: "__view__", scopeDetails: sd(id), items: [{ id: `${id}-i`, schema: `${NS}dom-action`, data: { type: "setText", selector, content: "x" } }] });
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, onDecisions: () => {}, ...extra });
const note = (id = "p1", extra = {}) => ({ xdm: { eventType: DISPLAY, _experience: { decisioning: { propositions: [{ id, scope: "s1", scopeDetails: {} }], propositionEventType: { display: 1 } } } }, ...extra });
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
let answer;
let leak;

class Worker {
  constructor() {
    this.handlers = []; this.messages = []; this.alloyCalls = []; this.n = 0; Worker.last = this;
    const alloy = vi.fn((command, options) => {
      this.alloyCalls.push({ command, options });
      const p = options && options.personalization;
      if (command === "sendEvent" && ((p && p.defaultPersonalizationEnabled === true) || (options && options.decisionScopes))) {
        this.n += 1;
        this.emit({ type: "intercepted-fetch", id: `q${this.n}`, url: INTERACT, method: "POST", headers: { "content-type": "application/json" }, body: QUERY_BODY });
        return Promise.resolve({ propositions: answer() });
      }
      return Promise.resolve({ propositions: leak ? answer() : [] });
    });
    this.connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy });
    this.ready = this.connector.init({ decisions: { deliver: (d) => this.emit({ type: "decisions", decisions: d }) } });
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
  leak = false;
  answer = () => [jsonProp("pv"), jsonProp("s1p", "s1")];
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => vi.unstubAllGlobals());

const boot = async (extra) => { const handle = await bootAlloy(entry(extra)); return { handle, worker: Worker.last }; };
const queryOpts = (w) => w.alloyCalls.filter((c) => c.command === "sendEvent").map((c) => c.options.personalization);
const events = (w) => w.messages.filter((m) => m.type === "event").map((m) => m.event);
const ids = (list) => list.map((p) => p.id);
const warmUp = async (worker) => {
  worker.emit({ type: "intercepted-fetch", id: "warm", url: INTERACT, method: "POST", headers: { "content-type": "application/json" }, body: QUERY_BODY });
  await tick(30);
};

describe("071-49 cold page display notification returns the answer's propositions", () => {
  it("R49-a: a cold sendEvent display resolves the query's propositions with renderAttempted:false, decisions equal to them", async () => {
    const { handle } = await boot();
    const r = await handle.sendEvent(note());
    expect(ids(r.propositions)).toEqual(["pv", "s1p"]);
    expect(r.propositions.every((p) => p.renderAttempted === false)).toBe(true);
    expect(ids(r.decisions)).toEqual(["pv", "s1p"]);
    handle.dispose();
  });

  it("R49-b: renderDecisions:false and an interact notification behave the same", async () => {
    for (const extra of [{ renderDecisions: false }, { xdm: { eventType: "decisioning.propositionInteract", _experience: { decisioning: { propositions: [{ id: "p1", scope: "s1", scopeDetails: {} }], propositionEventType: { interact: 1 } } } } }]) {
      const { handle } = await boot();
      const r = await handle.sendEvent({ ...note(), ...extra });
      expect(ids(r.propositions), JSON.stringify(Object.keys(extra))).toEqual(["pv", "s1p"]);
      handle.dispose();
    }
  });

  it("R49-c: a cold sendEvent display with sendDisplayEvent:false, includeRenderedPropositions:true or a decisionContext returns the same", async () => {
    for (const personalization of [{ sendDisplayEvent: false }, { includeRenderedPropositions: true }, { decisionContext: { k: 1 } }, { defaultPersonalizationEnabled: null }]) {
      const { handle } = await boot();
      const r = await handle.sendEvent(note("p1", { personalization }));
      expect(ids(r.propositions), JSON.stringify(personalization)).toEqual(["pv", "s1p"]);
      handle.dispose();
    }
  });

  it("R49-d: a cold collectEvent display resolves the query's propositions", async () => {
    const { handle, worker } = await boot();
    let collect;
    await handle.subscribeRulesetItems({ callback: (_r, c) => { collect = c; } });
    worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: jsonProp("p1", "s1"), channel: "ruleset-items" }] });
    await tick(5);
    const r = await collect("display", [jsonProp("p1", "s1")]);
    expect(ids(r.propositions)).toEqual(["pv", "s1p"]);
    handle.dispose();
  });

  it("R49-e: onDecisions receives the returned propositions once", async () => {
    const seen = [];
    const { handle } = await boot({ onDecisions: (p) => seen.push(...p) });
    await handle.sendEvent(note());
    await tick(30);
    expect(ids(seen.filter((p) => p.scope === "__view__"))).toEqual(["pv"]);
    handle.dispose();
  });

  it("R49-f: renderDecisions:true renders the returned dom-action and reports it renderAttempted:true, out of decisions", async () => {
    const el = { nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} };
    vi.stubGlobal("document", { cookie: "", querySelectorAll: (s) => (s === "#t" ? [el] : []), addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    answer = () => [htmlProp("pd", "#t"), jsonProp("pj")];
    const { handle } = await boot();
    const r = await handle.sendEvent(note("p1", { renderDecisions: true }));
    expect(el.textContent).toBe("x");
    expect(r.propositions.find((p) => p.id === "pd").renderAttempted).toBe(true);
    expect(r.propositions.find((p) => p.id === "pj").renderAttempted).toBe(false);
    expect(ids(r.decisions)).toEqual(["pj"]);
    handle.dispose();
  });

  it("R49-g: without renderDecisions the cold answer is not rendered", async () => {
    const el = { nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} };
    vi.stubGlobal("document", { cookie: "", querySelectorAll: (s) => (s === "#t" ? [el] : []), addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    answer = () => [htmlProp("pd", "#t")];
    const { handle } = await boot();
    const r = await handle.sendEvent(note());
    expect(el.textContent).toBe("orig");
    expect(r.propositions[0].renderAttempted).toBe(false);
    handle.dispose();
  });
});

describe("071-49 prehiding: stock's query handler shows the containers (createFetchDataHandler.js:26-33, renderDecisions true: 071-116 hides only a rendering request)", () => {
  const withPrehiding = () => {
    const removed = vi.fn();
    let style = null;
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild: (s) => { style = s; } }, createElement: () => ({ remove: removed }), getElementById: () => style });
    return removed;
  };

  it("R49-h: a cold display notification that queries ends prehiding", async () => {
    const removed = withPrehiding();
    const { handle } = await boot({ prehidingStyle: "body{opacity:0}" });
    // 071-116: stock hides only for a rendering request, so the notification asks to render.
    await handle.sendEvent(note("p1", { renderDecisions: true }));
    await tick(60);
    expect(removed).toHaveBeenCalled();
    handle.dispose();
  });

  it("G49-g: a cold display notification with an explicit page false makes no query and does not end prehiding", async () => {
    const removed = withPrehiding();
    const { handle } = await boot({ prehidingStyle: "body{opacity:0}" });
    await handle.sendEvent(note("p1", { personalization: { defaultPersonalizationEnabled: false } }));
    await tick(60);
    expect(removed).not.toHaveBeenCalled();
    handle.dispose();
  });
});

describe("071-49 guards: notifications that make no query still return none", () => {
  it("G49-a: an explicit defaultPersonalizationEnabled:false on a cold notification sends no query and returns none", async () => {
    const { handle, worker } = await boot();
    const r = await handle.sendEvent(note("p1", { personalization: { defaultPersonalizationEnabled: false } }));
    expect(r.propositions).toEqual([]);
    await tick(30);
    expect(queryOpts(worker)[0].defaultPersonalizationEnabled).toBe(false);
    handle.dispose();
  });

  it("G49-h: a notification that sent no query returns none even if Alloy handed something back", async () => {
    leak = true;
    const { handle } = await boot();
    const r = await handle.sendEvent(note("p1", { personalization: { defaultPersonalizationEnabled: false } }));
    expect(r.propositions).toEqual([]);
    handle.dispose();
  });

  it("G49-b: a second display after the first, and a display after the cache is warm, return none and send no query", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent(note("p1"));
    const r2 = await handle.sendEvent(note("p2"));
    expect(r2.propositions).toEqual([]);
    await tick(30);
    expect(queryOpts(worker)[1].defaultPersonalizationEnabled).toBe(false);
    handle.dispose();
    const w = await boot();
    await warmUp(w.worker);
    const r3 = await w.handle.sendEvent(note("p3"));
    expect(r3.propositions).toEqual([]);
    expect(events(w.worker)[0].params).not.toHaveProperty("viewCacheCold");
    w.handle.dispose();
  });

  it("G49-c: push and pushCritical notifications stay renderless, unmarked and return none", async () => {
    const { handle, worker } = await boot();
    await handle.push({ event: "page_view", ...note("a") });
    await handle.pushCritical({ event: "page_view", ...note("b") });
    await tick(30);
    for (const e of events(worker)) expect(e.params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("G49-d: a notification that carries its own scopes returns them (existing path) and is not marked cold", async () => {
    const { handle, worker } = await boot();
    answer = () => [jsonProp("sc", "s1")];
    const r = await handle.sendEvent(note("p1", { decisionScopes: ["s1"] }));
    expect(ids(r.propositions)).toEqual(["sc"]);
    expect(events(worker)[0].params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("G49-e: the connector sends sendDisplayEvent:false and keeps decisionContext on the cold query", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent(note("p1", { personalization: { decisionContext: { k: 1 } } }));
    await tick(30);
    expect(queryOpts(worker)[0]).toEqual({ defaultPersonalizationEnabled: true, sendDisplayEvent: false, decisionContext: { k: 1 } });
    handle.dispose();
  });

  it("G49-f: a cold display whose answer carries no propositions resolves an empty list", async () => {
    answer = () => [];
    const { handle } = await boot();
    const r = await handle.sendEvent(note());
    expect(r.propositions).toEqual([]);
    handle.dispose();
  });
});

describe("071-49 rendered cold answer: display egress, hold and attach (stock createFetchDataHandler.js:37-41, :66)", () => {
  const fakeDom = () => {
    const el = { nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} };
    vi.stubGlobal("document", { cookie: "", querySelectorAll: (s) => (s === "#t" ? [el] : []), addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    return el;
  };
  const foldedIds = (e) => (((e.params.xdm._experience || {}).decisioning || {}).propositions || []).map((p) => p.id);
  const displaysOf = (w, id) => events(w).filter((e) => e.params.xdm && e.params.xdm.eventType === DISPLAY && foldedIds(e).includes(id));

  it("R49-i: renderDecisions:true sends the display notification for what rendered", async () => {
    const el = fakeDom();
    answer = () => [htmlProp("pd", "#t")];
    const { handle, worker } = await boot();
    await handle.sendEvent(note("p1", { renderDecisions: true }));
    await tick(60);
    expect(el.textContent).toBe("x");
    expect(displaysOf(worker, "pd")).toHaveLength(1);
    handle.dispose();
  });

  it("R49-j: with sendDisplayEvent:false the rendered answer is held, not sent", async () => {
    const el = fakeDom();
    answer = () => [htmlProp("pd", "#t")];
    const { handle, worker } = await boot();
    await handle.sendEvent(note("p1", { renderDecisions: true, personalization: { sendDisplayEvent: false } }));
    await tick(60);
    expect(el.textContent).toBe("x");
    expect(displaysOf(worker, "pd")).toHaveLength(0);
    handle.dispose();
  });

  it("R49-k: the held display is attached by a later direct event with includeRenderedPropositions:true, once", async () => {
    fakeDom();
    answer = () => [htmlProp("pd", "#t")];
    const { handle, worker } = await boot();
    await handle.sendEvent(note("p1", { renderDecisions: true, personalization: { sendDisplayEvent: false } }));
    await tick(60);
    await handle.sendEvent({ xdm: {}, personalization: { includeRenderedPropositions: true } });
    await tick(60);
    expect(events(worker).filter((e) => foldedIds(e).includes("pd"))).toHaveLength(1);
    await handle.sendEvent({ xdm: {}, personalization: { includeRenderedPropositions: true } });
    await tick(60);
    expect(events(worker).filter((e) => foldedIds(e).includes("pd"))).toHaveLength(1);
    handle.dispose();
  });
});

describe("071-49 more guards", () => {
  it("G49-i: a notification carrying personalization.decisionScopes or personalization.surfaces is not marked cold and returns the answer", async () => {
    leak = true;
    for (const personalization of [{ decisionScopes: ["s1"] }, { surfaces: ["#x"] }]) {
      const { handle, worker } = await boot();
      const r = await handle.sendEvent(note("p1", { personalization }));
      expect(ids(r.propositions), JSON.stringify(personalization)).toEqual(["pv", "s1p"]);
      expect(events(worker)[0].params, JSON.stringify(personalization)).not.toHaveProperty("viewCacheCold");
      handle.dispose();
    }
  });

  it("G49-j: a cold host-internal applyPropositions with renderDecisions:true stays unmarked", async () => {
    const el = { nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} };
    vi.stubGlobal("document", { cookie: "", querySelectorAll: (s) => (s === "#t" ? [el] : []), addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    const { handle, worker } = await boot();
    await handle.applyPropositions({ propositions: [htmlProp("pa", "#t")], renderDecisions: true });
    await tick(60);
    for (const e of events(worker)) expect(e.params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("G49-l: collectEvent keeps documentUnloading:true on its call (a beacon with an identity cookie returns nothing, in stock too)", async () => {
    const { handle, worker } = await boot();
    let collect;
    await handle.subscribeRulesetItems({ callback: (_r, c) => { collect = c; } });
    worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: jsonProp("p1", "s1"), channel: "ruleset-items" }] });
    await tick(5);
    await collect("display", [jsonProp("p1", "s1")]);
    await tick(30);
    const calls = worker.alloyCalls.filter((c) => c.command === "sendEvent");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((c) => c.options.documentUnloading === true)).toBe(true);
    handle.dispose();
  });
});
