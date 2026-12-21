// 072-08 S6f f-1: one set-consent. The hub loader sends the page's Adobe object (early id) right before its vector; core's matching
// setAdobeConsent claims that id and its (possibly buffered) outcome instead of posting a second set-consent.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startHubSession, consentVectorOf } from "../adapters/eds/hub-start.js";
import { buildConsentObject, EARLY_CONSENT_ID_BASE } from "../adapters/eds/consent-object.js";
import { classifyAdobeConsent } from "../adapters/eds/alloy-bridge.js";
import { createHubSession } from "../adapters/eds/hub-session.js";
import { bootAlloy } from "../adapters/eds/index.js";

const mkWorker = () => {
  const posts = [];
  const listeners = [];
  return { posts, listeners, postMessage: (m) => posts.push(m), addEventListener: (t, fn) => { if (t === "message") listeners.push(fn); }, terminate() {} };
};
const start = () => {
  const hub = mkWorker();
  const win = { __airlockPrestart: { claim: (u) => (u.endsWith("hub.worker.js") ? hub : mkWorker()) } };
  const s = startHubSession({ datastreamId: "d", orgId: "O@AdobeOrg" }, {}, { win, location: { href: "https://s.test/p" }, document: { cookie: "", referrer: "" } });
  return { s, hub, win };
};

describe("the loader's early consent", () => {
  it("posts the Adobe object with an early id, then the vector that pairs with it", () => {
    const { s, hub } = start();
    s.consent({ collect: true, personalize: true });
    const obj = hub.posts.find((m) => m.t === "adobe-consent");
    expect(obj.id).toBeGreaterThan(EARLY_CONSENT_ID_BASE);
    expect(obj.consent).toEqual(buildConsentObject({ collect: true, personalize: true }));
    const iObj = hub.posts.indexOf(obj);
    expect(hub.posts[iObj + 1]).toMatchObject({ t: "consent", vector: { analytics_storage: "granted", personalization: "granted" } });
  });

  it("each call gets its own id in call order", () => {
    const { s, hub } = start();
    s.consent({ collect: true });
    s.consent({ collect: false });
    const ids = hub.posts.filter((m) => m.t === "adobe-consent").map((m) => m.id);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0] + 1);
  });

  it("the loader's vector equals the vector core derives from the same object", () => {
    for (const c of [{}, { collect: true }, { collect: true, personalize: true }, { collect: false, personalize: true }]) {
      expect(consentVectorOf(c)).toEqual(classifyAdobeConsent(buildConsentObject(c)).vector);
    }
  });

  it("a malformed consent argument leaves only the vector (no object, no throw)", () => {
    const { s, hub } = start();
    expect(() => s.consent({ collect: true, marketing: null })).not.toThrow();
    expect(hub.posts.some((m) => m.t === "adobe-consent")).toBe(false);
    expect(hub.posts.some((m) => m.t === "consent")).toBe(true);
  });

  it("a vector-only call (made before init) registers no early entry", () => {
    const { s, hub, win } = start();
    s.consent({ collect: true }, { vectorOnly: true });
    expect(hub.posts.some((m) => m.t === "adobe-consent")).toBe(false);
    expect(win.__airlockHub.claimEarlyConsent(JSON.stringify(buildConsentObject({ collect: true })))).toBeNull();
  });

  it("dropEarlyConsent removes the first unclaimed match only", () => {
    const { s, win } = start();
    s.consent({ collect: true });
    s.consent({ collect: true });
    const key = JSON.stringify(buildConsentObject({ collect: true }));
    win.__airlockHub.dropEarlyConsent(key);
    expect(win.__airlockHub.claimEarlyConsent(key)).not.toBeNull();
    expect(win.__airlockHub.claimEarlyConsent(key)).toBeNull();
  });

  it("keeps at most 16 unclaimed early entries, dropping the oldest", () => {
    const { s, hub, win } = start();
    for (let i = 0; i < 17; i++) s.consent({ collect: true });
    const ids = hub.posts.filter((m) => m.t === "adobe-consent").map((m) => m.id);
    expect(ids).toHaveLength(17);
    expect(win.__airlockHub.claimEarlyConsent(JSON.stringify(buildConsentObject({ collect: true })))).toBe(ids[1]);
  });

  it("claimEarlyConsent hands out each matching id once, FIFO, and nothing for a different object", () => {
    const { s, win } = start();
    s.consent({ collect: true });
    s.consent({ collect: true });
    const key = JSON.stringify(buildConsentObject({ collect: true }));
    expect(win.__airlockHub.claimEarlyConsent(JSON.stringify(buildConsentObject({ collect: false })))).toBeNull();
    const a = win.__airlockHub.claimEarlyConsent(key);
    const b = win.__airlockHub.claimEarlyConsent(key);
    expect(b).toBe(a + 1);
    expect(win.__airlockHub.claimEarlyConsent(key)).toBeNull();
  });
});

