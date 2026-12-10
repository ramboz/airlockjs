import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy, createAlloyCommandBridge } from "../adapters/eds/index.js";

// Slice 071-16 (C6, hermetic): subscribeRulesetItems validates its options like pinned stock Alloy 2.31.1 (the objectOf validator in
// createSubscribeRulesetItems.js:24-32, the wrapper in validateCommandOptions.js:26, the [alloy] prefix from injectHandleError.js:30),
// and the stock-command bridge routes the command to the handle. A fake Worker stands in for the chamber; no SDK is loaded.
const DS = "12345678-1234-1234-1234-123456789012";
const NS = "https://ns.adobe.com/personalization/";
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", onDecisions: () => {}, ...extra });
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const prop = (id, scope = "s1") => ({ id, scope, scopeDetails: { decisionProvider: "TGT" }, items: [{ id: `${id}-i`, schema: `${NS}json-content-item`, data: {} }] });
const emit = (worker, ...props) => worker.emit({ type: "decisions", decisions: props.map((p) => ({ scope: p.scope, content: p, channel: "ruleset-items" })) });
const W = (inner) => `[alloy] Invalid subscribeRulesetItems command options:\n\t - Error: ${inner} For command documentation see: https://adobe.ly/3sHgQHb`;

class Worker {
  constructor() { this.handlers = []; this.messages = []; Worker.instances.push(this); }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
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

const boot = async () => {
  const handle = await bootAlloy(entry({ consent: OPEN }));
  return { handle, worker: Worker.instances[Worker.instances.length - 1] };
};
// Calls without a synchronous throw and returns the rejection (or the resolved value when it does not reject).
const outcome = async (call) => {
  let p;
  expect(() => { p = call(); }).not.toThrow();
  return p.then((value) => ({ value }), (error) => ({ error }));
};
const rejectsWith = async (call, inner) => {
  const { error, value } = await outcome(call);
  expect(value).toBeUndefined();
  expect(error).toBeInstanceOf(Error);
  expect(error.message).toBe(W(inner));
};
const cb = () => () => {};

describe("071-16 V1: options validation matches stock", () => {
  it("a non-object options value is rejected at the top level (path 'undefined')", async () => {
    const { handle } = await boot();
    for (const [options, got] of [["x", '"x"'], [5, "5"], [true, "true"], [[], "[]"], [() => {}, "undefined"]]) {
      await rejectsWith(() => handle.subscribeRulesetItems(options), `'undefined': Expected an object, but got ${got}.`);
    }
    handle.dispose();
  });

  it("surfaces and schemas must be arrays", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: "a", callback: cb() }), `'surfaces': Expected an array, but got "a".`);
    await rejectsWith(() => handle.subscribeRulesetItems({ schemas: 3, callback: cb() }), `'schemas': Expected an array, but got 3.`);
    handle.dispose();
  });

  it("elements must be strings and unique; uniqueness runs only on an array whose elements passed", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: [1, 2], callback: cb() }), `'surfaces[0]': Expected a string, but got 1.\n'surfaces[1]': Expected a string, but got 2.`);
    await rejectsWith(() => handle.subscribeRulesetItems({ schemas: ["a", "a"], callback: cb() }), `'schemas': Expected array values to be unique, but got ["a","a"].`);
    handle.dispose();
  });

  it("collects every known-key error in schema order, joined by a newline", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ callback: "x", schemas: [1], surfaces: "a" }),
      `'surfaces': Expected an array, but got "a".\n'schemas[0]': Expected a string, but got 1.\n'callback': Expected a function, but got "x".`);
    handle.dispose();
  });

  it("the callback is required and must be a function", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({}), `'callback' is a required option`);
    await rejectsWith(() => handle.subscribeRulesetItems({ callback: null }), `'callback' is a required option`);
    await rejectsWith(() => handle.subscribeRulesetItems({ callback: "x" }), `'callback': Expected a function, but got "x".`);
    handle.dispose();
  });

  it("unknown fields are reported per key in own-key order, and only when every known key passed", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ callback: cb(), foo: 1, bar: 2 }), `'foo': Unknown field.\n'bar': Unknown field.`);
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: "a", callback: cb(), foo: 1 }), `'surfaces': Expected an array, but got "a".`);
    handle.dispose();
  });

  it("undefined options behave like an empty object", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems(), `'callback' is a required option`);
    await rejectsWith(() => handle.subscribeRulesetItems(undefined), `'callback' is a required option`);
    handle.dispose();
  });

  it("null options reject (stock skips validation, then destructuring null fails) and never throw synchronously", async () => {
    const { handle } = await boot();
    const { error, value } = await outcome(() => handle.subscribeRulesetItems(null));
    expect(value).toBeUndefined();
    expect(error).toBeInstanceOf(Error);
    expect(error.message.startsWith("[alloy] ")).toBe(true);
    handle.dispose();
  });

  // Stock's string() is null-safe, so null and undefined elements pass; uniqueness compares string-coerced keys (isUnique.js).
  it("null and undefined array elements are accepted, as stock's null-safe string() does", async () => {
    const { handle } = await boot();
    for (const surfaces of [[null], ["a", undefined]]) {
      const r = await handle.subscribeRulesetItems({ surfaces, callback: cb() });
      expect(Object.keys(r)).toEqual(["unsubscribe"]);
    }
    handle.dispose();
  });

  it("uniqueness compares string-coerced values, so null collides with \"null\" and a second null", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: [null, "null"], callback: cb() }), `'surfaces': Expected array values to be unique, but got [null,"null"].`);
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: [null, null], callback: cb() }), `'surfaces': Expected array values to be unique, but got [null,null].`);
    handle.dispose();
  });

  it("a number element is still rejected, not coerced to match a string", async () => {
    const { handle } = await boot();
    await rejectsWith(() => handle.subscribeRulesetItems({ surfaces: [1, "1"], callback: cb() }), `'surfaces[0]': Expected a string, but got 1.`);
    handle.dispose();
  });

  it("reads each known key exactly once and registers from the values it read", async () => {
    const { handle, worker } = await boot();
    const reads = { surfaces: 0, schemas: 0, callback: 0 };
    const seen = [];
    const cbk = (r) => seen.push(r.propositions.map((p) => p.scope));
    const options = {
      get surfaces() { reads.surfaces += 1; return reads.surfaces === 1 ? ["s1"] : ["s2"]; },
      get schemas() { reads.schemas += 1; return null; },
      get callback() { reads.callback += 1; return reads.callback === 1 ? cbk : () => seen.push("second read"); },
    };
    await handle.subscribeRulesetItems(options);
    expect(reads).toEqual({ surfaces: 1, schemas: 1, callback: 1 });
    emit(worker, prop("p1", "s1"), prop("p2", "s2"));
    await tick();
    expect(seen).toEqual([["s1"]]);
    handle.dispose();
  });

  it("a rejected call registers nothing: no replay and no later delivery", async () => {
    const { handle, worker } = await boot();
    emit(worker, prop("p0"));
    const seen = [];
    const bad = [{ surfaces: "x", callback: (r) => seen.push(r) }, { callback: (r) => seen.push(r), foo: 1 }];
    for (const options of bad) {
      const { error, value } = await outcome(() => handle.subscribeRulesetItems(options));
      expect(value).toBeUndefined();
      expect(error).toBeInstanceOf(Error);
    }
    emit(worker, prop("p1"));
    await tick();
    expect(seen).toEqual([]);
    handle.dispose();
  });

  it("filters are the validated copies: mutating the page's arrays after subscribing changes nothing", async () => {
    const { handle, worker } = await boot();
    const surfaces = ["s1"];
    const schemas = [`${NS}json-content-item`];
    const seen = [];
    await handle.subscribeRulesetItems({ surfaces, schemas, callback: (r) => seen.push(r.propositions.map((p) => p.scope)) });
    surfaces.push("s2");
    schemas.length = 0;
    emit(worker, prop("p1", "s1"), prop("p2", "s2"));
    await tick();
    expect(seen).toEqual([["s1"]]);
    handle.dispose();
  });

  it("null filters, valid options and an inherited-name key are accepted as before", async () => {
    const { handle, worker } = await boot();
    const seen = [];
    const options = [{ surfaces: null, schemas: undefined }, { surfaces: ["s1"], schemas: [`${NS}json-content-item`] }, { constructor: 1 }];
    for (const extra of options) {
      const r = await handle.subscribeRulesetItems({ ...extra, callback: (res) => seen.push(res.propositions.length) });
      expect(Object.keys(r)).toEqual(["unsubscribe"]);
    }
    emit(worker, prop("p1", "s1"));
    await tick();
    expect(seen).toEqual([1, 1, 1]);
    handle.dispose();
  });
});

