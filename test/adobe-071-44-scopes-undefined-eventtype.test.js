// 071-44 (R4, R3; 071-42 residual 1, 071-43 residual 1): a top-level `decisionScopes` entry that is `undefined` (or a hole) must reach the handle as
// `undefined`, not `null` (stock's `uniqueItems` keys on String(item)); and an explicit `xdm.eventType` of "", null, 0, false or an own `undefined`
// must win over `type` (stock merges the user xdm after `type`). Claim boundary: the bridge, the options it hands to its handle, and the connector
// with a fake Alloy that applies the carried stock rules (isUnique on String(item), string() on xdm.eventType). Real-SDK behavior stays held.
// R44-* tests are RED at base fd6621a3 (by assertion); G44-a..d and G44-f are green before and after; G44-e, G44-g and G44-h are RED at base too (stock-faithful eventType carry). No assertion stringifies a value that may hold a Symbol.
import { describe, it, expect, vi } from "vitest";
import { createAlloyCommandBridge } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

const quiet = { onDiagnostic: () => {} };
const bridge = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  return { handle, sent, alloy: createAlloyCommandBridge(handle, quiet) };
};

// Fake Alloy: stock's isUnique (String(item) keys) and string() on xdm.eventType; null/undefined pass (null-safe validators).
const stockIsUnique = (values) => {
  const stored = Object.create(null);
  for (let i = 0; i < values.length; i += 1) {
    const item = values[i];
    if (item in stored) return false;
    stored[item] = true;
  }
  return true;
};
function validatingAlloy() {
  const calls = [];
  const fn = vi.fn((command, options) => {
    calls.push({ command, options });
    if (command === "sendEvent") {
      const o = options || {};
      if (Array.isArray(o.decisionScopes) && !stockIsUnique(o.decisionScopes)) return Promise.reject(new Error("decisionScopes must be unique"));
      const et = o.xdm && o.xdm.eventType;
      if (et != null && typeof et !== "string") return Promise.reject(new Error("xdm.eventType must be a string"));
      fn.sent += 1;
    }
    return Promise.resolve();
  });
  fn.calls = calls;
  fn.sent = 0;
  return fn;
}
const baseConfig = () => ({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg" });
const event = (params = {}) => ({
  seq: 1, type: "page_view", ts: 10,
  params: { page_location: "https://airlock.example/", page_title: "airlock", xdm: { web: { webPageDetails: { name: "p" } } }, ...params },
  payload: {}, snapshot: {},
});
// Feed what the bridge hands to its handle into a connector backed by the fake Alloy, so the verdict covers bridge + connector.
const endToEnd = async (callOptions) => {
  const { alloy: br, sent } = bridge();
  await br("sendEvent", callOptions);
  const alloy = validatingAlloy();
  const connector = createAlloyConnector({ ...baseConfig(), alloy });
  await connector.init({});
  const e = sent[0];
  try {
    await connector.handle(event({ xdm: e.xdm, ...(e.decisionScopes !== undefined ? { decisionScopes: e.decisionScopes } : {}) }));
    return { ok: true, alloy };
  } catch (err) {
    return { ok: false, alloy, error: err };
  }
};

describe("071-44 R4: top-level decisionScopes keeps undefined and holes as undefined", () => {
  it("R44-1: [undefined, null] reaches the handle with undefined at 0 and null at 1", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: [undefined, null] });
    const got = sent[0].decisionScopes;
    expect(got).toHaveLength(2);
    expect(got[0]).toBeUndefined();
    expect(got[1]).toBeNull();
  });

  it("R44-2: a hole and an undefined entry stay undefined, [undefined, 'undefined'] keeps its string", async () => {
    const { alloy, sent } = bridge();
    // eslint-disable-next-line no-sparse-arrays
    await alloy("sendEvent", { xdm: {}, decisionScopes: [, null] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [undefined, "undefined"] });
    expect(sent[0].decisionScopes).toHaveLength(2);
    expect(sent[0].decisionScopes[0]).toBeUndefined();
    expect(sent[0].decisionScopes[1]).toBeNull();
    expect(sent[1].decisionScopes[0]).toBeUndefined();
    expect(sent[1].decisionScopes[1]).toBe("undefined");
  });

  it("R44-3: stock's verdict is kept end to end: [undefined, null] resolves, [undefined, 'undefined'] rejects", async () => {
    const ok = await endToEnd({ xdm: {}, decisionScopes: [undefined, null] });
    expect(ok.ok).toBe(true);
    expect(ok.alloy.sent).toBe(1);
    const bad = await endToEnd({ xdm: {}, decisionScopes: [undefined, "undefined"] });
    expect(bad.ok).toBe(false);
    expect(bad.error.message).toMatch(/unique/);
    expect(bad.alloy.sent).toBe(0);
    expect((await endToEnd({ xdm: {}, decisionScopes: ["a", undefined, null] })).ok).toBe(true);
  });

  it("G44-a: ['a','a'] and [null, null] still reject, a lone undefined resolves", async () => {
    expect((await endToEnd({ xdm: {}, decisionScopes: ["a", "a"] })).ok).toBe(false);
    expect((await endToEnd({ xdm: {}, decisionScopes: [undefined] })).ok).toBe(true);
    expect((await endToEnd({ xdm: {}, decisionScopes: [null, null] })).ok).toBe(false);
  });

  it("G44-b: the other entries keep their handling (strings, null, NaN, Proxy arrays) and the serialized bytes are unchanged", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", "", null] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [NaN, 5] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: new Proxy(["a", undefined], {}) });
    await alloy("sendEvent", { xdm: {}, decisionScopes: ["a", undefined, null] });
    await alloy("sendEvent", { xdm: {}, decisionScopes: [] });
    expect(sent[0].decisionScopes).toStrictEqual(["a", "", null]);
    expect(sent[1].decisionScopes[0]).toBeNaN();
    expect(sent[1].decisionScopes[1]).toBe(5);
    expect(sent[2].decisionScopes).toHaveLength(2);
    expect(sent[2].decisionScopes[0]).toBe("a");
    expect(sent[3].decisionScopes).toHaveLength(3);
    expect(JSON.stringify(sent[3].decisionScopes)).toBe(JSON.stringify(["a", null, null]));
    expect(sent[4].decisionScopes).toStrictEqual([]);
  });
});

