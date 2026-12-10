import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-27: stock marks the first redirect item with truthy content `onlyRenderThis` (createProcessRedirect.js:19-53,
// createProcessPropositions.js:87-105), whatever its URL, so nothing else renders. Airlock only selected a redirect whose URL it
// follows, so a refused one let the rest of the answer render. SYNTHETIC answers through the real bootAlloy path: no capture, no
// real-SDK run, no acceptance credit. R27-* are RED at de01667d; G27-* are green before and after.
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", ...extra });
const domAction = (selector, text) => ({ id: `${selector}-i`, schema: `${NS}dom-action`, data: { type: "setText", selector, content: text } });
const redirectItem = (id, url) => ({ id: `${id}-i`, schema: `${NS}redirect-item`, data: { content: url } });
const htmlItem = (id, html) => ({ id: `${id}-h`, schema: `${NS}html-content-item`, data: { content: html } });
const details = (id, characteristics) => ({ decisionProvider: "TGT", activity: { id: `act-${id}` }, ...(characteristics ? { characteristics } : {}) });
const pageWide = (id, selector, text) => ({ id, scope: "__view__", scopeDetails: details(id, { eventToken: "t" }), items: [domAction(selector, text)] });
const pageRedirect = (id, url) => ({ id, scope: "__view__", scopeDetails: details(id, { eventToken: "t" }), items: [redirectItem(id, url)] });
const pageItems = (id, items) => ({ id, scope: "__view__", scopeDetails: details(id, { eventToken: "t" }), items });
const viewRedirect = (id, scope, url) => ({ id, scope, scopeDetails: details(id, { scopeType: "view" }), items: [redirectItem(id, url)] });
const viewDom = (id, scope, selector, text) => ({ id, scope, scopeDetails: details(id, { scopeType: "view" }), items: [domAction(selector, text)] });
const namedItems = (id, scope, items) => ({ id, scope, scopeDetails: details(id), items });
const real = (p) => ({ scope: p.scope, content: p });
const handleBody = (...props) => JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
const DISPLAY_TYPE = "decisioning.propositionDisplay";
const named_view = (name) => ({ xdm: { web: { webPageDetails: { viewName: name } } } });
const URL_A = "https://redirect.example/a";
const REL = "/relative/path";
const JS = "javascript:alert(1)";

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
let diag;
const onUnhandled = (e) => { unhandled.push(e); };
beforeEach(() => {
  unhandled = [];
  diag = [];
  responseBody = "{}";
  replace = vi.fn();
  dom = fakeDom();
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", { location: { replace } });
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => responseBody })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.unstubAllGlobals(); });

const boot = async ({ configured = true, ...extra } = {}) => {
  const base = configured ? { onDecisions: () => {} } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, onDiagnostic: (rec) => diag.push(rec), ...base, ...extra }));
  return { handle, worker: Worker.last };
};
const ids = (list) => list.map((p) => p.id).sort();
const attempted = (r) => Object.fromEntries(r.propositions.map((p) => [p.id, p.renderAttempted]));
const sentEvents = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const isDisplay = (e) => !!(e.params && e.params.xdm && e.params.xdm.eventType === DISPLAY_TYPE);
const displays = (worker) => sentEvents(worker).filter(isDisplay);
const records = () => diag.map((d) => JSON.stringify(d));
const refusals = () => records().filter((s) => /redirect refused/.test(s));
const misleading = () => records().filter((s) => /reserved placement|dropped/.test(s));
const send = (handle, extra = {}) => handle.sendEvent({ xdm: {}, renderDecisions: true, ...extra });
const sendHome = (handle) => handle.sendEvent({ ...named_view("home"), renderDecisions: true });

