// Spec 072-08 (review B1): the lean loader keeps call order before and after the full library has loaded.
import { afterEach, describe, expect, it, vi } from "vitest";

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

// 072-08 S6c-3b: with the explicit `airlock.hubSession` opt-in the loader links the prestarted hub and chamber and posts
// the consent to the hub BEFORE martech-core is fetched. Off by default: nothing is claimed.
describe("072-08 loader hub session (opt-in)", () => {
  const log = [];
  const mkWorker = (name) => ({
    name,
    postMessage: (m) => log.push(`${name}:${m && m.t ? m.t : m && m.type ? m.type : "?"}`),
    addEventListener: () => {},
    terminate: () => log.push(`${name}:terminate`),
  });
  let claims;
  const setup = (workers) => {
    claims = [];
    globalThis.location = { href: "https://site.test/page" };
    globalThis.document = { cookie: "", referrer: "" };
    globalThis.window = {
      __airlockPrestart: { claim: (u) => { claims.push(u); return workers[u.split("/").pop()] || null; } },
    };
  };
  const cfg = { datastreamId: "ds", orgId: "ORG@AdobeOrg" };
  afterEach(() => { delete globalThis.window; delete globalThis.location; delete globalThis.document; });

  it("sets the visible fallback marker when hub-start.js itself fails to load, and the old path still initializes", async () => {
    setup({});
    vi.resetModules();
    const inits = [];
    vi.doMock("../adapters/eds/martech-core.js", () => ({ initMartech: async () => { inits.push(1); } }));
    vi.doMock("../adapters/eds/hub-start.js", () => { throw new Error("chunk load failed"); });
    try {
      const loader = await import("../adapters/eds/martech-loader.js");
      await loader.initMartech(cfg, { airlock: { hubSession: true } });
      expect(globalThis.window.__airlockHubFallback).toMatch(/hub-start\.js failed to load/);
      expect(inits).toEqual([1]);
    } finally {
      vi.doUnmock("../adapters/eds/hub-start.js");
      vi.doUnmock("../adapters/eds/martech-core.js");
    }
  });

  it("replays a consent made before initMartech to the hub, after hello", async () => {
    log.length = 0;
    setup({ "hub.worker.js": mkWorker("hub"), "alloy-chamber.worker.js": mkWorker("chamber") });
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({ initMartech: async () => {}, updateUserConsent: async () => {} }));
    const loader = await import("../adapters/eds/martech-loader.js");
    loader.updateUserConsent({ collect: true });
    await loader.initMartech(cfg, { airlock: { hubSession: true } });
    await vi.waitFor(() => expect(log).toContain("hub:consent"));
    expect(log.indexOf("hub:hello")).toBeLessThan(log.indexOf("hub:consent"));
    vi.doUnmock("../adapters/eds/martech-core.js");
  });

  it("posts hello + consent to the hub before martech-core initializes", async () => {
    log.length = 0;
    const hub = mkWorker("hub");
    setup({ "hub.worker.js": hub, "alloy-chamber.worker.js": mkWorker("chamber") });
    let release;
    const gate = new Promise((r) => { release = r; });
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", async () => {
      log.push("core-fetched");
      await gate;
      return { initMartech: async () => { log.push("core-init"); }, updateUserConsent: async () => { log.push("core-consent"); } };
    });
    const loader = await import("../adapters/eds/martech-loader.js");
    const init = loader.initMartech(cfg, { airlock: { hubSession: true } });
    const consent = loader.updateUserConsent({ collect: true, personalize: true });
    await vi.waitFor(() => expect(log).toContain("hub:consent"));
    expect(log.indexOf("hub:hello")).toBeGreaterThanOrEqual(0);
    expect(log.indexOf("hub:hello")).toBeLessThan(log.indexOf("hub:consent"));
    expect(log).not.toContain("core-init");
    release();
    await Promise.all([init, consent]);
    vi.doUnmock("../adapters/eds/martech-core.js");
  });

  it("core's initMartech runs only after the session is published for adoption (no race with the marker)", async () => {
    setup({ "hub.worker.js": mkWorker("hub"), "alloy-chamber.worker.js": mkWorker("chamber") });
    let seen;
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({ initMartech: async () => { seen = { marker: globalThis.window.__airlockHubSession, hub: !!globalThis.window.__airlockHub }; } }));
    const loader = await import("../adapters/eds/martech-loader.js");
    await loader.initMartech(cfg, { airlock: { hubSession: true } });
    expect(seen).toEqual({ marker: true, hub: true });
    vi.doUnmock("../adapters/eds/martech-core.js");
  });

  it("claims nothing and starts no session without the flag", async () => {
    log.length = 0;
    setup({ "hub.worker.js": mkWorker("hub"), "alloy-chamber.worker.js": mkWorker("chamber") });
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({ initMartech: async () => {}, updateUserConsent: async () => {} }));
    const loader = await import("../adapters/eds/martech-loader.js");
    await loader.initMartech(cfg, {});
    await loader.updateUserConsent({ collect: true });
    expect(claims).toEqual([]);
    expect(log).toEqual([]);
    expect(globalThis.window.__airlockHubSession).toBeUndefined();
    vi.doUnmock("../adapters/eds/martech-core.js");
  });

  it("a failed hub spawn claims no chamber, so bootAlloy still gets the one chamber", async () => {
    log.length = 0;
    setup({ "alloy-chamber.worker.js": mkWorker("chamber") });
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({ initMartech: async () => {} }));
    const loader = await import("../adapters/eds/martech-loader.js");
    await loader.initMartech(cfg, { airlock: { hubSession: true } });
    expect(claims.filter((u) => u.endsWith("alloy-chamber.worker.js"))).toEqual([]);
    expect(globalThis.window.__airlockHubSession).toBeUndefined();
    vi.doUnmock("../adapters/eds/martech-core.js");
  });

  it("strips the flag before martech-core sees the config", async () => {
    setup({ "hub.worker.js": mkWorker("hub"), "alloy-chamber.worker.js": mkWorker("chamber") });
    let seen;
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({ initMartech: async (_w, m) => { seen = m; } }));
    const loader = await import("../adapters/eds/martech-loader.js");
    await loader.initMartech(cfg, { airlock: { hubSession: true, workerUrl: "/w.js" }, personalization: false });
    expect(seen.airlock).toEqual({ workerUrl: "/w.js" });
    expect(seen.personalization).toBe(false);
    vi.doUnmock("../adapters/eds/martech-core.js");
  });

  it("keeps the grant narrowings in the core-bound config, so a failed hub start falls back no wider than the page asked", async () => {
    setup({});
    let seen;
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({ initMartech: async (_w, m) => { seen = m; } }));
    const loader = await import("../adapters/eds/martech-loader.js");
    const n = ["kndctr_ORG_AdobeOrg_identity"];
    await loader.initMartech(cfg, { airlock: { hubSession: true, cookieGrantNarrowing: n } });
    expect(seen.airlock).toEqual({ cookieGrantNarrowing: n });
    vi.doUnmock("../adapters/eds/martech-core.js");
  });
});

