// 071-42 (R1, 071-41 D3 correction): an entry in a top-level array `decisionScopes` that JSON rewrites into something stock accepts
// (NaN/Infinity/-Infinity -> null; a Date, an object whose prototype toJSON returns a string, a boxed String -> string) must reach Alloy as given,
// like personalization.decisionScopes already does, so Alloy's arrayOf(string()) rejects it. Claim boundary: the bridge and the options it hands to its handle.
// R42-* tests are RED at base eaabc252 (by assertion); G42-a, c, e are green before and after. G42-b and G42-d also pin new payloads (NaN beside a Proxy; BigInt) and fail at base.
import { describe, it, expect, vi } from "vitest";
import { createAlloyCommandBridge } from "../adapters/eds/index.js";

const quiet = { onDiagnostic: () => {} };
const bridge = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  return { handle, sent, alloy: createAlloyCommandBridge(handle, quiet) };
};
class Tagged { toJSON() { return "tagged"; } }

describe("071-42 decisionScopes JSON-lossy entries", () => {
  it("R42-1: NaN, Infinity and -Infinity reach the handle as numbers, not null (top level matches personalization.decisionScopes)", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: [NaN] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", Infinity] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [-Infinity, "a"] });
    await alloy("sendEvent", { xdm: {}, personalization: { decisionScopes: [NaN] } });
    expect(sent[0].decisionScopes[0]).toBeNaN();
    expect(sent[1].decisionScopes[1]).toBe(Infinity);
    expect(sent[2].decisionScopes[0]).toBe(-Infinity);
    expect(typeof sent[3].personalization.decisionScopes[0]).toBe("number");
  });

  it("R42-2: a Date reaches the handle as a Date, not a string", async () => {
    const { alloy, sent } = bridge();
    const when = new Date(0);
    await alloy("sendEvent", { xdm: {}, decisionScopes: [when] });
    expect(sent[0].decisionScopes[0]).toBeInstanceOf(Date);
    expect(sent[0].decisionScopes[0]).not.toBe(when);
    expect(typeof sent[0].decisionScopes[0]).toBe("object");
  });

  it("R42-3: an object whose prototype toJSON returns a string reaches the handle as an object, not that string", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", new Tagged()] });
    expect(sent[0].decisionScopes[0]).toBe("a");
    expect(typeof sent[0].decisionScopes[1]).toBe("object");
    expect(sent[0].decisionScopes[1]).not.toBeInstanceOf(Tagged);
  });

  it("R42-4: a boxed String reaches the handle as an object, not a string", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: [new String("a")] });
    expect(typeof sent[0].decisionScopes[0]).toBe("object");
  });

  it("R42-6: a Proxy array with such entries is not coerced by the JSON fallback", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: new Proxy([NaN], {}) });
    await alloy("sendEvent", { xdm: {}, decisionScopes: new Proxy([new Date(0)], {}) });
    await alloy("sendEvent", { xdm: {}, decisionScopes: new Proxy([new String("a")], {}) });
    expect(sent[0].decisionScopes[0]).toBeNaN();
    expect(sent[1].decisionScopes[0]).toBeInstanceOf(Date);
    expect(typeof sent[2].decisionScopes[0]).toBe("object");
  });

  it("R42-7: a Proxy-wrapped or WeakMap-holding toJSON entry stays an object; a Proxy around a Date does not throw after the hook", async () => {
    class Weak { constructor() { this.m = new WeakMap(); } toJSON() { return "wm"; } }
    class Nul { toJSON() { return null; } }
    for (const bad of [new Proxy(new Tagged(), {}), new Weak(), new Proxy(new Date(0), {}), new Proxy(new Nul(), {})]) {
      const { alloy, sent } = bridge();
      await alloy("sendEvent", { xdm: {}, decisionScopes: [bad] });
      expect(typeof sent[0].decisionScopes[0]).toBe("object");
      expect(sent[0].decisionScopes[0]).not.toBeNull();
    }
  });

  it("R42-5: the hook still runs once and the event is sent once for such an array (no new rejection in the bridge)", async () => {
    const { alloy, sent } = bridge();
    const hook = vi.fn();
    await alloy("configure", { onBeforeEventSend: hook });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [NaN] });
    expect(hook).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].decisionScopes[0]).toBeNaN();
  });

  it("G42-a: strings and null keep their payload; undefined and holes stay undefined (071-44)", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", "", null, undefined] });
    // eslint-disable-next-line no-sparse-arrays
    await alloy("sendEvent", { xdm: {}, decisionScopes: [, "a"] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [undefined] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [] });
    expect(sent[0].decisionScopes).toStrictEqual(["a", "", null, undefined]);
    expect(sent[1].decisionScopes).toStrictEqual([undefined, "a"]);
    expect(sent[2].decisionScopes).toStrictEqual([undefined]);
    expect(sent[3].decisionScopes).toStrictEqual([]);
  });

  it("G42-b: Proxy arrays and Proxy entries are still accepted", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: new Proxy(["a"], {}) });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", new Proxy({}, {})] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [NaN, new Proxy({}, {})] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", new Proxy({ k: "x" }, {})] });
    expect(sent).toHaveLength(4);
    expect(sent[0].decisionScopes).toStrictEqual(["a"]);
    expect(sent[1].decisionScopes).toStrictEqual(["a", {}]);
    expect(sent[2].decisionScopes[0]).toBeNaN();
    expect(sent[2].decisionScopes[1]).toStrictEqual({});
    expect(sent[3].decisionScopes).toStrictEqual(["a", { k: "x" }]);
  });

  it("G42-c: function and Symbol entries still reject DataCloneError (071-41)", async () => {
    for (const bad of [() => 1, Symbol("s")]) {
      const { alloy, sent } = bridge();
      let err;
      try { await alloy("sendEvent", { xdm: {}, decisionScopes: [NaN, bad] }); } catch (e) { err = e; }
      expect(err && err.name).toBe("DataCloneError");
      expect(sent).toHaveLength(0);
    }
  });

  it("G42-d: a BigInt entry reaches the handle as a bigint (base: TypeError from the JSON clone); plain numbers and objects reach Alloy as given", async () => {
    const { alloy, sent } = bridge();
    let err;
    try { await alloy("sendEvent", { xdm: {}, decisionScopes: [1n] }); } catch (e) { err = e; }
    expect(err).toBeUndefined();
    expect(sent[0].decisionScopes[0]).toBe(1n);
    await alloy("sendEvent", { xdm: {}, decisionScopes: [5, { k: 1 }] });
    const last = sent[sent.length - 1].decisionScopes;
    expect(last).toStrictEqual([5, { k: 1 }]);
  });

  it("G42-e: the G39-b / G41-b request bytes are unchanged", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", ""], renderDecisions: true, documentUnloading: true, type: "t" });
    expect(JSON.stringify(sent[0])).toBe(JSON.stringify({
      event: "page_view", xdm: { eventType: "t" }, documentUnloading: true, decisionScopes: ["a", ""], renderDecisions: true,
    }));
  });
});
