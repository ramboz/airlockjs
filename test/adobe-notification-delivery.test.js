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

  it("leaves a notification that sends no query unchanged (explicit defaultPersonalizationEnabled:false): nothing is collected and one event goes to the chamber", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [{ scope: "x", content: json("n1", "x") }] });
    const r = await handle.sendEvent({ xdm: DISPLAY, personalization: { defaultPersonalizationEnabled: false } });
    expect(r).toEqual({ propositions: [], decisions: [], destinations: [] });
    expect(worker.messages.filter((m) => m.type === "event")).toHaveLength(1);
  });

  it("071-49 (reverses the cold half): a cold page display notification collects the answer, as stock returns the query's propositions", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [{ scope: "x", content: json("n1", "x") }] });
    const r = await handle.sendEvent({ xdm: DISPLAY });
    expect(r.propositions.map((p) => p.id)).toEqual(["n1"]);
    expect(worker.messages.filter((m) => m.type === "event")).toHaveLength(1);
  });
});
