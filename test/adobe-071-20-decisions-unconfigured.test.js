import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-20 (SR-03.1/.2, SR-09.6 residual, hermetic): stock's sendEvent result carries the propositions and decisions the fetched
// Edge answer carried, whether or not the page configured personalization (`createFetchDataHandler.js:82-87,132-146`). A fake Worker
// plays back the chamber's `decisions` + `result` messages through the production adapter. SYNTHETIC answers: no capture, no real-SDK
// run, no acceptance credit. Rendering on unconfigured boots stays off (owner Open decision, frame D2 / R1): R6/R7 are hold guards.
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

const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", ...extra });
const json = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: { content: { a: 1 } } }] });
const VIEW = { id: "v1", scope: "__view__", scopeDetails: { decisionProvider: "TGT", activity: { id: "act-v1" }, characteristics: { scopeType: "view" } }, items: [{ id: "vi", schema: `${NS}dom-action`, data: { type: "setText", selector: "#t", content: "x" } }] };
const real = (p) => ({ scope: p.scope, content: p });
const rs = (p) => ({ scope: p.scope, content: p, channel: "ruleset-items" });
const dest = (content) => ({ scope: null, content, channel: "destinations" });
const A = { url: "https://dest.example/a" };
const DISPLAY = { eventType: "decisioning.propositionDisplay" };
const BOX = { placements: [{ scope: "__view__", selector: "#v", minHeight: 0 }] };

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.answers = []; Worker.last = this; }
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
        if (a.decisions) this.emit({ type: "decisions", decisions: a.decisions });
        this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] });
      }, 0);
    }
  }
}

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
let unhandled;
const onUnhandled = (e) => { unhandled.push(e); };
beforeEach(() => {
  unhandled = [];
  renderSpy.mockClear();
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.unstubAllGlobals(); });

// Unconfigured boots (no placements, no reservedPlacements, no onDecisions) are the 071-20 subject; `configured` adds a placement and a sink.
const boot = async ({ configured = false, ...extra } = {}) => {
  const diags = [];
  const sunk = [];
  const base = configured ? { ...BOX, onDecisions: (p) => sunk.push(...p) } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, onDiagnostic: (d) => diags.push(d), ...base, ...extra }));
  return { handle, diags, sunk, worker: Worker.last };
};
const decisionDiags = (diags) => diags.filter((d) => d.kind === "decisions");
const ids = (list) => list.map((p) => p.id);

describe("071-20 SR-03.1/.2: real decisions reach the sendEvent result on an unconfigured boot", () => {
  it("R1: one page-wide proposition resolves in propositions (renderAttempted false) and decisions (no flag), with no diagnostics", async () => {
    const { handle, worker, diags } = await boot();
    worker.answers.push({ decisions: [real(json("a1", "a"))] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.propositions).toHaveLength(1);
    expect(r.propositions[0]).toMatchObject({ id: "a1", scope: "a", renderAttempted: false });
    expect(r.decisions).toHaveLength(1);
    expect(r.decisions[0]).toMatchObject({ id: "a1", scope: "a" });
    expect(r.decisions[0]).not.toHaveProperty("renderAttempted");
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });

  it("R2: a __view__ proposition from the fetched answer is returned as data", async () => {
    const { handle, worker, diags } = await boot();
    worker.answers.push({ decisions: [real(VIEW)] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(ids(r.propositions)).toEqual(["v1"]);
    expect(r.propositions[0].renderAttempted).toBe(false);
    expect(ids(r.decisions)).toEqual(["v1"]);
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });

  it("R3: several scopes keep their order and a repeated id|scope is returned once", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(json("a1", "a")), real(json("b1", "b")), real(json("a1", "a")), real(json("a1", "c"))] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.propositions.map((p) => `${p.id}|${p.scope}`)).toEqual(["a1|a", "b1|b", "a1|c"]);
    expect(r.decisions.map((p) => `${p.id}|${p.scope}`)).toEqual(["a1|a", "b1|b", "a1|c"]);
    handle.dispose();
  });

  it("R4: two events each resolve with their own item and never the other's", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(json("a1", "a"))] }, { decisions: [real(json("b1", "b"))] });
    const first = await handle.sendEvent({ xdm: { n: 1 } });
    const second = await handle.sendEvent({ xdm: { n: 2 } });
    expect(ids(first.propositions)).toEqual(["a1"]);
    expect(ids(first.decisions)).toEqual(["a1"]);
    expect(ids(second.propositions)).toEqual(["b1"]);
    expect(ids(second.decisions)).toEqual(["b1"]);
    handle.dispose();
  });

  it("R5: a mixed answer delivers real decisions, destinations and ruleset items on one boot", async () => {
    const { handle, worker, diags } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    worker.answers.push({ decisions: [rs(json("p1", "s1")), dest(A), real(json("a1", "a"))] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0][0].propositions)).toEqual(["p1"]);
    expect(ids(r.propositions)).toEqual(["a1"]);
    expect(ids(r.decisions)).toEqual(["a1"]);
    expect(r.destinations).toEqual([A]);
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });
});

