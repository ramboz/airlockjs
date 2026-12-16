// 071-48 (H5): a named `sendEvent` call dropped by the page's `onBeforeEventSend` (false, or a throw) still spends the saved grouped click, as in stock
// (ActivityCollector.onBeforeEvent recalls the click before EventManager runs finalize and the hook). Claim boundary: what the bridge and the
// bootAlloy handle do with the saved click and what reaches the chamber worker; no real SDK, no stock message text.
// R48-* are RED at base f50a9a68 by assertion; G48-* are green before and after.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { hookedBridge } from "./helpers/hooked-bridge.js";

const tick = (n = 20) => new Promise((r) => setTimeout(r, n));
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
const named = (name) => ({ web: { webPageDetails: { name } } });
const carries = (e) => e.includes('"webInteraction":{"name":"Go"');

async function start(clickCollection = GROUP, hookRet) {
  const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "ORG@AdobeOrg", consentHold: false, clickCollection });
  const w = RecordingWorker.instances.filter((x) => x.url.includes("alloy-chamber.worker.js")).pop();
  w.emit({ type: "phase", name: "configured" });
  const alloy = hookedBridge(handle, { onDiagnostic: () => {} });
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

describe("R48: a hook-dropped named call spends the saved click", () => {
  it.each([
    ["no type", { xdm: named("N1") }],
    ["type set", { xdm: named("N1"), type: "t" }],
    ["own xdm.eventType", { xdm: { ...named("N1"), eventType: "web.webpagedetails.pageViews" } }],
    ["with data", { xdm: named("N1"), data: { a: 1 } }],
  ])("R48-1: hook false (%s): the next named call does not carry the click", async (_n, options) => {
    const s = await start(GROUP, false);
    s.click();
    expect(await call(s, options)).toBe("resolved");
    expect(s.hook).toHaveBeenCalledTimes(1);
    expect(s.events()).toHaveLength(0);
    await s.passThrough(named("N2"));
    expect(s.events()).toHaveLength(1);
    expect(carries(s.events()[0])).toBe(false);
    s.handle.dispose();
  });

  it("R48-2: a throwing hook spends the click too, and the call still rejects", async () => {
    const s = await start(GROUP, "throw");
    s.click();
    expect(await call(s, { xdm: named("N1") })).toBe("rejected");
    expect(s.events()).toHaveLength(0);
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(false);
    s.handle.dispose();
  });

  it("R48-3: with sessionStorage the saved click is replaced by the page record", async () => {
    const s = await start({ ...GROUP, sessionStorageEnabled: true }, false);
    s.click();
    expect(JSON.parse(store.m.get(KEY)).linkUrl).toBe("https://site.example/next");
    await call(s, { xdm: named("N1") });
    expect(JSON.parse(store.m.get(KEY))).toEqual({ pageName: "https://site.example/p", pageIDType: 0 });
    s.handle.dispose();
  });

  it.each([
    ["mergeId", { mergeId: "m" }],
    ["initializePersonalization", { initializePersonalization: true }],
    ["datasetId", { datasetId: "d" }],
    ["decisionScopes", { decisionScopes: ["a", "b"] }],
    ["renderDecisions", { renderDecisions: true }],
    ["documentUnloading", { documentUnloading: true }],
  ])("R48-5: a valid co-present %s still lets the drop spend the click", async (_n, extra) => {
    const s = await start(GROUP, false);
    s.click();
    expect(await call(s, { xdm: named("N1"), ...extra })).toBe("resolved");
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(false);
    s.handle.dispose();
  });

  it.each([
    ["null datasetId", { datasetId: null }],
    ["a null identityMap entry", { xdm: { ...named("N1"), identityMap: { ECID: [null] } } }],
    ["decisionScopes with a null entry", { decisionScopes: [null] }],
    ["personalization.decisionScopes with a null entry", { personalization: { decisionScopes: [null] } }],
    ["mergeId undefined", { mergeId: undefined }],
    ["null mergeId", { mergeId: null }],
    ["null initializePersonalization", { initializePersonalization: null }],
    ["null xdm.eventType", { xdm: { ...named("N1"), eventType: null } }],
    ["null personalization", { personalization: null }],
    ["a valid personalization", { personalization: { sendDisplayEvent: false, decisionScopes: ["a"], surfaces: ["s"], decisionContext: { k: 1 } } }],
    ["a valid identityMap", { xdm: { ...named("N1"), identityMap: { ECID: [{ id: "1", authenticatedState: "ambiguous", primary: true, namespace: { code: "c" } }] } } }],
    ["an object edgeConfigOverrides", { edgeConfigOverrides: { a: 1 } }],
  ])("R48-7: %s (stock accepts) still lets the drop spend the click", async (_n, extra) => {
    const s = await start(GROUP, false);
    s.click();
    expect(await call(s, { xdm: named("N1"), ...extra })).toBe("resolved");
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(false);
    s.handle.dispose();
  });

  it("R48-6: a hook-dropped call after N1 took the click makes N1's validation-verdict restore refuse", async () => {
    const s = await start(GROUP, undefined);
    s.click();
    const n1 = s.alloy("sendEvent", { xdm: named("N1") }).catch(() => {});
    await tick(30);
    expect(carries(s.events()[0])).toBe(true);
    s.setVerdict(false);
    await call(s, { xdm: named("N2") });
    s.w.emit({ type: "result", summary: { dropped: [{ index: 0, type: "page_view", reason: "rejected" }], validationRejected: true }, ready: [] });
    await n1;
    await tick(10);
    await s.passThrough(named("N3"));
    expect(carries(s.events()[1])).toBe(false);
    s.handle.dispose();
  });
});

