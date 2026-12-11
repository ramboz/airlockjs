// 071-43 (R1, R2; 071-41/071-42 gap on the nested keys): `personalization.decisionScopes` / `surfaces` array entries stock rejects must not be rewritten by the JSON
// fallback (function/Symbol entry -> null; Proxy array holding NaN, Date, boxed String -> null/string), and a `decisionContext` stock accepts must not make the call throw
// (a function/Symbol beside a BigInt or a cycle, or a Proxy around a Date). Claim boundary: the bridge and the options it hands to its handle.
// R43-* tests are RED at base 6ba4f82a (by assertion); G43-* tests are green before and after.
import { describe, it, expect, vi } from "vitest";
import { createAlloyCommandBridge } from "../adapters/eds/index.js";

const quiet = { onDiagnostic: () => {} };
const bridge = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  return { handle, sent, alloy: createAlloyCommandBridge(handle, quiet) };
};
// Outcome of a call without ever stringifying the inputs (they may hold Symbols).
const outcome = async (alloy, pzn) => {
  try { await alloy("sendEvent", { xdm: {}, personalization: pzn }); return { ok: true }; } catch (e) { return { ok: false, name: e && e.name, ctor: e && e.constructor && e.constructor.name }; }
};
class Tagged { toJSON() { return "tagged"; } }
const KEYS = ["decisionScopes", "surfaces"];

