// 072-08 S6c-3c-2b-iii-b: the session host sends consent, hello-config and init in that order, and holds events handed over before init.
import { describe, expect, it, vi } from "vitest";
import { createSessionHost } from "../adapters/eds/session-host.js";
import { createRemoteHost } from "../connectors/alloy/remote-host.js";

const mkRemote = (log) => ({
  init: vi.fn(async () => { log.push("init"); }),
  driveEvent: vi.fn(async (e) => { log.push(`event:${e.n}`); }),
  getState: vi.fn(async () => ({})),
  configSettled: vi.fn(async () => undefined),
});

describe("session host ordering", () => {
  it("sends consent, then hello-config, then init", () => {
    const log = [];
    const h = createSessionHost(mkRemote(log), { sendConsent: () => log.push("consent"), helloConfig: () => log.push("hello-config") });
    h.init({ consent: { analytics_storage: "granted" } });
    expect(log).toEqual(["consent", "hello-config", "init"]);
  });

  it("f-4a G14: init tells the hub a vector is wired (an empty marker, not main's values); none wired sends none", () => {
    const seen = [];
    const remote = { ...mkRemote([]), init: vi.fn(async (a) => { seen.push(a); }) };
    createSessionHost(remote, {}).init({ consent: { analytics_storage: "granted" }, bundleUrl: "b" });
    createSessionHost(remote, {}).init({ consent: null, bundleUrl: "b" });
    expect(seen[0]).toEqual({ bundleUrl: "b", consent: {} });
    expect(seen[1]).toEqual({ bundleUrl: "b" });
  });

  it("holds events driven before init and replays them in call order after it", async () => {
    const log = [];
    const h = createSessionHost(mkRemote(log), {});
    const a = h.driveEvent({ n: 1 });
    const b = h.driveEvent({ n: 2 });
    await Promise.resolve();
    expect(log).toEqual([]);
    h.init({});
    await Promise.all([a, b]);
    expect(log).toEqual(["init", "event:1", "event:2"]);
  });

  it("N5: the queued replay does not depend on `this`", async () => {
    const log = [];
    const h = createSessionHost(mkRemote(log), {});
    const { driveEvent, init } = h;
    const a = driveEvent({ n: 1 });
    init({});
    await a;
    expect(log).toEqual(["init", "event:1"]);
  });
});

describe("3c-2c-a: lifecycle", () => {
  it("N4: when init rejects, configSettled rejects and an event queued before it settles from the hub's own answer", async () => {
    const remote = { ...mkRemote([]), init: vi.fn(async () => { throw new Error("init boom"); }), driveEvent: vi.fn(async () => { throw new Error("hub: init failed"); }) };
    const h = createSessionHost(remote, {});
    const a = h.driveEvent({ n: 1 });
    h.init({});
    await expect(a).rejects.toThrow("hub: init failed");
    await expect(h.configSettled).rejects.toThrow("init boom");
  });

  it("N4: queued events settle when init throws synchronously (hello-config unavailable)", async () => {
    const h = createSessionHost(mkRemote([]), { helloConfig: () => { throw new Error("no hello"); } });
    const a = h.driveEvent({ n: 1 });
    expect(() => h.init({})).toThrow("no hello");
    await expect(a).rejects.toThrow("no hello");
  });

  it("N4: queued events and configSettled settle when the host is disposed before init", async () => {
    const remote = { ...mkRemote([]), dispose: vi.fn(async () => undefined) };
    const h = createSessionHost(remote, {});
    const a = h.driveEvent({ n: 1 });
    h.dispose();
    await expect(a).rejects.toThrow(/^session host disposed$/);
    await expect(h.configSettled).rejects.toThrow("disposed");
    await expect(h.driveEvent({ n: 2 })).rejects.toThrow("disposed");
  });

  it("calls onDisposed once the hub answered dispose, also when it failed, and only once", async () => {
    const onDisposed = vi.fn();
    const remote = { ...mkRemote([]), dispose: vi.fn(async () => { throw new Error("gone"); }) };
    const h = createSessionHost(remote, { onDisposed });
    h.dispose();
    h.dispose();
    await new Promise((r) => setTimeout(r, 0));
    expect(remote.dispose).toHaveBeenCalledTimes(1);
    expect(onDisposed).toHaveBeenCalledTimes(1);
  });
});

describe("3c-2c-a v1 N5: a hub that never answers dispose", () => {
  it("the 30 s command timeout bounds it: onDisposed still runs, with a diagnostic", async () => {
    vi.useFakeTimers();
    try {
      const posts = [];
      const rh = createRemoteHost({ post: (m) => posts.push(m) });
      const onDisposed = vi.fn(); const diags = [];
      const h = createSessionHost(rh, { onDisposed, onDiagnostic: (d) => diags.push(d) });
      h.dispose();
      await vi.advanceTimersByTimeAsync(29000);
      expect(onDisposed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2000);
      expect(onDisposed).toHaveBeenCalledTimes(1);
      expect(diags.some((d) => /timed out/.test(JSON.stringify(d)))).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});

describe("3c-2c-a: the remote host settles what is in flight at dispose", () => {
  it("rejects pending commands and configSettled with a clear reason, and refuses later calls", async () => {
    const { createRemoteHost } = await import("../connectors/alloy/remote-host.js");
    const posts = [];
    const remote = createRemoteHost({ post: (m) => posts.push(m), timeoutMs: 60000 });
    const pending = remote.driveEvent({});
    const cs = remote.configSettled();
    const d = remote.dispose();
    await expect(pending).rejects.toThrow("disposed");
    await expect(cs).rejects.toThrow("disposed");
    await expect(remote.getState()).rejects.toThrow("disposed");
    remote.onResult({ id: posts.at(-1).id, ok: true });
    await expect(d).resolves.toBeUndefined();
  });
});

describe("3c-2c-b: expectEdgeConsent registers on main's pump too", () => {
  it("calls the pump registration synchronously, then the remote", async () => {
    const log = [];
    const remote = { ...mkRemote(log), expectEdgeConsent: vi.fn(async () => { log.push("remote"); }) };
    const h = createSessionHost(remote, { expectEdge: (v) => log.push(`pump:${JSON.stringify(v)}`) });
    const p = h.expectEdgeConsent([[1]]);
    expect(log[0]).toBe("pump:[[1]]");
    await p;
    expect(log).toEqual(["pump:[[1]]", "remote"]);
  });
});

describe("f-4a R2: expectOptOutConsent registers on main's pump too", () => {
  it("calls the pump registration synchronously with values and companions, then the remote", async () => {
    const log = [];
    const remote = { ...mkRemote(log), expectOptOutConsent: vi.fn(async () => { log.push("remote"); }) };
    const h = createSessionHost(remote, { expectOptOut: (v, c) => log.push(`pump:${JSON.stringify([v, c])}`) });
    const p = h.expectOptOutConsent([[1]], ["c"]);
    expect(log[0]).toBe('pump:[[[1]],["c"]]');
    await p;
    expect(log).toEqual(['pump:[[[1]],["c"]]', "remote"]);
  });
});
