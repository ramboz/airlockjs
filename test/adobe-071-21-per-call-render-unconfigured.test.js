import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

// Slice 071-21 (SR-03, owner decision: per-call render on unconfigured boots, hermetic): on an analytics-only boot (no placements, no
// reservedPlacements, no onDecisions) an explicit per-call `renderDecisions:true` renders like stock (`createFetchDataHandler.js:82-87`);
// omitted and false never do, and the boot option stays non-rendering. A fake Worker plays back the chamber's `decisions` + `result` messages
// and relays interact fetches through the production adapter, the real renderer mutates a stubbed document. SYNTHETIC answers: no capture, no
// real-SDK run, no acceptance credit. Every test is either RED at f2fe24c5 (and green after the fix) or a guard that is green both ways.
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
// A page-wide proposition (stock's `__view__` scope, no view type): rendered by `renderDecisions:true`.
const pageWide = (id, selector, text) => ({ id, scope: "__view__", scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` }, characteristics: { eventToken: "t" } }, items: [domAction(selector, text)] });
// A view proposition for a named view (stock's `scopeType: "view"`).
const viewProp = (id, scope, text, selector = "#t") => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` }, characteristics: { scopeType: "view" } }, items: [domAction(selector, text)] });
const named = (id, scope, selector = "#t") => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [domAction(selector, "named")] });
const jsonOffer = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: { content: { a: 1 } } }] });
const redirect = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}redirect-item`, data: { content: "https://redirect.example/dest" } }] });
const real = (p) => ({ scope: p.scope, content: p });
const viewRedirect = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` }, characteristics: { scopeType: "view" } }, items: [{ id: `${id}-i`, schema: `${NS}redirect-item`, data: { content: "https://redirect.example/dest" } }] });
const handleBody = (...props) => JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
const DISPLAY_TYPE = "decisioning.propositionDisplay";
const named_view = (name) => ({ xdm: { web: { webPageDetails: { viewName: name } } } });

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.answers = []; this.held = []; this.pending = null; this.n = 0; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  // A relayed interact carrying a personalization query: only such a fetch fills the view cache.
  fire() {
    this.n += 1;
    this.emit({ type: "intercepted-fetch", id: `f${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [] } } }] }) });
  }
  release() { for (const f of this.held.splice(0)) f(); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") {
      const xdm = (m.event.params && m.event.params.xdm) || {};
      // The governed display notification is an event of its own; it never consumes a scripted answer.
      if (xdm.eventType === DISPLAY_TYPE) { setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0); return; }
      const a = this.answers.shift() || {};
      const answer = () => {
        if (a.decisions) this.emit({ type: "decisions", decisions: a.decisions });
        this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] });
      };
      // A fetching answer is played once its interact crossed the seal and was answered, i.e. AFTER the event was posted (cold cache).
      if (a.fetch) { this.pending = answer; this.fire(); } else if (a.hold) this.held.push(answer); else setTimeout(answer, 0);
    }
    if (m.type === "intercepted-fetch-response" && m.status !== 0 && this.pending) {
      const f = this.pending; this.pending = null; setTimeout(f, 0);
    }
  }
}

// A fake document with two target elements.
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

// Unconfigured boots (no placements, no reservedPlacements, no onDecisions) are the subject; `configured` adds a sink.
const boot = async ({ configured = false, ...extra } = {}) => {
  const diags = [];
  const base = configured ? { onDecisions: () => {} } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, onDiagnostic: (d) => diags.push(d), ...base, ...extra }));
  return { handle, diags, worker: Worker.last };
};
const decisionDiags = (diags) => diags.filter((d) => d.kind === "decisions");
const ids = (list) => list.map((p) => p.id);
const sentEvents = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const isDisplay = (e) => !!(e.params && e.params.xdm && e.params.xdm.eventType === DISPLAY_TYPE);
const displays = (worker) => sentEvents(worker).filter(isDisplay);
const mains = (worker) => sentEvents(worker).filter((e) => !isDisplay(e));
const cached = async (worker, ...props) => { responseBody = handleBody(...props); worker.fire(); await tick(60); };

describe("071-21 RED: an explicit per-call renderDecisions:true renders on an unconfigured boot", () => {
  it("RED1: true + a page-wide dom-action mutates the DOM, is renderAttempted:true, absent from decisions, with one separate display", async () => {
    const { handle, worker, diags } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(r.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["pw", true]]);
    expect(r.decisions).toEqual([]);
    expect(displays(worker)).toHaveLength(1);
    expect(displays(worker)[0].params.xdm._experience.decisioning.propositions.map((p) => p.id)).toEqual(["pw"]);
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });

  it("RED2: a COLD true event naming a view renders the view the fetch cached and sends one separate view-named display", async () => {
    responseBody = handleBody(viewProp("v-home", "home", "home view"));
    const { handle, worker } = await boot();
    // The fetch is emitted only after the event was posted (cold), and the decisions only after the fetch response.
    worker.answers.push({ fetch: true, decisions: [real(viewProp("v-home", "home", "home view"))] });
    const r = await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(80);
    expect(dom.els["#t"].textContent).toBe("home view");
    expect(r.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["v-home", true]]);
    expect(r.decisions).toEqual([]);
    expect(displays(worker)).toHaveLength(1);
    expect(displays(worker)[0].params.xdm.web.webPageDetails.viewName).toBe("home");
    const main = mains(worker)[0];
    expect(main.params.xdm._experience).toBeUndefined();
    handle.dispose();
  });

  it("RED3: a WARM true event naming a view renders it and folds the display into that event, with no separate display", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({});
    const r = await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("home view");
    expect(r.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["v-home", true]]);
    expect(displays(worker)).toHaveLength(0);
    const main = mains(worker)[0];
    expect(main.params.xdm._experience.decisioning.propositionEventType.display).toBe(1);
    handle.dispose();
  });

  it("RED4: true + a page-wide dom-action + a named-scope redirect renders the page-wide one, never navigates and returns the redirect as data", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized")), real(redirect("rd", "named"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    expect(Object.fromEntries(r.propositions.map((p) => [p.id, p.renderAttempted]))).toEqual({ pw: true, rd: false });
    expect(ids(r.decisions)).toEqual(["rd"]);
    handle.dispose();
  });

  it("RED5: applyPropositions({ propositions, viewName }) after a fetch renders the passed proposition AND the fetched view", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "fetched", "#v"));
    await handle.applyPropositions({ propositions: [pageWide("pw", "#t", "passed")], viewName: "home" });
    expect(dom.els["#t"].textContent).toBe("passed");
    expect(dom.els["#v"].textContent).toBe("fetched");
    handle.dispose();
  });

  it("RED6: after a fetch, an omitted event queued behind a held one posts viewCacheWarm (not viewCacheCold) when an applyResponse is called after it", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({ hold: true });
    const pA = handle.sendEvent({ xdm: { n: "A" } });
    await tick(30);
    const pB = handle.sendEvent({ xdm: { n: "B" } });
    const applied = handle.command("applyResponse", { responseBody: { handle: [] }, renderDecisions: false });
    await tick(30);
    const cmd = worker.messages.find((m) => m.type === "command");
    worker.emit({ type: "command-result", id: cmd.id, result: { propositions: [] } });
    await applied;
    worker.release();
    await Promise.all([pA, pB]);
    const b = mains(worker).find((e) => e.params.xdm && e.params.xdm.n === "B");
    expect(b.params.viewCacheWarm).toBe(true);
    expect(b.params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("RED7: a push carrying renderDecisions:true renders", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    handle.push({ event: "page_view", renderDecisions: true, xdm: {} });
    await tick(100);
    expect(dom.els["#t"].textContent).toBe("personalized");
    handle.dispose();
  });

  it("RED8: sendDisplayEvent:false still sends the display on a rendered unconfigured call (documented difference from stock createNotificationHandler.js:23-27)", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true, personalization: { sendDisplayEvent: false } });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(displays(worker)).toHaveLength(1);
    handle.dispose();
  });

  it("RED10: a COLD true event naming a view renders only that view's redirect, not the page-wide proposition (stock onlyRenderThis)", async () => {
    const rd = viewRedirect("rd-home", "home");
    responseBody = handleBody(rd);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(pageWide("pw", "#t", "personalized")), real(rd)] });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(80);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(replace).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it("RED9: the bare applyPropositions({ viewName }) renders a fetched view on an unconfigured boot (the widened 069-01 difference)", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "fetched", "#v"));
    const out = await handle.applyPropositions({ viewName: "home" });
    expect(dom.els["#v"].textContent).toBe("fetched");
    expect(out.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["v-home", true]]);
    handle.dispose();
  });
});

describe("071-21 guards (green before and after the change)", () => {
  it("U1: true + a named scope stays data, renders nothing and stays silent", async () => {
    const { handle, worker, diags } = await boot();
    worker.answers.push({ decisions: [real(named("n1", "a"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(40);
    expect(ids(r.propositions)).toEqual(["n1"]);
    expect(r.propositions[0].renderAttempted).toBe(false);
    expect(ids(r.decisions)).toEqual(["n1"]);
    expect(renderSpy).not.toHaveBeenCalled();
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(displays(worker)).toHaveLength(0);
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });

  it("U2: true + a page-wide JSON offer that no renderer can show stays silent and is returned", async () => {
    const { handle, worker, diags } = await boot();
    worker.answers.push({ decisions: [real(jsonOffer("j1", "__view__"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(40);
    expect(ids(r.propositions)).toEqual(["j1"]);
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });

  it("U3: omitted, false, boot-level true and a push without the flag never render; the data is returned and no display is sent", async () => {
    for (const mode of ["omitted", "false", "boot", "push"]) {
      dom.els["#t"].textContent = "orig";
      const { handle, worker, diags } = await boot(mode === "boot" ? { renderDecisions: true } : {});
      worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
      let r;
      if (mode === "push") { handle.push({ event: "page_view", xdm: {} }); await tick(80); } else r = await handle.sendEvent(mode === "false" ? { xdm: {}, renderDecisions: false } : { xdm: {} });
      await tick(40);
      expect(dom.els["#t"].textContent, mode).toBe("orig");
      expect(displays(worker), mode).toHaveLength(0);
      expect(decisionDiags(diags), mode).toEqual([]);
      if (r) {
        expect(r.propositions.map((p) => [p.id, p.renderAttempted]), mode).toEqual([["pw", false]]);
        expect(ids(r.decisions), mode).toEqual(["pw"]);
      }
      handle.dispose();
    }
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it("U4: a web://…#fragment scope stays data under true, with or without a view type", async () => {
    const { handle, worker } = await boot();
    const frag = { ...named("fg", "web://example.com/#hero", "#t") };
    const fragView = viewProp("fv", "web://example.com/#hero2", "view", "#v");
    worker.answers.push({ decisions: [real(frag), real(fragView)] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(40);
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(ids(r.decisions).sort()).toEqual(["fg", "fv"]);
    handle.dispose();
  });

  it("U5: the real connector adds no decision scopes and no personalization on viewCacheWarm for an unconfigured config", async () => {
    const alloy = vi.fn(() => Promise.resolve());
    const connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy });
    await connector.init({});
    alloy.mockClear();
    await connector.handle({ seq: 1, type: "page_view", ts: 10, params: { page_location: "https://airlock.example/", page_title: "t", viewCacheWarm: true }, payload: {}, snapshot: {} });
    const call = alloy.mock.calls.find((c) => c[0] === "sendEvent");
    expect(call[1]).not.toHaveProperty("decisionScopes");
    expect(call[1].personalization).toBeUndefined();
  });

  it("U6: a later omitted view event after a fetch carries only its own deliveries, not the cached view (R2, still open)", async () => {
    const { handle, worker } = await boot();
    await cached(worker, viewProp("v-home", "home", "home view"));
    worker.answers.push({});
    const r = await handle.sendEvent(named_view("home"));
    expect(r.propositions).toEqual([]);
    expect(r.decisions).toEqual([]);
    expect(dom.els["#t"].textContent).toBe("orig");
    handle.dispose();
  });

  it("U7: per-event isolation: a false event and a later omitted event each return only their own data", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(jsonOffer("a1", "a"))] }, { decisions: [real(jsonOffer("b1", "b"))] });
    const first = await handle.sendEvent({ xdm: {}, renderDecisions: false });
    const second = await handle.sendEvent({ xdm: {} });
    expect(ids(first.propositions)).toEqual(["a1"]);
    expect(ids(second.propositions)).toEqual(["b1"]);
    expect(ids(second.decisions)).toEqual(["b1"]);
    handle.dispose();
  });

  it("U8: an omitted event returns a repeated id|scope once", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(jsonOffer("a1", "a")), real(jsonOffer("a1", "a")), real(jsonOffer("a1", "c"))] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.propositions.map((p) => `${p.id}|${p.scope}`)).toEqual(["a1|a", "a1|c"]);
    handle.dispose();
  });

  it("U9: a redirect for a view the event does not name never wins; the page-wide proposition still renders", async () => {
    const rd = viewRedirect("rd-other", "other");
    responseBody = handleBody(rd);
    const { handle, worker } = await boot();
    worker.answers.push({ fetch: true, decisions: [real(pageWide("pw", "#t", "personalized")), real(rd)] });
    await handle.sendEvent({ ...named_view("home"), renderDecisions: true });
    await tick(80);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(replace).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("C1: a configured boot honors a per-call true and sends the display even with sendDisplayEvent:false (inherited difference)", async () => {
    const { handle, worker } = await boot({ configured: true });
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true, personalization: { sendDisplayEvent: false } });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    expect(r.propositions.map((p) => [p.id, p.renderAttempted])).toEqual([["pw", true]]);
    expect(displays(worker)).toHaveLength(1);
    handle.dispose();
  });

  it("C2: a configured boot renders a fetched view for the bare applyPropositions({ viewName }) (069-01 difference)", async () => {
    const { handle, worker } = await boot({ configured: true });
    await cached(worker, viewProp("v-home", "home", "fetched", "#v"));
    await handle.applyPropositions({ viewName: "home" });
    expect(dom.els["#v"].textContent).toBe("fetched");
    handle.dispose();
  });

  it("C3: a configured boot with a false boot default renders only for true; omitted and false return data", async () => {
    for (const [flag, rendered] of [[true, true], [undefined, false], [false, false]]) {
      dom.els["#t"].textContent = "orig";
      const { handle, worker } = await boot({ configured: true });
      worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
      const r = await handle.sendEvent(flag === undefined ? { xdm: {} } : { xdm: {}, renderDecisions: flag });
      await tick(40);
      expect(dom.els["#t"].textContent, String(flag)).toBe(rendered ? "personalized" : "orig");
      expect(r.propositions[0].renderAttempted, String(flag)).toBe(rendered);
      handle.dispose();
    }
  });
});
