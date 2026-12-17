import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy, boot, createAlloyCommandBridge } from "../adapters/eds/index.js";

// Slice 071-28: on a CONFIGURED boot a direct sendEvent/push/pushCritical/composite call renders, fills a reserved box and
// reports exposure only with an explicit per-call `renderDecisions:true` (stock's default is false). Automatic capture
// (link clicks), out-of-event delivery and applyResponse keep the boot default. SYNTHETIC answers through the real
// bootAlloy/boot path: no capture, no real-SDK run, no acceptance credit. R28-* are RED at cca881b6; G28-* are green before and after.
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
const pageHtml = (id, html) => ({ id, scope: "__view__", scopeDetails: details(id, { eventToken: "t" }), items: [htmlItem(id, html)] });
const viewDom = (id, scope, selector, text) => ({ id, scope, scopeDetails: details(id, { scopeType: "view" }), items: [domAction(selector, text)] });
const real = (p) => ({ scope: p.scope, content: p });
const handleBody = (...props) => JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
const DISPLAY_TYPE = "decisioning.propositionDisplay";
const named_view = (name) => ({ xdm: { web: { webPageDetails: { viewName: name } } } });
const HTML = "<b>box</b>";

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.answers = []; this.pending = null; this.n = 0; Worker.last = this; Worker.all.push(this); }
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
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); this.emit({ type: "link-filters", modern: false, legacy: !!Worker.legacy }); }, 0);
    if (m.type === "link-filter") setTimeout(() => this.emit({ type: "link-filter-result", id: m.id, verdict: { result: "ok", xdm: Worker.legacy(m.xdm), data: m.data } }), 0);
    if (m.type === "event") {
      const xdm = (m.event.params && m.event.params.xdm) || {};
      const forDisplay = xdm.eventType === DISPLAY_TYPE && this.answers.length && this.answers[0].onDisplay;
      if (xdm.eventType === DISPLAY_TYPE && !forDisplay) { setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0); return; }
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
Worker.all = [];
Worker.legacy = null;

const fakeDom = () => {
  const mk = () => ({ nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} });
  const els = { "#t": mk(), "#v": mk() };
  const listeners = [];
  const styles = [];
  const document = {
    cookie: "",
    querySelectorAll: (sel) => (els[sel] ? [els[sel]] : []),
    addEventListener: (type, fn) => { if (type === "click") listeners.push(fn); },
    removeEventListener() {},
    documentElement: { appendChild: (s) => styles.push(s) },
    createElement: () => ({ remove() {} }),
    getElementById: () => null,
  };
  return { els, document, listeners, styles };
};

