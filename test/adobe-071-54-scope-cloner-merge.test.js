/* eslint-disable no-sparse-arrays -- holes are the mode discriminator */
// 071-54 (cross-slice review finding 4): the top-level `decisionScopes` cloner (071-42) and the `personalization.decisionScopes` / `surfaces` cloner (071-43)
// are one helper with a mode flag. Pure refactor: every row is a guard (G54-*) that passes at base 348a69d6 and after. Claim boundary: the bridge and the options it hands to its handle.
import { describe, it, expect, vi } from "vitest";
import { createAlloyCommandBridge } from "../adapters/eds/index.js";

class Tagged { toJSON() { return "s"; } }
const quiet = { onDiagnostic: () => {} };
const bridge = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  return { sent, alloy: createAlloyCommandBridge(handle, quiet) };
};
// Runs the same scope array through the top-level key and both personalization keys; returns [top, decisionScopes, surfaces].
const viaAll = async (make) => {
  const { alloy, sent } = bridge();
  await alloy("sendEvent", { xdm: {}, decisionScopes: make() });
  await alloy("sendEvent", { xdm: {}, personalization: { decisionScopes: make(), surfaces: make() } });
  return [sent[0].decisionScopes, sent[1].personalization.decisionScopes, sent[1].personalization.surfaces];
};

describe("071-54 one scope cloner, two modes", () => {
  it("G54-1: top-level mode copies per entry (hole -> undefined, shared entry -> two copies)", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: [, "a"] });
    const o = { k: 1 };
    await alloy("sendEvent", { xdm: {}, decisionScopes: [o, o] });
    expect(sent[0].decisionScopes).toStrictEqual([undefined, "a"]);
    const [x, y] = sent[1].decisionScopes;
    expect(x).toStrictEqual({ k: 1 });
    expect(x).not.toBe(y);
  });

  it("G54-2: personalization mode copies whole (hole stays sparse, shared entry stays shared) for both keys", async () => {
    for (const key of ["decisionScopes", "surfaces"]) {
      const { alloy, sent } = bridge();
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: [, "a"] } });
      const o = { k: 1 };
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: [o, o] } });
      expect(sent[0].personalization[key]).toStrictEqual([, "a"]);
      const [x, y] = sent[1].personalization[key];
      expect(x).toBe(y);
    }
  });

  it("G54-3: a function or Symbol entry rejects DataCloneError before the hook at the top level too (walk stays pre-hook)", async () => {
    for (const bad of [() => {}, Symbol("s")]) {
      const { alloy, sent } = bridge();
      const hook = vi.fn();
      await alloy("configure", { onBeforeEventSend: hook });
      let name;
      try { await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", bad] }); } catch (e) { name = e && e.name; }
      expect(name).toBe("DataCloneError");
      expect(hook).not.toHaveBeenCalled();
      expect(sent).toHaveLength(0);
    }
  });

  it("G54-4: Proxy arrays take the per-entry fallback in every position, with undefined and null kept and a Proxy entry copied", async () => {
    const all = await viaAll(() => new Proxy(["a", undefined, null, new Proxy({ k: 1 }, {})], {}));
    for (const r of all) expect(r).toStrictEqual(["a", undefined, null, { k: 1 }]);
  });

  it("G54-4b: personalization Proxy entries around a Date or a toJSON object are sent as objects, never null or a string", async () => {
    for (const key of ["decisionScopes", "surfaces"]) {
      const { alloy, sent } = bridge();
      await alloy("sendEvent", { xdm: {}, personalization: { [key]: new Proxy(["a", new Proxy(new Date(0), {}), new Proxy(new Tagged(), {})], {}) } });
      const r = sent[0].personalization[key];
      expect(r[1]).toBeTypeOf("object");
      expect(r[1]).not.toBeNull();
      expect(r[2]).toStrictEqual({});
    }
  });

  it("G54-5: plain string arrays are byte-identical in every position", async () => {
    for (const r of await viaAll(() => ["a", "", "web://x/#b"])) expect(r).toStrictEqual(["a", "", "web://x/#b"]);
  });
});