describe("071-20 R1-hold guards (data-only on unconfigured boots; owner Open decision, not parity)", () => {
  it("R6: an explicit per-event renderDecisions:true returns the data, renders nothing and stays silent", async () => {
    const { handle, worker, diags } = await boot();
    worker.answers.push({ decisions: [real(json("a1", "a"))] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    expect(ids(r.propositions)).toEqual(["a1"]);
    expect(r.propositions[0].renderAttempted).toBe(false);
    expect(ids(r.decisions)).toEqual(["a1"]);
    expect(renderSpy).not.toHaveBeenCalled();
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });

  it("R7: a boot-level renderDecisions:true returns the data, renders nothing and stays silent", async () => {
    const { handle, worker, diags } = await boot({ renderDecisions: true });
    worker.answers.push({ decisions: [real(json("a1", "a"))] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(ids(r.propositions)).toEqual(["a1"]);
    expect(r.propositions[0].renderAttempted).toBe(false);
    expect(ids(r.decisions)).toEqual(["a1"]);
    expect(renderSpy).not.toHaveBeenCalled();
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });
});

describe("071-20 guards that hold before and after the change", () => {
  it("G1: a configured boot resolves its propositions and feeds onDecisions as today", async () => {
    const { handle, worker, sunk } = await boot({ configured: true });
    worker.answers.push({ decisions: [real(json("a1", "a"))] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(ids(r.propositions)).toEqual(["a1"]);
    expect(ids(r.decisions)).toEqual(["a1"]);
    expect(ids(sunk)).toEqual(["a1"]);
    handle.dispose();
  });

  it("G2: a configured boot with onDecisions receives the same propositions and the result is unchanged", async () => {
    const seen = [];
    const { handle, worker } = await boot({ onDecisions: (p) => seen.push(...p) });
    worker.answers.push({ decisions: [real(json("a1", "a"))] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(ids(seen)).toEqual(["a1"]);
    expect(ids(r.propositions)).toEqual(["a1"]);
    expect(ids(r.decisions)).toEqual(["a1"]);
    handle.dispose();
  });

  it("G4: non-array decisions payloads never throw, call nobody and leave no diagnostic on unconfigured and configured boots", async () => {
    for (const configured of [false, true]) {
      const { handle, worker, diags, sunk } = await boot({ configured });
      const cb = vi.fn();
      await handle.subscribeRulesetItems({ callback: cb });
      for (const junk of [null, undefined, "x", 5]) { worker.emit({ type: "decisions", decisions: junk }); await tick(5); }
      expect(cb).not.toHaveBeenCalled();
      expect(sunk).toEqual([]);
      expect(decisionDiags(diags)).toEqual([]);
      handle.dispose();
    }
    expect(unhandled).toEqual([]);
  });

  it("G5: a decisions message after the event settled is dropped silently and renders nothing", async () => {
    const { handle, worker, diags } = await boot();
    worker.answers.push({});
    await handle.sendEvent({ xdm: {} });
    worker.emit({ type: "decisions", decisions: [real(json("late", "a"))] });
    await tick(10);
    expect(decisionDiags(diags)).toEqual([]);
    expect(renderSpy).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G6: a destinations-only answer still resolves empty propositions and decisions beside the destinations", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [dest(A)] });
    expect(await handle.sendEvent({ xdm: {} })).toEqual({ propositions: [], decisions: [], destinations: [A] });
    handle.dispose();
  });

  it("G8: an unconfigured display notification that sends no query (explicit defaultPersonalizationEnabled:false) collects nothing even when the answer carries a real decision", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(json("n1", "x"))] });
    const r = await handle.sendEvent({ xdm: DISPLAY, personalization: { defaultPersonalizationEnabled: false } });
    expect(r).toEqual({ propositions: [], decisions: [], destinations: [] });
    expect(worker.messages.filter((m) => m.type === "event")).toHaveLength(1);
    handle.dispose();
  });

  it("G8b (071-49, reverses the cold half of base G8): a COLD page display notification now collects the answer, as stock returns the query's propositions", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [real(json("n1", "x"))] });
    const r = await handle.sendEvent({ xdm: DISPLAY });
    expect(r.propositions.map((p) => p.id)).toEqual(["n1"]);
    expect(worker.messages.filter((m) => m.type === "event")).toHaveLength(1);
    handle.dispose();
  });
});
