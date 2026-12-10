import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-23: on a configured boot, only a page-wide or current-view redirect can win the redirect pick (stock
// createFetchDataHandler.js:82-87 passes just [...page, ...currentView] to processPropositions; createProcessPropositions.js:92-106
// onlyRenderThis; page-wide first). A named-scope or other-view redirect never navigates and never suppresses page-wide rendering.
// SYNTHETIC answers: no capture, no real-SDK run, no acceptance credit. R23-* are RED at 3965904e; G23-* are green before and after.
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
const redirectItem = (id, url) => ({ id: `${id}-i`, schema: `${NS}redirect-item`, data: { content: url } });
const htmlItem = (id, html) => ({ id: `${id}-h`, schema: `${NS}html-content-item`, data: { content: html } });
const details = (id, characteristics) => ({ decisionProvider: "TGT", activity: { id: `act-${id}` }, ...(characteristics ? { characteristics } : {}) });
// A page-wide proposition (stock's `__view__` scope, no view type).
const pageWide = (id, selector, text) => ({ id, scope: "__view__", scopeDetails: details(id, { eventToken: "t" }), items: [domAction(selector, text)] });
const pageRedirect = (id, url) => ({ id, scope: "__view__", scopeDetails: details(id, { eventToken: "t" }), items: [redirectItem(id, url)] });
const viewRedirect = (id, scope, url) => ({ id, scope, scopeDetails: details(id, { scopeType: "view" }), items: [redirectItem(id, url)] });
const namedRedirect = (id, scope, url) => ({ id, scope, scopeDetails: details(id), items: [redirectItem(id, url)] });
const namedHtmlRedirect = (id, scope, url) => ({ id, scope, scopeDetails: details(id), items: [htmlItem(id, "<b>box</b>"), redirectItem(id, url)] });
const real = (p) => ({ scope: p.scope, content: p });
const handleBody = (...props) => JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
const DISPLAY_TYPE = "decisioning.propositionDisplay";
const named_view = (name) => ({ xdm: { web: { webPageDetails: { viewName: name } } } });
const URL_A = "https://redirect.example/a";
const URL_B = "https://redirect.example/b";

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
let replace;
let dom;
const onUnhandled = (e) => { unhandled.push(e); };
beforeEach(() => {
  unhandled = [];
  responseBody = "{}";
  replace = vi.fn();
  dom = fakeDom();
  renderSpy.mockClear();
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", { location: { replace } });
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => responseBody })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.unstubAllGlobals(); });

// "configured" = the sink boot (`onDecisions`); `reservedPlacements` adds a pre-reserved box for a named scope.
const boot = async ({ configured = true, ...extra } = {}) => {
  const base = configured ? { onDecisions: () => {} } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, ...base, ...extra }));
  return { handle, worker: Worker.last };
};
const ids = (list) => list.map((p) => p.id);
const sentEvents = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const isDisplay = (e) => !!(e.params && e.params.xdm && e.params.xdm.eventType === DISPLAY_TYPE);
const displays = (worker) => sentEvents(worker).filter(isDisplay);

describe("071-23 RED: a non-eligible redirect never wins the pick on a configured boot", () => {
  it("R23-1: configured boot, per-call true, event names home: an other-view redirect does not suppress the page-wide proposition", async () => {
    const rd = viewRedirect("rd-other", "other", URL_A);
    responseBody = handleBody(rd);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(rd), real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(80);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R23-2: configured boot, per-call true: a named-scope redirect (no placement) does not navigate and does not suppress the page-wide proposition", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(namedRedirect("rd", "named", URL_A)), real(pageWide("pw", "#t", "personalized"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    expect(Object.fromEntries(r.propositions.map((p) => [p.id, p.renderAttempted]))).toEqual({ pw: true, rd: false });
    expect(ids(r.decisions)).toEqual(["rd"]);
    expect(displays(worker)).toHaveLength(1);
    handle.dispose();
  });

  it("R23-3: configured boot, cold event naming home: with a page-wide and a current-view redirect, the page-wide one wins whatever the response order", async () => {
    const view = viewRedirect("rd-home", "home", URL_A);
    responseBody = handleBody(view);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(view), real(pageRedirect("rd-page", URL_B))] });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(80);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(URL_B);
    handle.dispose();
  });
});

describe("071-23 guards: green at 3965904e and after the fix", () => {
  it("G23-a: configured boot: a page-wide redirect listed AFTER a page-wide dom-action wins and suppresses the dom-action", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized")), real(pageRedirect("rd", URL_A))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it("G23-b: configured boot, COLD event naming home: the current-view redirect wins over the page-wide proposition", async () => {
    const rd = viewRedirect("rd-home", "home", URL_A);
    responseBody = handleBody(rd);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(pageWide("pw", "#t", "personalized")), real(rd)] });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(80);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it("G23-c: configured boot, event naming home, only an other-view redirect: nothing navigates", async () => {
    const rd = viewRedirect("rd-other", "other", URL_A);
    responseBody = handleBody(rd);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(rd)] });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(80);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G23-d: unconfigured boot: a named-scope redirect still returns as data beside the rendered page-wide proposition", async () => {
    const { handle, worker } = await boot({ configured: false });
    worker.answers.push({ decisions: [real(namedRedirect("rd", "named", URL_A)), real(pageWide("pw", "#t", "personalized"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    expect(Object.fromEntries(r.propositions.map((p) => [p.id, p.renderAttempted]))).toEqual({ pw: true, rd: false });
    handle.dispose();
  });

  it("G23-e: configured boot, boot renderDecisions:false, per-call omitted: a page-wide redirect is data and does not navigate", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageRedirect("rd", URL_A))] });
    await handle.sendEvent({ xdm: {} });
    await tick(60);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G23-f: configured boot with a reserved placement: a named proposition carrying html + redirect fills its box and does not navigate", async () => {
    const fill = vi.fn();
    const { handle, worker } = await boot({ reservedPlacements: { named: Promise.resolve({ fill }) } });
    worker.answers.push({ decisions: [real(namedHtmlRedirect("nr", "named", URL_A))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G23-g: configured boot, per-call true: non-redirect propositions (a page-wide dom-action) are unchanged", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(Object.fromEntries(r.propositions.map((p) => [p.id, p.renderAttempted]))).toEqual({ pw: true });
    handle.dispose();
  });
});
