import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-33: stock treats a redirect with content as "render only this" (createProcessRedirect.js:17-22,:53;
// createProcessPropositions.js:83-106). A page-wide proposition on a reserved placement holding BOTH an html item and a redirect filled
// the box and never navigated. SYNTHETIC answers through the real bootAlloy path: no capture, no real-SDK run, no acceptance credit.
// R33-* are RED at a632363c; G33-* are green before and after.
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", redirectDisplayTimeoutMs: 10, ...extra });
const redirectItem = (id, url) => ({ id: `${id}-i`, schema: `${NS}redirect-item`, data: { content: url } });
const htmlItem = (id, html) => ({ id: `${id}-h`, schema: `${NS}html-content-item`, data: { content: html } });
const domAction = (selector, text) => ({ id: `${selector}-d`, schema: `${NS}dom-action`, data: { type: "setText", selector, content: text } });
const details = (id, characteristics) => ({ decisionProvider: "TGT", activity: { id: `act-${id}` }, ...(characteristics ? { characteristics } : {}) });
const pageItems = (id, items) => ({ id, scope: "__view__", scopeDetails: details(id, { eventToken: "t" }), items });
const real = (p) => ({ scope: p.scope, content: p });
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const DISPLAY_TYPE = "decisioning.propositionDisplay";
const HTML = "<b>box</b>";
const URL_A = "https://redirect.example/a";
const REL = "/relative/path";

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
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); this.emit({ type: "link-filters", modern: false, legacy: false }); }, 0);
    if (m.type === "event") {
      const xdm = (m.event.params && m.event.params.xdm) || {};
      if (xdm.eventType === DISPLAY_TYPE) { setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0); return; }
      const a = this.answers.length ? this.answers.shift() : (this.sticky || {});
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
  const els = { "#t": mk() };
  const listeners = [];
  const document = {
    cookie: "",
    querySelectorAll: (sel) => (els[sel] ? [els[sel]] : []),
    addEventListener: (type, fn) => { if (type === "click") listeners.push(fn); },
    removeEventListener() {},
    documentElement: { appendChild() {} },
    createElement: () => ({ remove() {} }),
    getElementById: () => null,
  };
  return { els, document, listeners };
};

const tick = (ms = 80) => new Promise((r) => setTimeout(r, ms));
let unhandled;
let replace;
let dom;
let diag;
let responseBody;
const onUnhandled = (e) => { unhandled.push(e); };
beforeEach(() => {
  unhandled = [];
  diag = [];
  responseBody = "{}";
  replace = vi.fn();
  dom = fakeDom();
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", { location: { replace, href: "https://site.example/p", hostname: "site.example" } });
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => responseBody })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.unstubAllGlobals(); });

const boot = async (extra = {}) => {
  const fill = vi.fn();
  const emit = vi.fn();
  const handle = await bootAlloy(entry({
    consent: OPEN,
    onDiagnostic: (rec) => diag.push(rec),
    onDecisions: () => {},
    reservedPlacements: { __view__: Promise.resolve({ id: "r1", fill, release() {} }) },
    compositeEmit: { accepts: () => true, emit },
    ...extra,
  }));
  return { handle, worker: Worker.last, fill, emit };
};
const attempted = (r) => Object.fromEntries(r.propositions.map((p) => [p.id, p.renderAttempted]));
const click = () => {
  const a = { nodeType: 1, nodeName: "A", tagName: "A", href: "https://other.example/x", textContent: "go", innerText: "go", parentNode: null, childNodes: [], getAttribute: () => null };
  for (const l of dom.listeners) l({ target: a });
};
const both = (url) => pageItems("pb", [htmlItem("pb", HTML), redirectItem("pb", url)]);

describe("071-33 RED: a selected page-wide redirect renders alone, so it does not fill the reserved box", () => {
  it("R33-1: a rendering sendEvent with html + followable redirect leaves the box unfilled, reports no exposure, and navigates", async () => {
    const { handle, worker, fill, emit } = await boot();
    worker.answers.push({ decisions: [real(both(URL_A))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick();
    expect(fill).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(URL_A);
    handle.dispose();
  });

  it("R33-2: automatic link-click capture (boot default renders) does the same", async () => {
    const { handle, worker, fill, emit } = await boot();
    worker.sticky = { decisions: [real(both(URL_A))] };
    click();
    await tick(120);
    expect(fill).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(URL_A);
    handle.dispose();
  });

  it("R33-3: a refused (relative) redirect alongside html fills nothing and follows nothing (071-31: a refused redirect renders alone)", async () => {
    const { handle, worker, fill, emit } = await boot();
    worker.answers.push({ decisions: [real(both(REL))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick();
    expect(fill).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(attempted(r)).toEqual({ pb: false });
    handle.dispose();
  });
});

describe("071-33 guards: unchanged behavior", () => {
  it("G33-a: html with no redirect still fills the box and reports exposure once", async () => {
    const { handle, worker, fill, emit } = await boot();
    worker.answers.push({ decisions: [real(pageItems("ph", [htmlItem("ph", HTML)]))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick();
    expect(fill).toHaveBeenCalledWith(HTML);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G33-b: a redirect-only proposition on the reserved scope navigates and fills nothing", async () => {
    const { handle, worker, fill } = await boot();
    worker.answers.push({ decisions: [real(pageItems("pr", [redirectItem("pr", URL_A)]))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick();
    expect(fill).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(URL_A);
    handle.dispose();
  });

  it("G33-c: a direct call with renderDecisions:false is data only (no fill, no navigation, no exposure)", async () => {
    const { handle, worker, fill, emit } = await boot();
    worker.answers.push({ decisions: [real(both(URL_A))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: false });
    await tick();
    expect(fill).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G33-d: a page-wide dom-action proposition with no redirect is unaffected by the reserved box", async () => {
    const { handle, worker, fill } = await boot();
    worker.answers.push({ decisions: [real(pageItems("pd", [domAction("#t", "personalized")]))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick();
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(fill).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G33-e (flipped by 071-40): a cold current-view reserved scope with html + followable redirect renders alone (box unfilled, navigates, renderAttempted true)", async () => {
    const vp = { id: "hv", scope: "home", scopeDetails: details("hv", { scopeType: "view" }), items: [htmlItem("hv", HTML), redirectItem("hv", URL_A)] };
    responseBody = JSON.stringify({ handle: [{ type: "personalization:decisions", payload: [vp] }] });
    const fill = vi.fn();
    const { handle, worker } = await boot({ reservedPlacements: { home: Promise.resolve({ id: "r2", fill, release() {} }) } });
    worker.answers.push({ fetch: true, decisions: [real(vp)] });
    const r = await handle.sendEvent({ xdm: { web: { webPageDetails: { viewName: "home" } } }, renderDecisions: true });
    await tick(120);
    expect(fill).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(URL_A);
    expect(attempted(r)).toEqual({ hv: true });
    handle.dispose();
  });

  it("G33-f: a named-scope (non-eligible) redirect plus html on a reserved box still fills and does not navigate", async () => {
    const np = { id: "nh", scope: "named", scopeDetails: details("nh"), items: [htmlItem("nh", HTML), redirectItem("nh", URL_A)] };
    const fill = vi.fn();
    const { handle, worker } = await boot({ reservedPlacements: { named: Promise.resolve({ id: "r3", fill, release() {} }) } });
    worker.answers.push({ decisions: [real(np)] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick();
    expect(fill).toHaveBeenCalledWith(HTML);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });
});
