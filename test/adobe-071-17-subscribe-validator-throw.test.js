import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy, createAlloyCommandBridge } from "../adapters/eds/index.js";
import { captureUnhandled } from "./helpers/capture-unhandled.js";

// Slice 071-17 (hermetic): (A) subscribeRulesetItems validation wraps every throw like pinned stock Alloy 2.31.1
// (createObjectOfValidator.js:23-41, validateCommandOptions.js:23-28, utils.js:150-155), (B) a replay throw rejects the subscribe
// promise with `[alloy] <msg>` (createSubscribeRulesetItems.js:131-138, toError.js:19-21, updateErrorMessage.js:13-20) and keeps the
// subscription, (C) a live callback throw skips the later subscribers and surfaces as a deferred unhandled rejection with the raw reason
// (createSubscription.js:55-62, createApplyResponse.js:31, createLifecycle.js:43). Owner decision: sr09-live-callback-error-owner-decision.json,
// sha256 cba397f7d487cdd71d5c4151acb24a8a5a874fb99a4212245f3ded85d5d255b8. A fake Worker stands in for the chamber; no SDK is loaded.
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", onDecisions: () => {}, ...extra });
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const prop = (id, scope = "s1") => ({ id, scope, scopeDetails: { decisionProvider: "TGT" }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: {} }] });
const emit = (worker, ...props) => worker.emit({ type: "decisions", decisions: props.map((p) => ({ scope: p.scope, content: p, channel: "ruleset-items" })) });
const DOC = "For command documentation see: https://adobe.ly/3sHgQHb";
const wrap = (inner) => `[alloy] Invalid subscribeRulesetItems command options:\n\t - ${inner} ${DOC}`;
const engineMessage = (fn) => { try { fn(); } catch (e) { return e.message; } throw new Error("expected a throw"); };
const BIGINT = engineMessage(() => JSON.stringify(1n));
const circular = () => { const o = {}; o.self = o; return o; };
const CIRC_OBJ = engineMessage(() => JSON.stringify(circular()));
const circArray = () => { const a = []; a[0] = a; return a; };
const CIRC_ARR = engineMessage(() => JSON.stringify(circArray()));
const NULL_DESTRUCTURE = engineMessage(() => (({ surfaces, schemas, callback }) => [surfaces, schemas, callback])(null));

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.answers = []; Worker.instances.push(this); }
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
Worker.instances = [];

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
beforeEach(() => {
  Worker.instances = [];
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => vi.unstubAllGlobals());

const boot = async (extra = {}) => {
  const diags = [];
  const handle = await bootAlloy(entry({ consent: OPEN, onDiagnostic: (d) => diags.push(d), ...extra }));
  return { handle, diags, worker: Worker.instances[Worker.instances.length - 1] };
};
const outcome = async (call) => {
  let p;
  expect(() => { p = call(); }).not.toThrow();
  return p.then((value) => ({ value }), (error) => ({ error }));
};
const rejectsWith = async (call, inner) => {
  const { error, value } = await outcome(call);
  expect(value).toBeUndefined();
  expect(error).toBeInstanceOf(Error);
  expect(error.message).toBe(wrap(inner));
};
const sinkThrew = (diags) => diags.filter((d) => d.kind === "decisions" && d.disposition === "sink-threw");
const cb = () => () => {};
const throwing = (e) => () => { throw e; };

describe("071-17 A: non-validation throws during validation are wrapped like stock", () => {
  it("A1: null options reject with the [alloy] prefix and the engine's own destructuring TypeError", async () => {
    const { handle } = await boot();
    const { error, value } = await outcome(() => handle.subscribeRulesetItems(null));
    expect(value).toBeUndefined();
    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toBe(`[alloy] ${NULL_DESTRUCTURE}`);
    const viaBridge = await outcome(() => createAlloyCommandBridge(handle)("subscribeRulesetItems", null));
    expect(viaBridge.error).toBeInstanceOf(TypeError);
    expect(viaBridge.error.message).toBe(`[alloy] ${NULL_DESTRUCTURE}`);
    handle.dispose();
  });

  it("A2: a BigInt or circular element is wrapped as Error: <engine text>", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: [1n], callback: cb() }), `Error: ${BIGINT}`);
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: [circular()], callback: cb() }), `Error: ${CIRC_OBJ}`);
    handle.dispose();
  });

  it("A3: a BigInt non-array surfaces value and a BigInt callback are wrapped", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: 1n, callback: cb() }), `Error: ${BIGINT}`);
    await rejectsWith(() => handle.subscribeRulesetItems({ callback: 1n }), `Error: ${BIGINT}`);
    handle.dispose();
  });

  it("A4: the throw joins the other known-key errors in schema order", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: [1n, 2] }),
      `Error: ${BIGINT}\n'surfaces[1]': Expected a string, but got 2.\n'callback' is a required option`);
    handle.dispose();
  });

  it("R2-1: the uniqueness message stringifies the validated copy, not the caller's array", async () => {
    const { handle } = await boot();
    let reads = 0;
    const dup = ["a", "a"];
    Object.defineProperty(dup, 0, { get() { reads += 1; if (reads > 1) throw new Error("again"); return "a"; } });
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: dup, callback: cb() }), `Error: 'surfaces': Expected array values to be unique, but got ["a","a"].`);
    const withJson = ["a", "a"];
    withJson.toJSON = () => "X";
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: withJson, callback: cb() }), `Error: 'surfaces': Expected array values to be unique, but got ["a","a"].`);
    handle.dispose();
  });

  it("R2-2: the array is copied with its own map method, as stock's arrayOf does", async () => {
    const { handle, worker } = await boot();
    const seen = [];
    const surfaces = ["a"];
    surfaces.map = () => ["z"];
    await handle.subscribeRulesetItems({ surfaces, callback: (r) => seen.push(r.propositions.map((p) => p.scope)) });
    emit(worker, prop("p1", "z"), prop("p2", "a"));
    await tick();
    expect(seen).toEqual([["z"]]);
    handle.dispose();
  });

  it("R3-1: an own map returning null or undefined is accepted like stock (null registers no filter; undefined registers the raw array)", async () => {
    const { handle, worker } = await boot();
    const seen = [];
    const withMap = (ret) => { const surfaces = ["a"]; surfaces.map = () => ret; return surfaces; };
    await handle.subscribeRulesetItems({ surfaces: withMap(null), callback: (r) => seen.push(["null", r.propositions.map((p) => p.scope)]) });
    await handle.subscribeRulesetItems({ surfaces: withMap(undefined), callback: (r) => seen.push(["undef", r.propositions.map((p) => p.scope)]) });
    emit(worker, prop("p1", "a"), prop("p2", "b"));
    await tick();
    expect(seen).toEqual([["null", ["a", "b"]], ["undef", ["a"]]]);
    handle.dispose();
  });

  it("R3-2: an own map returning a number is accepted like stock", async () => {
    const { handle } = await boot();
    for (const ret of [5, 0]) {
      const surfaces = ["a"];
      surfaces.map = () => ret;
      const { error, value } = await outcome(() => handle.subscribeRulesetItems({ surfaces, callback: cb() }));
      expect(error).toBeUndefined();
      expect(value && typeof value.unsubscribe).toBe("function");
    }
    handle.dispose();
  });

  it("R4-1: a non-array own-map copy registers no filter (stock: surfaces instanceof Array), so delivery is unfiltered and unaffected", async () => {
    const copies = [5, true, {}, () => {}, "xb"];
    for (const ret of copies) {
      const onDecisions = vi.fn();
      const { handle, worker } = await boot({ onDecisions });
      const seen = [];
      const later = vi.fn();
      emit(worker, prop("p0", "a"));
      await tick();
      const surfaces = ["a"];
      surfaces.map = () => ret;
      const sub = await handle.subscribeRulesetItems({ surfaces, callback: (r) => seen.push(r.propositions.map((p) => p.scope)) });
      expect(typeof sub.unsubscribe).toBe("function");
      await handle.subscribeRulesetItems({ callback: later });
      emit(worker, prop("p1", "a"), prop("p2", "b"));
      await tick();
      expect(seen).toEqual([["a"], ["a", "b"]]);
      expect(later).toHaveBeenCalledTimes(2);
      handle.dispose();
    }
  });

  it("R3-3: an own map returning an array-like is uniqueness-checked by index, like stock", async () => {
    const { handle } = await boot();
    const surfaces = ["a"];
    surfaces.map = () => ({ length: 2, 0: "q", 1: "q" });
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces, callback: cb() }), `Error: 'surfaces': Expected array values to be unique, but got {"0":"q","1":"q","length":2}.`);
    handle.dispose();
  });

  it("R3-4: uniqueness ignores a patched Symbol.iterator on the copy", async () => {
    const { handle } = await boot();
    const surfaces = ["a"];
    surfaces.map = () => { const r = ["q", "q"]; r[Symbol.iterator] = function* () { yield "x"; }; return r; };
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces, callback: cb() }), `Error: 'surfaces': Expected array values to be unique, but got ["q","q"].`);
    handle.dispose();
  });

  it("A5: a known-key getter that throws is wrapped with the thrown error's own name (the read is outside the per-key try)", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ get surfaces() { throw new Error("g"); }, callback: cb() }), "Error: g");
    await rejectsWith(() => handle.subscribeRulesetItems({ get surfaces() { throw new TypeError("g"); }, callback: cb() }), "TypeError: g");
    handle.dispose();
  });

  it("A6: a known-key getter throwing a bare string gives the bare text; an index getter throwing a bare string gives a bare 'Error'", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ get surfaces() { throw "g"; }, callback: cb() }), "g");
    const arr = ["a"];
    Object.defineProperty(arr, "0", { get() { throw "g"; } });
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: arr, callback: cb() }), "Error");
    handle.dispose();
  });

  it("A7: an index getter and a length getter that throw are wrapped; the elements are read once", async () => {
    const { handle } = await boot();
    const arr = ["a"];
    Object.defineProperty(arr, "0", { get() { throw new Error("idx"); } });
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: arr, callback: cb() }), "Error: idx");
    const len = new Proxy(["a"], { get(t, k) { if (k === "length") throw new Error("len"); return t[k]; } });
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: len, callback: cb() }), "Error: len");
    let reads = 0;
    const once = ["a"];
    Object.defineProperty(once, "0", { get() { reads += 1; return "a"; } });
    await handle.subscribeRulesetItems({ surfaces: once, callback: cb() });
    expect(reads).toBe(1);
    handle.dispose();
  });

  it("A8: a Proxy whose ownKeys throws is wrapped (the unknown-field scan re-reads the keys)", async () => {
    const { handle } = await boot();
    const p = new Proxy({ callback: cb() }, { ownKeys() { throw new TypeError("k"); } });
    await rejectsWith(() => handle.subscribeRulesetItems(p), "TypeError: k");
    handle.dispose();
  });

  it("A9: a throwing unknown-key getter is wrapped even beside a known-key error", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: "a", get zzz() { throw new Error("u"); }, callback: cb() }), "Error: u");
    handle.dispose();
  });

  it("A10: an own getter named like an inherited key (constructor) is re-read and wrapped", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ get constructor() { throw new Error("c"); }, callback: cb() }), "Error: c");
    handle.dispose();
  });

  it("A11: BigInt options and a circular-array options value reject with a wrapped TypeError", async () => {
    const { handle } = await boot();
    for (const [options, text] of [[1n, BIGINT], [circArray(), CIRC_ARR]]) {
      const { error } = await outcome(() => handle.subscribeRulesetItems(options));
      expect(error.message).toBe(wrap(`TypeError: ${text}`));
    }
    handle.dispose();
  });

  it("A12: a rejected call registers nothing, even when the throw came from a getter", async () => {
    const { handle, worker } = await boot();
    const seen = [];
    const { error } = await outcome(() => handle.subscribeRulesetItems({ surfaces: [1n], callback: (r) => seen.push(r) }));
    expect(error).toBeInstanceOf(Error);
    emit(worker, prop("p1"));
    await tick();
    expect(seen).toEqual([]);
    handle.dispose();
  });

  // Green guards: stock accepts these and the port already does.
  it("G1: a circular plain-object options value only reports the missing callback", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems(circular()), "Error: 'callback' is a required option");
    handle.dispose();
  });

  it("G2: inherited-name keys ({constructor:1}, {toString:1}) are not unknown fields and register", async () => {
    const { handle } = await boot();
    for (const extra of [{ constructor: 1 }, { toString: 1 }]) {
      const r = await handle.subscribeRulesetItems({ ...extra, callback: cb() });
      expect(Object.keys(r)).toEqual(["unsubscribe"]);
    }
    handle.dispose();
  });

  it("G3: the plain validation wrapper text is unchanged and plain getters are read once", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: "a", callback: cb() }), `Error: 'surfaces': Expected an array, but got "a".`);
    const reads = { surfaces: 0, callback: 0 };
    await handle.subscribeRulesetItems({ get surfaces() { reads.surfaces += 1; return ["s1"]; }, get callback() { reads.callback += 1; return cb(); } });
    expect(reads).toEqual({ surfaces: 1, callback: 1 });
    handle.dispose();
  });
});

