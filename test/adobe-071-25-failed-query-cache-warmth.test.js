import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

// Slice 071-25 (SR-41.7, residual R-C of 071-24): a first personalization query that FAILS still initializes stock's view cache
// (`createViewCacheManager.js:50-52` sets the flag before the request; cancel keeps it, :58-63, :80-82, :92-94), so a plain event called
// after it, with an apply issued after that plain call, sends no default `__view__` query. The host mirror counts only fetched
// responses, so it marks that plain event `viewCacheCold`, and the connector then forces `defaultPersonalizationEnabled:true`
// (`connectors/alloy/connector.js:451`). The observable that crosses the airlock is the `event` message posted to the worker.
// Same harness pattern as test/adobe-apply-response-queue.test.js (fake Worker, public host handle). SYNTHETIC: no capture, no
// real-SDK run, no acceptance credit. Each R25 test is a RED at 9005e8aa; each guard is green both ways. A call counts as starting the cache when stock would fetch (createComponent.js:81-85).
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const DS = "12345678-1234-1234-1234-123456789012";
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", onDecisions: () => {}, ...extra });
const GRANTED = { analytics_storage: "granted", personalization: "granted" };

class Worker {
  constructor() { this.handlers = []; this.messages = []; this.queue = []; this.n = 0; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  fire(body) {
    this.n += 1;
    this.emit({ type: "intercepted-fetch", id: `f${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body });
  }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") {
      this.consented = m.consent && m.consent.personalization === "granted";
      setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    } else if (m.type === "event") {
      const body = Worker.body(m.event);
      if (body === null) setTimeout(() => this.emit({ type: "result", summary: { booted: true }, ready: [] }), 0);
      else setTimeout(() => this.fire(body), 0);
    } else if (m.type === "intercepted-fetch-response") {
      setTimeout(() => this.emit({ type: "result", summary: { booted: true }, ready: [] }), 0);
    }
  }
}
// What the chamber's real Alloy would send: a call with array decisionScopes or without `defaultPersonalizationEnabled:false` fetches personalization
// (stock createPersonalizationDetails.js:120-135, a cold cache queries by default); a string decisionScopes is rejected by validation before any request.
// Authoring mode (stock createComponent.js:58-64) still sends `query.personalization:{enabled:false}` but never starts the cache.
let authoringNames = new Set();
let customBodies = new Map();
Worker.body = (event) => {
  const p = event.params || {};
  if (customBodies.has(p.xdm.web.webPageDetails.name)) return customBodies.get(p.xdm.web.webPageDetails.name);
  if (authoringNames.has(p.xdm.web.webPageDetails.name)) return JSON.stringify({ events: [{ query: { personalization: { enabled: false } } }] });
  if (p.decisionScopes !== undefined && !Array.isArray(p.decisionScopes)) return null;
  const fetches = Array.isArray(p.decisionScopes) || !(p.personalization && p.personalization.defaultPersonalizationEnabled === false);
  return fetches ? JSON.stringify({ events: [{ query: { personalization: { decisionScopes: p.decisionScopes || ["__view__"] } } }] }) : "{}";
};

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const page = (name, extra = {}) => ({ event: "page_view", page_location: "https://site/p", xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name, viewName: name } } }, ...extra });
const query = (name) => page(name, { decisionScopes: ["s1"] });
const sentEvents = (worker) => worker.messages.filter((m) => m.type === "event").map((m) => m.event);
const byName = (worker) => Object.fromEntries(sentEvents(worker).map((e) => [e.params.xdm.web.webPageDetails.name, e.params]));
let fetchFails;
let failStatus;
const NOFETCH = { personalization: { defaultPersonalizationEnabled: false } };

beforeEach(() => {
  fetchFails = false;
  failStatus = null;
  authoringNames = new Set();
  customBodies = new Map();
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", { location: { replace() {} } });
  vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }) });
  vi.stubGlobal("fetch", vi.fn(() => (failStatus
    ? Promise.resolve({ ok: false, status: failStatus, statusText: "ERR", headers: { get: () => "text/html" }, text: async () => "<html>" })
    : fetchFails
    ? Promise.reject(new TypeError("network down"))
    : Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => JSON.stringify({ handle: [] }) }))));
});
afterEach(() => vi.unstubAllGlobals());

const boot = async (extra = {}) => {
  const handle = await bootAlloy(entry(extra));
  return { handle, worker: Worker.last };
};
const applyAfter = async (handle, worker) => {
  const applied = handle.command("applyResponse", { responseBody: { handle: [] }, renderDecisions: false });
  await tick(20);
  const cmd = worker.messages.find((m) => m.type === "command");
  worker.emit({ type: "command-result", id: cmd.id, result: { propositions: [] } });
  await applied;
};

describe("071-25 a failed first query still initializes the cache (hermetic)", () => {
  it("R25-1: a plain event called after a failed first query is not marked cold by an apply issued after it", async () => {
    fetchFails = true;
    const { handle, worker } = await boot();
    handle.push(query("q1"));
    handle.push(page("p2"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    const sent = byName(worker);
    expect(sent.q1.decisionScopes).toEqual(["s1"]);
    expect(sent.p2).toBeDefined();
    expect(sent.p2.viewCacheCold).not.toBe(true);
    // Suppress cold only: the host cache holds nothing from the failed query, so it must not claim warm.
    expect(sent.p2.viewCacheWarm).not.toBe(true);
  });

  it("R25-2: every plain event called between the failed query and the apply stays not cold", async () => {
    fetchFails = true;
    const { handle, worker } = await boot();
    handle.push(query("q1"));
    handle.push(page("p2"));
    handle.push(page("p3"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    const sent = byName(worker);
    expect([sent.p2, sent.p3].map((p) => p && p.viewCacheCold === true)).toEqual([false, false]);
    expect([sent.p2, sent.p3].map((p) => p && p.viewCacheWarm === true)).toEqual([false, false]);
  });

  it("R25-3: a plain first event (stock's implicit default query) whose request fails also starts the cache for the plain event after it", async () => {
    fetchFails = true;
    const { handle, worker } = await boot();
    handle.push(page("p0"));
    handle.push(page("p1"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    const sent = byName(worker);
    expect(sent.p1).toBeDefined();
    expect(sent.p1.viewCacheCold).not.toBe(true);
    expect(sent.p1.viewCacheWarm).not.toBe(true);
  });

  it("R25-4: an HTTP error on the first query counts the same as a network failure", async () => {
    failStatus = 500;
    const { handle, worker } = await boot();
    handle.push(query("q1"));
    handle.push(page("p2"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    expect(byName(worker).p2.viewCacheCold).not.toBe(true);
    expect(byName(worker).p2.viewCacheWarm).not.toBe(true);
  });

  it("G25-a (064-32 kept): with no earlier query, an apply issued after a plain call still makes that call cold", async () => {
    const { handle, worker } = await boot();
    handle.push(page("p0", NOFETCH));
    handle.push(page("p1"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    expect(byName(worker).p1.viewCacheCold).toBe(true);
  });

  it("G25-b: with no earlier query, an apply that is issued but never answered still makes the earlier call cold", async () => {
    const { handle, worker } = await boot();
    handle.push(page("p0", NOFETCH));
    handle.push(page("p1"));
    await tick(20);
    handle.command("applyResponse", { responseBody: { handle: [] }, renderDecisions: false }).catch(() => {});
    await tick(20);
    handle.setConsent(GRANTED);
    await tick(300);
    expect(byName(worker).p1.viewCacheCold).toBe(true);
  });

  it("G25-d: a query called after the plain event does not count for it (call order)", async () => {
    fetchFails = true;
    const { handle, worker } = await boot();
    handle.push(page("p0", NOFETCH));
    handle.push(page("p1"));
    handle.push(query("q2"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    expect(byName(worker).q2).toBeDefined();
    expect(byName(worker).p1.viewCacheCold).toBe(true);
  });

  it("G25-e: a call stock rejects in validation (string decisionScopes) sends no request and does not start the cache", async () => {
    const { handle, worker } = await boot();
    handle.push(page("p0", NOFETCH));
    handle.push(page("q1", { decisionScopes: "s1" }));
    handle.push(page("p2"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    expect(byName(worker).q1).toBeDefined();
    expect(byName(worker).p2.viewCacheCold).toBe(true);
  });

  it("G25-f: authoring mode sends query.personalization {enabled:false} but never starts the cache, so it does not count", async () => {
    // The request fails, so nothing is stored: only the failed-request observation could (wrongly) warm p1.
    fetchFails = true;
    authoringNames = new Set(["p0"]);
    const { handle, worker } = await boot();
    handle.push(page("p0"));
    handle.push(page("p1"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    const sent = byName(worker);
    expect(sent.p0).toBeDefined();
    expect(sent.p1.viewCacheCold).toBe(true);
  });

  it("G25-c: after a successful first query a plain event is warm and not cold, apply after or not", async () => {
    const { handle, worker } = await boot();
    handle.push(query("q1"));
    handle.push(page("p2"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    const sent = byName(worker);
    expect(sent.q1.decisionScopes).toEqual(["s1"]);
    expect(sent.p2.viewCacheCold).not.toBe(true);
    expect(sent.p2.viewCacheWarm).toBe(true);
  });

  const coldAfter = async (setup, { first = NOFETCH } = {}) => {
    fetchFails = true;
    const { handle, worker } = await boot();
    if (setup) await setup(worker);
    handle.push(page("p0", first));
    handle.push(page("p1"));
    await tick(20);
    await applyAfter(handle, worker);
    handle.setConsent(GRANTED);
    await tick(300);
    return byName(worker);
  };

  it("G25-g: a malformed request body (not JSON) does not start the cache, so the later call stays cold", async () => {
    customBodies.set("p0", "{");
    const sent = await coldAfter();
    expect(sent.p0).toBeDefined();
    expect(sent.p1.viewCacheCold).toBe(true);
  });

  it("G25-h: a body without an events array does not start the cache", async () => {
    customBodies.set("p0", JSON.stringify({ query: { personalization: { decisionScopes: ["s1"] } } }));
    const sent = await coldAfter();
    expect(sent.p0).toBeDefined();
    expect(sent.p1.viewCacheCold).toBe(true);
  });

  it("G25-i: a personalization request seen while no page event is running is ignored", async () => {
    const sent = await coldAfter((worker) => worker.fire(JSON.stringify({ events: [{ query: { personalization: { decisionScopes: ["s1"] } } }] })));
    expect(sent.p0).toBeDefined();
    expect(sent.p1.viewCacheCold).toBe(true);
  });

  it("G25-j: a personalization query in the second event of the request counts", async () => {
    customBodies.set("p0", JSON.stringify({ events: [{ xdm: {} }, { query: { personalization: { decisionScopes: ["s1"] } } }] }));
    const sent = await coldAfter();
    expect(sent.p0).toBeDefined();
    expect(sent.p1.viewCacheCold).not.toBe(true);
    expect(sent.p1.viewCacheWarm).not.toBe(true);
  });
});
