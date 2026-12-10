import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createHostCommandEntry } from "../adapters/eds/host-command.js";
import { createPropositionRenderer } from "../adapters/eds/personalization-render.js";

// Slice 071-31: 071-27 fixed redirect selection on the delivery path; the renderer itself (applyPropositions, the view-display paths,
// applyResponse) still selects only a redirect whose URL it follows, so a refused one lets siblings render. SYNTHETIC answers through
// the real bootAlloy path and a real renderer: no capture, no real-SDK run, no acceptance credit. R31-* are RED at 1de012e1; G31-* are green before and after.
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


const viewItems = (id, scope, items) => ({ id, scope, scopeDetails: details(id, { scopeType: "view" }), items });
const applyP = (handle, ...props) => handle.applyPropositions({ propositions: props });

describe("071-31 RED: the renderer selects a redirect by content, so a refused redirect renders alone", () => {
  it("R31-1: applyPropositions, a refused page-wide redirect suppresses a later dom-action proposition; one refusal; both unattempted", async () => {
    const { handle } = await boot();
    const r = await applyP(handle, pageRedirect("rd", REL), pageWide("pw", "#t", "personalized"));
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(refusals()).toHaveLength(1);
    expect(attempted(r)).toEqual({ rd: false, pw: false });
    handle.dispose();
  });

  it("R31-2: a refused redirect item suppresses its sibling dom-action item in the same proposition", async () => {
    const { handle } = await boot();
    await applyP(handle, pageItems("p1", [redirectItem("p1", JS), domAction("#t", "sibling")]));
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(refusals()).toHaveLength(1);
    handle.dispose();
  });

  it("R31-3: [refused redirect, followable redirect] in one proposition navigates nowhere (the first redirect item is the only one)", async () => {
    const { handle } = await boot({ redirectDisplayTimeoutMs: 10 });
    await applyP(handle, pageItems("p1", [redirectItem("a", REL), redirectItem("b", URL_A)]));
    await tick(60);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R31-4: a refused redirect proposition listed before a followable one navigates nowhere", async () => {
    const { handle } = await boot({ redirectDisplayTimeoutMs: 10 });
    await applyP(handle, pageRedirect("rd1", REL), pageRedirect("rd2", URL_A));
    await tick(60);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R31-5: applyResponse with render (host command) leaves a sibling unrendered beside a refused redirect", async () => {
    const listeners = [];
    const sent = [];
    const worker = { postMessage: (m) => sent.push(m), addEventListener: (t, fn) => { if (t === "message") listeners.push(fn); } };
    const emit = (data) => listeners.forEach((fn) => fn({ data }));
    const renderer = createPropositionRenderer({ document: dom.document, window: { location: { replace } }, diagnose: (d) => diag.push(d) });
    const { command } = createHostCommandEntry({ worker, renderer });
    emit({ type: "phase", name: "configured", configureSettled: "resolved" });
    const done = command("applyResponse", { responseBody: {}, renderDecisions: true });
    emit({ type: "command-result", id: sent[0].id, result: { propositions: [pageRedirect("rd", REL), pageWide("pw", "#t", "personalized")] } });
    const out = await done;
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    expect(out.propositions.map((p) => p.renderAttempted)).toEqual([false, false]);
  });

  it("R31-6: warm named-view display (withViewDisplay) leaves siblings unrendered beside a refused view redirect", async () => {
    const rd = viewItems("vr", "home", [redirectItem("vr", REL), domAction("#v", "in-proposition")]);
    const sib = viewDom("vs", "home", "#t", "sibling");
    responseBody = handleBody(rd, sib);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: false });
    await tick(60);
    await sendHome(handle);
    await tick(80);
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("R31-8: finishEvent (cold view, a fetching answer with no decisions) leaves siblings unrendered beside a refused view redirect", async () => {
    const rd = viewItems("vr", "home", [redirectItem("vr", REL), domAction("#v", "in-proposition")]);
    const sib = viewDom("vs", "home", "#t", "sibling");
    responseBody = handleBody(rd, sib);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true });
    await sendHome(handle);
    await tick(80);
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });
});

describe("071-31 guards: unchanged behavior", () => {
  it("G31-a: a followable redirect navigates once and suppresses a later dom-action proposition", async () => {
    const { handle } = await boot({ redirectDisplayTimeoutMs: 10 });
    await applyP(handle, pageRedirect("rd", URL_A), pageWide("pw", "#t", "personalized"));
    await tick(60);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(dom.els["#t"].textContent).toBe("orig");
    handle.dispose();
  });

  it("G31-b: a redirect with empty content is not selected, so the dom-action still renders", async () => {
    const { handle } = await boot();
    await applyP(handle, pageItems("p1", [redirectItem("p1", "")]), pageWide("pw", "#t", "personalized"));
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G31-c: a proposition without a redirect renders as before", async () => {
    const { handle } = await boot();
    const r = await applyP(handle, pageWide("pw", "#t", "personalized"));
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(attempted(r)).toEqual({ pw: true });
    handle.dispose();
  });
});
