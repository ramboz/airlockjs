// 071-36 (ADR-0069): a grouped click is consumed only after Alloy's option validation passes.
// The chamber reports the verdict on its `result` summary; the adapter restores the taken click on a rejection.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { installLinkClickCollection } from "../adapters/eds/link-click.js";

const tick = (n = 20) => new Promise((r) => setTimeout(r, n));
const REJECT = "Invalid sendEvent command options:\n\t - 'x' is not allowed.";

describe("R36-1: the real chamber reports the validation verdict", () => {
  let fakeSelf;
  let alloy;
  const send = (m) => fakeSelf.onmessage({ data: m });
  const results = () => fakeSelf.postMessage.mock.calls.map(([m]) => m).filter((m) => m.type === "result");
  const drive = async (reject) => {
    alloy = vi.fn((cmd) => (cmd === "sendEvent" && reject ? Promise.reject(typeof reject === "string" ? new Error(reject) : reject) : Promise.resolve({})));
    fakeSelf = { postMessage: vi.fn(), fetch: vi.fn(), importScripts: (u) => { if (String(u).includes("alloy.config.js")) fakeSelf.defineChamberConfig({}); else fakeSelf.alloy = alloy; } };
    globalThis.self = fakeSelf;
    vi.resetModules();
    await import("../connectors/alloy/alloy-chamber.worker.js");
    send({ type: "init", cookie: "", bundleUrl: "pinned", config: { datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "O@AdobeOrg" }, consent: null, storage: null, apex: "" });
    await tick(30);
    send({ type: "event", event: { seq: 1, type: "page_view", ts: 1, params: { page_location: "https://s.example/", page_title: "t" }, payload: {}, snapshot: {} } });
    await tick(30);
    return results();
  };
  afterEach(() => { delete globalThis.self; });

  it.each([REJECT, `[alloy] ${REJECT}`])("true for a validation rejection (%#)", async (text) => {
    const r = await drive(text);
    expect(r).toHaveLength(1);
    expect(r[0].summary.dropped).toHaveLength(1);
    expect(r[0].summary.validationRejected).toBe(true);
  });

  it.each([
    ["resolved", null],
    ["a wrapped later failure", "[alloy] [DataCollector] An error occurred while executing the sendEvent command.\nCaused by: Invalid sendEvent command options: nope"],
    ["a plain error", "network down"],
    ["a mid-text match", "boom: Invalid sendEvent command options: x"],
  ])("false for %s", async (_n, reject) => {
    const r = await drive(reject);
    expect(r).toHaveLength(1);
    expect(r[0].summary.validationRejected).toBe(false);
  });
});

