// 071-24 (SR-41.5): a per-call `sendEvent({ personalization: { decisionContext } })` reaches the chamber's Alloy.
// Stock merges it over the default edge context for client-side rule evaluation (RulesEngine/index.js:98-113,
// createOnResponseHandler.js:24-27); it is not part of the Edge request. The claim here stops at the options the
// connector hands to Alloy's sendEvent; real-SDK rule evaluation stays a held, deferred check.
import { describe, it, expect, vi } from "vitest";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

function fakeAlloy() {
  const calls = [];
  const fn = vi.fn((command, options) => {
    calls.push({ command, options });
    return Promise.resolve();
  });
  fn.calls = calls;
  return fn;
}

const baseConfig = () => ({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg" });

const event = (xdmType, params = {}) => ({
  seq: 1,
  type: "page_view",
  ts: 10,
  params: { page_location: "https://airlock.example/", page_title: "airlock", xdm: { eventType: xdmType, web: { webPageDetails: { name: "p" } } }, ...params },
  payload: {},
  snapshot: {},
});
const fetchEvent = (params) => event("decisioning.propositionFetch", params);

const send = async (config, ...events) => {
  const alloy = fakeAlloy();
  const connector = createAlloyConnector({ ...baseConfig(), alloy, ...config });
  await connector.init({});
  for (const e of events) await connector.handle(e);
  return alloy.calls.filter((c) => c.command === "sendEvent").map((c) => c.options);
};

describe("071-24 SR-41.5 per-call personalization.decisionContext crosses to Alloy", () => {
  it("R24-1: a decisionContext alone reaches sendEvent as given", async () => {
    const [o] = await send({}, fetchEvent({ personalization: { decisionContext: { k: "v", n: 1 } } }));
    expect(o.personalization).toEqual({ decisionContext: { k: "v", n: 1 } });
  });

  it("R24-2: it rides with the other plain per-call options", async () => {
    const [o] = await send({}, fetchEvent({ decisionScopes: ["a"], personalization: { sendDisplayEvent: false, surfaces: ["web://a"], decisionContext: { k: "v" } } }));
    expect(o.decisionScopes).toEqual(["a"]);
    expect(o.personalization).toEqual({ sendDisplayEvent: false, surfaces: ["web://a"], decisionContext: { k: "v" } });
  });

  it("R24-3: on a first event with boot scopes (no __view__) the suppression flag is added and decisionContext is kept", async () => {
    const [o] = await send({ decisionScopes: ["boot"] }, fetchEvent({ personalization: { decisionContext: { k: "v" } } }));
    expect(o.decisionScopes).toEqual(["boot"]);
    expect(o.personalization).toEqual({ defaultPersonalizationEnabled: false, decisionContext: { k: "v" } });
  });

  it("R24-4: a non-object decisionContext goes to Alloy as given, where its own validation rejects it (as stock)", async () => {
    const [o] = await send({}, fetchEvent({ personalization: { decisionContext: "nope" } }));
    expect(o.personalization).toEqual({ decisionContext: "nope" });
  });

  it("R24-6: a null decisionContext is forwarded as given (only undefined is absent); Alloy's own validation decides", async () => {
    const [o] = await send({}, fetchEvent({ personalization: { decisionContext: null } }));
    expect(o.personalization).toEqual({ decisionContext: null });
  });

  it("R24-5: a notification-shaped push that passes surfaces is a query and keeps decisionContext, with no scopes key", async () => {
    const [o] = await send({}, event("decisioning.propositionDisplay", { personalization: { decisionContext: { k: "v" }, surfaces: ["web://a"] } }));
    expect(o.personalization).toEqual({ surfaces: ["web://a"], decisionContext: { k: "v" }, sendDisplayEvent: false });
    expect(o.decisionScopes).toBeUndefined();
  });
});

describe("071-24 SR-41.5 guards (green before and after)", () => {
  it("G24-a: an absent or undefined decisionContext adds no key, and no personalization at all when nothing else is passed", async () => {
    const [a, b] = await send({}, fetchEvent({ personalization: { sendDisplayEvent: false } }), fetchEvent({ personalization: { decisionContext: undefined } }));
    expect(a.personalization).toEqual({ sendDisplayEvent: false });
    expect(b).not.toHaveProperty("personalization");
  });

  it("G24-b: the existing per-call fields are unchanged", async () => {
    const [o] = await send({}, fetchEvent({ decisionScopes: ["scope-a"], personalization: { decisionScopes: ["scope-a"], defaultPersonalizationEnabled: false, sendDisplayEvent: false } }));
    expect(o.decisionScopes).toEqual(["scope-a"]);
    expect(o.personalization).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false });
  });

  it("G24-c (superseded by 071-26): a pure notification with a valid decisionContext on a warm cache adds no query; the value is forwarded for Alloy's validation", async () => {
    const os = await send({ decisionScopes: ["scope-a"] }, event("decisioning.propositionDisplay", { personalization: { decisionContext: { k: "v" } } }));
    expect(os[0].decisionScopes).toBeUndefined();
    expect(os[0].personalization).toEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false, decisionContext: { k: "v" } });
  });

  it("G24-e: callbacks and unknown keys inside personalization still do not cross", async () => {
    const [o] = await send({}, fetchEvent({ personalization: { onSomething: () => {}, datasetId: "d", sendDisplayEvent: false } }));
    expect(o.personalization).toEqual({ sendDisplayEvent: false });
  });

  it("G24-f: a second event after the boot scopes are spent carries only its own options", async () => {
    const [first, second] = await send({ decisionScopes: ["boot"] }, fetchEvent({ personalization: { decisionContext: { a: 1 }, sendDisplayEvent: false } }), fetchEvent({ decisionScopes: ["call"] }));
    expect(first.decisionScopes).toEqual(["boot"]);
    expect(second.decisionScopes).toEqual(["call"]);
    expect(second).not.toHaveProperty("personalization");
  });
});
