// Slice 071-82 (ADR-0074 failure modes 4, 6, 7, 8): the page data-only `chamberConfig` override, the function hard errors, the removed
// `shouldProcessEvent`, and the library-only bridge hook. One group per acceptance criterion; hermetic (a recording Worker and a mock handle).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import * as adapter from "../adapters/eds/index.js";
import { bootAlloy, createAlloyCommandBridge } from "../adapters/eds/index.js";
import { createLibraryAlloyBridge } from "../adapters/eds/alloy-bridge.js";
import { createMartech } from "../adapters/eds/martech.js";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const BUNDLE_URL = "https://airlock.example/scripts/airlock/vendor/alloy.js";
const DS = "12345678-1234-1234-1234-123456789012";
const OTHER_DS = "99999999-9999-9999-9999-999999999999";
const FILE = "airlock/chambers/alloy.config.js";
const AIRLOCK = { bundleUrl: BUNDLE_URL };
const CFG = { orgId: "ORG@AdobeOrg", datastreamId: DS };
const base = (extra = {}) => ({ bundleUrl: BUNDLE_URL, orgId: "ORG@AdobeOrg", consentHold: false, ...extra });

class RecordingWorker {
  constructor(url, opts) {
    RecordingWorker.instances.push(this);
    this.url = String(url);
    this.opts = opts;
    this.messages = [];
    this.handlers = [];
  }
  postMessage(m) { this.messages.push(m); if (m.type === "init") queueMicrotask(() => { this.emit({ type: "phase", name: "loaded" }); this.emit({ type: "link-filters", modern: false, legacy: false }); }); }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
}
RecordingWorker.instances = [];

const fnMessage = (path) => `airlock bootAlloy: ${path} is a function; callbacks belong in the chamber config file ${FILE} under ${path}`;
const SHOULD_PROCESS = `airlock initMartech: shouldProcessEvent was removed; it is aem-martech's option, not an Alloy setting. Gate events before calling the library, or return false from onBeforeEventSend in ${FILE}`;
const initOf = () => RecordingWorker.instances.at(-1).messages.find((m) => m.type === "init");
const mockHandle = () => ({
  push: vi.fn(async () => ({})),
  sendEvent: vi.fn(async () => ({ propositions: [], decisions: [] })),
  setConsent: vi.fn(),
  setAdobeConsent: vi.fn(async () => ({})),
  applyPropositions: vi.fn(async () => ({ propositions: [] })),
  command: vi.fn(async () => ({})),
});

