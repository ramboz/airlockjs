// 072-08 S6c-3c-2b-ii: with the hub-session marker set, bootAlloy adopts the session (the prestarted chamber and the hub's
// RemoteHost) instead of starting a chamber or a host of its own. Test doubles only; nothing is sent.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { analytics_storage: "granted", personalization: "granted" };

class Worker {
  constructor() { Worker.count++; this.messages = []; this.handlers = []; Worker.last = this; }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() { this.terminated = true; }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { for (const h of this.handlers.slice()) h({ data: { type: "phase", name: "configured" } }); }, 0);
  }
}
Worker.count = 0;

const fakeSession = (over = {}) => {
  const chamber = new Worker();
  Worker.count--;
  const remote = {
    calls: [],
    init: vi.fn(async (a) => { remote.calls.push(["init", a]); }),
    driveEvent: vi.fn(async () => undefined),
    reconsider: vi.fn(async () => undefined),
    expectEdgeConsent: vi.fn(async () => undefined),
    expectOptOutConsent: vi.fn(async () => undefined),
    getState: vi.fn(async () => ({ phases: [], mainDispatch: { requests: [] } })),
    configSettled: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    ...over,
  };
  return { remote, chamber };
};

describe("072-08 bootAlloy adopts the hub session", () => {
  beforeEach(() => {
    Worker.count = 0;
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("fetch must not be called"); }));
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const setup = (over) => {
    const s = fakeSession(over);
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true, __airlockHub: s });
    return s;
  };
  const boot = (extra = {}) => bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false, ...extra });

  it("starts no worker, runs one init on the session's host, and keeps the boot handle shape", async () => {
    const { remote } = setup();
    const handle = await boot();
    expect(Worker.count).toBe(0);
    expect(remote.init).toHaveBeenCalledTimes(1);
    const init = remote.init.mock.calls[0][0];
    expect(init.bundleUrl).toBe("https://airlock.example/alloy.js");
    expect(init).not.toHaveProperty("consent");
    vi.unstubAllGlobals();
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn());
    const plain = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
    plain.dispose();
    expect(Object.keys(handle).sort()).toEqual(Object.keys(plain).sort());
  });

  it("push and pushCritical stay synchronous and return nothing", async () => {
    setup();
    const handle = await boot();
    expect(handle.push({ event: "x" })).toBeUndefined();
    expect(handle.pushCritical({ event: "x" })).toBeUndefined();
  });

  it("boot waits for the session's config settle and fails when it rejects (N1: a real promise, not a function)", async () => {
    setup({ configSettled: vi.fn(() => Promise.reject(Object.assign(new Error("bad"), { detail: { name: "TypeError", message: "bad" } }))) });
    await expect(boot()).rejects.toThrow();
  });

  it("boot does not resolve before the session's config settles", async () => {
    let release;
    setup({ configSettled: vi.fn(() => new Promise((r) => { release = r; })) });
    let done = false;
    const p = boot().then((h) => { done = true; return h; });
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    release();
    await p;
    expect(done).toBe(true);
  });

  it("dispose tears the session host down", async () => {
    const { remote } = setup();
    const handle = await boot();
    handle.dispose();
    expect(remote.dispose).toHaveBeenCalledTimes(1);
  });

  it("the marker without an adoptable session never starts a second chamber", async () => {
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true });
    await expect(boot()).rejects.toThrow(/not adoptable/);
    expect(Worker.count).toBe(0);
  });
});
