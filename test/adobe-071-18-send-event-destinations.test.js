import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

// Slice 071-18 (SR-03.3 / SR-03.4, hermetic): stock's sendEvent, collectEvent and notification results carry `destinations`
// (the `activation:pull` payloads; [] when none). A fake Worker plays back the chamber's `decisions` + `result` messages through
// the production adapter, and a fake alloy drives the real connector. SYNTHETIC answers, recorded-shape only: no capture, no
// real-SDK run, no acceptance credit.
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", ...extra });
const json = (id, scope) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: { content: { a: 1 } } }] });
const textView = (id, scope, text) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` }, characteristics: { scopeType: "view" } }, items: [{ id: `${id}-i`, schema: `${NS}dom-action`, data: { type: "setText", selector: "#t", content: text } }] });
const dest = (content) => ({ scope: null, content, channel: "destinations" });
const A = { url: "https://dest.example/a", segments: [{ id: "s1" }] };
const B = { url: "https://dest.example/b" };
const DISPLAY = { eventType: "decisioning.propositionDisplay" };
const REDIRECT_SHAPED = { id: "d-redirect", scope: "__view__", scopeDetails: { decisionProvider: "TGT", activity: { id: "act-d" }, characteristics: { scopeType: "view" } }, items: [{ id: "ri", schema: `${NS}redirect-item`, data: { content: "https://redirect.example/dest" } }] };

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.n = 0; this.answers = []; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  fire() {
    this.n += 1;
    // A personalization query: only such a fetch warms the view cache (as in 069-01).
    this.emit({ type: "intercepted-fetch", id: `f${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [] } } }] }) });
  }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") {
      // The next scripted answer: the entries the chamber delivers (before its result, as the real chamber does), then the result summary.
      const a = this.answers.shift() || {};
      const answer = () => {
        if (a.decisions) this.emit({ type: "decisions", decisions: a.decisions });
        this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] });
      };
      // A fetching answer is played once its interact has crossed the seal and been answered (as in 069-01).
      if (a.fetch) { this.pendingAnswer = answer; this.fire(); } else setTimeout(answer, 0);
    }
    if (m.type === "intercepted-fetch-response" && m.status !== 0 && this.pendingAnswer) {
      const f = this.pendingAnswer; this.pendingAnswer = null; setTimeout(f, 0);
    }
  }
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
let unhandled;
const onUnhandled = (e) => { unhandled.push(e); };
beforeEach(() => {
  unhandled = [];
  process.on("unhandledRejection", onUnhandled);
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => { process.off("unhandledRejection", onUnhandled); vi.useRealTimers(); vi.unstubAllGlobals(); });

const BOX = { placements: [{ scope: "__view__", selector: "#v", minHeight: 0 }] };
// `configured` boots have personalization wired (an onDecisions sink); the others are analytics-only.
const boot = async ({ configured = true, ...extra } = {}) => {
  const diags = [];
  const sunk = [];
  const base = configured ? { ...BOX, onDecisions: (p) => sunk.push(...p) } : {};
  const handle = await bootAlloy(entry({ consent: OPEN, renderDecisions: false, onDiagnostic: (d) => diags.push(d), ...base, ...extra }));
  return { handle, diags, sunk, worker: Worker.last };
};
const decisionDiags = (diags) => diags.filter((d) => d.kind === "decisions");

describe("071-18 SR-03.4: handle.sendEvent resolves stock's `destinations`", () => {
  it("T1: the pull payloads resolve as result.destinations, deep-equal, beside empty propositions and decisions", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [dest(A)] });
    expect(await handle.sendEvent({ xdm: {} })).toEqual({ propositions: [], decisions: [], destinations: [A] });
  });

  it("T2: two payloads keep their order and falsy, undefined and non-array elements are kept as given (stock flatMap)", async () => {
    const { handle, worker } = await boot();
    const items = [A, undefined, 0, "x", B, null];
    worker.answers.push({ decisions: items.map(dest) });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.destinations).toHaveLength(6);
    expect(r.destinations).toEqual(items);
    expect(r.destinations[1]).toBeUndefined();
  });

  it("T3: an answer with decisions but no destinations resolves destinations []", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [{ scope: "banner", content: json("b1", "banner") }] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.destinations).toEqual([]);
    expect(r.decisions.map((p) => p.id)).toEqual(["b1"]);
  });

  it("T4: the resolved key set is exactly propositions, decisions, destinations (SR-03.3)", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [{ scope: "banner", content: json("b1", "banner") }, dest(A)] }, {});
    expect(Object.keys(await handle.sendEvent({ xdm: {} })).sort()).toEqual(["decisions", "destinations", "propositions"]);
    expect(Object.keys(await handle.sendEvent({ xdm: {} })).sort()).toEqual(["decisions", "destinations", "propositions"]);
  });

  it("T5: an analytics-only boot (no personalization) resolves the payloads too, with empty propositions and decisions and no diagnostics", async () => {
    const { handle, worker, diags } = await boot({ configured: false });
    worker.answers.push({ decisions: [dest(A), dest(B)] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r).toEqual({ propositions: [], decisions: [], destinations: [A, B] });
    expect(decisionDiags(diags)).toEqual([]);
  });

  it("T5b: an analytics-only boot with no destinations resolves destinations []", async () => {
    const { handle, worker } = await boot({ configured: false });
    worker.answers.push({});
    expect((await handle.sendEvent({ xdm: {} })).destinations).toEqual([]);
  });

  it("T6: a renderless display notification sent through sendEvent carries its payloads (configured and analytics-only)", async () => {
    for (const configured of [true, false]) {
      const { handle, worker, sunk, diags } = await boot({ configured });
      worker.answers.push({ decisions: [dest(A)] });
      const r = await handle.sendEvent({ xdm: DISPLAY });
      expect(r.destinations).toEqual([A]);
      expect(r.propositions).toEqual([]);
      expect(r.decisions).toEqual([]);
      expect(sunk).toEqual([]);
      expect(decisionDiags(diags)).toEqual([]);
      handle.dispose();
    }
  });

  it("T7: collectEvent (the ruleset callback's second argument) carries its payloads", async () => {
    const { handle, worker } = await boot();
    const seen = [];
    await handle.subscribeRulesetItems({ callback: (_r, collectEvent) => seen.push(collectEvent) });
    const p = json("p1", "s1");
    worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: p, channel: "ruleset-items" }] });
    await tick(5);
    worker.answers.push({ decisions: [dest(A)] });
    const r = await seen[0]("display", [p]);
    expect(r).toEqual({ propositions: [], decisions: [], destinations: [A] });
    handle.dispose();
  });

  it("T12: two overlapping sends each get their own destinations (regression guard on the serialized pump)", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [dest(A)] }, { decisions: [dest(B)] });
    const [one, two] = await Promise.all([handle.sendEvent({ xdm: { n: 1 } }), handle.sendEvent({ xdm: { n: 2 } })]);
    expect(one.destinations).toEqual([A]);
    expect(two.destinations).toEqual([B]);
  });

  it("T13: a destinations message that arrives after its event settled is dropped silently and never reaches the next event", async () => {
    const { handle, worker, sunk, diags } = await boot();
    worker.answers.push({ decisions: [dest(A)] }, {});
    expect((await handle.sendEvent({ xdm: {} })).destinations).toEqual([A]);
    worker.emit({ type: "decisions", decisions: [dest(B)] });
    await tick(10);
    const second = await handle.sendEvent({ xdm: {} });
    expect(second.destinations).toEqual([]);
    expect(sunk).toEqual([]);
    expect(decisionDiags(diags)).toEqual([]);
  });

  it("T13b: the same late message on an analytics-only boot is dropped silently", async () => {
    const { handle, worker, diags } = await boot({ configured: false });
    worker.answers.push({}, {});
    await handle.sendEvent({ xdm: {} });
    worker.emit({ type: "decisions", decisions: [dest(B)] });
    await tick(10);
    expect((await handle.sendEvent({ xdm: {} })).destinations).toEqual([]);
    expect(decisionDiags(diags)).toEqual([]);
  });

  it("T14: a display notification drained while the outer event settles keeps its destinations out of the outer result", async () => {
    const el = { nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} };
    vi.stubGlobal("document", { querySelectorAll: (sel) => (sel === "#t" ? [el] : []), documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    const { handle, worker } = await boot({ renderDecisions: true });
    const shown = { id: "pw", scope: "__view__", scopeDetails: { decisionProvider: "TGT", activity: { id: "act-pw" }, characteristics: { eventToken: "t" } }, items: [{ id: "pw-i", schema: `${NS}dom-action`, data: { type: "setText", selector: "#t", content: "personalized" } }] };
    // The outer answer renders a proposition, which queues its display notification behind it; the notification's own answer carries other destinations.
    worker.answers.push({ decisions: [{ scope: "__view__", content: shown }, dest(A)] }, { decisions: [dest(B)] });
    const r = await handle.sendEvent({ xdm: {}, renderDecisions: true });
    expect(el.textContent).toBe("personalized");
    await tick(30);
    expect(worker.messages.filter((m) => m.type === "event")).toHaveLength(2);
    expect(r.destinations).toEqual([A]);
    handle.dispose();
  });
});

