import { describe, it, expect, vi } from "vitest";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

// Slice 071-34 (test-gap pin, no behavior change): the connector reacts to the host's `viewCacheCold` mark by forcing
// `defaultPersonalizationEnabled:true` (connectors/alloy/connector.js:461). Every case uses a fresh connector.
// SYNTHETIC: hermetic, fake Alloy, no real-SDK run, no acceptance credit.
const fakeAlloy = () => {
  const calls = [];
  const fn = vi.fn((command, options) => { calls.push({ command, options }); return Promise.resolve(); });
  fn.calls = calls;
  return fn;
};
const send = async (config, params, xdm = { web: { webPageDetails: { name: "p" } } }) => {
  const alloy = fakeAlloy();
  const connector = createAlloyConnector({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg", alloy, ...config });
  await connector.init({});
  await connector.handle({ seq: 1, type: "page_view", ts: 10, params: { xdm, ...params }, payload: {}, snapshot: {} });
  return alloy.calls.filter((c) => c.command === "sendEvent").map((c) => c.options)[0];
};
const DISPLAY = { eventType: "decisioning.propositionDisplay", web: { webPageDetails: { name: "p" } } };

describe("071-34 viewCacheCold forces the default query (connector.js:461)", () => {
  it("G34-a: a cold mark with no per-call flag sends defaultPersonalizationEnabled:true, keeping other keys", async () => {
    const o = await send({}, { viewCacheCold: true, personalization: { sendDisplayEvent: false } });
    expect(o.personalization).toEqual({ defaultPersonalizationEnabled: true, sendDisplayEvent: false });
    expect((await send({}, { viewCacheCold: true })).personalization.defaultPersonalizationEnabled).toBe(true);
  });

  it("G34-a2: boot scopes without __view__ still send true (the forced value wins over the suppression)", async () => {
    const o = await send({ decisionScopes: ["boot"] }, { viewCacheCold: true });
    expect(o.personalization.defaultPersonalizationEnabled).toBe(true);
  });

  it("G34-b: an explicit false stays false", async () => {
    const o = await send({}, { viewCacheCold: true, personalization: { defaultPersonalizationEnabled: false } });
    expect(o.personalization.defaultPersonalizationEnabled).toBe(false);
  });

  it("G34-c: a query-carrying propositionDisplay is a notification and gets no forced default (no defaultPersonalizationEnabled key at all)", async () => {
    const o = await send({}, { viewCacheCold: true, decisionScopes: ["s"] }, DISPLAY);
    expect(o.personalization.sendDisplayEvent).toBe(false);
    expect(o.personalization).not.toHaveProperty("defaultPersonalizationEnabled");
  });

  it("G34-d: no cold mark, or a warm mark, adds no forced true", async () => {
    expect((await send({}, {})).personalization?.defaultPersonalizationEnabled).not.toBe(true);
    expect((await send({}, { viewCacheCold: false })).personalization?.defaultPersonalizationEnabled).not.toBe(true);
    expect((await send({}, { viewCacheWarm: true })).personalization?.defaultPersonalizationEnabled).not.toBe(true);
  });
});