beforeEach(() => {
  RecordingWorker.instances = [];
  vi.stubGlobal("Worker", RecordingWorker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
});
afterEach(() => vi.unstubAllGlobals());

describe("071-82 AC1: override keys", () => {
  it("accepts every documented key and behaves as the same top-level option; the aliases count as the datastream id", async () => {
    await bootAlloy(base({ chamberConfig: { datastream: DS, edgeDomain: "e.example.com", thirdPartyCookiesEnabled: false, clickCollectionEnabled: false, context: ["web"], clickCollection: { eventGroupingEnabled: true }, downloadLinkQualifier: "\\.pdf$", prehidingStyle: "body{opacity:0}", autoCollectPropositionInteractions: { TGT: "never" }, placements: [{ scope: "s", selector: "#o" }], environment: "stage" } }));
    expect(initOf().config).toMatchObject({ datastreamId: DS, orgId: "ORG@AdobeOrg", edgeDomain: "e.example.com", context: ["web"] });
    for (const alias of ["datastreamId", "edgeConfigId"]) {
      RecordingWorker.instances = [];
      await bootAlloy(base({ chamberConfig: { [alias]: DS } }));
      expect(initOf().config.datastreamId).toBe(DS);
    }
  });

  it("071-130: chamberConfig.personalizationStorageEnabled true boots and reaches the worker; a top-level false against it is chamber-config-conflict", async () => {
    await bootAlloy(base({ chamberConfig: { datastreamId: DS, personalizationStorageEnabled: true } }));
    expect(initOf().config.personalizationStorageEnabled).toBe(true);
    RecordingWorker.instances = [];
    const err = await bootAlloy(base({ datastreamId: DS, personalizationStorageEnabled: false, chamberConfig: { personalizationStorageEnabled: true } })).catch((e) => e);
    expect(err.code).toBe("chamber-config-conflict");
    expect(err.message).toContain("personalizationStorageEnabled");
    expect(RecordingWorker.instances).toHaveLength(0);
  });

  it("rejects an unknown key, a non-object chamberConfig and an unknown clickCollection entry with the allowed keys, before any worker starts", async () => {
    const errors = [];
    for (const chamberConfig of [{ datastreamId: DS, bogus: 1 }, "x", [1], { datastreamId: DS, clickCollection: { nope: true } }]) {
      try { await bootAlloy(base({ chamberConfig })); } catch (e) { errors.push(e); }
    }
    expect(errors).toHaveLength(4);
    for (const e of errors) { expect(e).toBeInstanceOf(Error); expect(e.message).toMatch(/allowed keys: /); }
    expect(RecordingWorker.instances).toHaveLength(0);
  });
});

describe("071-82 AC2: precedence", () => {
  it("one channel is used and the same value through both is accepted", async () => {
    await bootAlloy(base({ datastreamId: DS, chamberConfig: { edgeDomain: "e.example.com" } }));
    expect(initOf().config).toMatchObject({ datastreamId: DS, edgeDomain: "e.example.com" });
    await bootAlloy(base({ datastreamId: DS, chamberConfig: { datastreamId: DS } }));
    expect(initOf().config.datastreamId).toBe(DS);
  });

  it("two different values throw chamber-config-conflict naming the key and both sources, before any worker starts (aliases are one key)", async () => {
    for (const [top, over] of [[{ datastreamId: DS }, { datastreamId: OTHER_DS }], [{ datastreamId: DS }, { edgeConfigId: OTHER_DS }], [{ orgId: "A@AdobeOrg", datastreamId: DS }, { orgId: "B@AdobeOrg" }]]) {
      RecordingWorker.instances = [];
      const err = await bootAlloy({ bundleUrl: BUNDLE_URL, ...top, chamberConfig: over }).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.code).toBe("chamber-config-conflict");
      expect(err.message).toContain("bootAlloy option");
      expect(err.message).toContain("chamberConfig.");
      expect(RecordingWorker.instances).toHaveLength(0);
    }
  });
});

describe("071-82 AC3: environment", () => {
  it("chamberConfig.environment reaches the worker init; without it none is sent", async () => {
    await bootAlloy(base({ datastreamId: DS, chamberConfig: { environment: "stage" } }));
    expect(initOf().environment).toBe("stage");
    RecordingWorker.instances = [];
    await bootAlloy(base({ datastreamId: DS }));
    expect(initOf().environment).toBeUndefined();
  });

  it("the worker hands it to the function form as ctx.environment", () => {
    const src = readFileSync(join(REPO, "connectors/alloy/alloy-chamber.worker.js"), "utf8");
    expect(src).toMatch(/resolveDefined\(registered, \{ environment \}\)/);
    expect(src).toMatch(/async function boot\(\{[^}]*environment[^}]*\}\)/);
  });
});

describe("071-82 AC4: datastream id (mode 8)", () => {
  it("names both places to set it, before any worker starts", async () => {
    await expect(bootAlloy(base())).rejects.toThrow("airlock bootAlloy: a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page");
    await expect(bootAlloy(base({ chamberConfig: { edgeDomain: "e.example.com" } }))).rejects.toThrow("a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page");
    expect(RecordingWorker.instances).toHaveLength(0);
  });
});

describe("071-82 AC5: function hard error in bootAlloy (mode 4)", () => {
  it("throws the path-and-file message for every Alloy callback and for functions inside chamberConfig, before any worker starts", async () => {
    const f = () => {};
    const cases = [
      [{ onBeforeEventSend: f }, "onBeforeEventSend"],
      [{ onBeforeLinkClickSend: f }, "onBeforeLinkClickSend"],
      [{ clickCollection: { filterClickDetails: f } }, "clickCollection.filterClickDetails"],
      [{ clickCollection: { filterClickProperties: f } }, "clickCollection.filterClickProperties"],
      [{ edgeDomain: f }, "edgeDomain"],
      [{ chamberConfig: { prehidingStyle: f } }, "chamberConfig.prehidingStyle"],
    ];
    for (const [extra, path] of cases) {
      await expect(bootAlloy(base({ datastreamId: DS, ...extra })), path).rejects.toThrow(fnMessage(path));
    }
    expect(RecordingWorker.instances).toHaveLength(0);
  });

  it("host options may still be functions", async () => {
    await bootAlloy(base({ datastreamId: DS, onDiagnostic: () => {}, onDecisions: () => {} }));
    expect(RecordingWorker.instances).toHaveLength(1);
  });
});