describe("071-17 B: a replay throw rejects the subscribe promise and keeps the subscription", () => {
  const replayed = async (callback, via = "handle") => {
    const ctx = await boot();
    emit(ctx.worker, prop("p0"));
    await tick();
    const call = via === "bridge"
      ? () => createAlloyCommandBridge(ctx.handle)("subscribeRulesetItems", { callback })
      : () => ctx.handle.subscribeRulesetItems({ callback });
    return { ...ctx, result: await outcome(call) };
  };

  it("B1: the promise rejects with [alloy] <message>, as an Error, and sink-threw is emitted once", async () => {
    const { result, diags, handle } = await replayed(throwing(new Error("boom")));
    expect(result.value).toBeUndefined();
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toBe("[alloy] boom");
    expect(sinkThrew(diags)).toHaveLength(1);
    handle.dispose();
  });

  it("B2: a non-Error throw becomes an Error with the [alloy] prefix; undefined gives an empty message", async () => {
    const a = await replayed(throwing("str"));
    expect(a.result.error).toBeInstanceOf(Error);
    expect(a.result.error.message).toBe("[alloy] str");
    a.handle.dispose();
    const b = await replayed(() => { throw undefined; });
    expect(b.result.error).toBeInstanceOf(Error);
    expect(b.result.error.message).toBe("[alloy] ");
    b.handle.dispose();
  });

  it("B3: the thrown Error object itself is rejected; a DOMException (read-only message) rejects as the same object with message x", async () => {
    const e = new Error("boom");
    const a = await replayed(throwing(e));
    expect(a.result.error).toBe(e);
    a.handle.dispose();
    const d = new DOMException("x");
    const b = await replayed(throwing(d));
    expect(b.result.error).toBe(d);
    expect(b.result.error.message).toBe("x");
    b.handle.dispose();
  });

  it("B4: once the subscribe promise settles, the subscription is still registered and later emissions arrive (green guard)", async () => {
    let calls = 0;
    const { handle, worker } = await replayed(() => { calls += 1; throw new Error("boom"); });
    expect(calls).toBe(1);
    await captureUnhandled(async () => { emit(worker, prop("p1")); await tick(); });
    expect(calls).toBe(2);
    handle.dispose();
  });

  it("B5: the stock-command bridge rejects the same way", async () => {
    const { result, handle } = await replayed(throwing(new Error("boom")), "bridge");
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toBe("[alloy] boom");
    handle.dispose();
  });

  it("G4: a non-throwing replay still resolves { unsubscribe } (green guard)", async () => {
    const seen = [];
    const { result, handle } = await replayed((r) => seen.push(r.propositions.length));
    expect(Object.keys(result.value)).toEqual(["unsubscribe"]);
    expect(seen).toEqual([1]);
    handle.dispose();
  });
});

