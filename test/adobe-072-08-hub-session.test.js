// 072-08 S6c-3a: main's hub session: hello with grant-scoped cookies/storage, link, routing, render/flush-ack queue, drop counters.
import { describe, it, expect, vi } from "vitest";
import { createHubSession } from "../adapters/eds/hub-session.js";

function mkWorker() {
  const w = { sent: [], listeners: [], postMessage: (m, t) => w.sent.push({ m, t }), addEventListener: (k, f) => w.listeners.push(f) };
  w.emit = (data) => w.listeners.forEach((f) => f({ data }));
  return w;
}
const store = (o) => ({ get length() { return Object.keys(o).length; }, key: (i) => Object.keys(o)[i], getItem: (k) => o[k] ?? null });

function make(extra = {}) {
  const hub = mkWorker(), chamber = mkWorker();
  const channels = [];
  const makeChannel = () => { const c = { port1: { p: 1 }, port2: { p: 2 } }; channels.push(c); return c; };
  const sinks = { onCookieWrite: vi.fn(), onStorageWrite: vi.fn(), onDiag: vi.fn(), onFlushAck: vi.fn() };
  const s = createHubSession({
    hubWorker: hub, chamberWorker: chamber, makeChannel,
    page: { url: "https://s.example/p", ref: "" }, config: { datastreamId: "ds" }, consent: { analytics: "granted" },
    cookieJar: "kndctr_x_AdobeOrg_identity=abc; other=secret; kndctr_x_AdobeOrg_cluster=or2",
    cookieNames: ["kndctr_x_AdobeOrg_identity", "kndctr_x_AdobeOrg_cluster"],
    storages: { localStorage: store({ granted_k: "1", private_k: "2" }), sessionStorage: store({ s_secret: "3" }) },
    storageStock: { localStorage: ["granted_k"] },
    stock: { web: { host: "s.example" } },
    pumpOptions: { fetchImpl: vi.fn() },
    ...sinks, ...extra,
  });
  return { s, hub, chamber, channels, sinks };
}

describe("createHubSession", () => {
  it("links the hub and the chamber, then posts hello first", () => {
    const { hub, chamber } = make();
    expect(chamber.sent[0].m).toEqual({ type: "connect-port" });
    expect(hub.sent[0].m).toEqual({ t: "chamber-port" });
    expect(hub.sent[1].m.t).toBe("hello");
  });

  it("hello carries only the grant-scoped cookies and storage plus config and consent", () => {
    const { hub } = make();
    const hello = hub.sent[1].m;
    expect(hello.cookies).toEqual({ kndctr_x_AdobeOrg_identity: "abc", kndctr_x_AdobeOrg_cluster: "or2" });
    expect(JSON.stringify(hello)).not.toMatch(/secret|private_k|s_secret/);
    expect(hello.storage).toEqual({ localStorage: { granted_k: "1" }, sessionStorage: {} });
    expect(hello.config).toEqual({ datastreamId: "ds" });
    expect(hello.consent).toEqual({ analytics: "granted" });
    expect(hello.stock).toEqual({ web: { host: "s.example" } });
  });

  it("no cookie grant and no storage stock sends nothing", () => {
    const { hub } = make({ cookieNames: undefined, storageStock: undefined });
    const hello = hub.sent[1].m;
    expect(hello.cookies).toEqual({});
    expect(hello.storage).toEqual({ localStorage: {}, sessionStorage: {} });
  });

  it("consent goes to the hub and keeps the pump's own consent current", () => {
    const { s, hub } = make();
    s.sendConsent({ analytics: "denied" }, 2);
    const m = hub.sent.at(-1).m;
    expect(m).toMatchObject({ t: "consent", vector: { analytics: "denied" }, gen: 2 });
  });

  it("host commands post cmd messages to the hub and settle on the hub's result", async () => {
    const { s, hub } = make();
    const p = s.remote.init({});
    const cmd = hub.sent.at(-1).m;
    expect(cmd).toMatchObject({ t: "cmd", sdk: "alloy", name: "init" });
    hub.emit({ v: 1, t: "result", ts: 1, id: cmd.id, ok: true, value: 7 });
    await expect(p).resolves.toBe(7);
  });

  it("queues render messages for the applier and routes flush-ack and write-backs to sinks", () => {
    const { s, hub, sinks } = make();
    hub.emit({ v: 1, t: "render", ts: 1, id: "r1", view: "home", ops: [] });
    expect(s.takeRenders()).toEqual([expect.objectContaining({ id: "r1" })]);
    expect(s.takeRenders()).toEqual([]);
    hub.emit({ v: 1, t: "flush-ack", ts: 1, id: "f1", sent: 1, dropped: 0 });
    expect(sinks.onFlushAck).toHaveBeenCalledTimes(1);
    hub.emit({ v: 1, t: "cookie-write", ts: 1, value: "a=1" });
    expect(sinks.onCookieWrite).toHaveBeenCalledTimes(1);
  });

  it("counts silently dropped hub messages by reason", () => {
    const { s, hub } = make();
    hub.emit({ v: 1, t: "mystery", ts: 1 });
    hub.emit("junk");
    hub.emit({ v: 2, t: "diag" });
    expect(s.drops()).toEqual({ unknown: 1, malformed: 2 });
  });

  it("hub egress-req goes through the pump re-check, never straight to fetch", () => {
    const fetchImpl = vi.fn();
    const { hub } = make({ pumpOptions: { fetchImpl, ceiling: [] } });
    hub.emit({ v: 1, t: "egress-req", ts: 1, id: "alloy-1", gen: 0, purposes: ["analytics"], request: { url: "https://evil.example/x", method: "POST", body: "{}" } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