describe("071-82 AC6: function hard error in initMartech (mode 4)", () => {
  it("a function in webSDKConfig throws the same message before boot, and initMartech stays callable", async () => {
    const boot = vi.fn(async () => mockHandle());
    const m = createMartech(undefined, { boot, onDiagnostic() {} });
    for (const [extra, path] of [[{ onBeforeEventSend: () => {} }, "onBeforeEventSend"], [{ onBeforeLinkClickSend: () => {} }, "onBeforeLinkClickSend"], [{ clickCollection: { filterClickDetails: () => {} } }, "clickCollection.filterClickDetails"]]) {
      await expect(m.initMartech({ ...CFG, ...extra }, { airlock: AIRLOCK })).rejects.toThrow(fnMessage(path));
    }
    expect(boot).not.toHaveBeenCalled();
    await m.initMartech(CFG, { airlock: AIRLOCK });
    expect(boot).toHaveBeenCalledTimes(1);
  });
});

describe("071-82 AC7: function hard error in the bridge configure (mode 4)", () => {
  it("returns a rejected promise (no synchronous throw) with the same message; a data-only configure resolves {}", async () => {
    const handle = mockHandle();
    const alloy = createAlloyCommandBridge(handle, { onDiagnostic() {} });
    let returned;
    expect(() => { returned = alloy("configure", { onBeforeEventSend: () => {} }); }).not.toThrow();
    await expect(returned).rejects.toThrow(fnMessage("onBeforeEventSend"));
    await expect(alloy("configure", { clickCollection: { filterClickDetails: () => {} } })).rejects.toThrow(fnMessage("clickCollection.filterClickDetails"));
    expect(handle.sendEvent).not.toHaveBeenCalled();
    expect(handle.push).not.toHaveBeenCalled();
    await expect(alloy("configure", { context: ["web"] })).resolves.toEqual({});
  });
});