describe("R36-2..4, G36: the grouped click is restored only after a validation rejection", () => {
  const KEY = "com.adobe.alloy.ORG@AdobeOrgclickData";
  const GROUP = { eventGroupingEnabled: true };
  class RecordingWorker {
    constructor(url) { RecordingWorker.instances.push(this); this.url = String(url); this.messages = []; this.handlers = []; }
    postMessage(m) { this.messages.push(m); if (m.type === "init") queueMicrotask(() => { this.emit({ type: "phase", name: "loaded" }); this.emit({ type: "link-filters", modern: false, legacy: false }); }); }
    addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
    removeEventListener(type, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
    terminate() {}
    emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  }
  RecordingWorker.instances = [];
  let listeners; let store;
  const makeStore = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  beforeEach(() => {
    RecordingWorker.instances = [];
    listeners = [];
    store = makeStore();
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
    vi.stubGlobal("window", { location: globalThis.location, sessionStorage: store });
    vi.stubGlobal("document", { cookie: "", documentElement: {}, createElement: () => ({}), querySelectorAll: () => [], addEventListener: (t, fn) => { if (t === "click") listeners.push(fn); }, removeEventListener(t, fn) { listeners = listeners.filter((l) => l !== fn); } });
  });
  afterEach(() => vi.unstubAllGlobals());

  const el = (href = "https://site.example/next") => ({ tagName: "A", nodeName: "A", nodeType: 1, href, innerText: "Go", textContent: "Go", childNodes: [], parentNode: { id: "box", nodeName: "DIV", parentNode: null }, getAttribute: () => null });
  const start = async (clickCollection = GROUP) => {
    const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "ORG@AdobeOrg", consentHold: false, clickCollection });
    const w = RecordingWorker.instances.find((x) => x.url.includes("alloy-chamber.worker.js"));
    w.emit({ type: "phase", name: "configured" });
    const events = () => w.messages.filter((m) => m.type === "event").map((m) => JSON.stringify(m));
    // Answers the one in-flight event with the given summary and lets the pump continue.
    const answer = async (summary) => { await tick(30); w.emit({ type: "result", summary, ready: [] }); await tick(20); };
    const click = (e) => listeners[listeners.length - 1]({ target: e });
    const named = (title) => handle.push({ event: "page_view", page_title: title, page_location: "https://site.example/next" });
    return { handle, w, events, answer, click, named };
  };
  const REJECTED = { dropped: [{ index: 0, type: "page_view", reason: REJECT }], validationRejected: true };
  const OK = { dropped: [], validationRejected: false };
  const carries = (e) => e.includes('"webInteraction":{"name":"Go"');

  it("R36-2: after a validation rejection the next named event carries the click once", async () => {
    const s = await start();
    s.click(el());
    s.named("N1");
    await s.answer(REJECTED);
    expect(s.events()).toHaveLength(1);
    expect(carries(s.events()[0])).toBe(true);
    s.named("N2");
    await s.answer(OK);
    expect(s.events()).toHaveLength(2);
    expect(carries(s.events()[1])).toBe(true);
    s.named("N3");
    await s.answer(OK);
    expect(carries(s.events()[2])).toBe(false);
    s.handle.dispose();
  });

  it("R36-3: with sessionStorage the restored click is stored again, then replaced by the page record on the next take", async () => {
    const s = await start({ ...GROUP, sessionStorageEnabled: true });
    s.click(el());
    s.named("N1");
    await s.answer(REJECTED);
    expect(JSON.parse(store.m.get(KEY)).linkUrl).toBe("https://site.example/next");
    s.named("N2");
    await s.answer(OK);
    expect(JSON.parse(store.m.get(KEY))).toEqual({ pageName: "https://site.example/p", pageIDType: 0 });
    s.handle.dispose();
  });

  it("R36-4: restore(token) works once and only for a token recall returned", () => {
    const cleanup = installLinkClickCollection({ document: globalThis.document, window: globalThis.window, enqueue: () => {}, config: { clickCollection: GROUP } });
    expect(typeof cleanup.restore).toBe("function");
    listeners[0]({ target: el() });
    const { event, token } = cleanup.recall({ type: "page_view", params: { page_title: "N" } });
    expect(carries(JSON.stringify(event))).toBe(true);
    expect(cleanup.restore(token)).toBe(true);
    expect(cleanup.restore(token)).toBe(false);
    expect(cleanup.restore(undefined)).toBe(false);
    cleanup();
  });

  it("G36-b: a validated send consumes the click once", async () => {
    const s = await start();
    s.click(el());
    s.named("N1");
    await s.answer(OK);
    s.named("N2");
    await s.answer(OK);
    expect(carries(s.events()[0])).toBe(true);
    expect(carries(s.events()[1])).toBe(false);
    s.handle.dispose();
  });

  it("G36-c: a failure after validation never restores", async () => {
    const s = await start();
    s.click(el());
    s.named("N1");
    await s.answer({ dropped: [{ index: 0, type: "page_view", reason: "An error occurred while executing the sendEvent command.\nCaused by: x" }], validationRejected: false });
    s.named("N2");
    await s.answer(OK);
    expect(carries(s.events()[1])).toBe(false);
    s.handle.dispose();
  });

  it("G36-c: a chamber fatal never restores", async () => {
    const s = await start();
    s.click(el());
    s.named("N1");
    await tick(30);
    s.w.emit({ type: "fatal", phase: "sendEvent", message: "boom", summary: {} });
    await tick(20);
    s.named("N2");
    await tick(30);
    s.w.emit({ type: "result", summary: OK, ready: [] });
    await tick(20);
    expect(s.events().slice(1).some(carries)).toBe(false);
    s.handle.dispose();
  });

  it.each([
    ["a string", { dropped: [{}], validationRejected: "true" }],
    ["a number", { dropped: [{}], validationRejected: 1 }],
    ["an object", { dropped: [{}], validationRejected: {} }],
    ["absent", { dropped: [{}] }],
    ["true with no dropped", { validationRejected: true }],
    ["true with an empty dropped", { dropped: [], validationRejected: true }],
    ["true with a non-array dropped", { dropped: "x", validationRejected: true }],
    ["no summary", undefined],
  ])("G36-e: a malformed verdict (%s) never restores and never throws", async (_n, summary) => {
    const s = await start();
    s.click(el());
    s.named("N1");
    await s.answer(summary);
    s.named("N2");
    await s.answer(OK);
    expect(s.events()).toHaveLength(2);
    expect(carries(s.events()[1])).toBe(false);
    s.handle.dispose();
  });

  it("G36-i: a newer click between the take and the verdict wins and the first is not re-sent", async () => {
    const s = await start();
    s.click(el("https://site.example/a"));
    s.named("N1");
    await tick(30);
    s.click(el("https://site.example/b"));
    s.w.emit({ type: "result", summary: REJECTED, ready: [] });
    await tick(20);
    s.named("N2");
    await s.answer(OK);
    expect(s.events()[1]).toContain('"URL":"https://site.example/b"');
    expect(s.events()[1]).not.toContain("/a");
    s.named("N3");
    await s.answer(OK);
    expect(carries(s.events()[2])).toBe(false);
    s.handle.dispose();
  });

  it("G36-j: back-to-back named events never attach the click to a later event", async () => {
    const s = await start();
    s.click(el());
    s.named("N1");
    s.named("N2");
    await s.answer(REJECTED);
    await s.answer(OK);
    s.named("N3");
    await s.answer(OK);
    expect(s.events()).toHaveLength(3);
    expect(carries(s.events()[0])).toBe(true);
    expect(carries(s.events()[1])).toBe(false);
    expect(carries(s.events()[2])).toBe(false);
    s.handle.dispose();
  });

  it("G36-j: an immediately-sent click between the take and the verdict prevents the restore", async () => {
    const s = await start();
    s.click(el());
    s.named("N1");
    await tick(30);
    s.click(el("https://other.example/x"));
    s.w.emit({ type: "result", summary: REJECTED, ready: [] });
    await tick(30);
    s.w.emit({ type: "result", summary: OK, ready: [] });
    await tick(20);
    s.named("N2");
    await s.answer(OK);
    const last = s.events()[s.events().length - 1];
    expect(carries(last)).toBe(false);
    s.handle.dispose();
  });

  it("G36-a: a non-grouped collector has nothing to restore", () => {
    const cleanup = installLinkClickCollection({ document: globalThis.document, window: globalThis.window, enqueue: () => {}, config: { clickCollection: {} } });
    const event = { type: "page_view", params: { page_title: "N" } };
    const r = cleanup.recall(event);
    expect(r.event ?? r).toBe(event);
    expect(typeof cleanup.restore).toBe("function");
    expect(cleanup.restore({ link: {}, gen: 0, used: false })).toBe(false);
    cleanup();
  });

  it("G36-d: a clear() between the take and the verdict prevents the restore", () => {
    const cleanup = installLinkClickCollection({ document: globalThis.document, window: globalThis.window, enqueue: () => {}, config: { clickCollection: GROUP } });
    listeners[0]({ target: el() });
    const { token } = cleanup.recall({ type: "page_view", params: { page_title: "N" } });
    expect(token).toBeTruthy();
    cleanup.clear();
    expect(cleanup.restore(token)).toBe(false);
    cleanup();
  });
});
