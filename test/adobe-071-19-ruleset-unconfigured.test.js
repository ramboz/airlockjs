import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-19 (SR-09.6 / d4, hermetic): stock's rules engine delivers ruleset items to `subscribeRulesetItems` subscribers whenever
// an event carries a personalization query, with or without personalization placements configured. The chamber already ships those
// items to the host as `ruleset-items` entries on every boot; the host dropped them when personalization is unconfigured.
// A fake Worker plays back the chamber's `decisions` + `result` messages through the production adapter. SYNTHETIC, no SDK, no
// capture, no acceptance credit.
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const SCHEMA_A = `${NS}json-content-item`;
const SCHEMA_B = `${NS}html-content-item`;
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", ...extra });
const prop = (id, scope, schemas = [SCHEMA_A]) => ({ id, scope, items: schemas.map((schema, n) => ({ id: `${id}-i${n}`, schema, data: {} })) });
const rs = (p) => ({ scope: p.scope, content: p, channel: "ruleset-items" });
const marker = { scope: null, content: null, channel: "ruleset-items" };
const dest = (content) => ({ scope: null, content, channel: "destinations" });
const VIEW = { scope: "__view__", content: { id: "v1", scope: "__view__", items: [{ id: "vi", schema: `${NS}dom-action`, data: { type: "setText", selector: "#t", content: "x" } }] } };
const A = { url: "https://dest.example/a" };

class Worker {
  constructor() { this.handlers = []; this.answers = []; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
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
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.unstubAllGlobals(); });

// `configured` boots have personalization wired (an onDecisions sink); the others are analytics-only (the 071-19 subject).
const boot = async ({ configured = false, ...extra } = {}) => {
  const diags = [];
  const sunk = [];
  const base = configured ? { placements: [{ scope: "__view__", selector: "#v", minHeight: 0 }], onDecisions: (p) => sunk.push(...p) } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, onDiagnostic: (d) => diags.push(d), ...base, ...extra }));
  return { handle, diags, sunk, worker: Worker.last };
};
const decisionDiags = (diags, disposition) => diags.filter((d) => d.kind === "decisions" && (!disposition || d.disposition === disposition));
const emit = async (worker, decisions) => { worker.emit({ type: "decisions", decisions }); await tick(5); };
const ids = (call) => call[0].propositions.map((p) => p.id);

