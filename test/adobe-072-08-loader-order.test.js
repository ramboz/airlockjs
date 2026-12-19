// Spec 072-08 (review B1): the lean loader keeps call order before and after the full library has loaded.
import { describe, expect, it, vi } from "vitest";

const calls = [];
vi.mock("../adapters/eds/martech-core.js", () => {
  const rec = (name) => (...args) => { calls.push(name); return Promise.resolve(args); };
  return {
    initMartech: rec("initMartech"), sendEvent: rec("sendEvent"), sendAnalyticsEvent: rec("sendAnalyticsEvent"),
    updateUserConsent: rec("updateUserConsent"), getPersonalizationForView: rec("getPersonalizationForView"),
    applyPersonalization: rec("applyPersonalization"), martechEager: rec("martechEager"), martechLazy: rec("martechLazy"),
    martechDelayed: rec("martechDelayed"), pushToDataLayer: rec("pushToDataLayer"), pushEventToDataLayer: rec("pushEventToDataLayer"),
    isPersonalizationEnabled: () => true, initRumTracking: () => () => {}, getAirlockHandle: () => ({}), installAdobeDataLayerProxy: () => ({}),
  };
});


describe("072-08 loader call order", () => {
  it("replays calls made before the library has loaded, in call order", async () => {
    calls.length = 0;
    vi.resetModules();
    const loader = await import("../adapters/eds/martech-loader.js");
    const p = [loader.updateUserConsent({}), loader.pushToDataLayer({}), loader.sendEvent({}), loader.pushEventToDataLayer({})];
    expect(calls).toEqual([]);
    await Promise.all(p);
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual(["updateUserConsent", "pushToDataLayer", "sendEvent", "pushEventToDataLayer"]);
  });

  it("keeps call order after the library has loaded (consent then push)", async () => {
    vi.resetModules();
    const loader = await import("../adapters/eds/martech-loader.js");
    await loader.initMartech({}, {});
    calls.length = 0;
    loader.updateUserConsent({});
    loader.pushToDataLayer({});
    loader.sendEvent({});
    loader.pushEventToDataLayer({});
    expect(calls).toEqual(["updateUserConsent", "pushToDataLayer", "sendEvent", "pushEventToDataLayer"]);
  });
});