describe("071-18 SR-03.4: destinations are data for the result only, never decisions", () => {
  it("T8: an id-bearing payload never appears in propositions, decisions or onDecisions and is not diagnosed", async () => {
    for (const render of [false, true]) {
      const { handle, worker, sunk, diags } = await boot();
      const payload = { id: "dest-1", scope: "dest-scope", items: [{ id: "i", schema: `${NS}json-content-item`, data: { content: { a: 1 } } }] };
      worker.answers.push({ decisions: [dest(payload)] });
      const r = await handle.sendEvent({ xdm: {}, renderDecisions: render });
      expect(r.destinations).toEqual([payload]);
      expect(r.propositions).toEqual([]);
      expect(r.decisions).toEqual([]);
      expect(sunk).toEqual([]);
      expect(decisionDiags(diags)).toEqual([]);
      handle.dispose();
    }
  });

  it("T9: a mixed message keeps the decisions exactly as today and excludes the destinations from them", async () => {
    const { handle, worker, sunk } = await boot();
    const payload = { id: "d1", segments: ["x"] };
    worker.answers.push({ decisions: [{ scope: "banner", content: json("b1", "banner") }, dest(payload), { scope: "other", content: json("o1", "other") }] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.propositions.map((p) => p.id)).toEqual(["b1", "o1"]);
    expect(r.decisions.map((p) => p.id)).toEqual(["b1", "o1"]);
    expect(sunk.map((p) => p.id)).toEqual(["b1", "o1"]);
    expect(r.destinations).toEqual([payload]);
  });

  it("T10: destinations are identical under renderDecisions true and false, and a redirect-shaped payload is never followed or rendered", async () => {
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { replace } });
    const results = [];
    for (const render of [true, false]) {
      const { handle, worker, sunk, diags } = await boot();
      worker.answers.push({ decisions: [dest(REDIRECT_SHAPED), dest(A)] });
      results.push(await handle.sendEvent({ xdm: {}, renderDecisions: render }));
      await tick(60);
      expect(sunk).toEqual([]);
      expect(decisionDiags(diags)).toEqual([]);
      handle.dispose();
    }
    expect(results.map((r) => r.destinations)).toEqual([[REDIRECT_SHAPED, A], [REDIRECT_SHAPED, A]]);
    expect(replace).not.toHaveBeenCalled();
  });

  it("T11: a named-view event with destinations and no decisions resolves and renders exactly as the same event without destinations", async () => {
    const run = async (withDestinations) => {
      const el = { nodeType: 1, tagName: "DIV", textContent: "orig", parentNode: null, getAttribute: () => null, setAttribute() {} };
      let writes = 0;
      Object.defineProperty(el, "textContent", { get: () => el.t ?? "orig", set: (v) => { writes += 1; el.t = v; } });
      vi.stubGlobal("document", { querySelectorAll: (sel) => (sel === "#t" ? [el] : []), documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
      fetch.mockImplementation(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [{ type: "personalization:decisions", payload: [textView("v-home", "home", "home view")] }] }) }));
      const { handle, worker, sunk, diags } = await boot({ renderDecisions: true });
      // A personalization fetch warms the view cache (as in 069-01), then the named-view event is sent.
      worker.emit({ type: "intercepted-fetch", id: "w1", url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [] } } }] }) });
      await tick(60);
      worker.answers.push({ decisions: withDestinations ? [dest(A)] : undefined });
      const r = await handle.sendEvent({ xdm: { web: { webPageDetails: { viewName: "home" } } }, renderDecisions: true });
      await tick(30);
      handle.dispose();
      return { r, text: el.textContent, writes, sunk, diags: decisionDiags(diags) };
    };
    const plain = await run(false);
    const withDest = await run(true);
    expect(withDest.writes).toBe(plain.writes);
    expect(withDest.r.propositions).toEqual(plain.r.propositions);
    expect(withDest.r.decisions).toEqual(plain.r.decisions);
    expect(withDest.sunk).toEqual(plain.sunk);
    expect(withDest.diags).toEqual(plain.diags);
    expect(withDest.r.destinations).toEqual([A]);
    expect(plain.r.destinations).toEqual([]);
  });

  it("T15: non-array and junk entries never throw: configured boots pass them through as today, analytics-only boots ignore them", async () => {
    for (const configured of [true, false]) {
      const { handle, worker, diags } = await boot({ configured });
      worker.answers.push({ decisions: [null, undefined, "x", 5, { scope: null }, dest(A)] });
      const r = await handle.sendEvent({ xdm: {} });
      expect(r.destinations).toEqual([A]);
      expect(r.propositions).toEqual([]);
      expect(decisionDiags(diags)).toEqual([]);
      handle.dispose();
    }
    expect(unhandled).toEqual([]);
  });
});

