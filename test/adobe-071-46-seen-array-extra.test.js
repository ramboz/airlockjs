// 071-46 (071-45 residuals 8 and 6): the bridge rejects a `decisionContext` stock rejects when the failing object is reached again through a shared
// reference (a swallowed leaf must not leave a half-built copy behind) or sits on a non-index own key of an array. Claim boundary: bridge verdicts and the
// copy handed to its handle (no real SDK; no assertion pins message text). R46-* are RED at base 922379a4 (by assertion); G46-* are green before and after.
// G46-h (headroom) runs first of all: it needs a cold stack, and every later row warms the JIT.
import { describe, it, expect, vi } from "vitest";
import { createAlloyCommandBridge } from "../adapters/eds/index.js";

const quiet = { onDiagnostic: () => {} };
const bridge = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  const alloy = createAlloyCommandBridge(handle, quiet);
  const hook = vi.fn();
  return { handle, sent, alloy, hook, withHook: () => alloy("configure", { onBeforeEventSend: hook }) };
};

const chain = (n, leaf) => { let o = leaf; for (let i = 0; i < n; i += 1) o = { n: o }; return o; };
const depthOf = (o) => { let d = 0; while (o && typeof o === "object" && "n" in o) { o = o.n; d += 1; } return d; };
const boom = () => { throw new Error("g"); };
const throwingObject = () => Object.defineProperty({}, "a", { enumerable: true, get: boom });
const throwingArray = (key = "x") => Object.defineProperty([], key, { enumerable: true, get: boom });
const nullProto = (props) => Object.defineProperties(Object.create(null), Object.getOwnPropertyDescriptors(props));
const withDc = (decisionContext) => ({ xdm: {}, personalization: { decisionContext } });

async function expectRejectedBeforeHook(options) {
  const { alloy, handle, hook, withHook } = bridge();
  await withHook();
  await expect(alloy("sendEvent", options)).rejects.toBeDefined();
  expect(handle.sendEvent).not.toHaveBeenCalled();
  expect(hook).not.toHaveBeenCalled();
}
async function expectResolved(options) {
  const { alloy, handle, sent } = bridge();
  await expect(alloy("sendEvent", options)).resolves.toBeDefined();
  expect(handle.sendEvent).toHaveBeenCalledTimes(1);
  return sent[0];
}

