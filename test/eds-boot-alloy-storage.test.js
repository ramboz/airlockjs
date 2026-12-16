// 067-12 at the bootAlloy seam: the boot storage seed and write-back honor the storage grant.
// The stock set below is a TEST VENDOR fixture swapped in for the connector's `alloyStorageGrant` (the real set is pinned in test/alloy-connector.test.js and proved in real Chromium, 064-27); the
// no-stock cases run unmocked in test/eds-boot-alloy-storage-default.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../connectors/alloy/connector.js", async (orig) => ({
  ...(await orig()),
  alloyStorageGrant: () => ({
    names: { localStorage: ["vendor_", "vtld"], sessionStorage: ["vsid"] },
    purposes: { localStorage: { vendor_: ["analytics_storage"] }, sessionStorage: { vsid: ["analytics_storage"] } },
  }),
}));

const { bootAlloy } = await import("../adapters/eds/index.js");

class RecordingWorker {
  constructor(url) { RecordingWorker.instances.push(this); this.url = String(url); this.messages = []; this.handlers = []; }
  postMessage(m) { this.messages.push(m); if (m.type === "init") queueMicrotask(() => { this.emit({ type: "phase", name: "loaded" }); this.emit({ type: "link-filters", modern: false, legacy: false }); }); }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
}
RecordingWorker.instances = [];
const worker = () => RecordingWorker.instances[0];
const initOf = (w) => w.messages.find((m) => m.type === "init");
const entry = (extra = {}) => ({ bundleUrl: "https://airlock.example/alloy.js", datastreamId: "ds-1", orgId: "ORG@AdobeOrg", ...extra });

function fakeStorage(obj) {
  const m = new Map(Object.entries(obj));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

let local;
let session;
beforeEach(() => {
  RecordingWorker.instances = [];
  local = fakeStorage({ vendor_id: "1", vtld: "t", secret: "x" });
  session = fakeStorage({ vsid: "s", other: "y" });
  vi.stubGlobal("Worker", RecordingWorker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { cookie: "" });
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", session);
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe("bootAlloy storage grant with a test vendor stock set", () => {
  it("stock default: the init message seeds exactly the stock keys, nothing else", async () => {
    await bootAlloy(entry());
    expect(initOf(worker()).storage).toEqual({ localStorage: { vendor_id: "1", vtld: "t" }, sessionStorage: { vsid: "s" } });
  });

  it("stock default: a stock write-back reaches the page storage, an out-of-set one does not", async () => {
    await bootAlloy(entry());
    worker().emit({ type: "storage-writeback", area: "localStorage", key: "vendor_new", value: "n" });
    worker().emit({ type: "storage-writeback", area: "localStorage", key: "secret", value: "pwned" });
    worker().emit({ type: "storage-writeback", area: "sessionStorage", key: "vsid", value: null });
    expect(local.dump()).toMatchObject({ vendor_new: "n", secret: "x" });
    expect(session.dump()).toEqual({ other: "y" });
  });

  it("narrowed opt-in: the seed and write-back shrink to the subset", async () => {
    await bootAlloy(entry({ storageGrantNarrowing: { localStorage: ["vtld"] } }));
    expect(initOf(worker()).storage).toEqual({ localStorage: { vtld: "t" }, sessionStorage: { vsid: "s" } });
    worker().emit({ type: "storage-writeback", area: "localStorage", key: "vendor_new", value: "n" });
    expect(local.dump().vendor_new).toBeUndefined();
  });

  it("a narrowing outside the stock set fails loud at boot", async () => {
    await expect(bootAlloy(entry({ storageGrantNarrowing: { localStorage: ["secret"] } }))).rejects.toThrow(TypeError);
  });

  it("a denied storage purpose blocks a granted write-back", async () => {
    await bootAlloy(entry({ consent: { analytics_storage: "denied" } }));
    worker().emit({ type: "storage-writeback", area: "localStorage", key: "vendor_new", value: "n" });
    worker().emit({ type: "storage-writeback", area: "localStorage", key: "vtld", value: "t2" });
    expect(local.dump()).toMatchObject({ vtld: "t2" });
    expect(local.dump().vendor_new).toBeUndefined();
  });

  it("an unavailable page storage still boots with an empty seed", async () => {
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("sessionStorage", undefined);
    await bootAlloy(entry());
    expect(initOf(worker()).storage).toEqual({ localStorage: {}, sessionStorage: {} });
  });
});

describe("071-10 click-data key under the stock-set vendor fixture", () => {
  const KEY = "com.adobe.alloy.ORG@AdobeOrgclickData";
  const CC = { eventGroupingEnabled: true, sessionStorageEnabled: true };

  it("the chamber seed and write-back never include the click key, even when it is in page storage", async () => {
    session.setItem(KEY, "{}");
    await bootAlloy(entry({ clickCollection: CC }));
    expect(initOf(worker()).storage).toEqual({ localStorage: { vendor_id: "1", vtld: "t" }, sessionStorage: { vsid: "s" } });
    worker().emit({ type: "storage-writeback", area: "sessionStorage", key: KEY, value: "x" });
    expect(session.dump()[KEY]).toBe("{}");
  });

  it("a narrowing may name the click key only with both opt-ins; an unrelated out-of-stock key still throws", async () => {
    await bootAlloy(entry({ clickCollection: CC, storageGrantNarrowing: { sessionStorage: [KEY, "vsid"] } }));
    expect(initOf(worker()).storage.sessionStorage).toEqual({ vsid: "s" });
    await expect(bootAlloy(entry({ storageGrantNarrowing: { sessionStorage: [KEY] } }))).rejects.toThrow(TypeError);
    await expect(bootAlloy(entry({ clickCollection: CC, storageGrantNarrowing: { sessionStorage: ["secret"] } }))).rejects.toThrow(TypeError);
  });
});
