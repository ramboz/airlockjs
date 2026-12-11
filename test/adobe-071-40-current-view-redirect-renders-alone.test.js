import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-40: a selected current-view redirect on a reserved scope renders alone (stock onlyRenderThis): no box fill, no exposure,
// only the view loop navigates. SYNTHETIC answers through the real bootAlloy path: no capture, no real-SDK run, no acceptance credit.
// R40-* are RED at db886b87; G40-* are green before and after.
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
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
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
const vp = (id, items, scope = "home") => ({ id, scope, scopeDetails: details(id, { scopeType: "view" }), items });
const run = async (props, { viewName = "home", placements, extra } = {}) => {
  responseBody = JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
  const fills = {};
  const reservedPlacements = {};
  for (const s of placements || ["home"]) { fills[s] = vi.fn(); reservedPlacements[s] = Promise.resolve({ id: `r-${s}`, fill: fills[s], release() {} }); }
  const b = await boot({ reservedPlacements, ...extra });
  b.worker.answers.push({ fetch: true, decisions: props.map(real) });
  const r = await b.handle.sendEvent({ xdm: { web: { webPageDetails: { viewName } } }, renderDecisions: true });
  await tick(120);
  return { ...b, fills, r };
};

describe("071-40 RED: a selected current-view redirect on a reserved scope renders alone", () => {
  it("R40-1: html + followable redirect: box unfilled, no exposure, navigates once, renderAttempted true", async () => {
    const { handle, fills, emit, r } = await run([vp("hv", [htmlItem("hv", HTML), redirectItem("hv", URL_A)])]);
    expect(fills.home).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(URL_A);
    expect(attempted(r)).toEqual({ hv: true });
    handle.dispose();
  });

  it("R40-2: a redirect-only reserved current-view proposition navigates once and reports renderAttempted true", async () => {
    const { handle, fills, r } = await run([vp("rv", [redirectItem("rv", URL_A)])]);
    expect(fills.home).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(URL_A);
    expect(attempted(r)).toEqual({ rv: true });
    handle.dispose();
  });

  it("R40-3: a refused (non-http) redirect with html: no box fill, no exposure, no navigation, renderAttempted false", async () => {
    const { handle, fills, emit, r } = await run([vp("hv", [htmlItem("hv", HTML), redirectItem("hv", REL)])]);
    expect(fills.home).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(attempted(r)).toEqual({ hv: false });
    handle.dispose();
  });

  it("R40-4: a mixed-case event viewName behaves as R40-1", async () => {
    const { handle, fills, emit, r } = await run([vp("hv", [htmlItem("hv", HTML), redirectItem("hv", URL_A)])], { viewName: "Home" });
    expect(fills.home).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(URL_A);
    expect(attempted(r)).toEqual({ hv: true });
    handle.dispose();
  });
});

describe("071-40 guards (green before and after)", () => {
  it("G40-a: other propositions in the same response neither fill nor expose (onlyRenderThis)", async () => {
    const { handle, fills, emit } = await run(
      [vp("hv", [htmlItem("hv", HTML), redirectItem("hv", URL_A)]), vp("ov", [htmlItem("ov", "<i>o</i>")], "other"), pageItems("pg", [htmlItem("pg", "<u>p</u>")])],
      { placements: ["home", "other", "__view__"] },
    );
    expect(fills.other).not.toHaveBeenCalled();
    expect(fills.__view__).not.toHaveBeenCalled();
    expect(emit.mock.calls.map((c) => c[0] && c[0].scope)).not.toContain("other");
    expect(replace).toHaveBeenCalledWith(URL_A);
    handle.dispose();
  });

  it("G40-b: a reserved current-view html proposition without a redirect still fills and exposes", async () => {
    const { handle, fills, emit } = await run([vp("hv", [htmlItem("hv", HTML)])]);
    expect(fills.home).toHaveBeenCalledWith(HTML);
    expect(emit).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G40-c: a page-wide redirect plus html (071-33) still renders alone", async () => {
    const { handle, worker, fill, emit } = await boot();
    worker.answers.push({ decisions: [real(both(URL_A))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick();
    expect(fill).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(URL_A);
    handle.dispose();
  });

  it("G40-d: a named-scope (non-eligible) redirect plus html still fills and does not navigate", async () => {
    const { handle, fills } = await run([vp("nh", [htmlItem("nh", HTML), redirectItem("nh", URL_A)], "named")], { placements: ["named"] });
    expect(fills.named).toHaveBeenCalledWith(HTML);
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });
});