describe("071-46 shared references and array extra keys", () => {
  // The overflow rows (G46-f..h) run first: they depend on a cold stack, and the time-bounded DAG rows below warm the JIT and shrink frames enough that a 5000-deep chain stops overflowing.
  it("G46-h: stack headroom stays at base's: a 2500-deep decisionContext still keeps Date and Map values", async () => {
    const e = await expectResolved(withDc({ c: chain(2500, { f() {}, d: new Date(0), m: new Map([[1, 2]]) }) }));
    let o = e.personalization.decisionContext.c;
    for (let i = 0; i < 2500; i += 1) o = o.n;
    expect(o.d).toBeInstanceOf(Date);
    expect(o.m).toBeInstanceOf(Map);
    expect("f" in o).toBe(false);
  });

  it("G46-f2: a replayed stack overflow keeps the JSON fallback", async () => {
    const D = chain(5000, 1);
    await expectResolved(withDc({ a: nullProto({ D }), b: { x: D } }));
  });

  it("R46-6: a stack overflow keeps the JSON fallback when the object is reached again shallower (b is not base's stale half-built copy)", async () => {
    const D = chain(5000, 1);
    const e = await expectResolved(withDc({ a: nullProto({ D }), b: D }));
    // cold overflow cleanup can truncate the copy (about 2800 deep in vitest); base hands back the stale 0-deep entry
    expect(depthOf(e.personalization.decisionContext.b)).toBeGreaterThan(1000);
  });

  it("G46-f: a stack overflow keeps the JSON fallback when the object is reached again shallower (resolves)", async () => {
    const D = chain(5000, 1);
    await expectResolved(withDc({ a: nullProto({ D }), b: D }));
  });

  it("G46-g: a memoised overflow is not replayed on a shallower path", async () => {
    // The overflow must land inside X, whose depth depends on the stack, so the prefix depth is swept (plain node lands near 2300-2900, vitest near 5000-5500).
    for (let p = 1500; p <= 6500; p += 100) {
      const X = chain(800, { f() {}, b: 1n });
      const e = await expectResolved(withDc({ a: nullProto({ p: chain(p, X) }), b: X }));
      expect(e.personalization.decisionContext.b).toBeDefined();
    }
  }, 60000);

  it("R46-7: a shallower re-walk drops a memoised RangeError, so a later deeper reference walks again (and b is the real copy, not base's stale one)", async () => {
    // X's getter throws a RangeError on its first ten reads only (every enclosing frame's structuredClone reads it first, then the walk; the count is tuned to this shape): the deep reference inside `a` records it, the shallower `b` re-walks and succeeds, and `c` (a function slot forces the rebuilt walk down to X) must walk again instead of replaying the old record
    let reads = 0;
    const X = Object.defineProperty({}, "g", { enumerable: true, get() { reads += 1; if (reads <= 10) throw new RangeError("once"); return 1; } });
    const e = await expectResolved(withDc({ a: nullProto({ p: chain(5, X) }), b: X, c: chain(12, { f() {}, x: X }) }));
    expect(e.personalization.decisionContext.b.g).toBe(1);
    expect(depthOf(e.personalization.decisionContext.c)).toBe(12);
  });

  it("R46-1: a throwing object reached again after a leaf swallowed it rejects (directly, through an array, with a second leaf between)", async () => {
    const s = throwingObject();
    const np = nullProto({ s });
    await expectRejectedBeforeHook(withDc({ a: np, b: s }));
    await expectRejectedBeforeHook(withDc({ a: np, b: [s] }));
    await expectRejectedBeforeHook(withDc({ a: np, c: nullProto({ s }), b: s }));
  });

  it("R46-2: an array with a throwing non-index own getter rejects, plain, as a Proxy([]) and under key 4294967295", async () => {
    await expectRejectedBeforeHook(withDc({ arr: throwingArray() }));
    await expectRejectedBeforeHook(withDc({ arr: new Proxy(throwingArray(), {}) }));
    await expectRejectedBeforeHook(withDc({ arr: throwingArray("4294967295") }));
    await expectRejectedBeforeHook(withDc({ o: { list: [1, { arr: throwingArray() }] } }));
  });

  it("G46-a: order, shared leaves and leaf cycles keep stock's verdicts", async () => {
    const s = throwingObject();
    const np = nullProto({ s });
    await expectRejectedBeforeHook(withDc({ b: s, a: np }));
    await expectResolved(withDc({ a: np, b: nullProto({ s }) }));
    const cyc = nullProto({}); cyc.self = cyc;
    await expectResolved(withDc({ a: cyc, b: cyc }));
  });

  it("R46-3: a leaf that swallowed an error hands the same copy for every reference to it", async () => {
    const npk = nullProto({ k: 1, s: throwingObject() });
    const e = await expectResolved(withDc({ a: npk, b: npk }));
    expect(e.personalization.decisionContext.b).toStrictEqual(e.personalization.decisionContext.a);
    expect(e.personalization.decisionContext.a).toStrictEqual({});
  });

  it("G46-c: an array structuredClone can copy keeps its non-index keys and BigInt slots", async () => {
    const arr = Object.assign([1, 2n], { x: 5n });
    const e = await expectResolved(withDc({ arr }));
    expect(e.personalization.decisionContext.arr).toStrictEqual(arr);
    expect(e.personalization.decisionContext.arr.x).toBe(5n);
  });

  it("R46-4: an array that needs the rebuild keeps its non-index keys (BigInt reaches the handle), drops function values and keeps index slots", async () => {
    const arr = Object.assign([1, () => 2, 3n], { x: 5n, f() {}, y: { z: 1 } });
    const e = await expectResolved(withDc({ arr }));
    const out = e.personalization.decisionContext.arr;
    expect(out.length).toBe(3);
    expect(out[0]).toBe(1);
    expect(out[1]).toBeNull();
    expect(out[2]).toBe(3n);
    expect(out.x).toBe(5n);
    expect("f" in out).toBe(false);
    expect(out.y).toStrictEqual({ z: 1 });
    expect(Object.keys(out)).toStrictEqual(["0", "1", "2", "x", "y"]);
  });

  it("R46-5: a root decisionContext array with a throwing non-index getter rejects", async () => {
    await expectRejectedBeforeHook(withDc(throwingArray()));
  });

  it("G46-d: a DAG of shared swallowed leaves resolves quickly (a leaf that deleted its entry is exponential)", async () => {
    const s = throwingObject();
    let o = nullProto({ s });
    for (let i = 0; i < 18; i += 1) o = nullProto({ a: o, b: o, s });
    const t = Date.now();
    await expectResolved(withDc({ top: o }));
    expect(Date.now() - t).toBeLessThan(3000);
  }, 20000);

  it("G46-e: a failing non-leaf shared by many leaves is not re-walked per leaf", async () => {
    let f = { s: throwingObject() };
    for (let i = 0; i < 800; i += 1) f = { x: f };
    const dc = {};
    for (let i = 0; i < 400; i += 1) dc[`l${i}`] = nullProto({ f });
    const t = Date.now();
    await expectResolved(withDc(dc));
    expect(Date.now() - t).toBeLessThan(4000);
  }, 30000);

});
