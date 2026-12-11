// 071-47 (H4b): a non-object `xdm` or `data` (string, number, boolean incl. falsy, array, Proxy([])) rejects before the hook, as in stock
// (isObject negated: !isNil && !Array.isArray && typeof "object"). Claim boundary: bridge verdicts, hook runs, and what reaches its handle and a
// connector backed by a fake Alloy (no real SDK; rejection text is held to H2, so no assertion pins message text).
// R47-* are RED at base 464c9d22 by assertion; G47-* and AC1b are green before and after.
import { describe, it, expect, vi } from "vitest";
import { createAlloyCommandBridge } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

const quiet = { onDiagnostic: () => {} };
const bridge = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  const alloy = createAlloyCommandBridge(handle, quiet);
  const hook = vi.fn();
  return { handle, sent, alloy, hook, withHook: () => alloy("configure", { onBeforeEventSend: hook }) };
};

async function expectRejectedBeforeHook(options) {
  const { alloy, handle, hook, withHook } = bridge();
  await withHook();
  await expect(alloy("sendEvent", options)).rejects.toBeDefined();
  expect(handle.sendEvent).not.toHaveBeenCalled();
  expect(hook).not.toHaveBeenCalled();
}
async function expectResolved(options) {
  const { alloy, handle, hook, withHook } = bridge();
  await withHook();
  await expect(alloy("sendEvent", options)).resolves.toBeDefined();
  expect(handle.sendEvent).toHaveBeenCalledTimes(1);
  expect(hook).toHaveBeenCalledTimes(1);
}

const baseConfig = () => ({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg" });
const event = (params = {}) => ({
  seq: 1, type: "page_view", ts: 10,
  params: { page_location: "https://airlock.example/", page_title: "airlock", ...params },
  payload: {}, snapshot: {},
});

const PRIMITIVES = () => ["abc", 5, true, 0, false, "", [1]];
const XDM_ROWS = () => [...PRIMITIVES(), JSON.stringify({ a: 1 }), new Proxy([], {})];

describe("071-47 non-object xdm/data", () => {
  it("R47-1: a non-object xdm rejects before the hook and the handle call", async () => {
    for (const xdm of XDM_ROWS()) await expectRejectedBeforeHook({ xdm });
  });

  it("R47-1b: a non-object data rejects before the hook and the handle call", async () => {
    for (const data of PRIMITIVES()) await expectRejectedBeforeHook({ xdm: {}, data });
    await expectRejectedBeforeHook({ data: [1] });
  });

  it("R47-1c: both non-object, and a non-object data next to a valid xdm, reject", async () => {
    await expectRejectedBeforeHook({ xdm: "abc", data: [1] });
    await expectRejectedBeforeHook({ xdm: { a: 1 }, data: "abc" });
    await expectRejectedBeforeHook({ xdm: [1], data: { a: 1 } });
  });

  it("R47-2: no Alloy sendEvent call is made for a non-object xdm/data, end to end", async () => {
    for (const options of [{ xdm: "abc" }, { xdm: [1] }, { xdm: {}, data: "abc" }, { xdm: {}, data: [1] }]) {
      const { alloy: br, sent, withHook } = bridge();
      await withHook();
      let rejected = false;
      try { await br("sendEvent", options); } catch { rejected = true; }
      const calls = [];
      const alloy = vi.fn((command, o) => { calls.push({ command, o }); return Promise.resolve(); });
      const connector = createAlloyConnector({ ...baseConfig(), alloy });
      await connector.init({});
      if (sent[0]) await connector.handle(event({ xdm: sent[0].xdm, ...(sent[0].data !== undefined ? { data: sent[0].data } : {}) }));
      expect(calls.filter((c) => c.command === "sendEvent")).toHaveLength(0);
      expect(rejected).toBe(true);
    }
  });

  it("AC1b: a primitive xdm with type already rejects before the hook (base and fix)", async () => {
    for (const xdm of ["abc", 5, true, JSON.stringify({ a: 1 })]) await expectRejectedBeforeHook({ xdm, type: "t" });
  });

  it("G47-a: nil and plain-object xdm/data resolve, hook runs once", async () => {
    await expectResolved({ xdm: null });
    await expectResolved({ xdm: undefined });
    await expectResolved({ xdm: {} });
    await expectResolved({ xdm: {}, data: null });
    await expectResolved({ xdm: {}, data: undefined });
    await expectResolved({ xdm: {}, data: {} });
    await expectResolved({ xdm: { when: new Date(0) }, data: { a: 1 } });
  });

  it("G47-b: object-type values stock accepts still resolve (Date, null-proto, boxed String, Proxy({}), Map)", async () => {
    await expectResolved({ xdm: new Date() });
    await expectResolved({ xdm: Object.create(null) });
    await expectResolved({ xdm: new String("a") });
    await expectResolved({ xdm: new Proxy({}, {}) });
    await expectResolved({ xdm: {}, data: new Map() });
  });

  it("G47-c: a function data and a BigInt xdm still reject before the hook", async () => {
    await expectRejectedBeforeHook({ xdm: {}, data: () => 1 });
    await expectRejectedBeforeHook({ xdm: 1n });
  });
});
