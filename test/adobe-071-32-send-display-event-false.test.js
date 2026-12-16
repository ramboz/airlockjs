import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-32: `personalization.sendDisplayEvent:false` on a rendering direct sendEvent holds the display back, and a later direct
// sendEvent with `personalization.includeRenderedPropositions:true` carries it once (stock createNotificationHandler.js:23-27; unverified
// offline). SYNTHETIC answers through the real bootAlloy path with a fake Worker: no capture, no real-SDK run, no acceptance credit.
// R32-* are RED at the frame base (assertion failures); G32-* are green before and after.
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", ...extra });
const domAction = (selector, text) => ({ id: `${selector}-i`, schema: `${NS}dom-action`, data: { type: "setText", selector, content: text } });
// A page-wide proposition (stock's `__view__` scope, no view type): rendered by `renderDecisions:true`.
const pageWide = (id, selector, text) => ({ id, scope: "__view__", scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` }, characteristics: { eventToken: "t" } }, items: [domAction(selector, text)] });
// A view proposition for a named view (stock's `scopeType: "view"`).
const viewProp = (id, scope, text, selector = "#t") => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` }, characteristics: { scopeType: "view" } }, items: [domAction(selector, text)] });
const redirect = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}redirect-item`, data: { content: "https://redirect.example/dest" } }] });
const real = (p) => ({ scope: p.scope, content: p });
const handleBody = (...props) => JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
const DISPLAY_TYPE = "decisioning.propositionDisplay";
const named_view = (name) => ({ xdm: { web: { webPageDetails: { viewName: name } } } });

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
      const a = this.answers.shift() || {};
      // `drop` plays the 071-29 rule: the connector rejects the call, so the summary carries `dropped` (the claim stops at this fake).
      // `leave` also relays a request first, as a call whose request already left.
      const answer = () => {
        if (a.decisions) this.emit({ type: "decisions", decisions: a.decisions });
        this.emit({ type: "result", summary: { booted: true, dropped: a.drop ? [{ reason: "invalid personalization option" }] : [] }, ready: [] });
      };
      if (a.leave) this.fire();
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
  const listeners = [];
  const document = { cookie: "", querySelectorAll: (sel) => (els[sel] ? [els[sel]] : []), addEventListener: (type, fn) => { if (type === "click") listeners.push(fn); }, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null };
  return { els, document, listeners };
};

const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));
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
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", { location: { replace, href: "https://site.example/p", hostname: "site.example" } });
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => responseBody })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.unstubAllGlobals(); });

const boot = async ({ configured = false, ...extra } = {}) => {
  const base = configured ? { onDecisions: () => {} } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, redirectDisplayTimeoutMs: 10, ...base, ...extra }));
  return { handle, worker: Worker.last };
};
const sentEvents = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const isDisplay = (e) => !!(e.params && e.params.xdm && e.params.xdm.eventType === DISPLAY_TYPE);
const displays = (worker) => sentEvents(worker).filter(isDisplay);
const mains = (worker) => sentEvents(worker).filter((e) => !isDisplay(e));
const folded = (e) => ((e.params.xdm._experience && e.params.xdm._experience.decisioning) || {}).propositions || [];
const foldedIds = (e) => folded(e).map((p) => p.id);
const HOLD = { xdm: {}, renderDecisions: true, personalization: { sendDisplayEvent: false } };
const ATTACH = { xdm: {}, personalization: { includeRenderedPropositions: true } };
const holdPage = async (handle, worker, id = "pw") => {
  worker.answers.push({ decisions: [real(pageWide(id, "#t", "personalized"))] });
  await handle.sendEvent(HOLD);
  await tick();
};
const clickLink = () => {
  const a = { nodeType: 1, nodeName: "A", tagName: "A", href: "https://other.example/x", textContent: "go", innerText: "go", parentNode: null, childNodes: [], getAttribute: () => null };
  for (const l of dom.listeners) l({ target: a });
};

describe("071-32 RED: sendDisplayEvent:false holds the display back", () => {
  it("R32-1: an unconfigured rendering call renders and sends no display", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent(HOLD);
    await tick();
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(displays(worker)).toHaveLength(0);
    handle.dispose();
  });

  it("R32-2: the same on a configured boot, with renderAttempted unchanged", async () => {
    const { handle, worker } = await boot({ configured: true });
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    const r = await handle.sendEvent(HOLD);
    await tick();
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(r.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["pw", true]]);
    expect(displays(worker)).toHaveLength(0);
    handle.dispose();
  });

  it("R32-3: a warm named view renders and the event carries no folded display", async () => {
    const { handle, worker } = await boot();
    responseBody = handleBody(viewProp("v-home", "home", "home view"));
    worker.fire();
    await tick();
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true, personalization: { sendDisplayEvent: false } });
    await tick();
    expect(dom.els["#t"].textContent).toBe("home view");
    expect(foldedIds(mains(worker)[0])).toEqual([]);
    expect(displays(worker)).toHaveLength(0);
    handle.dispose();
  });

  it("R32-4: a cold named view (finishEvent) renders and sends no separate display", async () => {
    responseBody = handleBody(viewProp("v-home", "home", "home view"));
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true, personalization: { sendDisplayEvent: false } });
    await tick(80);
    expect(dom.els["#t"].textContent).toBe("home view");
    expect(displays(worker)).toHaveLength(0);
    handle.dispose();
  });
});

describe("071-32 RED: a later includeRenderedPropositions:true event carries the held display once", () => {
  it("R32-5: one display in total, on the later event", async () => {
    const { handle, worker } = await boot();
    await holdPage(handle, worker);
    await handle.sendEvent(ATTACH);
    await tick();
    const later = mains(worker)[1];
    expect(foldedIds(later)).toEqual(["pw"]);
    expect(later.params.xdm._experience.decisioning.propositionEventType.display).toBe(1);
    expect(displays(worker)).toHaveLength(0);
    handle.dispose();
  });

  it("R32-6: held, then a flagless event carries nothing, the first attach carries it, the second attach is empty", async () => {
    const { handle, worker } = await boot();
    await holdPage(handle, worker);
    await handle.sendEvent({ xdm: {} });
    await handle.sendEvent(ATTACH);
    await handle.sendEvent(ATTACH);
    await tick();
    const m = mains(worker);
    expect(foldedIds(m[1])).toEqual([]);
    expect(foldedIds(m[2])).toEqual(["pw"]);
    expect(foldedIds(m[3])).toEqual([]);
    handle.dispose();
  });

  it("R32-7: a call rejected before anything is sent restores the store; one whose request already left does not", async () => {
    const { handle, worker } = await boot();
    await holdPage(handle, worker);
    worker.answers.push({ drop: true });
    await expect(handle.sendEvent({ xdm: {}, personalization: { includeRenderedPropositions: true, sendDisplayEvent: "no" } })).rejects.toThrow();
    await handle.sendEvent(ATTACH);
    await tick();
    expect(foldedIds(mains(worker)[2])).toEqual(["pw"]);
    await holdPage(handle, worker, "pw2");
    worker.answers.push({ drop: true, leave: true });
    await expect(handle.sendEvent(ATTACH)).rejects.toThrow();
    await handle.sendEvent(ATTACH);
    await tick();
    expect(foldedIds(mains(worker)[mains(worker).length - 1])).toEqual([]);
    handle.dispose();
  });
});

describe("071-32 RED: a call's own held display is not attached to itself", () => {
  it("R32-8: a warm view call with both flags folds nothing of its own; the next attach carries it", async () => {
    const { handle, worker } = await boot();
    responseBody = handleBody(viewProp("v-home", "home", "home view"));
    worker.fire();
    await tick();
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true, personalization: { sendDisplayEvent: false, includeRenderedPropositions: true } });
    await tick();
    expect(foldedIds(mains(worker)[0])).toEqual([]);
    await handle.sendEvent(ATTACH);
    await tick();
    expect(foldedIds(mains(worker)[1])).toEqual(["v-home"]);
    expect(displays(worker)).toHaveLength(0);
    handle.dispose();
  });
});

describe("071-32 RED: restore does not duplicate a re-held display", () => {
  it("R32-9: a dropped both-flags warm-view call leaves v-home held once", async () => {
    const { handle, worker } = await boot();
    responseBody = handleBody(viewProp("v-home", "home", "home view"));
    worker.fire();
    await tick();
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true, personalization: { sendDisplayEvent: false } });
    await tick();
    worker.answers.push({ drop: true });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true, personalization: { sendDisplayEvent: false, includeRenderedPropositions: true } }).catch(() => {});
    await tick();
    await handle.sendEvent(ATTACH);
    await tick();
    const last = mains(worker).at(-1);
    expect(foldedIds(last)).toEqual(["v-home"]);
    handle.dispose();
  });
});

describe("071-32 guards (green before and after)", () => {
  it("G32-a: sendDisplayEvent omitted or true still sends the display", async () => {
    const { handle, worker } = await boot();
    for (const personalization of [undefined, { sendDisplayEvent: true }]) {
      worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
      await handle.sendEvent({ xdm: {}, renderDecisions: true, ...(personalization ? { personalization } : {}) });
      await tick();
    }
    expect(displays(worker)).toHaveLength(2);
    handle.dispose();
  });

  it("G32-b: renderDecisions:false renders nothing and holds nothing", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: false, personalization: { sendDisplayEvent: false } });
    await handle.sendEvent(ATTACH);
    await tick();
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(foldedIds(mains(worker)[1])).toEqual([]);
    handle.dispose();
  });

  it("G32-c: a followable redirect still navigates and sends its own display", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real({ ...redirect("rd", "__view__"), scopeDetails: { decisionProvider: "TGT", activity: { id: "a" }, characteristics: { eventToken: "t" } } })] });
    await handle.sendEvent(HOLD);
    await tick(80);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(displays(worker)).toHaveLength(1);
    handle.dispose();
  });

  it("G32-d: (fake-only; the real call is rejected first, connector.js:521) a non-boolean sendDisplayEvent does not suppress the display", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true, personalization: { sendDisplayEvent: "no" } });
    await tick();
    expect(displays(worker)).toHaveLength(1);
    handle.dispose();
  });

  it("G32-e: includeRenderedPropositions:true with an empty store sends the event unchanged and adds no query", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent(ATTACH);
    await tick();
    const e = mains(worker)[0];
    expect(e.params.xdm._experience).toBeUndefined();
    expect(e.params.decisionScopes).toBeUndefined();
    expect((e.params.personalization || {}).decisionScopes).toBeUndefined();
    handle.dispose();
  });

  it("G32-f: includeRenderedPropositions false or omitted attaches nothing", async () => {
    const { handle, worker } = await boot();
    await holdPage(handle, worker);
    await handle.sendEvent({ xdm: {}, personalization: { includeRenderedPropositions: false } });
    await tick();
    expect(foldedIds(mains(worker)[1])).toEqual([]);
    handle.dispose();
  });

  it("G32-g: automatic link capture neither holds nor attaches", async () => {
    const { handle, worker } = await boot();
    await holdPage(handle, worker);
    clickLink();
    await tick(80);
    const auto = mains(worker).slice(1);
    expect(auto.length).toBeGreaterThan(0);
    for (const e of auto) expect(foldedIds(e)).toEqual([]);
    handle.dispose();
  });

  it("G32-h: a 071-24 decisionContext passes through unchanged", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true, personalization: { decisionContext: { a: 1 }, sendDisplayEvent: false } });
    await tick();
    expect(mains(worker)[0].params.personalization.decisionContext).toEqual({ a: 1 });
    handle.dispose();
  });
});