describe("G48: guards (green before and after)", () => {
  it("G48-1: a hook-dropped call with no page name leaves the click for the next named call", async () => {
    const s = await start(GROUP, false);
    s.click();
    await call(s, { xdm: { eventType: "x" } });
    await call(s, {});
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(true);
    s.handle.dispose();
  });

  it("G48-2: a dropped link-click-typed named call leaves the click, as an enqueued one does", async () => {
    const s = await start(GROUP, false);
    s.click();
    await call(s, { xdm: { ...named("N1"), eventType: "web.webinteraction.linkClicks" } });
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(true);
    s.handle.dispose();
  });

  it("G48-3: a call the hook lets through still carries the click once", async () => {
    const s = await start(GROUP, undefined);
    s.click();
    await s.passThrough(named("N1"));
    expect(carries(s.events()[0])).toBe(true);
    await s.passThrough(named("N2"));
    expect(carries(s.events()[1])).toBe(false);
    s.handle.dispose();
  });

  it("G48-4: a call rejected before the hook (non-object xdm) leaves the click", async () => {
    const s = await start(GROUP, false);
    s.click();
    expect(await call(s, { xdm: "abc" })).toBe("rejected");
    expect(s.hook).not.toHaveBeenCalled();
    await s.passThrough(named("N2"));
    expect(carries(s.events()[0])).toBe(true);
    s.handle.dispose();
  });

  it("G48-5: a hook-dropped named call without a saved click, and with grouping off, resolves empty", async () => {
    for (const cc of [GROUP, {}]) {
      const s = await start(cc, false);
      expect(await s.alloy("sendEvent", { xdm: named("N1") })).toEqual({});
      s.click();
      expect(await s.alloy("sendEvent", { xdm: named("N1") })).toEqual({});
      s.handle.dispose();
    }
  });

  it.each([
    ["an unknown option", { x: 1 }],
    ["a mistyped renderDecisions", { renderDecisions: "yes" }],
    ["a mistyped type", { type: 5 }],
    ["a mistyped documentUnloading", { documentUnloading: "y" }],
    ["a string decisionScopes", { decisionScopes: "s" }],
    ["duplicate decisionScopes", { decisionScopes: ["a", "a"] }],
    ["a non-string scope", { decisionScopes: [1] }],
    ["a numeric datasetId", { datasetId: 5 }],
    ["a numeric mergeId", { mergeId: 5 }],
    ["a mistyped initializePersonalization", { initializePersonalization: "y" }],
    ["a numeric xdm.eventType", { xdm: { ...named("N1"), eventType: 5 } }],
    ["a string personalization", { personalization: "x" }],
    ["a non-boolean personalization.sendDisplayEvent", { personalization: { sendDisplayEvent: "y" } }],
    ["a non-boolean personalization.includeRenderedPropositions", { personalization: { includeRenderedPropositions: 1 } }],
    ["duplicate personalization.decisionScopes", { personalization: { decisionScopes: ["a", "a"] } }],
    ["a non-string personalization.surfaces entry", { personalization: { surfaces: [1] } }],
    ["a non-object personalization.decisionContext", { personalization: { decisionContext: "x" } }],
    ["a string edgeConfigOverrides", { edgeConfigOverrides: "x" }],
    ["a string xdm.identityMap", { xdm: { ...named("N1"), identityMap: "x" } }],
    ["an array xdm.identityMap", { xdm: { ...named("N1"), identityMap: [] } }],
    ["an identityMap entry with a numeric id", { xdm: { ...named("N1"), identityMap: { ECID: [{ id: 1 }] } } }],
    ["an identityMap entry with a string namespace", { xdm: { ...named("N1"), identityMap: { ECID: [{ namespace: "x" }] } } }],
    ["an identityMap entry with a numeric namespace.code", { xdm: { ...named("N1"), identityMap: { ECID: [{ namespace: { code: 5 } }] } } }],
    ["an identityMap entry with an unknown namespace key", { xdm: { ...named("N1"), identityMap: { ECID: [{ namespace: { code: "x", y: 1 } }] } } }],
    ["an identityMap entry with a string primary", { xdm: { ...named("N1"), identityMap: { ECID: [{ primary: "true" }] } } }],
    ["an identityMap entry with a numeric xid", { xdm: { ...named("N1"), identityMap: { ECID: [{ xid: 5 }] } } }],
    ["a null identityMap namespace list (required)", { xdm: { ...named("N1"), identityMap: { ECID: null } } }],
    ["a numeric personalization.defaultPersonalizationEnabled", { personalization: { defaultPersonalizationEnabled: "y" } }],
    ["an array personalization", { personalization: [] }],
    ["an array personalization.decisionContext", { personalization: { decisionContext: [] } }],
    ["an array edgeConfigOverrides", { edgeConfigOverrides: [] }],
    ["a zero edgeConfigOverrides", { edgeConfigOverrides: 0 }],
    ["an empty-string edgeConfigOverrides", { edgeConfigOverrides: "" }],
    ["a false edgeConfigOverrides", { edgeConfigOverrides: false }],
    ["an unknown option set to undefined", { foo: undefined }],
    ["a NaN xdm.eventType", { xdm: { ...named("N1"), eventType: NaN } }],
    ["a string xdm.identityMap entry list", { xdm: { ...named("N1"), identityMap: { ECID: "x" } } }],
    ["an identityMap entry with an unknown key", { xdm: { ...named("N1"), identityMap: { ECID: [{ id: "1", z: 1 }] } } }],
    ["an identityMap entry with a bad authenticatedState", { xdm: { ...named("N1"), identityMap: { ECID: [{ id: "1", authenticatedState: "x" }] } } }],
  ])("G48-7: %s (stock rejects before the hook) leaves the click, hook false or throwing", async (_n, extra) => {
    for (const verdict of [false, "throw"]) {
      const s = await start(GROUP, verdict);
      s.click();
      await call(s, { xdm: named("N1"), ...extra });
      await s.passThrough(named("N2"));
      expect(carries(s.events()[0])).toBe(true);
      s.handle.dispose();
    }
  });

  it("G48-6: a handle without consumeClick still resolves empty on a drop", async () => {
    const handle = { sendEvent: vi.fn(), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
    const alloy = hookedBridge(handle, { onDiagnostic: () => {} });
    await alloy("configure", { onBeforeEventSend: () => false });
    expect(await alloy("sendEvent", { xdm: named("N1") })).toEqual({});
    expect(handle.sendEvent).not.toHaveBeenCalled();
  });
});