describe("071-43 R1: personalization.decisionScopes / surfaces entries", () => {
  it("R43-1: a function or Symbol entry rejects DataCloneError before the hook and sends nothing (both keys)", async () => {
    for (const key of KEYS) {
      for (const bad of [() => {}, Symbol("x"), { f: () => {} }, [Symbol("y")]]) {
        const { alloy, sent } = bridge();
        const hook = vi.fn();
        await alloy("configure", { onBeforeEventSend: hook });
        const r = await outcome(alloy, { [key]: ["a", bad] });
        expect(r.ok).toBe(false);
        expect(r.name).toBe("DataCloneError");
        expect(hook).not.toHaveBeenCalled();
        expect(sent).toHaveLength(0);
      }
    }
  });

  it("R43-2: a Proxy array holding NaN, a Date or a boxed String is not coerced by the JSON fallback", async () => {
    for (const key of KEYS) {
      const { alloy, sent } = bridge();
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: new Proxy([NaN], {}) } });
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: new Proxy([new Date(0)], {}) } });
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: new Proxy([new String("a")], {}) } });
      expect(sent[0].personalization[key][0]).toBeNaN();
      expect(sent[1].personalization[key][0]).toBeInstanceOf(Date);
      expect(typeof sent[2].personalization[key][0]).toBe("object");
      expect(sent[2].personalization[key][0]).not.toBeNull();
    }
  });

  it("R43-3: an entry that is a Proxy around a Date, a Tagged object or a toJSON-null object stays an object (never null or a string), both keys", async () => {
    class Nul { toJSON() { return null; } }
    for (const key of KEYS) {
      for (const bad of [new Proxy(new Date(0), {}), new Proxy(new Tagged(), {}), new Proxy(new Nul(), {})]) {
        const { alloy, sent } = bridge();
        const r = await outcome(alloy, { [key]: new Proxy(["a", bad], {}) });
        expect(r.ok).toBe(true);
        expect(sent[0].personalization[key][0]).toBe("a");
        expect(typeof sent[0].personalization[key][1]).toBe("object");
        expect(sent[0].personalization[key][1]).not.toBeNull();
      }
    }
  });

  it("R43-4: undefined entries in a Proxy array stay undefined, as on the non-Proxy path (not mapped to null), both keys", async () => {
    for (const key of KEYS) {
      const { alloy, sent } = bridge();
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: new Proxy(["a", undefined, null], {}) } });
      const got = sent[0].personalization[key];
      expect(got).toHaveLength(3);
      expect(got[0]).toBe("a");
      expect(got[1]).toBeUndefined();
      expect(got[2]).toBeNull();
    }
  });

  it("R43-9: a non-array value of a stock-validated key whose copy would change type (object -> primitive, null or array) is not rewritten into something stock accepts", async () => {
    class ToArr { toJSON() { return ["a"]; } }
    const cases = [
      { defaultPersonalizationEnabled: { toJSON: () => true } },
      { sendDisplayEvent: new Proxy({ toJSON() { return false; } }, {}) },
      { includeRenderedPropositions: new Proxy({ toJSON: () => true }, {}) },
      { decisionScopes: { toJSON: () => ["a"] } },
      { surfaces: new Proxy(new ToArr(), {}) },
      { decisionScopes: new Proxy(new ToArr(), {}) },
      { decisionScopes: { toJSON: () => null } },
      { sendDisplayEvent: new Proxy({ toJSON() { return null; } }, {}) },
      { sendDisplayEvent: Object.assign([], { toJSON: () => true }) },
      { sendDisplayEvent: new Proxy(Object.assign([], { toJSON: () => true }), {}) },
    ];
    for (const pzn of cases) {
      const { alloy, sent } = bridge();
      const r = await outcome(alloy, pzn);
      expect(r.ok).toBe(true);
      const [key] = Object.keys(pzn);
      const got = sent[0].personalization[key];
      expect(typeof got).toBe("object");
      expect(got).not.toBeNull();
      expect(Array.isArray(got)).toBe(false);
    }
  });

  it("R43-12: a plain decisionContext nested deeper than structuredClone allows (2000) still resolves, as at base", async () => {
    const chain = (n) => { let o = 1; for (let i = 0; i < n; i++) o = { c: o }; return o; };
    for (const withFn of [false, true]) {
      const { alloy, sent } = bridge();
      const dc0 = chain(2000);
      if (withFn) dc0.f = () => {};
      const r = await outcome(alloy, { decisionContext: dc0 });
      expect(r.ok).toBe(true);
      let o = sent[0].personalization.decisionContext;
      let depth = 0;
      while (o && typeof o === "object" && "c" in o) { o = o.c; depth++; }
      expect(depth).toBe(2000);
    }
  });

  it("G43-a: a Proxy array of strings (G35-k), and a Proxy array with a clean Proxy entry, still resolve with the same entries", async () => {
    for (const key of KEYS) {
      const { alloy, sent } = bridge();
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: new Proxy(["a"], {}) } });
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: new Proxy(["a", new Proxy({ k: "x" }, {})], {}) } });
      expect(sent[0].personalization[key]).toStrictEqual(["a"]);
      expect(sent[1].personalization[key]).toStrictEqual(["a", { k: "x" }]);
    }
  });

  it("G43-b: clean arrays keep the structuredClone payload: numbers, Dates, undefined and holes as given, and the event bytes are unchanged", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, personalization: { decisionScopes: ["a", "", null, undefined], surfaces: ["web://x/#a"] } });
    // eslint-disable-next-line no-sparse-arrays
    await alloy("sendEvent", { xdm: {}, personalization: { decisionScopes: [, "a"] } });
    await alloy("sendEvent", { xdm: {}, personalization: { decisionScopes: [NaN, new Date(0), 5, { k: 1 }] } });
    expect(sent[0].personalization.decisionScopes).toStrictEqual(["a", "", null, undefined]);
    expect(sent[0].personalization.surfaces).toStrictEqual(["web://x/#a"]);
    // eslint-disable-next-line no-sparse-arrays
    expect(sent[1].personalization.decisionScopes).toStrictEqual([, "a"]);
    const third = sent[2].personalization.decisionScopes;
    expect(third[0]).toBeNaN();
    expect(third[1]).toBeInstanceOf(Date);
    expect(third.slice(2)).toStrictEqual([5, { k: 1 }]);
    const e = bridge();
    await e.alloy("sendEvent", { xdm: {}, personalization: { decisionScopes: ["a", ""], surfaces: ["s"], decisionContext: { k: 1 } } });
    expect(JSON.stringify(e.sent[0].personalization)).toBe(JSON.stringify({ decisionScopes: ["a", ""], surfaces: ["s"], decisionContext: { k: 1 } }));
  });
});

