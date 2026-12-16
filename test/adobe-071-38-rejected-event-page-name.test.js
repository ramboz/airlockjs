// 071-38: a validation-rejected named event leaves the remembered page name (the link click's activitymap.page) unchanged.
// Reuses the ADR-0069 verdict the chamber puts on its `result` summary.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

const tick = (n = 20) => new Promise((r) => setTimeout(r, n));
const REJECT = "Invalid sendEvent command options:\n\t - 'x' is not allowed.";

class RecordingWorker {
  constructor(url) { RecordingWorker.instances.push(this); this.url = String(url); this.messages = []; this.handlers = []; }
  postMessage(m) { this.messages.push(m); if (m.type === "init") queueMicrotask(() => { this.emit({ type: "phase", name: "loaded" }); this.emit({ type: "link-filters", modern: false, legacy: false }); }); }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener(type, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
}
RecordingWorker.instances = [];

const REJECTED = { dropped: [{ index: 0, type: "page_view", reason: REJECT }], validationRejected: true };
const OK = { dropped: [], validationRejected: false };
const URL_NAME = "https://site.example/p";

describe("071-38: a rejected named event never sets the page name a link click reports", () => {
  let listeners;
  beforeEach(() => {
    RecordingWorker.instances = [];
    listeners = [];
    vi.stubGlobal("Worker", RecordingWorker);
    vi.stubGlobal("location", { href: URL_NAME, hostname: "site.example", pathname: "/p", search: "" });
    vi.stubGlobal("window", { location: globalThis.location });
    vi.stubGlobal("document", { cookie: "", documentElement: {}, createElement: () => ({}), querySelectorAll: () => [], addEventListener: (t, fn) => { if (t === "click") listeners.push(fn); }, removeEventListener(t, fn) { listeners = listeners.filter((l) => l !== fn); } });
  });
  afterEach(() => vi.unstubAllGlobals());

  const el = () => ({ tagName: "A", nodeName: "A", nodeType: 1, href: "https://site.example/next", innerText: "Go", textContent: "Go", childNodes: [], parentNode: { id: "box", nodeName: "DIV", parentNode: null }, getAttribute: () => null });
  const start = async () => {
    const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "ORG@AdobeOrg", consentHold: false });
    const w = RecordingWorker.instances.find((x) => x.url.includes("alloy-chamber.worker.js"));
    w.emit({ type: "phase", name: "configured" });
    const events = () => w.messages.filter((m) => m.type === "event");
    const answer = async (summary) => { await tick(30); w.emit({ type: "result", summary, ready: [] }); await tick(20); };
    const named = (title) => handle.push({ event: "page_view", page_title: title, page_location: `https://site.example/${title}` });
    // Clicks a link and returns the page the click reported (the last event posted to the chamber).
    const clickPage = async () => {
      const before = events().length;
      listeners[listeners.length - 1]({ target: el() });
      await tick(30);
      const ev = events()[before];
      const dump = JSON.stringify(ev);
      const m = dump.match(/"activitymap":\{"page":"([^"]*)"[^}]*"pageIDType":(\d)/);
      return m ? { name: m[1], type: Number(m[2]) } : { raw: dump };
    };
    return { handle, w, events, answer, named, clickPage };
  };

  it("R38-1: after an accepted A, a rejected B leaves A's name for the click", async () => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    s.named("B"); await s.answer(REJECTED);
    expect(await s.clickPage()).toEqual({ name: "A", type: 1 });
    s.handle.dispose();
  });

  it("R38-2: with no earlier name, a rejected B falls back to the page URL", async () => {
    const s = await start();
    s.named("B"); await s.answer(REJECTED);
    expect(await s.clickPage()).toEqual({ name: URL_NAME, type: 0 });
    s.handle.dispose();
  });

  it("R38-3: two back-to-back rejected events do not resurrect the earlier rejected name", async () => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    s.named("B"); s.named("C");
    await s.answer(REJECTED);
    await s.answer(REJECTED);
    expect(await s.clickPage()).toEqual({ name: "A", type: 1 });
    s.handle.dispose();
  });

  it("R38-4: the page's own rejection handler already sees A's name", async () => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    const before = s.events().length;
    const p = s.handle.sendEvent({ xdm: { web: { webPageDetails: { name: "B" } } } });
    // A handler that clicks synchronously as the page's promise rejects.
    const handled = p.then(() => {}, () => { listeners[listeners.length - 1]({ target: el() }); });
    await s.answer(REJECTED);
    await handled;
    await s.answer(OK);
    const dump = JSON.stringify(s.events()[before + 1]);
    expect(dump).toMatch(/"activitymap":\{"page":"A"[^}]*"pageIDType":1/);
    s.handle.dispose();
  });

  it("G38-a: an accepted event keeps its name", async () => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    s.named("B"); await s.answer(OK);
    expect(await s.clickPage()).toEqual({ name: "B", type: 1 });
    s.handle.dispose();
  });

  it("G38-b: a rejection of B after a newer C was enqueued keeps C's name", async () => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    s.named("B"); s.named("C");
    await s.answer(REJECTED);
    await s.answer(OK);
    expect(await s.clickPage()).toEqual({ name: "C", type: 1 });
    s.handle.dispose();
  });

  it("G38-c: a failure after validation (non-matching drop, fatal) keeps the name", async () => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    s.named("B");
    await s.answer({ dropped: [{ index: 0, type: "page_view", reason: "An error occurred while executing the sendEvent command.\nCaused by: x" }], validationRejected: false });
    expect(await s.clickPage()).toEqual({ name: "B", type: 1 });
    s.named("C");
    await tick(30);
    s.w.emit({ type: "fatal", phase: "sendEvent", message: "boom", summary: {} });
    await tick(20);
    listeners[listeners.length - 1]({ target: el() });
    await s.answer(OK);
    expect(JSON.stringify(s.events().at(-1))).toMatch(/"activitymap":\{"page":"C"[^}]*"pageIDType":1/);
    s.handle.dispose();
  });

  it.each([
    ["a string", { dropped: [{}], validationRejected: "true" }],
    ["a number", { dropped: [{}], validationRejected: 1 }],
    ["an object", { dropped: [{}], validationRejected: {} }],
    ["absent", { dropped: [{}] }],
    ["true with no dropped", { validationRejected: true }],
    ["true with an empty dropped", { dropped: [], validationRejected: true }],
    ["true with a non-array dropped (string)", { dropped: "x", validationRejected: true }],
    ["true with a non-array dropped (object with length)", { dropped: { length: 1 }, validationRejected: true }],
    ["no summary", undefined],
  ])("G38-d: a malformed verdict (%s) keeps the name and never throws", async (_n, summary) => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    s.named("B"); await s.answer(summary);
    expect(await s.clickPage()).toEqual({ name: "B", type: 1 });
    s.handle.dispose();
  });

  it("G38-e: an unnamed event and a web.webinteraction event never create a record", async () => {
    const s = await start();
    s.named("A"); await s.answer(OK);
    s.handle.push({ event: "page_view", page_location: "https://site.example/x" });
    await s.answer(REJECTED);
    s.handle.push({ event: "page_view", xdm: { eventType: "web.webinteraction.linkClicks", web: { webPageDetails: { name: "L" } } } });
    await s.answer(OK);
    expect(await s.clickPage()).toEqual({ name: "A", type: 1 });
    s.handle.dispose();
  });
});