describe("071-82 AC8: library hook move", () => {
  it("createLibraryAlloyBridge is exported from alloy-bridge.js and is not re-exported by index.js", () => {
    expect(typeof createLibraryAlloyBridge).toBe("function");
    expect("createLibraryAlloyBridge" in adapter).toBe(false);
  });

  it("the library bridge runs its hook; the public bridge ignores the option and installs no hook", async () => {
    const hook = vi.fn((p) => { p.xdm.edited = true; });
    const lib = mockHandle();
    await createLibraryAlloyBridge(lib, { onBeforeEventSend: hook, onDiagnostic() {} })("sendEvent", { xdm: { eventType: "x" } });
    expect(hook).toHaveBeenCalledTimes(1);
    const pub = mockHandle();
    const publicHook = vi.fn();
    await createAlloyCommandBridge(pub, { onBeforeEventSend: publicHook, onDiagnostic() {} })("sendEvent", { xdm: { eventType: "x" } });
    expect(publicHook).not.toHaveBeenCalled();
    expect(JSON.stringify(pub.sendEvent.mock.calls[0][0])).not.toContain("edited");
  });

  it("martech.js installs its hook through the library bridge and never configures with a function", () => {
    const src = readFileSync(join(REPO, "adapters/eds/martech.js"), "utf8");
    expect(src).toMatch(/createLibraryAlloyBridge/);
    expect(src).not.toMatch(/createAlloyCommandBridge\(/);
  });
});

describe("071-82 AC9 and AC11: the library hook still runs and keeps only the data-layer merge", () => {
  const boot = async (state = {}) => {
    const handle = mockHandle();
    const m = createMartech(undefined, { boot: async () => handle, onDiagnostic() {} });
    await m.initMartech(CFG, { airlock: AIRLOCK, includeDataLayerState: true, dataLayer: true });
    m.pushToDataLayer(state);
    return { m, handle };
  };

  it("initMartech boots and the hook merges the data-layer state into the event before it reaches the handle", async () => {
    const { m, handle } = await boot({ page: { name: "home" } });
    await m.sendEvent({ xdm: { eventType: "x", page: { name: "page" } } });
    expect(handle.sendEvent.mock.calls[0][0].xdm.page).toEqual({ name: "home" });
  });

  it("creates no data object and no __adobe scaffold, and leaves a caller's data.__adobe untouched", async () => {
    const { m, handle } = await boot();
    await m.sendEvent({ xdm: { eventType: "x" } });
    expect(handle.sendEvent.mock.calls[0][0].data).toBeUndefined();
    await m.sendEvent({ xdm: { eventType: "y" }, data: { __adobe: { analytics: { pageName: "p" } } } });
    expect(handle.sendEvent.mock.calls[1][0].data).toEqual({ __adobe: { analytics: { pageName: "p" } } });
    await m.sendEvent({ xdm: { eventType: "z" }, data: { other: 1 } });
    expect(handle.sendEvent.mock.calls[2][0].data).toEqual({ other: 1 });
  });

  it("passes empty data shapes through unchanged: data {} and data.__adobe {analytics:{}, target:{}} are neither cleared nor deleted", async () => {
    const { m, handle } = await boot();
    await m.sendEvent({ xdm: { eventType: "a" }, data: {} });
    await m.sendEvent({ xdm: { eventType: "b" }, data: { __adobe: { analytics: {}, target: {} } } });
    expect(handle.sendEvent.mock.calls[0][0].data).toEqual({});
    expect(handle.sendEvent.mock.calls[1][0].data).toEqual({ __adobe: { analytics: {}, target: {} } });
  });
});

describe("071-82 AC10: shouldProcessEvent removed (mode 7)", () => {
  it("throws the exact message from initMartech (martechConfig and webSDKConfig) and from bootAlloy, before any worker starts", async () => {
    const boot = vi.fn(async () => mockHandle());
    const m = createMartech(undefined, { boot, onDiagnostic() {} });
    await expect(m.initMartech(CFG, { airlock: AIRLOCK, shouldProcessEvent: () => true })).rejects.toThrow(SHOULD_PROCESS);
    await expect(m.initMartech({ ...CFG, shouldProcessEvent: () => true }, { airlock: AIRLOCK })).rejects.toThrow(SHOULD_PROCESS);
    await expect(bootAlloy(base({ datastreamId: DS, shouldProcessEvent: () => true }))).rejects.toThrow(SHOULD_PROCESS);
    expect(boot).not.toHaveBeenCalled();
    expect(RecordingWorker.instances).toHaveLength(0);
  });

  it("a skip predicate is refused, not honoured: no event is gated by it and every pushed event reaches the handle once the option is dropped", async () => {
    const handle = mockHandle();
    const skip = vi.fn((e) => e.event === "skip");
    const m = createMartech(undefined, { boot: async () => handle, onDiagnostic() {} });
    vi.stubGlobal("document", { prerendering: false, body: { style: {} }, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} });
    await expect(m.initMartech(CFG, { airlock: AIRLOCK, shouldProcessEvent: skip })).rejects.toThrow(SHOULD_PROCESS);
    await m.initMartech(CFG, { airlock: AIRLOCK });
    await m.martechLazy();
    m.pushToDataLayer({ event: "skip", xdm: { k: 1 } });
    m.pushToDataLayer({ event: "keep", xdm: { k: 2 } });
    await vi.waitFor(() => expect(handle.sendEvent.mock.calls.map((c) => c[0].xdm.k)).toEqual([1, 2]));
    expect(skip).not.toHaveBeenCalled();
  });
});

describe("071-82 AC13: no parity claim", () => {
  it("the acceptance map claims no new row: the header count equals the accepted rows", () => {
    const map = readFileSync(join(REPO, "docs/delivery/acceptance-map.md"), "utf8");
    const claimed = Number(/Accepted on head evidence: (\d+) of 304/.exec(map)[1]);
    expect((map.match(/^\| [A-Z]+-[\d.]+ \| accepted \|/gm) || []).length).toBe(claimed);
  });
});
