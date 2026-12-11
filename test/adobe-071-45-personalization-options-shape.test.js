// 071-45 (R1, 0a, R2, N1; 071-43 residual 0a/0b; 071-44 getter pin): the bridge matches stock's verdicts for extra `personalization` keys, a ~2000-deep
// `decisionContext`, opaque `personalization`/`decisionContext`, non-object `sendEvent` options, and a throwing/toJSON-bearing `decisionContext`.
// Claim boundary: bridge verdicts and what it hands to its handle (no real SDK; real-SDK rejection text is held to H2). No assertion pins message text.
// R45-* are RED at base 8566591; G45-* are green before and after except G45-f4 (RED at base).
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
const revoked = () => { const r = Proxy.revocable({}, {}); r.revoke(); return r.proxy; };
const boom = () => { throw new Error("g"); };
class C { constructor() { Object.defineProperty(this, "a", { enumerable: true, get: boom }); } }
C.prototype.toJSON = () => 1;
const nullProto = (props) => Object.defineProperties(Object.create(null), Object.getOwnPropertyDescriptors(props));
const throwing = (thrower) => ({ toJSON() { return 1; }, get a() { return thrower(); } });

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
const withDc = (decisionContext) => ({ xdm: {}, personalization: { decisionContext } });

describe("071-45 personalization and options shape", () => {
  it("R45-1: unknown personalization keys stock accepts do not reject; the key is dropped, siblings kept", async () => {
    const cyc = {}; cyc.me = cyc;
    const values = [1n, cyc, { toJSON() { throw new Error("t"); } }, revoked(), new Proxy({}, { get() { throw new Error("p"); } })];
    for (const v of values) {
      const e = await expectResolved({ xdm: {}, personalization: { keep: 1, foo: v } });
      expect(e.personalization).toStrictEqual({ keep: 1 });
    }
  });

  it("G45-a: a throwing getter on an unknown key still rejects; functions drop; a 5000-deep unknown value resolves", async () => {
    await expectRejectedBeforeHook({ xdm: {}, personalization: { keep: 1, get foo() { throw new Error("g"); } } });
    const e = await expectResolved({ xdm: {}, personalization: { keep: 1, foo() {} } });
    expect(e.personalization).toStrictEqual({ keep: 1 });
    await expectResolved({ xdm: {}, personalization: { foo: chain(5000, 1) } });
  });

  it("R45-2: a decisionContext 2000 levels deep with a function and BigInt resolves; Proxy(Date) leaf too; 9000 still rejects", async () => {
    const e = await expectResolved(withDc(chain(2000, { f() {}, b: 1n })));
    let o = e.personalization.decisionContext;
    for (let i = 0; i < 2000; i += 1) o = o.n;
    expect(o.b).toBe(1n);
    expect("f" in o).toBe(false);
    await expectResolved(withDc(chain(2000, new Proxy(new Date(0), {}))));
    await expectRejectedBeforeHook(withDc(chain(9000, 1)));
  });

  it("R45-3: a function, Symbol or Proxy(function) decisionContext or personalization rejects before the hook; null and arrays keep their verdicts", async () => {
    for (const v of [() => 1, Symbol("s"), new Proxy(() => 1, {})]) {
      await expectRejectedBeforeHook(withDc(v));
      await expectRejectedBeforeHook({ xdm: {}, personalization: v });
    }
    await expectResolved({ xdm: {}, personalization: null });
    const e = await expectResolved(withDc([1, 2]));
    expect(e.personalization.decisionContext).toStrictEqual([1, 2]);
  });

  it("R45-4: non-object sendEvent options reject before the hook; undefined, {} and null-proto resolve", async () => {
    const options = [() => 1, Symbol("s"), new Proxy(() => 1, {}), "abc", 5, true, [], new Proxy([], {}), 1n, null];
    for (const o of options) {
      const { alloy, handle, hook, withHook } = bridge();
      await withHook();
      await expect(alloy("sendEvent", o)).rejects.toBeDefined();
      expect(handle.sendEvent).not.toHaveBeenCalled();
      expect(hook).not.toHaveBeenCalled();
    }
    for (const o of [undefined, {}, Object.create(null)]) await expectResolved(o);
  });

  it("R45-5: a throwing or toJSON-bearing decisionContext rejects before the hook (stock rejects at validator or run)", async () => {
    const rows = [
      throwing(boom),
      { o: throwing(boom) },
      { o: { toJSON() { return {}; }, r: revoked() } },
      throwing(() => { throw new RangeError("r"); }),
      { o: throwing(() => { throw new RangeError("r"); }) },
      { o: throwing(() => new Array(-1)) },
      { o: throwing(() => new Date(NaN).toISOString()) },
      { o: (() => { const o = { toJSON() { return 1; } }; Object.defineProperty(o, "a", { enumerable: true, get() { return this.a; } }); return o; })() },
      { o: new Proxy({ toJSON() { return 1; } }, { ownKeys() { throw new RangeError("k"); } }) },
      chain(500, throwing(() => { throw new RangeError("r"); })),
      { deep: chain(1200, { f() {} }), o: throwing(() => { throw new RangeError("r"); }) },
      { o: new Proxy([], { getPrototypeOf() { throw new Error("p"); } }) },
      { a: chain(1100, nullProto({ toJSON() { return 1; }, r: revoked() })), o: throwing(() => { throw new RangeError("r"); }) },
      nullProto({ toJSON() { return 1; }, get a() { return boom(); } }),
      new C(),
    ];
    for (const dc of rows) await expectRejectedBeforeHook(withDc(dc));
  });

  it("G45-f: non-plain nested leaves stock never reads still resolve", async () => {
    await expectResolved(withDc({ o: nullProto({ toJSON() { return 1; }, get a() { return boom(); } }) }));
    await expectResolved(withDc({ o: new C() }));
    class C2 {}
    C2.prototype.toJSON = () => ({});
    const c = new C2(); c.r = revoked();
    await expectResolved(withDc({ o: c }));
    await expectResolved(withDc({ o: nullProto({ r: revoked() }) })); // G45-f4: RED at base
  });

  it("G45-b/c/e: plain contexts, default options and empty personalization keep their verdicts", async () => {
    const e = await expectResolved(withDc({ f() {}, k: 1 }));
    expect(e.personalization.decisionContext).toStrictEqual({ k: 1 });
    await expectResolved(withDc(chain(1500, 1)));
    await expectResolved(withDc(chain(5000, 1))); // base-preserving pin, not stock parity
    const cyc = {}; cyc.me = cyc;
    await expectResolved(withDc(cyc)); // known divergence from stock's run stage (residual 5), pinned
    await expectResolved({ xdm: {}, personalization: {} });
  });

  it("G45-d: an own enumerable xdm.eventType getter is read once and its first value is sent", async () => {
    for (const [first, expected] of [["x", "x"], ["", ""]]) {
      const { alloy, sent } = bridge();
      let reads = 0;
      const xdm = {};
      Object.defineProperty(xdm, "eventType", { enumerable: true, get() { reads += 1; return reads === 1 ? first : "y"; } });
      await alloy("sendEvent", { xdm });
      expect(reads).toBe(1);
      expect(sent[0].xdm.eventType).toBe(expected);
    }
  });
});