describe("071-44 R3: an explicit xdm.eventType wins over type", () => {
  const sendXdm = async (type, xdm) => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { type, xdm });
    return sent[0].xdm;
  };

  it("R44-4: '', null, 0 and false are kept, an own undefined stays absent (not overwritten by type)", async () => {
    expect((await sendXdm("t", { eventType: "" })).eventType).toBe("");
    expect((await sendXdm("t", { eventType: null })).eventType).toBeNull();
    expect((await sendXdm("t", { eventType: 0 })).eventType).toBe(0);
    expect((await sendXdm("t", { eventType: false })).eventType).toBe(false);
    const u = await sendXdm("t", { eventType: undefined });
    expect("eventType" in u).toBe(false);
  });

  it("R44-5: 0 and false reach Alloy and are rejected by string(); '' and null resolve with the user value", async () => {
    for (const bad of [0, false]) {
      const r = await endToEnd({ type: "t", xdm: { eventType: bad } });
      expect(r.ok).toBe(false);
      expect(r.error.message).toMatch(/eventType must be a string/);
      expect(r.alloy.sent).toBe(0);
    }
    for (const v of ["", null]) {
      const r = await endToEnd({ type: "t", xdm: { eventType: v } });
      expect(r.ok).toBe(true);
      expect(r.alloy.calls.find((c) => c.command === "sendEvent").options.xdm.eventType).toBe(v);
    }
  });

  it("G44-c: type seeds an xdm with no eventType, or no xdm; a non-empty xdm eventType still wins", async () => {
    expect((await sendXdm("t", {})).eventType).toBe("t");
    expect((await sendXdm("t", undefined)).eventType).toBe("t");
    expect((await sendXdm("t", null)).eventType).toBe("t");
    expect((await sendXdm("t", { web: { x: 1 } })).eventType).toBe("t");
    expect((await sendXdm("t", { eventType: "x" })).eventType).toBe("x");
    expect((await sendXdm(undefined, { eventType: "x" })).eventType).toBe("x");
  });

  it("G44-e: an inherited, non-enumerable or Proxy-get eventType wins over type, as in stock (its options validator reads the property and writes it back as an own key)", async () => {
    const inherited = Object.create({ eventType: "x" });
    const hidden = Object.defineProperty({}, "eventType", { value: "x", enumerable: false });
    // ownKeys omits the key while get returns a value: only the property read (not Object.keys alone) agrees with stock.
    const liar = new Proxy({}, {
      ownKeys: () => [],
      getOwnPropertyDescriptor: (_t, k) => (k === "eventType" ? { value: "x", enumerable: true, configurable: true, writable: true } : undefined),
      get: (_t, k) => (k === "eventType" ? "x" : undefined),
    });
    expect((await sendXdm("t", inherited)).eventType).toBe("x");
    expect((await sendXdm("t", hidden)).eventType).toBe("x");
    expect((await sendXdm("t", liar)).eventType).toBe("x");
  });

  it("G44-h: the hook sees the carried inherited eventType, not type", async () => {
    const { alloy } = bridge();
    const seen = [];
    await alloy("configure", { onBeforeEventSend: (c) => { seen.push(c.xdm.eventType); } });
    await alloy("sendEvent", { type: "t", xdm: Object.create({ eventType: "x" }) });
    expect(seen).toStrictEqual(["x"]);
    // the hook sees the cloned value (NaN -> null, Symbol -> absent), like an own key
    await alloy("sendEvent", { type: "t", xdm: Object.create({ eventType: NaN }) });
    await alloy("sendEvent", { type: "t", xdm: Object.create({ eventType: Symbol("s") }) });
    expect(seen.slice(1)).toStrictEqual([null, undefined]);
  });

  it("G44-g: NaN becomes null (key kept), Symbol and function are dropped (key absent) by the clone; none seeds type (D2 behavior change, residual 1)", async () => {
    expect((await sendXdm("t", { eventType: NaN })).eventType).toBeNull();
    expect("eventType" in (await sendXdm("t", { eventType: Symbol("s") }))).toBe(false);
    expect("eventType" in (await sendXdm("t", { eventType: () => {} }))).toBe(false);
    // an inherited value is carried through the same clone posture
    expect((await sendXdm("t", Object.create({ eventType: NaN }))).eventType).toBeNull();
    expect("eventType" in (await sendXdm("t", Object.create({ eventType: Symbol("s") })))).toBe(false);
  });

  it("G44-d: an empty type does not seed (G39-b), with or without an xdm eventType", async () => {
    expect("eventType" in (await sendXdm("", {}))).toBe(false);
    expect("eventType" in (await sendXdm("", undefined))).toBe(false);
    expect((await sendXdm("", { eventType: "x" })).eventType).toBe("x");
  });
});
