// 071-130 (OD-C57-2): through bootAlloy, the page `personalizationStorageEnabled` option reaches the chamber config and the
// decisioning events key joins the boot storage seed, only when the flag is true. Test doubles only: a stubbed Worker, a stubbed
// page Storage and a fetch that throws (the boot path sends nothing). No recorded or constructed response is used.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
const KEY = "com.adobe.alloy.ORG_AdobeOrg.decisioning.events";
const CLIENT_ID = "com.adobe.alloy.validation.clientId";

class Worker {
  constructor() { this.messages = []; this.handlers = []; Worker.last = this; }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
  }
}

const storage = (obj) => {
  const m = new Map(Object.entries(obj));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
};

describe("071-130 through bootAlloy", () => {
  let fetchSpy;
  beforeEach(() => {
    fetchSpy = vi.fn(() => { throw new Error("fetch must not be called"); });
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("localStorage", storage({ [KEY]: '[{"id":"r1"}]', [CLIENT_ID]: "c1", unrelated: "x" }));
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const boot = (extra = {}) => bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false, ...extra });
  const init = () => Worker.last.messages.find((m) => m.type === "init");

  it("flag on: the chamber config carries true and the boot seed holds the decisioning key (and not unrelated keys)", async () => {
    const handle = await boot({ personalizationStorageEnabled: true });
    expect(init().config.personalizationStorageEnabled).toBe(true);
    expect(init().storage.localStorage[KEY]).toBe('[{"id":"r1"}]');
    expect(init().storage.localStorage).not.toHaveProperty("unrelated");
    handle.dispose();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("flag off or false: no config key, and the seed omits the decisioning key while keeping the stock ones", async () => {
    for (const extra of [{}, { personalizationStorageEnabled: false }]) {
      const handle = await boot(extra);
      expect(init().config).not.toHaveProperty("personalizationStorageEnabled");
      expect(init().storage.localStorage).not.toHaveProperty(KEY);
      expect(init().storage.localStorage[CLIENT_ID]).toBe("c1");
      handle.dispose();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