describe("071-43 R2: decisionContext values stock accepts must resolve", () => {
  it("R43-5: a function or Symbol beside a BigInt resolves; the opaque value is dropped, the BigInt kept", async () => {
    for (const opaque of [() => {}, Symbol("s")]) {
      const { alloy, sent } = bridge();
      const r = await outcome(alloy, { decisionContext: { f: opaque, b: 1n, k: 1 } });
      expect(r.ok).toBe(true);
      const dc = sent[0].personalization.decisionContext;
      expect("f" in dc).toBe(false);
      expect(dc.b).toBe(1n);
      expect(dc.k).toBe(1);
    }
  });

  it("R43-6: a function beside a cycle resolves and the cycle is kept", async () => {
    const { alloy, sent } = bridge();
    const ctx = { f: () => {}, k: 1 };
    ctx.self = ctx;
    const r = await outcome(alloy, { decisionContext: ctx });
    expect(r.ok).toBe(true);
    const dc = sent[0].personalization.decisionContext;
    expect("f" in dc).toBe(false);
    expect(dc.k).toBe(1);
    expect(dc.self).toBe(dc);
  });

  it("R43-7: a Proxy around a Date resolves to an object", async () => {
    const { alloy, sent } = bridge();
    const r = await outcome(alloy, { decisionContext: new Proxy(new Date(0), {}) });
    expect(r.ok).toBe(true);
    expect(typeof sent[0].personalization.decisionContext).toBe("object");
    expect(sent[0].personalization.decisionContext).not.toBeNull();
  });

  it("R43-10: a Proxy is rebuilt from its own keys, not replaced by {}: beside a BigInt, beside a function, as the whole decisionContext, and beside a cycle", async () => {
    const { alloy, sent } = bridge();
    expect((await outcome(alloy, { decisionContext: { p: new Proxy({ a: 1 }, {}), b: 1n } })).ok).toBe(true);
    expect((await outcome(alloy, { decisionContext: { f: () => {}, p: new Proxy({ a: 1 }, {}) } })).ok).toBe(true);
    expect((await outcome(alloy, { decisionContext: new Proxy({ a: 1 }, {}) })).ok).toBe(true);
    const ctx = { p: new Proxy({ a: 1 }, {}) };
    ctx.self = ctx;
    expect((await outcome(alloy, { decisionContext: ctx })).ok).toBe(true);
    expect(sent[0].personalization.decisionContext.p).toStrictEqual({ a: 1 });
    expect(sent[0].personalization.decisionContext.b).toBe(1n);
    expect(sent[1].personalization.decisionContext.p).toStrictEqual({ a: 1 });
    expect(sent[2].personalization.decisionContext).toStrictEqual({ a: 1 });
    const dc = sent[3].personalization.decisionContext;
    expect(dc.p).toStrictEqual({ a: 1 });
    expect(dc.self).toBe(dc);
  });

  it("R43-11: when a function forces the fallback, Date, NaN, Map and Set are kept as given, not JSON-ed (R35-7 payload change)", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: { f() {}, d: new Date(0), n: NaN, m: new Map([[1, 2]]), s: new Set([1]) } } });
    const dc = sent[0].personalization.decisionContext;
    expect("f" in dc).toBe(false);
    expect(dc.d).toBeInstanceOf(Date);
    expect(dc.n).toBeNaN();
    expect(dc.m).toBeInstanceOf(Map);
    expect(dc.s).toBeInstanceOf(Set);
  });

  it("R43-8: nested opaque values beside a BigInt, in arrays and deeper objects, resolve", async () => {
    const { alloy, sent } = bridge();
    const r = await outcome(alloy, { decisionContext: { list: [() => {}, 2n, { g: Symbol("g"), h: 3 }], d: new Date(0) } });
    expect(r.ok).toBe(true);
    const dc = sent[0].personalization.decisionContext;
    expect(dc.list).toHaveLength(3);
    expect(dc.list[0]).toBeNull();
    expect(dc.list[1]).toBe(2n);
    expect(dc.list[2]).toStrictEqual({ h: 3 });
    expect(dc.d).toBeInstanceOf(Date);
  });

  it("G43-c: the existing decisionContext rows keep their payloads (a function alone, plain data, BigInt and cycle without a function, a function or Symbol decisionContext)", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: { f() {}, k: 1 } } });
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: { z: 1, a: { b: [1, "x", null, true] } } } });
    const cyc = { n: 1 };
    cyc.me = cyc;
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: { big: 5n, cyc } } });
    expect(sent[0].personalization.decisionContext).toStrictEqual({ k: 1 });
    expect(JSON.stringify(sent[1].personalization.decisionContext)).toBe(JSON.stringify({ z: 1, a: { b: [1, "x", null, true] } }));
    expect(sent[2].personalization.decisionContext.big).toBe(5n);
    expect(sent[2].personalization.decisionContext.cyc.me).toBe(sent[2].personalization.decisionContext.cyc);
    for (const v of [() => 1, Symbol("s")]) await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: v } });
    for (const e of sent.slice(3)) expect(e.personalization === undefined || !("decisionContext" in e.personalization)).toBe(true);
  });
});