describe("072-08 loader keeps call order behind an unawaited hub-session init", () => {
  const mkWorker = () => ({ postMessage() {}, addEventListener() {}, terminate() {} });
  afterEach(() => { delete globalThis.window; delete globalThis.location; delete globalThis.document; });
  it("sendEvent, updateUserConsent and pushToDataLayer wait for the init, in call order", async () => {
    globalThis.location = { href: "https://site.test/page" };
    globalThis.document = { cookie: "", referrer: "" };
    globalThis.window = { __airlockPrestart: { claim: () => mkWorker() } };
    const order = [];
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({
      initMartech: async () => { order.push("init-start"); await new Promise((r) => setTimeout(r, 20)); order.push("init-end"); },
      sendEvent: async () => { order.push("sendEvent"); },
      updateUserConsent: async () => { order.push("updateUserConsent"); },
      pushToDataLayer: () => { order.push("pushToDataLayer"); },
    }));
    const loader = await import("../adapters/eds/martech-loader.js");
    const init = loader.initMartech({ datastreamId: "ds", orgId: "ORG@AdobeOrg" }, { airlock: { hubSession: true } });
    loader.sendEvent({});
    loader.updateUserConsent({ collect: true });
    loader.pushToDataLayer({});
    await init;
    await new Promise((r) => setTimeout(r, 10));
    expect(order).toEqual(["init-start", "init-end", "sendEvent", "updateUserConsent", "pushToDataLayer"]);
    vi.doUnmock("../adapters/eds/martech-core.js");
  });

  it("N2: a pushToDataLayer gated behind a failed init that then throws reports instead of rejecting unhandled", async () => {
    globalThis.location = { href: "https://site.test/page" };
    globalThis.document = { cookie: "", referrer: "" };
    globalThis.window = { __airlockPrestart: { claim: () => mkWorker() } };
    const unhandled = [];
    const onUnhandled = (e) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.resetModules();
    vi.doMock("../adapters/eds/martech-core.js", () => ({
      initMartech: async () => { throw new Error("init failed"); },
      pushToDataLayer: () => { throw new Error("push failed"); },
    }));
    const loader = await import("../adapters/eds/martech-loader.js");
    const init = loader.initMartech({ datastreamId: "ds", orgId: "ORG@AdobeOrg" }, { airlock: { hubSession: true } });
    loader.pushToDataLayer({});
    await init.catch(() => {});
    await new Promise((r) => setTimeout(r, 30));
    process.off("unhandledRejection", onUnhandled);
    expect(unhandled).toEqual([]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    vi.doUnmock("../adapters/eds/martech-core.js");
  });
});