describe("071-27 RED: a redirect with content is selected even when its URL is refused", () => {
  it("R27-1: configured, a refused relative page-wide redirect suppresses the page-wide dom-action; one refusal, no misleading diagnostic", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageRedirect("rd", REL)), real(pageWide("pw", "#t", "personalized"))] });
    const r = await send(handle);
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(refusals()).toHaveLength(1);
    expect(misleading()).toEqual([]);
    expect(ids(r.decisions)).toEqual(["pw", "rd"]);
    expect(attempted(r)).toEqual({ rd: false, pw: false });
    handle.dispose();
  });

  it("R27-2: configured, a refused javascript: page-wide redirect suppresses the page-wide dom-action", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageRedirect("rd", JS)), real(pageWide("pw", "#t", "personalized"))] });
    const r = await send(handle);
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(attempted(r)).toEqual({ rd: false, pw: false });
    handle.dispose();
  });

  it("R27-3: cold event naming home: a refused page-wide redirect leaves the current-view dom-action unrendered and sends no display", async () => {
    const rd = pageRedirect("rd", REL);
    const vw = viewDom("vw", "home", "#v", "view");
    responseBody = handleBody(rd, vw);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(rd), real(vw)] });
    const r = await sendHome(handle);
    await tick(80);
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(displays(worker)).toHaveLength(0);
    expect(attempted(r).vw).toBe(false);
    handle.dispose();
  });

  it("R27-4: unconfigured boot, per-call true: a refused page-wide redirect suppresses the page-wide dom-action", async () => {
    const { handle, worker } = await boot({ configured: false });
    worker.answers.push({ decisions: [real(pageRedirect("rd", REL)), real(pageWide("pw", "#t", "personalized"))] });
    await send(handle);
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R27-5: cold event naming home: a refused current-view redirect suppresses page-wide and view rendering, sends no display, and is refused", async () => {
    const rdv = viewRedirect("rdv", "home", REL);
    const vw = viewDom("vw", "home", "#v", "view");
    responseBody = handleBody(rdv, vw);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(pageWide("pw", "#t", "personalized")), real(rdv), real(vw)] });
    await sendHome(handle);
    await tick(80);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(displays(worker)).toHaveLength(0);
    expect(refusals().length).toBeGreaterThan(0);
    handle.dispose();
  });

  it("R27-6: a page-wide proposition [refused redirect, dom-action]: the sibling dom-action does not render; one refusal, no misleading diagnostic", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageItems("pr", [redirectItem("a", REL), domAction("#t", "personalized")]))] });
    await send(handle);
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(refusals()).toHaveLength(1);
    expect(misleading()).toEqual([]);
    handle.dispose();
  });

  it("R27-7: a refused page-wide redirect listed before a followable page-wide one: nothing navigates", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageRedirect("rd1", REL)), real(pageRedirect("rd2", URL_A))] });
    await send(handle);
    await tick(60);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R27-8: a refused page-wide redirect plus a followable current-view redirect (cold home): nothing navigates", async () => {
    const rdv = viewRedirect("rdv", "home", URL_A);
    responseBody = handleBody(rdv);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(pageRedirect("rd1", REL)), real(rdv)] });
    await sendHome(handle);
    await tick(80);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R27-9: a named-scope proposition [refused redirect, dom-action] stays data: its dom-action does not render, no refusal or dropped diagnostic, page-wide still renders", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(namedItems("nr", "named", [redirectItem("a", REL), domAction("#v", "named")])), real(pageWide("pw", "#t", "personalized"))] });
    const r = await send(handle);
    await tick(60);
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    expect(refusals()).toEqual([]);
    expect(misleading()).toEqual([]);
    expect(attempted(r)).toEqual({ nr: false, pw: true });
    expect(ids(r.decisions)).toEqual(["nr"]);
    handle.dispose();
  });

  it("R27-10: one proposition [refused redirect, followable redirect]: only the first redirect item counts, nothing navigates", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageItems("pr", [redirectItem("a", REL), redirectItem("b", URL_A)]))] });
    await send(handle);
    await tick(60);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R27-11: a reserved named box with html in the same response as a refused page-wide redirect is not filled", async () => {
    const fill = vi.fn();
    const { handle, worker } = await boot({ reservedPlacements: { named: Promise.resolve({ fill }) } });
    worker.answers.push({ decisions: [real(pageRedirect("rd", REL)), real(namedItems("nh", "named", [htmlItem("nh", "<b>box</b>")]))] });
    await send(handle);
    await tick(60);
    expect(fill).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R27-12: a reserved named scope whose proposition is a lone refused redirect (no html) emits no dropped diagnostic and navigates nowhere", async () => {
    const fill = vi.fn();
    const { handle, worker } = await boot({ reservedPlacements: { named: Promise.resolve({ fill }) } });
    worker.answers.push({ decisions: [real(namedItems("nr", "named", [redirectItem("nr", REL)]))] });
    await send(handle);
    await tick(60);
    expect(misleading()).toEqual([]);
    expect(fill).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });
});

describe("071-27 guards: green at de01667d and after the fix", () => {
  it("G27-a: a followable page-wide redirect listed after a dom-action navigates once and suppresses the dom-action", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized")), real(pageRedirect("rd", URL_A))] });
    await send(handle);
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(URL_A);
    handle.dispose();
  });

  it("G27-b: cold home, a followable current-view redirect navigates once; page-wide and other home dom-action stay unrendered; home propositions report renderAttempted true", async () => {
    const rdv = viewRedirect("rdv", "home", URL_A);
    const hv = viewDom("hv", "home", "#v", "view");
    responseBody = handleBody(rdv, hv);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(pageWide("pw", "#t", "personalized")), real(rdv), real(hv)] });
    const r = await sendHome(handle);
    await tick(80);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(attempted(r)).toMatchObject({ rdv: true, hv: true });
    handle.dispose();
  });

  it("G27-c: a lone refused named-scope redirect neither navigates nor suppresses the page-wide offer", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(namedItems("nr", "named", [redirectItem("nr", REL)])), real(pageWide("pw", "#t", "personalized"))] });
    await send(handle);
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G27-d: a redirect with empty content is not selected: the page-wide dom-action still renders", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageRedirect("rd", "")), real(pageWide("pw", "#t", "personalized"))] });
    await send(handle);
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G27-e: renderDecisions false keeps a refused redirect and the dom-action as data", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageRedirect("rd", REL)), real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent({ xdm: {} });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G27-f: a reserved named html box beside a refused page-wide redirect never navigates", async () => {
    const fill = vi.fn();
    const { handle, worker } = await boot({ reservedPlacements: { named: Promise.resolve({ fill }) } });
    worker.answers.push({ decisions: [real(pageRedirect("rd", REL)), real(namedItems("nh", "named", [htmlItem("nh", "<b>box</b>")]))] });
    await send(handle);
    await tick(60);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });
});
