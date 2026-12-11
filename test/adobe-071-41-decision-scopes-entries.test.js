// 071-41 (R1, 071-39 residual 2): a function or Symbol entry in an array `decisionScopes` is rejected before the hook runs
// (DataCloneError, as for the other opaque values in 071-35/071-39), because stock's arrayOf(string()) rejects it while the JSON clone would turn it into null.
// `[undefined]` is not a divergence (JSON null; stock accepts null) and still passes. The JSON-clone payload is unchanged.
// Claim boundary: the bridge and the options it hands to its handle. No real-SDK claim.
// R41-* tests are RED at base 24744511 (by assertion); G41-* tests are green before and after.
import { describe, it, expect, vi } from "vitest";
import { createAlloyCommandBridge } from "../adapters/eds/index.js";

const quiet = { onDiagnostic: () => {} };
const bridge = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  return { handle, sent, alloy: createAlloyCommandBridge(handle, quiet) };
};
const rejection = async (p) => { try { await p; } catch (e) { return e; } return undefined; };

describe("071-41 decisionScopes entries", () => {
  it("R41-1: a function or Symbol entry rejects with DataCloneError; hook and handle never run", async () => {
    for (const bad of [() => 1, Symbol("s")]) {
      for (const scopes of [[bad], ["a", bad], [bad, "a"]]) {
        const { alloy, sent, handle } = bridge();
        const hook = vi.fn();
        await alloy("configure", { onBeforeEventSend: hook });
        const err = await rejection(alloy("sendEvent", { xdm: {}, decisionScopes: scopes }));
        expect(err, scopes.map((x) => typeof x).join()).toBeDefined();
        expect(err.name).toBe("DataCloneError");
        expect(hook).not.toHaveBeenCalled();
        expect(sent).toHaveLength(0);
        expect(handle.push).not.toHaveBeenCalled();
      }
    }
  });

  it("R41-2: a function or Symbol nested in an object or array entry rejects too", async () => {
    for (const scopes of [["a", { k: () => 1 }], [[() => 1]], [{ k: [Symbol("s")] }]]) {
      const { alloy, sent } = bridge();
      const err = await rejection(alloy("sendEvent", { xdm: {}, decisionScopes: scopes }));
      expect(err, JSON.stringify(scopes)).toBeDefined();
      expect(err.name).toBe("DataCloneError");
      expect(sent).toHaveLength(0);
    }
  });

  it("G41-a: [undefined], strings, \"\" and null entries still pass; undefined stays undefined (071-44)", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: [undefined] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", "", null, undefined] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [] });
    // eslint-disable-next-line no-sparse-arrays
    await alloy("sendEvent", { xdm: {}, decisionScopes: [, "a"] });
    expect(sent).toHaveLength(4);
    expect(sent[3].decisionScopes).toStrictEqual([undefined, "a"]);
    expect(sent[0].decisionScopes).toStrictEqual([undefined]);
    expect(sent[1].decisionScopes).toStrictEqual(["a", "", null, undefined]);
    expect(sent[2].decisionScopes).toStrictEqual([]);
  });

  it("G41-a2: positive control: a valid array runs the hook once", async () => {
    const { alloy, sent } = bridge();
    const hook = vi.fn();
    await alloy("configure", { onBeforeEventSend: hook });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a"] });
    expect(hook).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
  });

  it("G41-e: a Proxy array or Proxy entry is accepted, as in stock", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: new Proxy(["a"], {}) });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", new Proxy({}, {})] });
    expect(sent).toHaveLength(2);
    expect(sent[0].decisionScopes).toStrictEqual(["a"]);
    expect(sent[1].decisionScopes).toStrictEqual(["a", {}]);
  });

  it("G41-b: null/undefined decisionScopes carry no key; the G39-b request bytes are unchanged", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: null });
    await alloy("sendEvent", { xdm: {}, decisionScopes: undefined });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", ""], renderDecisions: true, documentUnloading: true, type: "t" });
    expect("decisionScopes" in sent[0]).toBe(false);
    expect("decisionScopes" in sent[1]).toBe(false);
    expect(JSON.stringify(sent[2])).toBe(JSON.stringify({
      event: "page_view", xdm: { eventType: "t" }, documentUnloading: true, decisionScopes: ["a", ""], renderDecisions: true,
    }));
  });

  it("G41-c: a non-array decisionScopes still rejects as in 071-39 (function, Symbol)", async () => {
    for (const bad of [() => 1, Symbol("s")]) {
      const { alloy } = bridge();
      const err = await rejection(alloy("sendEvent", { xdm: {}, decisionScopes: bad }));
      expect(err && err.name).toBe("DataCloneError");
    }
  });
});