describe("071-19 SR-09.6: ruleset items reach page subscribers on an unconfigured boot", () => {
  it("R1: a ruleset message calls a page subscriber once with the proposition", async () => {
    const { handle, worker } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    await emit(worker, [rs(prop("p1", "s1"))]);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
    handle.dispose();
  });

  it("R2: two propositions in one message arrive in one grouped call", async () => {
    const { handle, worker } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    await emit(worker, [rs(prop("p1", "s1")), rs(prop("p2", "s2"))]);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1", "p2"]);
    handle.dispose();
  });

  it("R3: the null-content marker is the empty emission", async () => {
    const { handle, worker } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    await emit(worker, [marker]);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toEqual({ propositions: [] });
    handle.dispose();
  });

  it("R3b: a marker beside a real proposition delivers only the real one", async () => {
    const { handle, worker } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    await emit(worker, [marker, rs(prop("p1", "s1"))]);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
    handle.dispose();
  });

  it("R4: a subscriber added after an emission gets one replay of the latest", async () => {
    const { handle, worker } = await boot();
    await emit(worker, [rs(prop("p1", "s1"))]);
    await emit(worker, [rs(prop("p2", "s1"))]);
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p2"]);
    handle.dispose();
  });

  it("R5: surfaces and schemas filters apply, and a zero-survivor subscriber still gets an empty call", async () => {
    const { handle, worker } = await boot();
    const bySurface = vi.fn();
    const bySchema = vi.fn();
    const none = vi.fn();
    await handle.subscribeRulesetItems({ surfaces: ["s2"], callback: bySurface });
    await handle.subscribeRulesetItems({ schemas: [SCHEMA_B], callback: bySchema });
    await handle.subscribeRulesetItems({ surfaces: ["nope"], callback: none });
    await emit(worker, [rs(prop("p1", "s1", [SCHEMA_A, SCHEMA_B])), rs(prop("p2", "s2"))]);
    expect(ids(bySurface.mock.calls[0])).toEqual(["p2"]);
    expect(ids(bySchema.mock.calls[0])).toEqual(["p1"]);
    expect(bySchema.mock.calls[0][0].propositions[0].items.map((i) => i.schema)).toEqual([SCHEMA_B]);
    expect(none.mock.calls[0][0]).toEqual({ propositions: [] });
    handle.dispose();
  });

  it("R6: the callback's second argument is the working collectEvent helper", async () => {
    const { handle, worker } = await boot();
    const seen = [];
    await handle.subscribeRulesetItems({ callback: (_r, collectEvent) => seen.push(collectEvent) });
    const p = prop("p1", "s1");
    await emit(worker, [rs(p)]);
    expect(typeof seen[0]).toBe("function");
    worker.answers.push({ decisions: [dest(A)] });
    expect(await seen[0]("display", [p])).toEqual({ propositions: [], decisions: [], destinations: [A] });
    handle.dispose();
  });

  it("R7: a throwing callback is diagnosed once, skips the later subscribers and surfaces the raw error asynchronously", async () => {
    const { handle, worker, diags } = await boot();
    const boom = new Error("boom");
    const later = vi.fn();
    await handle.subscribeRulesetItems({ callback: () => { throw boom; } });
    await handle.subscribeRulesetItems({ callback: later });
    await emit(worker, [rs(prop("p1", "s1"))]);
    await tick(10);
    expect(decisionDiags(diags, "sink-threw")).toHaveLength(1);
    expect(later).not.toHaveBeenCalled();
    expect(unhandled).toEqual([boom]);
    handle.dispose();
  });

  it("R8: a content-undefined entry rejects the whole batch with one dropped diagnostic and leaves the replay cache unchanged", async () => {
    const { handle, worker, diags } = await boot();
    const live = vi.fn();
    await handle.subscribeRulesetItems({ callback: live });
    await emit(worker, [rs(prop("p1", "s1"))]);
    await emit(worker, [rs(prop("p2", "s1")), { scope: "s1", content: undefined, channel: "ruleset-items" }]);
    expect(live).toHaveBeenCalledTimes(1);
    expect(decisionDiags(diags, "dropped")).toHaveLength(1);
    const late = vi.fn();
    await handle.subscribeRulesetItems({ callback: late });
    expect(ids(late.mock.calls[0])).toEqual(["p1"]);
    handle.dispose();
  });

  it("R9 (flipped by 071-20): a mixed message delivers the ruleset item and the destinations, and the real view decision resolves as data", async () => {
    const { handle, worker, diags } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    worker.answers.push({ decisions: [rs(prop("p1", "s1")), dest(A), VIEW] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1"]);
    expect(r.propositions.map((p) => p.id)).toEqual(["v1"]);
    expect(r.decisions.map((p) => p.id)).toEqual(["v1"]);
    expect(r.destinations).toEqual([A]);
    expect(decisionDiags(diags)).toEqual([]);
    handle.dispose();
  });
});

describe("071-19 guards that hold before and after the change", () => {
  it("G1: after dispose a ruleset message calls nobody and throws nothing", async () => {
    const { handle, worker } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    handle.dispose();
    await emit(worker, [rs(prop("p1", "s1"))]);
    expect(cb).not.toHaveBeenCalled();
    expect(unhandled).toEqual([]);
  });

  it("G2 (flipped by 071-20): real decisions alone on an unconfigured boot resolve as result data: no diagnostics, no subscriber call", async () => {
    const { handle, worker, diags } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    worker.answers.push({ decisions: [VIEW] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.propositions.map((p) => p.id)).toEqual(["v1"]);
    expect(r.decisions.map((p) => p.id)).toEqual(["v1"]);
    expect(r.destinations).toEqual([]);
    expect(decisionDiags(diags)).toEqual([]);
    expect(cb).not.toHaveBeenCalled();
    handle.dispose();
  });

  it("G3: a configured boot is unchanged: one grouped call per message and onDecisions never sees ruleset entries", async () => {
    const { handle, worker, sunk } = await boot({ configured: true });
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    await emit(worker, [rs(prop("p1", "s1")), rs(prop("p2", "s2"))]);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ids(cb.mock.calls[0])).toEqual(["p1", "p2"]);
    expect(sunk).toEqual([]);
    handle.dispose();
  });

  it("G4: a non-array decisions payload on an unconfigured boot never throws, delivers nothing and is ignored as before (return value stays undefined)", async () => {
    const { handle, worker, diags } = await boot();
    const cb = vi.fn();
    await handle.subscribeRulesetItems({ callback: cb });
    for (const junk of [null, undefined, "x", 5, { channel: "ruleset-items", content: prop("p1", "s1") }]) await emit(worker, junk);
    expect(cb).not.toHaveBeenCalled();
    expect(decisionDiags(diags)).toEqual([]);
    expect(unhandled).toEqual([]);
    handle.dispose();
  });
});
