import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Follow-up to 064-32 AC3 (hermetic, SYNTHETIC answers; no capture, not live parity). A fake Worker plays back the chamber's
// `decisions` + `result` messages through the production adapter (queue, decision delivery, view cache, sink, result).
// Pinned stock Alloy 2.31.1 treats a `decisioning.proposition*` sendEvent that passes scopes/surfaces/a default as any other
// event: its `onBeforeEvent` does not look at the event type, so the query is sent and the answer reaches the page.
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const json = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: { content: { a: 1 } } }] });
const DISPLAY = { eventType: "decisioning.propositionDisplay" };

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.n = 0; this.answers = []; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") {
      const a = this.answers.shift() || {};
      setTimeout(() => {
        this.n += 1;
        this.emit({ type: "intercepted-fetch", id: `f${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        if (a.decisions) this.emit({ type: "decisions", decisions: a.decisions });
        this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] });
      }, 0);
    }
  }
}

beforeEach(() => {
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => vi.unstubAllGlobals());

const boot = async (extra = {}) => {
  const sunk = [];
  const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false, onDecisions: (p) => sunk.push(...p), ...extra });
  return { handle, sunk, worker: Worker.last };
};

describe("064-32 follow-up: a query-bearing notification-shaped push delivers its decisions", () => {
  it("resolves { propositions, decisions } and feeds onDecisions, as an ordinary event does", async () => {
    const { handle, sunk, worker } = await boot();
    worker.answers.push({ decisions: [{ scope: "x", content: json("q1", "x") }] });
    const r = await handle.sendEvent({ xdm: DISPLAY, decisionScopes: ["x"] });
    expect(r.propositions).toEqual([{ ...json("q1", "x"), renderAttempted: false }]);
    expect(r.decisions).toEqual([json("q1", "x")]);
    expect(sunk.map((p) => p.id)).toEqual(["q1"]);
  });

  it("honours a per-call renderDecisions:true: the answer is collected on the renderer path (no sink-only shortcut)", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [{ scope: "x", content: json("q2", "x") }] });
    const r = await handle.sendEvent({ xdm: DISPLAY, personalization: { surfaces: ["web://s/#a"] }, renderDecisions: true });
    expect(r.propositions.map((p) => p.id)).toEqual(["q2"]);
  });

  const sent = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event.params);

  it("a page-origin query-less notification is an ordinary event: it returns the answer and feeds onDecisions, once", async () => {
    const { handle, sunk, worker } = await boot();
    worker.answers.push({ decisions: [{ scope: "__view__", content: json("n1", "__view__") }] });
    const r = await handle.sendEvent({ xdm: DISPLAY });
    expect(r.propositions).toEqual([{ ...json("n1", "__view__"), renderAttempted: false }]);
    expect(r.decisions).toEqual([json("n1", "__view__")]);
    expect(sunk.map((p) => p.id)).toEqual(["n1"]);
    expect(sent(worker)).toHaveLength(1);
  });

  it("a page cannot mark its own event as internal: the private hint never reaches the chamber from a page call", async () => {
    const { handle, worker } = await boot();
    await handle.sendEvent({ xdm: DISPLAY, internalNotification: true });
    handle.push({ event: "page_view", xdm: DISPLAY, internalNotification: true });
    await handle.sendEvent({ xdm: DISPLAY });
    expect(sent(worker)).toHaveLength(3);
    for (const p of sent(worker)) expect(p.internalNotification).toBeUndefined();
  });

  it("a page-origin notification with defaultPersonalizationEnabled:false returns nothing, as an explicit page choice", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [] });
    const r = await handle.sendEvent({ xdm: DISPLAY, personalization: { defaultPersonalizationEnabled: false } });
    expect(r).toEqual({ propositions: [], decisions: [] });
    expect(sent(worker)[0].personalization).toEqual({ defaultPersonalizationEnabled: false });
  });

  it("keeps the host's own redirect display notification internal: marked for the chamber, no result, sent once", async () => {
    const replaced = [];
    vi.stubGlobal("window", { location: { replace: (u) => replaced.push(u) } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }) });
    const { handle, worker } = await boot({ redirectDisplayTimeoutMs: 2000 });
    const redirect = { id: "rp", scope: "__view__", scopeDetails: { decisionProvider: "TGT", activity: { id: "a" }, characteristics: { scopeType: "view" } }, items: [{ id: "i", schema: `${NS}redirect-item`, data: { content: "https://redirect.example/x" } }] };
    await handle.applyPropositions({ propositions: [redirect] });
    await new Promise((r) => setTimeout(r, 60));
    const events = sent(worker);
    expect(events).toHaveLength(1);
    expect(events[0].xdm.eventType).toBe("decisioning.propositionDisplay");
    expect(events[0].internalNotification).toBe(true);
    expect(events[0].documentUnloading).toBe(true);
  });

  it("keeps a host-built click interact internal: a decorated element's click is sent once, marked, with no display or query", async () => {
    let onClick;
    const attrs = {};
    const el = { nodeType: 1, tagName: "DIV", innerHTML: "", parentNode: null, getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute() {}, matches: () => false };
    vi.stubGlobal("window", { location: { href: "https://site/p" } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [el], getElementById: () => null, addEventListener: (t, fn) => { if (t === "click") onClick = fn; }, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }) });
    const { handle, worker } = await boot({ autoCollectPropositionInteractions: { TGT: "always" } });
    const prop = { id: "dp", scope: "s", scopeDetails: { decisionProvider: "TGT", activity: { id: "a" } }, items: [{ id: "di", schema: `${NS}dom-action`, data: { type: "setAttribute", selector: "#z", content: { title: "t" } } }] };
    await handle.applyPropositions({ propositions: [prop] });
    await new Promise((r) => setTimeout(r, 60));
    const before = sent(worker).length;
    onClick({ target: el });
    await new Promise((r) => setTimeout(r, 60));
    const events = sent(worker).slice(before);
    const clicks = events.filter((e) => e.xdm && e.xdm.eventType === "decisioning.propositionInteract");
    expect(clicks).toHaveLength(1);
    expect(clicks[0].internalNotification).toBe(true);
    expect(clicks[0].decisionScopes).toBeUndefined();
  });
});
