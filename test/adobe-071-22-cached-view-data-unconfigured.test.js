import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-22 (R2, supersedes 071-21 U6): on an unconfigured boot (no placements, no reservedPlacements, no onDecisions) a later
// view-named sendEvent whose per-call renderDecisions is omitted or false returns the cached view's propositions as data
// (`renderAttempted:false`, also in `decisions`), like stock `createViewChangeHandler.js:46-49` (processPropositions([], propositions)):
// no render, no display, no personalization query. Same harness as 071-21 (fake Worker, real renderer on a stub document). SYNTHETIC
// answers: no capture, no real-SDK run, no acceptance credit. Every test is a RED at 7a41ad2c or a guard green both ways.
const renderSpy = vi.hoisted(() => vi.fn());
vi.mock("../adapters/eds/personalization-render.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createPropositionRenderer: (...args) => {
      const renderer = actual.createPropositionRenderer(...args);
      const original = renderer.render;
      renderer.render = function (...a) { renderSpy(...a); return original.apply(this, a); };
      return renderer;
    },
  };
});

const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", ...extra });
const domAction = (selector, text) => ({ id: `${selector}-i`, schema: `${NS}dom-action`, data: { type: "setText", selector, content: text } });
const viewProp = (id, scope, text, selector = "#t") => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` }, characteristics: { scopeType: "view" } }, items: [domAction(selector, text)] });
const named = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [domAction("#v", "named")] });
const real = (p) => ({ scope: p.scope, content: p });
const handleBody = (...props) => JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
const DISPLAY_TYPE = "decisioning.propositionDisplay";
const named_view = (name, extra = {}) => ({ xdm: { web: { webPageDetails: { viewName: name } } }, ...extra });

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.answers = []; this.pending = null; this.n = 0; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  fire() {
    this.n += 1;
    this.emit({ type: "intercepted-fetch", id: `f${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [] } } }] }) });
  }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") {
      const xdm = (m.event.params && m.event.params.xdm) || {};
      if (xdm.eventType === DISPLAY_TYPE) { setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0); return; }
      const a = this.answers.shift() || {};
      const answer = () => {
        if (a.decisions) this.emit({ type: "decisions", decisions: a.decisions });
        this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] });
      };
      if (a.fetch) { this.pending = answer; this.fire(); } else setTimeout(answer, 0);
    }
    if (m.type === "intercepted-fetch-response" && m.status !== 0 && this.pending) {
      const f = this.pending; this.pending = null; setTimeout(f, 0);
    }
  }
}

const fakeDom = () => {
  const mk = () => ({ nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} });
  const els = { "#t": mk(), "#v": mk() };
  const document = { cookie: "", querySelectorAll: (sel) => (els[sel] ? [els[sel]] : []), addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null };
  return { els, document };
};

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
let unhandled;
let responseBody;
let dom;
const onUnhandled = (e) => { unhandled.push(e); };
beforeEach(() => {
  unhandled = [];
  responseBody = "{}";
  dom = fakeDom();
  renderSpy.mockClear();
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", { location: { replace: vi.fn() } });
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => responseBody })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.unstubAllGlobals(); });

// Unconfigured by default (the subject); `configured` adds a sink. Boot-level renderDecisions:false unless overridden.
const boot = async ({ configured = false, ...extra } = {}) => {
  const base = configured ? { onDecisions: () => {} } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, ...base, ...extra }));
  return { handle, worker: Worker.last };
};
const ids = (list) => list.map((p) => p.id);
const sentEvents = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const isDisplay = (e) => !!(e.params && e.params.xdm && e.params.xdm.eventType === DISPLAY_TYPE);
const displays = (worker) => sentEvents(worker).filter(isDisplay);
const cached = async (worker, ...props) => { responseBody = handleBody(...props); worker.fire(); await tick(60); };
const dataOnly = (r, worker) => {
  expect(r.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["v-home", false]]);
  expect(ids(r.decisions)).toEqual(["v-home"]);
  expect(dom.els["#t"].textContent).toBe("orig");
  expect(renderSpy).not.toHaveBeenCalled();
  expect(displays(worker)).toEqual([]);
};

describe("071-22 RED: a warm view-named event returns the cached view as data on an unconfigured boot", () => {
  it("R22-1: unconfigured boot (boot renderDecisions:false), per-call omitted", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({});
    dataOnly(await handle.sendEvent(named_view("home")), worker);
    handle.dispose();
  });

  it("R22-2: unconfigured boot (boot renderDecisions:false), per-call renderDecisions:false", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({});
    dataOnly(await handle.sendEvent(named_view("home", { renderDecisions: false })), worker);
    handle.dispose();
  });

  it("R22-3: unconfigured boot with boot-level renderDecisions:true, per-call omitted", async () => {
    const { handle, worker } = await boot({ renderDecisions: true });
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({});
    dataOnly(await handle.sendEvent(named_view("home")), worker);
    handle.dispose();
  });

  it("R22-4: unconfigured boot, another view also cached: only the named view's cached propositions return", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "home view"));
    await cached(worker, viewProp("v-cart", "cart", "cart view", "#v"));
    worker.answers.push({});
    dataOnly(await handle.sendEvent(named_view("home")), worker);
    handle.dispose();
  });
});

describe("071-22 guards (green at the base and after the fix)", () => {
  it("G-b: unconfigured boot, COLD cache, fetch delivers v-home: returned exactly once as data, no render, no display", async () => {
    const { handle, worker } = await boot();
    responseBody = handleBody(viewProp("v-home", "home", "home view"));
    worker.answers.push({ fetch: true, decisions: [real(viewProp("v-home", "home", "home view"))] });
    dataOnly(await handle.sendEvent(named_view("home")), worker);
    handle.dispose();
  });

  it("G-c: unconfigured boot, cache initialized but the named view uncached: returns nothing", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-other", "other", "other view"));
    worker.answers.push({});
    const r = await handle.sendEvent(named_view("home"));
    expect(r.propositions).toEqual([]);
    expect(r.decisions).toEqual([]);
    handle.dispose();
  });

  it("G-d: unconfigured boot, warm cache, event carrying decisionScopes: the cached view is not appended (stock shouldFetchData)", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({ decisions: [real(named("x1", "x"))] });
    const r = await handle.sendEvent(named_view("home", { decisionScopes: ["x"] }));
    expect(ids(r.propositions)).not.toContain("v-home");
    expect(ids(r.decisions)).not.toContain("v-home");
    handle.dispose();
  });

  it("G-e: configured boot (renderDecisions:false), warm cache, per-call omitted: returns the cached view as data", async () => {
    const { handle, worker } = await boot({ configured: true });
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({});
    const r = await handle.sendEvent(named_view("home"));
    expect(r.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["v-home", false]]);
    expect(renderSpy).not.toHaveBeenCalled();
    handle.dispose();
  });
});