const tick = (ms = 50) => new Promise((r) => setTimeout(r, ms));
let unhandled;
let responseBody;
let replace;
let dom;
let diag;
let decs;
const onUnhandled = (e) => { unhandled.push(e); };
beforeEach(() => {
  unhandled = [];
  diag = [];
  decs = [];
  Worker.all = [];
  Worker.legacy = null;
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

const handleFor = (fill) => Promise.resolve({ id: "r1", fill, release() {} });
const emitRef = (emit) => ({ accepts: () => true, emit });
// Configured boot; the boot `renderDecisions` option is omitted unless given, so it defaults to true.
const boot1 = async ({ fill, emit, ...extra } = {}) => {
  const reservedPlacements = fill ? { __view__: handleFor(fill) } : undefined;
  const handle = await bootAlloy(entry({
    consent: OPEN,
    onDiagnostic: (rec) => diag.push(rec),
    onDecisions: (p) => decs.push(...p),
    ...(reservedPlacements ? { reservedPlacements } : {}),
    ...(emit ? { compositeEmit: emitRef(emit) } : {}),
    ...extra,
  }));
  return { handle, worker: Worker.last };
};
const bootUnconfigured = async () => {
  const handle = await bootAlloy(entry({ consent: OPEN, onDiagnostic: (rec) => diag.push(rec) }));
  return { handle, worker: Worker.last };
};
const sentEvents = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const isDisplay = (e) => !!(e.params && e.params.xdm && e.params.xdm.eventType === DISPLAY_TYPE);
const displays = (worker) => sentEvents(worker).filter(isDisplay);
const attempted = (r) => Object.fromEntries(r.propositions.map((p) => [p.id, p.renderAttempted]));

const CALLS = {
  sendEvent: (h, extra) => h.sendEvent({ xdm: {}, ...extra }),
  push: (h, extra) => h.push({ event: "page_view", xdm: {}, ...extra }),
  pushCritical: (h, extra) => h.pushCritical({ event: "page_view", xdm: {}, ...extra }),
};
const run = async (name, handle, extra) => {
  const r = await CALLS[name](handle, extra);
  await tick(70);
  return r;
};
const exposures = () => diag.filter((d) => d.disposition === "exposure-dropped").length;

describe("071-28 RED: a configured direct call without renderDecisions:true makes no DOM mutation", () => {
  for (const name of ["sendEvent", "push", "pushCritical"]) {
    it(`R28-${name === "sendEvent" ? 1 : name === "push" ? 2 : 3}: ${name} with the flag omitted renders nothing, sends no display, keeps the data`, async () => {
      const { handle, worker } = await boot1();
      worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
      const r = await run(name, handle);
      expect(dom.els["#t"].textContent).toBe("orig");
      expect(displays(worker)).toHaveLength(0);
      expect(decs.map((p) => p.id)).toEqual(["pw"]);
      if (name === "sendEvent") expect(attempted(r)).toEqual({ pw: false });
      handle.dispose();
    });
  }

  it("R28-4: composite window.airlock.push and pushCritical with the flag omitted render nothing", async () => {
    for (const name of ["push", "pushCritical"]) {
      dom = fakeDom();
      vi.stubGlobal("document", dom.document);
      await boot({ connectors: [entry({ consent: OPEN, onDecisions: () => {} })] }, { onDiagnostic: (rec) => diag.push(rec) });
      const worker = Worker.last;
      worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
      window.airlock[name]({ event: "page_view", xdm: {} });
      await tick(80);
      expect(dom.els["#t"].textContent).toBe("orig");
      expect(displays(worker)).toHaveLength(0);
      window.airlock.dispose();
    }
  });

  it("R28-5: a warm named-view push with the flag omitted renders no view, sends no display, reports the cached view unrendered", async () => {
    const vw = viewDom("vw", "home", "#v", "view");
    responseBody = handleBody(vw);
    const { handle, worker } = await boot1();
    worker.answers.push({ fetch: true, decisions: [real(vw)] });
    await handle.sendEvent({ ...named_view("home") }); // cold: fetch fills the view cache
    await tick(60);
    expect(dom.els["#v"].textContent).toBe("orig");
    const before = displays(worker).length;
    const r = await handle.sendEvent({ ...named_view("home") }); // warm
    await tick(60);
    expect(dom.els["#v"].textContent).toBe("orig");
    expect(displays(worker).length).toBe(before);
    expect(attempted(r).vw).toBe(false);
    handle.dispose();
  });

  describe("R28-6: a reserved box is neither filled nor reported unless the call says renderDecisions:true", () => {
    for (const flag of [undefined, false]) {
      for (const name of ["sendEvent", "push", "pushCritical"]) {
        it(`${name}, renderDecisions ${flag === undefined ? "omitted" : "false"}: no fill, no exposure, decision still delivered`, async () => {
          const fill = vi.fn();
          const emit = vi.fn();
          const { handle, worker } = await boot1({ fill, emit });
          worker.answers.push({ decisions: [real(pageHtml("rb", HTML))] });
          await run(name, handle, flag === undefined ? {} : { renderDecisions: flag });
          expect(fill).not.toHaveBeenCalled();
          expect(emit).not.toHaveBeenCalled();
          expect(decs.map((p) => p.id)).toEqual(["rb"]);
          handle.dispose();
        });
      }
    }

    for (const flag of [undefined, false]) {
      it(`composite push and pushCritical, renderDecisions ${flag === undefined ? "omitted" : "false"}: no fill and no exposure attempt`, async () => {
        for (const name of ["push", "pushCritical"]) {
          diag = [];
          const fill = vi.fn();
          await boot({ connectors: [entry({ consent: OPEN, onDecisions: () => {} })] }, { reservedPlacements: { __view__: handleFor(fill) }, onDiagnostic: (rec) => diag.push(rec) });
          Worker.last.answers.push({ decisions: [real(pageHtml("rb", HTML))] });
          window.airlock[name]({ event: "page_view", xdm: {}, ...(flag === undefined ? {} : { renderDecisions: flag }) });
          await tick(80);
          expect(fill, name).not.toHaveBeenCalled();
          expect(exposures(), name).toBe(0);
          window.airlock.dispose();
        }
      });
    }

    it("the command bridge (explicit renderDecisions:false) neither fills nor reports", async () => {
      const fill = vi.fn();
      const emit = vi.fn();
      const { handle, worker } = await boot1({ fill, emit });
      worker.answers.push({ decisions: [real(pageHtml("rb", HTML))] });
      await createAlloyCommandBridge(handle, { onDiagnostic: () => {} })("sendEvent", { xdm: {} });
      await tick(70);
      expect(fill).not.toHaveBeenCalled();
      expect(emit).not.toHaveBeenCalled();
      handle.dispose();
    });
  });

  it("R28-7: a page-wide redirect on a flagless direct call does not navigate and renders nothing else", async () => {
    const { handle, worker } = await boot1();
    worker.answers.push({ decisions: [real(pageRedirect("rd", "https://redirect.example/a")), real(pageWide("pw", "#t", "personalized"))] });
    await run("sendEvent", handle);
    expect(replace).not.toHaveBeenCalled();
    expect(dom.els["#t"].textContent).toBe("orig");
    handle.dispose();
  });
});

describe("071-28 GREEN guards: behavior kept before and after", () => {
  it("G28-a: renderDecisions:false does not render", async () => {
    const { handle, worker } = await boot1();
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await run("sendEvent", handle, { renderDecisions: false });
    expect(dom.els["#t"].textContent).toBe("orig");
    expect(displays(worker)).toHaveLength(0);
    handle.dispose();
  });

  it("G28-b: explicit true renders on sendEvent, push and pushCritical, and on the composite", async () => {
    for (const name of ["sendEvent", "push", "pushCritical"]) {
      dom.els["#t"].textContent = "orig";
      const { handle, worker } = await boot1();
      worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
      await run(name, handle, { renderDecisions: true });
      expect(dom.els["#t"].textContent, name).toBe("personalized");
      handle.dispose();
    }
    for (const name of ["push", "pushCritical"]) {
      dom.els["#t"].textContent = "orig";
      await boot({ connectors: [entry({ consent: OPEN, onDecisions: () => {} })] }, { onDiagnostic: () => {} });
      Worker.last.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
      window.airlock[name]({ event: "page_view", xdm: {}, renderDecisions: true });
      await tick(80);
      expect(dom.els["#t"].textContent, `composite ${name}`).toBe("personalized");
      window.airlock.dispose();
    }
  });

  it("G28-b2: explicit true with a page-wide redirect still navigates (071-27 unchanged)", async () => {
    const { handle, worker } = await boot1();
    worker.answers.push({ decisions: [real(pageRedirect("rd", "https://redirect.example/a")), real(pageWide("pw", "#t", "personalized"))] });
    await run("sendEvent", handle, { renderDecisions: true });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(dom.els["#t"].textContent).toBe("orig");
    handle.dispose();
  });

  it("G28-c: explicit true fills the reserved box once and reports exposure once; so do push, pushCritical, the composite and the bridge with true", async () => {
    for (const via of ["sendEvent", "push", "pushCritical", "bridge"]) {
      const fill = vi.fn();
      const emit = vi.fn();
      const { handle, worker } = await boot1({ fill, emit });
      worker.answers.push({ decisions: [real(pageHtml("rb", HTML))] });
      if (via === "bridge") await createAlloyCommandBridge(handle, { onDiagnostic: () => {} })("sendEvent", { xdm: {}, renderDecisions: true });
      else await run(via, handle, { renderDecisions: true });
      await tick(70);
      expect(fill, via).toHaveBeenCalledTimes(1);
      expect(fill).toHaveBeenCalledWith(HTML);
      expect(emit, via).toHaveBeenCalledTimes(1);
      handle.dispose();
    }
    for (const name of ["push", "pushCritical"]) {
      diag = [];
      const fill = vi.fn();
      await boot({ connectors: [entry({ consent: OPEN, onDecisions: () => {} })] }, { reservedPlacements: { __view__: handleFor(fill) }, onDiagnostic: (rec) => diag.push(rec) });
      Worker.last.answers.push({ decisions: [real(pageHtml("rb", HTML))] });
      window.airlock[name]({ event: "page_view", xdm: {}, renderDecisions: true });
      await tick(80);
      expect(fill, `composite ${name}`).toHaveBeenCalledTimes(1);
      expect(exposures(), `composite ${name}`).toBe(1);
      window.airlock.dispose();
    }
  });

  const click = () => {
    const a = { nodeType: 1, nodeName: "A", tagName: "A", href: "https://other.example/x", textContent: "go", innerText: "go", parentNode: null, childNodes: [], getAttribute: () => null };
    for (const l of dom.listeners) l({ target: a });
  };

  it("G28-d: automatic link-click capture keeps the boot default (renders by default, not with boot renderDecisions:false)", async () => {
    for (const bootDefault of [undefined, false]) {
      dom = fakeDom();
      vi.stubGlobal("document", dom.document);
      const { handle, worker } = await boot1(bootDefault === false ? { renderDecisions: false } : {});
      worker.sticky = { decisions: [real(pageWide("pw", "#t", "personalized"))] };
      click();
      await tick(90);
      expect(sentEvents(worker).length).toBeGreaterThan(0);
      expect(dom.els["#t"].textContent, String(bootDefault)).toBe(bootDefault === false ? "orig" : "personalized");
      handle.dispose();
    }
  });

  it("G28-e: a renderless notification and the unconfigured per-call rule keep their behavior", async () => {
    const note = { xdm: { eventType: DISPLAY_TYPE, _experience: { decisioning: { propositions: [{ id: "x", scope: "__view__", scopeDetails: details("x") }], propositionEventType: { display: 1 } } } } };
    let r = await boot1();
    r.worker.answers.push({ onDisplay: true, decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await r.handle.sendEvent(note);
    await tick(60);
    // 071-49: the cold notification now queries and returns the answer like stock; the configured boot is not a render default
    expect(dom.els["#t"].textContent).toBe("orig");
    dom.els["#t"].textContent = "orig";
    r.worker.answers.push({ onDisplay: true, decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await r.handle.sendEvent({ ...note, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    r.handle.dispose();
    dom.els["#t"].textContent = "orig";
    const u = await bootUnconfigured();
    u.worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await u.handle.sendEvent({ xdm: {} });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("orig");
    u.worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await u.handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    u.handle.dispose();
  });

  it("G28-e2: applyPropositions on a configured boot still renders the passed proposition", async () => {
    const r = await boot1();
    await r.handle.applyPropositions({ propositions: [pageWide("pw", "#t", "applied")] });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("applied");
    r.handle.dispose();
  });

  it("G28-f: boot renderDecisions:false plus explicit per-call true renders, and the descriptor posted to the chamber carries no extra field", async () => {
    const { handle, worker } = await boot1({ renderDecisions: false });
    worker.answers.push({ decisions: [real(pageWide("pw", "#t", "personalized"))] });
    await handle.sendEvent({ xdm: {}, renderDecisions: true });
    await tick(60);
    expect(dom.els["#t"].textContent).toBe("personalized");
    const sent = sentEvents(worker)[0];
    expect(Object.keys(sent).sort()).toEqual(["params", "type"].filter((k) => k in sent).sort());
    expect(JSON.stringify(sent)).not.toMatch(/origin|direct/);
    handle.dispose();
  });

  it("G28-g: collectEvent from a real ruleset subscriber callback keeps stock descriptor and result on configured boot", async () => {
    const { handle, worker } = await boot1();
    // 071-37: stock would have queried before this display; deliver that query exchange so the host cache is warm.
    worker.fire();
    await tick(30);
    const sentMeta = [{ id: "rs1", scope: "__view__", scopeDetails: details("rs1") }];
    let collect;
    await handle.subscribeRulesetItems({
      callback: (_r, collectEvent) => { collect = collectEvent("display", sentMeta); },
    });
    worker.emit({
      type: "decisions",
      decisions: [{
        channel: "ruleset-items",
        scope: "__view__",
        content: { id: "rs-seed", scope: "__view__", scopeDetails: details("rs-seed"), items: [htmlItem("rs-seed", HTML)] },
      }],
    });
    await tick(70);
    expect(collect).toBeDefined();
    const result = await collect;
    await tick(70);
    expect(result).toEqual({ propositions: [], decisions: [], destinations: [] });
    const sent = sentEvents(worker).filter((e) => e.params && e.params.xdm && e.params.xdm.eventType === DISPLAY_TYPE);
    expect(sent).toHaveLength(1);
    expect(Object.keys(sent[0]).sort()).toEqual(["params", "type"]);
    expect(sent[0]).toEqual({
      type: "page_view",
      params: {
        documentUnloading: true,
        xdm: {
          eventType: DISPLAY_TYPE,
          _experience: { decisioning: { propositions: sentMeta, propositionEventType: { display: 1 } } },
        },
      },
    });
    handle.dispose();
  });

  it("G28-h: a decisions message with no event in flight keeps the boot default, reserved fill included", async () => {
    const fill = vi.fn();
    const { handle, worker } = await boot1({ fill });
    worker.emit({ type: "decisions", decisions: [real(pageHtml("rb", HTML))] });
    await tick(60);
    expect(fill).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it("G28-i: automatic capture still fills the reserved box and reports exposure, with boot default true and with boot renderDecisions:false", async () => {
    for (const bootDefault of [undefined, false]) {
      dom = fakeDom();
      vi.stubGlobal("document", dom.document);
      const fill = vi.fn();
      const emit = vi.fn();
      const { handle, worker } = await boot1({ fill, emit, ...(bootDefault === false ? { renderDecisions: false } : {}) });
      worker.sticky = { decisions: [real(pageHtml("rb", HTML))] };
      click();
      await tick(90);
      expect(fill, String(bootDefault)).toHaveBeenCalledTimes(1);
      expect(emit, String(bootDefault)).toHaveBeenCalledTimes(1);
      handle.dispose();
    }
  });

  it("G28-j (071-49): a flagless cold notification returns the answer unrendered on a configured boot; renderDecisions:true fills", async () => {
    const fill = vi.fn();
    const { handle, worker } = await boot1({ fill });
    worker.answers.push({ onDisplay: true, decisions: [real(pageHtml("rb", HTML))] });
    await handle.sendEvent({ xdm: { eventType: DISPLAY_TYPE, _experience: { decisioning: { propositions: [{ id: "x", scope: "__view__", scopeDetails: details("x") }], propositionEventType: { display: 1 } } } } });
    await tick(70);
    expect(fill).not.toHaveBeenCalled();
    worker.answers.push({ onDisplay: true, decisions: [real(pageHtml("rb", HTML))] });
    await handle.sendEvent({ renderDecisions: true, xdm: { eventType: DISPLAY_TYPE, _experience: { decisioning: { propositions: [{ id: "x", scope: "__view__", scopeDetails: details("x") }], propositionEventType: { display: 1 } } } } });
    await tick(70);
    expect(fill).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it("G28-k: a direct sendEvent that renders still ends prehiding (071-116: a flagless one never starts it)", async () => {
    const { handle, worker } = await boot1({ prehidingStyle: "body{opacity:0}" });
    worker.answers.push({ decisions: [] });
    const removed = vi.fn();
    // The element exists only once a rendering event has hidden the page.
    let hidden = false;
    dom.document.createElement = () => { hidden = true; return {}; };
    dom.document.getElementById = () => (hidden ? { remove: removed } : null);
    await handle.sendEvent({ xdm: {} });
    await tick(60);
    expect(removed).not.toHaveBeenCalled();
    worker.answers.push({ decisions: [] });
    await handle.sendEvent({ renderDecisions: true, xdm: {} });
    await tick(60);
    expect(removed).toHaveBeenCalled();
    handle.dispose();
  });

  // 071-116 (review F1): stock hides only inside a personalization fetch (a cold cache, or a query-carrying call), never for a warm event
  // and never for a link click, so the chamber must not re-hide the page for those.
  it("R116-a: a warm rendering event and an automatic link click do not hide the page; a cold rendering event does", async () => {
    const vw = viewDom("vw", "home", "#v", "view");
    responseBody = handleBody(vw);
    const { handle, worker } = await boot1({ prehidingStyle: "body{opacity:0}" });
    let created = 0;
    dom.document.createElement = () => { created += 1; return { remove() {} }; };
    worker.answers.push({ fetch: true, decisions: [real(vw)] });
    await handle.sendEvent({ renderDecisions: true, ...named_view("home") }); // cold: hides
    await tick(60);
    expect(created).toBe(1);
    await handle.sendEvent({ renderDecisions: true, ...named_view("home") }); // warm: stock sends no request and hides nothing
    await tick(60);
    expect(created).toBe(1);
    handle.dispose();
    dom = fakeDom();
    vi.stubGlobal("document", dom.document);
    const fresh = await boot1({ prehidingStyle: "body{opacity:0}" });
    created = 0;
    dom.document.createElement = () => { created += 1; return { remove() {} }; };
    fresh.worker.sticky = { decisions: [] };
    click(); // cold automatic link click: stock link clicks never hide
    await tick(90);
    expect(sentEvents(fresh.worker).length).toBeGreaterThan(0);
    expect(created).toBe(0);
    fresh.handle.dispose();
  });

  it("R116-b: an automatic link click never hides, even when a link filter rewrites or deletes its eventType", async () => {
    for (const rewrite of [(x) => { x.eventType = "custom.click"; }, (x) => { delete x.eventType; }]) {
      dom = fakeDom();
      vi.stubGlobal("document", dom.document);
      Worker.legacy = (x) => { const c = { ...x }; rewrite(c); return c; };
      const b = await boot1({ prehidingStyle: "body{opacity:0}" });
      let created = 0;
      dom.document.createElement = () => { created += 1; return { remove() {} }; };
      b.worker.sticky = { decisions: [] };
      click();
      await tick(90);
      expect(sentEvents(b.worker).length).toBeGreaterThan(0);
      expect(created).toBe(0);
      b.handle.dispose();
    }
  });

  it("R116-c: a direct rendering sendEvent carrying a linkClicks eventType hides once on a cold boot, as stock", async () => {
    const { handle, worker } = await boot1({ prehidingStyle: "body{opacity:0}" });
    let created = 0;
    dom.document.createElement = () => { created += 1; return { remove() {} }; };
    worker.sticky = { decisions: [] };
    await handle.sendEvent({ renderDecisions: true, xdm: { eventType: "web.webInteraction.linkClicks" } });
    await tick(60);
    expect(created).toBe(1);
    handle.dispose();
  });

  it("R116-d: a rendering event never hides the page when the page set consent to denied (stock showContainers)", async () => {
    const handle = await bootAlloy(entry({ consent: { analytics_storage: "denied", personalization: "denied" }, prehidingStyle: "body{opacity:0}", onDiagnostic: () => {}, onDecisions: () => {} }));
    let created = 0;
    dom.document.createElement = () => { created += 1; return { remove() {} }; };
    await handle.sendEvent({ renderDecisions: true, xdm: { eventType: "web.webpagedetails.pageViews" } });
    await tick(60);
    expect(created).toBe(0);
    handle.dispose();
  });

  it("G28-l: a composite non-page_view push never reaches the alloy handle", async () => {
    await boot({ connectors: [entry({ consent: OPEN, onDecisions: () => {} })] }, { onDiagnostic: () => {} });
    const worker = Worker.last;
    const before = sentEvents(worker).length;
    window.airlock.push({ event: "purchase", value: 1 });
    await tick(60);
    expect(sentEvents(worker).length).toBe(before);
    window.airlock.dispose();
  });
});
