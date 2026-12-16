// 071-51: (a) a non-object `edgeConfigOverrides` rejects before the hook and any egress, as in stock (validateConfigOverride = objectOf({}));
// (b) a valid `advertising` lets a hook-dropped call spend the grouped click, an invalid one keeps it (stock objectOf with an enum, no noUnknownFields).
// Claim boundary: bridge + bootAlloy handle + chamber worker messages; no real SDK, no stock message text.
// R51-* are RED at base f6b864bd by assertion; G51-* are green before and after.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { hookedBridge } from "./helpers/hooked-bridge.js";

const tick = (n = 20) => new Promise((r) => setTimeout(r, n));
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

let listeners; let store; let diags;
const makeStore = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
beforeEach(() => {
  RecordingWorker.instances = [];
  diags = [];
  listeners = [];
  store = makeStore();
  vi.stubGlobal("Worker", RecordingWorker);
  vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
  vi.stubGlobal("window", { location: globalThis.location, sessionStorage: store });
  vi.stubGlobal("document", { cookie: "", documentElement: {}, createElement: () => ({}), querySelectorAll: () => [], addEventListener: (t, fn) => { if (t === "click") listeners.push(fn); }, removeEventListener(t, fn) { listeners = listeners.filter((l) => l !== fn); } });
});
afterEach(() => vi.unstubAllGlobals());

const el = (href = "https://site.example/next") => ({ tagName: "A", nodeName: "A", nodeType: 1, href, innerText: "Go", textContent: "Go", childNodes: [], parentNode: { id: "box", nodeName: "DIV", parentNode: null }, getAttribute: () => null });
const named = (name) => ({ web: { webPageDetails: { name } } });
const carries = (e) => e.includes('"webInteraction":{"name":"Go"');

async function start(clickCollection = GROUP, hookRet) {
  const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "ORG@AdobeOrg", consentHold: false, clickCollection, onDiagnostic: (d) => diags.push(d) });
  const w = RecordingWorker.instances.filter((x) => x.url.includes("alloy-chamber.worker.js")).pop();
  w.emit({ type: "phase", name: "configured" });
  const alloy = hookedBridge(handle, { onDiagnostic: (d) => diags.push(d) });
  let verdict = hookRet;
  const hook = vi.fn(() => { if (verdict === "throw") throw new Error("hook failed"); return verdict; });
  await alloy("configure", { onBeforeEventSend: hook });
  const events = () => w.messages.filter((m) => m.type === "event").map((m) => JSON.stringify(m));
  const click = (e = el()) => listeners[listeners.length - 1]({ target: e });
  // Sends a call that the hook lets through and answers it, so the event reaches the worker.
  const passThrough = async (xdm) => {
    verdict = undefined;
    const p = alloy("sendEvent", { xdm });
    await tick(30);
    w.emit({ type: "result", summary: { dropped: [], validationRejected: false }, ready: [] });
    await p.catch(() => {});
    await tick(10);
  };
  return { handle, w, alloy, hook, events, click, passThrough, setVerdict: (v) => { verdict = v; } };
}
const call = (s, options) => s.alloy("sendEvent", options).then(() => "resolved", () => "rejected");


const NON_OBJECTS = [["abc", "abc"], ["5", 5], ["true", true], ["[1]", [1]], ['""', ""], ["0", 0], ["false", false]];

describe("R51/AC1: a non-object edgeConfigOverrides rejects before the hook", () => {
  it.each(NON_OBJECTS)("R51-1: %s rejects with an Error, hook 0, no event, no diagnostic", async (_n, v) => {
    const s = await start(GROUP, undefined);
    let err;
    const p = s.alloy("sendEvent", { xdm: named("N1"), edgeConfigOverrides: v }).catch((e) => { err = e; });
    await tick(30);
    s.w.emit({ type: "result", summary: { dropped: [], validationRejected: false }, ready: [] });
    await p;
    expect(err).toBeInstanceOf(Error);
    expect(s.hook).toHaveBeenCalledTimes(0);
    await tick(30);
    expect(s.events()).toHaveLength(0);
    expect(diags.filter((d) => d.kind === "unsupported-option")).toHaveLength(0);
    s.handle.dispose();
  });

  it("R51-1b: a non-object override also keeps the saved click (rejected before any recall)", async () => {
    const s = await start(GROUP, false);
    s.click();
    expect(await call(s, { xdm: named("N1"), edgeConfigOverrides: "abc" })).toBe("rejected");
    expect(s.hook).toHaveBeenCalledTimes(0);
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(true);
    s.handle.dispose();
  });
});

describe("G51/AC2: nil and object overrides behave as before", () => {
  it.each([["null", null], ["undefined", undefined], ["{}", {}], ["{datastreamId}", { datastreamId: "x" }]])("G51-1: %s resolves, hook once, one event", async (_n, v) => {
    const s = await start(GROUP, undefined);
    const p = s.alloy("sendEvent", { xdm: named("N1"), edgeConfigOverrides: v });
    await tick(30);
    s.w.emit({ type: "result", summary: { dropped: [], validationRejected: false }, ready: [] });
    await p;
    expect(s.hook).toHaveBeenCalledTimes(1);
    expect(s.events()).toHaveLength(1);
    expect(diags.filter((d) => d.kind === "unsupported-option")).toHaveLength(v && Object.keys(v).length ? 1 : 0);
    expect(s.events()[0]).not.toContain("datastreamId\":\"x");
    s.handle.dispose();
  });
});

describe("AC3/AC4: advertising under a dropping hook", () => {
  it.each([
    ["auto", { handleAdvertisingData: "auto" }],
    ["wait", { handleAdvertisingData: "wait" }],
    ["disabled", { handleAdvertisingData: "disabled" }],
    ["{}", {}],
    ["extra key (stock resolves)", { handleAdvertisingData: "wait", y: 1 }],
    ["null handleAdvertisingData", { handleAdvertisingData: null }],
  ])("R51-8: valid advertising %s spends the click", async (_n, advertising) => {
    const s = await start(GROUP, false);
    s.click();
    expect(await call(s, { xdm: named("N1"), advertising })).toBe("resolved");
    expect(s.hook).toHaveBeenCalledTimes(1);
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(false);
    s.handle.dispose();
  });

  it.each([
    ["bogus", { handleAdvertisingData: "bogus" }],
    ["a string", "x"],
    ["an array", ["auto"]],
    ["a number handleAdvertisingData", { handleAdvertisingData: 1 }],
  ])("G51-2: invalid advertising (%s) keeps the click", async (_n, advertising) => {
    const s = await start(GROUP, false);
    s.click();
    expect(await call(s, { xdm: named("N1"), advertising })).toBe("resolved");
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(true);
    s.handle.dispose();
  });

  it("G51-3: an unknown key (foo) keeps the click", async () => {
    const s = await start(GROUP, false);
    s.click();
    await call(s, { xdm: named("N1"), foo: 1 });
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(true);
    s.handle.dispose();
  });
});
