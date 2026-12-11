import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { MAX_HELD_BEACONS } from "../core/airlock.js";

// Slice 071-15 K1 (hermetic): the ruleset callback's second argument is stock's collectEvent, and it rides the existing
// handle.sendEvent path. A fake Worker records what the adapter posts and answers each event with a result.
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", onDecisions: () => {}, ...extra });
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const prop = (id, scope = "s1") => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: {} }] });
const meta = (p) => ({ id: p.id, scope: p.scope, scopeDetails: p.scopeDetails });

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.n = 0; this.gate = false; Worker.instances.push(this); }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") {
      if (this.gate) {
        this.n += 1;
        this.emit({ type: "intercepted-fetch", id: `f${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      } else setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0);
    }
  }
}
Worker.instances = [];

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
beforeEach(() => {
  Worker.instances = [];
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => vi.unstubAllGlobals());

const sent = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const boot = async (extra = {}) => {
  const handle = await bootAlloy(entry({ consent: OPEN, ...extra }));
  return { handle, worker: Worker.instances[Worker.instances.length - 1] };
};
// Subscribes, delivers one ruleset emission and returns the collectEvent the callback received.
const collectOf = async (handle, worker, ...props) => {
  const seen = [];
  const { unsubscribe } = await handle.subscribeRulesetItems({ callback: (_r, collectEvent) => seen.push(collectEvent) });
  worker.emit({ type: "decisions", decisions: props.map((p) => ({ scope: p.scope, content: p, channel: "ruleset-items" })) });
  await tick(5);
  return { collect: seen[0], seen, unsubscribe };
};

describe("071-15 R1: subscribeRulesetItems returns Promise<{ unsubscribe }>", () => {
  it("a missing or non-function callback rejects without throwing synchronously", async () => {
    const { handle } = await boot();
    for (const options of [undefined, {}, { callback: "x" }]) {
      let p;
      expect(() => { p = handle.subscribeRulesetItems(options); }).not.toThrow();
      await expect(p).rejects.toThrow();
    }
    handle.dispose();
  });

  it("resolves exactly { unsubscribe }; unsubscribe is idempotent and returns undefined", async () => {
    const { handle, worker } = await boot();
    const r = await handle.subscribeRulesetItems({ callback: () => {} });
    expect(Object.keys(r)).toEqual(["unsubscribe"]);
    expect(r.unsubscribe()).toBeUndefined();
    expect(() => r.unsubscribe()).not.toThrow();
    expect(worker).toBeDefined();
    handle.dispose();
  });
});

describe("071-15 K1: collectEvent is the callback's second argument and rides handle.sendEvent", () => {
  it("is the same function on live, replay and zero-survivor deliveries", async () => {
    const { handle, worker } = await boot();
    const got = [];
    worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: prop("p1"), channel: "ruleset-items" }] });
    await handle.subscribeRulesetItems({ callback: (_r, c) => got.push(c) }); // replay
    await handle.subscribeRulesetItems({ surfaces: ["nope"], callback: (_r, c) => got.push(c) }); // zero survivor
    worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: prop("p2"), channel: "ruleset-items" }] }); // live
    expect(got.length).toBeGreaterThanOrEqual(4);
    expect(got.every((c) => typeof c === "function")).toBe(true);
    expect(new Set(got).size).toBe(1);
    handle.dispose();
  });

  it("a non-array propositions argument or an unknown type resolves undefined and sends nothing", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    expect(await collect("display", "nope")).toBeUndefined();
    expect(await collect("bogus", [prop("p1")])).toBeUndefined();
    expect(await collect("display", [])).toBeUndefined();
    await tick(20);
    expect(sent(worker)).toHaveLength(0);
    handle.dispose();
  });

  // Stock destructures {id, scope, scopeDetails} from every element (createSubscribeRulesetItems.js:33-36, 80-90).
  it("an empty object element sends one event whose metadata has undefined fields", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    await collect("display", [{}]);
    const [e] = sent(worker);
    expect(sent(worker)).toHaveLength(1);
    expect(e.params.xdm._experience.decisioning.propositions).toStrictEqual([{ id: undefined, scope: undefined, scopeDetails: undefined }]);
    handle.dispose();
  });

  it("a null or undefined element throws a TypeError synchronously and sends nothing; a primitive sends with undefined fields", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    expect(() => collect("display", [null])).toThrow(TypeError);
    expect(() => collect("display", [undefined])).toThrow(TypeError);
    await tick(20);
    expect(sent(worker)).toHaveLength(0);
    await collect("interact", ["abc"]);
    expect(sent(worker)).toHaveLength(1);
    expect(sent(worker)[0].params.xdm._experience.decisioning.propositions).toStrictEqual([{ id: undefined, scope: undefined, scopeDetails: undefined }]);
    handle.dispose();
  });

  it("a hole in a sparse array is skipped like stock's forEach, so only the present element is sent", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    const p = prop("p2");
    // eslint-disable-next-line no-sparse-arrays
    await collect("display", [, p]);
    expect(sent(worker)).toHaveLength(1);
    expect(sent(worker)[0].params.xdm._experience.decisioning.propositions).toStrictEqual([meta(p)]);
    handle.dispose();
  });

  it("dedupes by the join key: undefined, null and the empty string share one key; the string \"undefined\" does not", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    await collect("display", [{}]);
    expect(sent(worker)).toHaveLength(1);
    await collect("display", [{ id: null }]);
    await collect("display", [{ id: "" }]);
    expect(sent(worker)).toHaveLength(1);
    await collect("display", [{ id: "undefined" }]);
    expect(sent(worker)).toHaveLength(2);
    handle.dispose();
  });

  it("sends stock's notification xdm with documentUnloading and only id, scope and scopeDetails", async () => {
    const { handle, worker } = await boot();
    const p = { ...prop("p1"), items: [{ id: "x", schema: "s", data: { secret: 1 } }] };
    const { collect } = await collectOf(handle, worker, p);
    await collect("display", [p]);
    const [e] = sent(worker);
    expect(e.params.documentUnloading).toBe(true);
    expect(e.params.xdm).toEqual({
      eventType: "decisioning.propositionDisplay",
      _experience: { decisioning: { propositions: [meta(p)], propositionEventType: { display: 1 } } },
    });
    handle.dispose();
  });

  it("covers display, interact, trigger, dismiss and suppressDisplay with their event types", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    for (const t of ["display", "interact", "trigger", "dismiss", "suppressDisplay"]) await collect(t, [prop(`p-${t}`)]);
    await tick(20);
    expect(sent(worker).map((e) => e.params.xdm.eventType)).toEqual([
      "decisioning.propositionDisplay", "decisioning.propositionInteract", "decisioning.propositionTrigger",
      "decisioning.propositionDismiss", "decisioning.propositionSuppressDisplay",
    ]);
    handle.dispose();
  });

  it("a display collect resolves { propositions: [], decisions: [], destinations: [] } and carries no view-cache hint", async () => {
    const { handle, worker } = await boot();
    // 071-37: stock would have queried before this display; deliver that query exchange so the host cache is warm.
    worker.emit({ type: "intercepted-fetch", id: "warm", url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ query: { personalization: {} } }] }) });
    await tick(30);
    const { collect } = await collectOf(handle, worker, prop("p1"));
    expect(await collect("display", [prop("p1")])).toEqual({ propositions: [], decisions: [], destinations: [] });
    const [e] = sent(worker);
    expect(e.params).not.toHaveProperty("viewCacheWarm");
    expect(e.params).not.toHaveProperty("viewCacheCold");
    handle.dispose();
  });

  it("dedupes display by type and id across calls and subscribers; interact and dismiss resend", async () => {
    const { handle, worker } = await boot();
    const a = await collectOf(handle, worker, prop("p1"));
    const b = await collectOf(handle, worker, prop("p1"));
    await a.collect("display", [prop("p1")]);
    expect(await b.collect("display", [prop("p1")])).toBeUndefined();
    await a.collect("interact", [prop("p1")]);
    await a.collect("interact", [prop("p1")]);
    await a.collect("dismiss", [prop("p1")]);
    await a.collect("dismiss", [prop("p1")]);
    await tick(20);
    expect(sent(worker).map((e) => e.params.xdm.eventType)).toEqual([
      "decisioning.propositionDisplay", "decisioning.propositionInteract", "decisioning.propositionInteract",
      "decisioning.propositionDismiss", "decisioning.propositionDismiss",
    ]);
    handle.dispose();
  });

  it("a duplicate inside one call is sent once and an all-deduped call sends nothing", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    await collect("display", [prop("p1"), prop("p1"), prop("p2")]);
    expect(await collect("display", [prop("p1"), prop("p2")])).toBeUndefined();
    await tick(20);
    expect(sent(worker)).toHaveLength(1);
    expect(sent(worker)[0].params.xdm._experience.decisioning.propositions.map((m) => m.id)).toEqual(["p1", "p2"]);
    handle.dispose();
  });

  it("handles are isolated: a display one handle already sent still goes out from another", async () => {
    const one = await boot();
    const a = await collectOf(one.handle, one.worker, prop("p1"));
    await a.collect("display", [prop("p1")]);
    const two = await boot();
    const b = await collectOf(two.handle, two.worker, prop("p1"));
    await b.collect("display", [prop("p1")]);
    await tick(20);
    expect(sent(one.worker)).toHaveLength(1);
    expect(sent(two.worker)).toHaveLength(1);
    one.handle.dispose();
    two.handle.dispose();
  });

  it("after dispose a collect resolves {} and sends nothing", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    handle.dispose();
    expect(await collect("display", [prop("p1")])).toEqual({});
    expect(sent(worker)).toHaveLength(0);
  });

  it("a display collect is not held behind an in-flight applyResponse command", async () => {
    const { handle, worker } = await boot();
    const { collect } = await collectOf(handle, worker, prop("p1"));
    const applied = handle.command("applyResponse", { responseBody: {}, renderDecisions: true });
    await tick(20);
    const done = collect("display", [prop("p1")]);
    await tick(30);
    expect(sent(worker)).toHaveLength(1);
    await done;
    const cmd = worker.messages.find((m) => m.type === "command");
    worker.emit({ type: "command-result", id: cmd.id, result: { propositions: [] } });
    await applied;
    handle.dispose();
  });

  it("while consent is held a collect waits like a push, and the ring drops its oldest the same way", async () => {
    const { handle, worker } = await boot({ consent: undefined });
    worker.gate = true;
    const { collect } = await collectOf(handle, worker, prop("p0"));
    let settled = false;
    const first = collect("interact", [prop("p0")]);
    first.then(() => { settled = true; });
    await tick(20);
    expect(settled).toBe(false);
    const all = Array.from({ length: MAX_HELD_BEACONS + 5 }, (_, i) => collect("interact", [prop(`q${i}`)]));
    await tick(20);
    expect(await all[0]).toEqual({}); // the oldest waiting event was dropped by the ring, as a push is
    handle.dispose();
    for (const v of await Promise.all(all.slice(1))) expect(v).toEqual({});
    expect(await first).toEqual({});
  });
});

describe("071-15 C-A: a suppressDisplay page push is a renderless notification", () => {
  it("is not held behind an in-flight applyResponse and carries no view-cache hint", async () => {
    const { handle, worker } = await boot();
    const applied = handle.command("applyResponse", { responseBody: {}, renderDecisions: true });
    await tick(20);
    handle.push({ event: "page_view", viewCacheWarm: true, xdm: { eventType: "decisioning.propositionSuppressDisplay", web: { webPageDetails: { viewName: "home" } } } });
    await tick(30);
    const [e] = sent(worker);
    expect(e).toBeDefined();
    expect(e.params).not.toHaveProperty("viewCacheWarm");
    expect(e.params).not.toHaveProperty("viewCacheCold");
    const cmd = worker.messages.find((m) => m.type === "command");
    worker.emit({ type: "command-result", id: cmd.id, result: { propositions: [] } });
    await applied;
    handle.dispose();
  });

  it("resolves { propositions: [], decisions: [], destinations: [] } through handle.sendEvent", async () => {
    const { handle } = await boot();
    const r = await handle.sendEvent({ xdm: { eventType: "decisioning.propositionSuppressDisplay" } });
    expect(r).toEqual({ propositions: [], decisions: [], destinations: [] });
    handle.dispose();
  });
});