describe("the session keeps an outcome that arrives before any sink", () => {
  it("replays it, in order, to the first sink", () => {
    const hubWorker = mkWorker();
    const session = createHubSession({
      hubWorker, chamberWorker: mkWorker(), page: { url: "https://s.test/", ref: "" }, config: { datastreamId: "d", orgId: "O@AdobeOrg" },
      cookieJar: "", cookieNames: [], storages: {}, storageStock: [], pumpOptions: { strict: true, ceiling: [], requiredPurposes: [] },
    });
    for (const l of hubWorker.listeners) { l({ data: { v: 1, t: "consent-outcome", id: EARLY_CONSENT_ID_BASE + 1, ok: true } }); l({ data: { v: 1, t: "consent-outcome", id: EARLY_CONSENT_ID_BASE + 2, ok: false, message: "x" } }); }
    const got = [];
    session.setConsentOutcomeSink((m) => got.push(m.id));
    expect(got).toEqual([EARLY_CONSENT_ID_BASE + 1, EARLY_CONSENT_ID_BASE + 2]);
    session.setConsentOutcomeSink((m) => got.push(m.id));
    expect(got).toHaveLength(2);
  });
});

describe("core's setAdobeConsent claims the early id", () => {
  class W { constructor() { this.messages = []; this.handlers = []; } addEventListener(t, f) { if (t === "message") this.handlers.push(f); } removeEventListener() {} terminate() {} postMessage(m) { this.messages.push(m); } }
  beforeEach(() => {
    vi.stubGlobal("Worker", W);
    vi.stubGlobal("fetch", vi.fn());
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const OBJ = buildConsentObject({ collect: true, personalize: true });
  const harness = (claim, drop = vi.fn()) => {
    const remote = { init: vi.fn(async () => {}), driveEvent: vi.fn(async () => undefined), reconsider: vi.fn(async () => {}), expectEdgeConsent: vi.fn(async () => {}), expectOptOutConsent: vi.fn(async () => {}), getState: vi.fn(async () => ({ phases: [], mainDispatch: { requests: [] } })), configSettled: vi.fn(async () => {}), dispose: vi.fn(async () => {}) };
    const sent = [];
    let sink = null;
    vi.stubGlobal("window", {
      location: { replace: vi.fn() }, __airlockHubSession: true,
      __airlockHub: { remote, chamber: new W(), adobeConsent: (m) => sent.push(m), onConsentOutcome: (fn) => { sink = fn; }, configureEdge: vi.fn(), expectEdge: vi.fn(), consent: () => {}, claimEarlyConsent: claim, dropEarlyConsent: drop },
    });
    return { sent, drop, outcome: (m) => sink(m) };
  };
  const boot = (opts) => bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: "12345678-1234-1234-1234-123456789012", orgId: "ORG@AdobeOrg", consent: { analytics_storage: "pending", personalization: "pending" }, renderDecisions: false, ...opts });

  it("posts nothing a second time and settles on the early id's outcome", async () => {
    const claim = vi.fn(() => EARLY_CONSENT_ID_BASE + 1);
    const { sent, outcome } = harness(claim);
    const handle = await boot();
    const p = handle.setAdobeConsent(OBJ);
    expect(claim).toHaveBeenCalledWith(JSON.stringify(OBJ));
    expect(sent).toHaveLength(0);
    let done = false; p.then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 5));
    expect(done).toBe(false);
    outcome({ id: EARLY_CONSENT_ID_BASE + 1, ok: true });
    await expect(p).resolves.toEqual({});
  });

  it("an outcome that landed before the call is taken at once", async () => {
    const { sent, outcome } = harness(() => EARLY_CONSENT_ID_BASE + 1);
    const handle = await boot();
    outcome({ id: EARLY_CONSENT_ID_BASE + 1, ok: false, message: "early no" });
    await expect(handle.setAdobeConsent(OBJ)).rejects.toThrow("early no");
    expect(sent).toHaveLength(0);
  });

  it("falls back to its own send when nothing matches, or when the call carries an identity map", async () => {
    const { sent, outcome } = harness(() => null);
    const handle = await boot();
    const p = handle.setAdobeConsent(OBJ);
    expect(sent).toHaveLength(1);
    expect(sent[0].id).toBeLessThan(EARLY_CONSENT_ID_BASE);
    outcome({ id: sent[0].id, ok: true });
    await p;

    const claim = vi.fn(() => EARLY_CONSENT_ID_BASE + 5);
    const h2 = harness(claim);
    const handle2 = await boot();
    const p2 = handle2.setAdobeConsent(OBJ, { identityMap: { ECID: [{ id: "1", authenticatedState: "ambiguous" }] } });
    expect(claim).not.toHaveBeenCalled();
    expect(h2.sent).toHaveLength(1);
    h2.outcome({ id: h2.sent[0].id, ok: true });
    await p2;
  });

  it("a call that carries an identity map drops its early entry and says so", async () => {
    const diags = [];
    const h = harness(() => null);
    const handle = await boot({ onDiagnostic: (d) => diags.push(d) });
    const p = handle.setAdobeConsent(OBJ, { identityMap: { ECID: [{ id: "1", authenticatedState: "ambiguous" }] } });
    expect(h.drop).toHaveBeenCalledWith(JSON.stringify(OBJ));
    expect(diags.some((d) => d.kind === "consent-early-unclaimed" && d.level === "warn")).toBe(true);
    h.outcome({ id: h.sent[0].id, ok: true });
    await p;
  });

  it("keeps at most 16 early outcomes that nobody has claimed yet", async () => {
    const h = harness((() => { let n = 0; return () => EARLY_CONSENT_ID_BASE + (n++ === 0 ? 17 : 1); })());
    const handle = await boot();
    for (let i = 1; i <= 17; i++) h.outcome({ id: EARLY_CONSENT_ID_BASE + i, ok: true });
    let late = false;
    handle.setAdobeConsent(OBJ).then(() => { late = true; }, () => { late = true; });
    await new Promise((r) => setTimeout(r, 5));
    expect(late).toBe(false); // the 17th outcome was not kept
    await expect(handle.setAdobeConsent(OBJ)).resolves.toEqual({}); // the 1st was
  });

  it("dispose forgets early outcomes that were never claimed", async () => {
    const h = harness(() => EARLY_CONSENT_ID_BASE + 1);
    const handle = await boot();
    h.outcome({ id: EARLY_CONSENT_ID_BASE + 1, ok: true });
    // a call after dispose refuses before it could claim, so the buffer is only observable at the clear
    const held = [];
    const orig = Map.prototype.clear;
    Map.prototype.clear = function () { held.push([...this.keys()]); return orig.call(this); };
    try { handle.dispose(); } finally { Map.prototype.clear = orig; }
    expect(held.some((keys) => keys.includes(EARLY_CONSENT_ID_BASE + 1))).toBe(true);
  });
});
