// 072-08 S6c-3c-2b-iii-b: the session host sends consent, hello-config and init in that order, and holds events handed over before init.
import { describe, expect, it, vi } from "vitest";
import { createSessionHost } from "../adapters/eds/session-host.js";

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