describe("071-18 guards that hold before and after the change", () => {
  it("G1 (flipped by 071-20): an analytics-only boot resolves the real decision as data, with no diagnostics", async () => {
    const { handle, worker, diags } = await boot({ configured: false });
    worker.answers.push({ decisions: [{ scope: "a", content: json("a1", "a") }] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.propositions.map((p) => p.id)).toEqual(["a1"]);
    expect(r.propositions[0].renderAttempted).toBe(false);
    expect(r.decisions.map((p) => p.id)).toEqual(["a1"]);
    expect(decisionDiags(diags)).toEqual([]);
  });

  it("G4: an applyResponse command result already carries destinations through unchanged, whatever renderDecisions says", async () => {
    for (const renderDecisions of [true, false]) {
      const { handle, worker } = await boot();
      const applied = handle.command("applyResponse", { responseBody: {}, renderDecisions });
      await tick(20);
      const cmd = worker.messages.find((m) => m.type === "command");
      worker.emit({ type: "command-result", id: cmd.id, result: { propositions: [], destinations: [A, B] } });
      expect((await applied).destinations).toEqual([A, B]);
      handle.dispose();
    }
  });

  it("G5: a payload without an id is never a proposition or a decision in the result", async () => {
    const { handle, worker } = await boot();
    worker.answers.push({ decisions: [dest(A), { scope: "banner", content: json("b1", "banner") }] });
    const r = await handle.sendEvent({ xdm: {} });
    expect(r.propositions.map((p) => p.id)).toEqual(["b1"]);
    expect(r.decisions.map((p) => p.id)).toEqual(["b1"]);
  });

  it("G6: a ruleset subscriber never receives destinations", async () => {
    const { handle, worker } = await boot();
    const got = [];
    await handle.subscribeRulesetItems({ callback: (r) => got.push(r) });
    worker.answers.push({ decisions: [dest(A)] });
    await handle.sendEvent({ xdm: {} });
    await tick(10);
    expect(JSON.stringify(got)).not.toContain("dest.example");
    handle.dispose();
  });
});

describe("071-18 chamber: connector.handle() delivers the stock result's destinations as data", () => {
  const fakeAlloy = (result) => vi.fn((command) => Promise.resolve(command === "sendEvent" ? result : undefined));
  const baseConfig = (alloy) => ({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg", alloy });
  const pageView = (params = {}) => ({ seq: 1, type: "page_view", ts: 10, params: { page_location: "https://airlock.example/", page_title: "airlock", ...params }, payload: {}, snapshot: {} });
  const setup = async (result) => {
    const deliver = vi.fn();
    const connector = createAlloyConnector(baseConfig(fakeAlloy(result)));
    await connector.init({ decisions: { deliver } });
    return { connector, deliver };
  };
  const prop = { id: "AT:p1", scope: "__view__", scopeDetails: {}, items: [{ schema: `${NS}html-content-item`, data: { content: "<b/>" } }] };

  it("C1: destinations with no propositions deliver one destinations entry per payload, scope null", async () => {
    const { connector, deliver } = await setup({ destinations: [A, B] });
    expect(await connector.handle(pageView())).toEqual([]);
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver.mock.calls[0][0]).toEqual([{ scope: null, content: A, channel: "destinations" }, { scope: null, content: B, channel: "destinations" }]);
  });

  it("C2: empty or absent destinations and no propositions make no deliver call", async () => {
    for (const result of [{ destinations: [] }, {}, { propositions: [] }]) {
      const { connector, deliver } = await setup(result);
      await connector.handle(pageView());
      expect(deliver).not.toHaveBeenCalled();
    }
  });

  it("C3: propositions and destinations ride one deliver call, decisions first, destinations in order", async () => {
    const { connector, deliver } = await setup({ propositions: [prop], destinations: [A, B] });
    await connector.handle(pageView());
    expect(deliver).toHaveBeenCalledTimes(1);
    const sent = deliver.mock.calls[0][0];
    expect(sent.map((d) => d.channel)).toEqual([undefined, "destinations", "destinations"]);
    expect(sent[0].content.id).toBe("AT:p1");
    expect(sent.slice(1).map((d) => d.content)).toEqual([A, B]);
  });

  it("C4: a notification delivers its destinations and no decisions", async () => {
    const { connector, deliver } = await setup({ propositions: [prop], destinations: [A] });
    await connector.handle(pageView({ xdm: DISPLAY }));
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver.mock.calls[0][0]).toEqual([{ scope: null, content: A, channel: "destinations" }]);
  });

  it("C5: falsy and undefined payload elements are carried as given", async () => {
    const { connector, deliver } = await setup({ destinations: [undefined, 0, null] });
    await connector.handle(pageView());
    const sent = deliver.mock.calls[0][0];
    expect(sent).toHaveLength(3);
    expect(sent.map((d) => d.content)).toEqual([undefined, 0, null]);
    expect(sent.every((d) => d.channel === "destinations" && d.scope === null)).toBe(true);
  });

  it("C6: a non-array destinations value is ignored", async () => {
    for (const destinations of ["x", { a: 1 }, 5, null]) {
      const { connector, deliver } = await setup({ destinations });
      await connector.handle(pageView());
      expect(deliver).not.toHaveBeenCalled();
    }
  });

  it("C7: with no decisions capability granted the call never throws", async () => {
    const connector = createAlloyConnector(baseConfig(fakeAlloy({ destinations: [A] })));
    await connector.init({});
    await expect(connector.handle(pageView())).resolves.toEqual([]);
  });
});