describe("071-16 V2: the stock-command bridge routes subscribeRulesetItems to the handle", () => {
  it("resolves { unsubscribe } and delivers an emission to the page callback", async () => {
    const { handle, worker } = await boot();
    const alloy = createAlloyCommandBridge(handle);
    const seen = [];
    const r = await alloy("subscribeRulesetItems", { callback: (res) => seen.push(res.propositions.map((p) => p.id)) });
    expect(Object.keys(r)).toEqual(["unsubscribe"]);
    emit(worker, prop("p1"));
    await tick();
    expect(seen).toEqual([["p1"]]);
    r.unsubscribe();
    emit(worker, prop("p2"));
    await tick();
    expect(seen).toHaveLength(1);
    handle.dispose();
  });

  it("invalid options reject with the stock wrapper text; undefined and null do not throw synchronously", async () => {
    const { handle } = await boot();
    const alloy = createAlloyCommandBridge(handle);
    await rejectsWith(() => alloy("subscribeRulesetItems", { surfaces: "a", callback: cb() }), `'surfaces': Expected an array, but got "a".`);
    await rejectsWith(() => alloy("subscribeRulesetItems"), `'callback' is a required option`);
    const { error } = await outcome(() => alloy("subscribeRulesetItems", null));
    expect(error).toBeInstanceOf(Error);
    handle.dispose();
  });

  it("the chamber allowlist is unchanged: other commands are still refused", async () => {
    const { handle } = await boot();
    const alloy = createAlloyCommandBridge(handle);
    await expect(alloy("evaluateRulesets", {})).rejects.toThrow(/not a host command/);
    handle.dispose();
  });
});