describe("071-17 C: a live callback throw skips later subscribers and surfaces as a deferred unhandled rejection", () => {
  const live = async (setup, { expectCount = 1 } = {}) => {
    const ctx = await boot();
    setup(ctx);
    await tick(0);
    const reasons = await captureUnhandled(async () => { emit(ctx.worker, prop("p1")); await tick(0); }, { expectCount });
    return { ...ctx, reasons };
  };

  it("C1: the throw skips the later subscribers for that emission only; the next emission reaches all", async () => {
    const boom = new Error("boom");
    let first = true;
    const later = vi.fn();
    const ctx = await boot();
    ctx.handle.subscribeRulesetItems({ callback: () => { if (first) { first = false; throw boom; } } });
    ctx.handle.subscribeRulesetItems({ callback: later });
    await tick(0);
    const r1 = await captureUnhandled(async () => { emit(ctx.worker, prop("p1")); await tick(0); }, { expectCount: 1 });
    expect(r1).toHaveLength(1);
    expect(later).not.toHaveBeenCalled();
    const r2 = await captureUnhandled(async () => { emit(ctx.worker, prop("p2")); await tick(0); });
    expect(r2).toHaveLength(0);
    expect(later).toHaveBeenCalledTimes(1);
    ctx.handle.dispose();
  });

  it("C2: the rejection reason is the callback's own object, unprefixed", async () => {
    const boom = new Error("boom");
    const { reasons, handle } = await live(({ handle: h }) => h.subscribeRulesetItems({ callback: throwing(boom) }));
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toBe(boom);
    expect(reasons[0].message).toBe("boom");
    handle.dispose();
  });

  it("C3: non-Error throws surface as the raw value (no toError, no prefix)", async () => {
    const a = await live(({ handle: h }) => h.subscribeRulesetItems({ callback: throwing("str") }));
    expect(a.reasons).toEqual(["str"]);
    a.handle.dispose();
    const b = await live(({ handle: h }) => h.subscribeRulesetItems({ callback: () => { throw undefined; } }));
    expect(b.reasons).toHaveLength(1);
    expect(b.reasons[0]).toBeUndefined();
    b.handle.dispose();
  });

  it("C4: with two throwers only the first is called, and one reason surfaces", async () => {
    const e1 = new Error("one");
    const second = vi.fn(() => { throw new Error("two"); });
    const { reasons, handle } = await live(({ handle: h }) => {
      h.subscribeRulesetItems({ callback: throwing(e1) });
      h.subscribeRulesetItems({ callback: second });
    });
    expect(second).not.toHaveBeenCalled();
    expect(reasons).toEqual([e1]);
    handle.dispose();
  });

  it("R2-3: a thrown value that cannot be stringified is still held and surfaced as the raw reason", async () => {
    const odd = Object.create(null);
    const { reasons, handle } = await live(({ handle: h }) => h.subscribeRulesetItems({ callback: throwing(odd) }));
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toBe(odd);
    handle.dispose();
  });

  it("C5: the sink-threw diagnostic is still emitted once per throwing emission", async () => {
    const { diags, handle } = await live(({ handle: h }) => h.subscribeRulesetItems({ callback: throwing(new Error("boom")) }));
    expect(sinkThrew(diags)).toHaveLength(1);
    handle.dispose();
  });

  it("C6: a non-throwing subscriber raises no rejection (green guard)", async () => {
    const seen = vi.fn();
    const { reasons, handle } = await live(({ handle: h }) => h.subscribeRulesetItems({ callback: seen }), { expectCount: 0 });
    expect(reasons).toEqual([]);
    expect(seen).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it("C7: in a mixed message the renderer and onDecisions finish before the deferred error surfaces", async () => {
    const onDecisions = vi.fn();
    const boom = new Error("boom");
    const ctx = await boot({ onDecisions });
    ctx.handle.subscribeRulesetItems({ callback: throwing(boom) });
    await tick(0);
    const banner = prop("d1", "banner");
    let decidedAtSurface = null;
    const reasons = await captureUnhandled(async () => {
      ctx.worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: prop("p1"), channel: "ruleset-items" }, { scope: "banner", content: banner }] });
      await tick(0);
    }, { expectCount: 1, onReason: () => { decidedAtSurface = onDecisions.mock.calls.length; } });
    expect(reasons).toEqual([boom]);
    expect(decidedAtSurface).toBe(1);
    ctx.handle.dispose();
  });

  it("C8: the error also surfaces when a later step rejects (a render that throws), exactly once", async () => {
    const boom = new Error("boom");
    const ctx = await boot();
    ctx.handle.subscribeRulesetItems({ callback: throwing(boom) });
    await tick(0);
    // The {...proposition} copy in the renderer reads every enumerable field; nothing else reads `trap`.
    const trapped = { id: "d2", scope: "banner", scopeDetails: { decisionProvider: "TGT" }, items: [], get trap() { throw new Error("render"); } };
    const reasons = await captureUnhandled(async () => {
      ctx.worker.emit({ type: "decisions", decisions: [{ scope: "s1", content: prop("p1"), channel: "ruleset-items" }, { scope: "banner", content: trapped }] });
      await tick(0);
    }, { expectCount: 1 });
    expect(reasons).toEqual([boom]);
    ctx.handle.dispose();
  });

  it("C9: the sendEvent outcome is unchanged by a throwing subscriber (green guard)", async () => {
    const answer = [{ scope: "s1", content: prop("p1"), channel: "ruleset-items" }];
    const run = async (subscriber) => {
      const ctx = await boot();
      if (subscriber) { ctx.handle.subscribeRulesetItems({ callback: subscriber }); await tick(0); }
      ctx.worker.answers.push({ decisions: answer });
      let result;
      await captureUnhandled(async () => { result = await ctx.handle.sendEvent({ xdm: {}, renderDecisions: false }); });
      ctx.handle.dispose();
      return result;
    };
    const baseline = await run(null);
    const withThrow = await run(throwing(new Error("boom")));
    expect(withThrow).toEqual(baseline);
  });
});
