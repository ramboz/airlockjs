import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { bootAlloy, createAlloyCommandBridge } from "../adapters/eds/index.js";
import { createAlloyConnector, ALLOY_CONSENT_OPT_OUT, ALLOY_CONSENT_EDGE } from "../connectors/alloy/connector.js";
import { createWrappedSdkHost } from "../core/wrapped-sdk-host.js";

// Slice 071-53 (cross-slice review 071-36..52, findings 1, 2, 3, 5): a page-side refusal outranks a late TCF `in`;
// the exempt request is rebuilt from an allowlist; the opt-out forward filters stored entries.
// SYNTHETIC: hermetic fake worker, fake stock setConsent, hand-built bodies. R53-* are RED at the slice base f042a07d by assertion; G53-* are green before and after.
const FX = JSON.parse(readFileSync(new URL("./fixtures/synthetic/tcf-set-consent.json", import.meta.url), "utf8"));
const DS = "12345678-1234-1234-1234-123456789012";
const SETC = `https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=${DS}`;
const INTERACT = `https://adobedc.demdex.net/ee/v1/interact?configId=${DS}`;
const PENDING = { analytics_storage: "pending", personalization: "pending" };
const DENIED = { analytics_storage: "denied", personalization: "denied" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: PENDING, onDecisions: () => {}, ...extra });
const cookieEntries = () => [{ key: "kndctr_ORG_AdobeOrg_identity", value: "ORIGINAL" }, { key: "kndctr_ORG_AdobeOrg_consent", value: "general=in" }];
const setConsentBody = (consent) => JSON.stringify({ consent, query: { identity: { fetch: ["ECID"] } }, meta: { state: { domain: "x", cookiesEnabled: true, entries: cookieEntries() } } });
const isSC = (u) => String(u).includes("set-consent");

let diags;
let fetchLog;
let respond;
let pendingSC;

class Worker {
  constructor() {
    this.handlers = []; this.messages = []; this.stockCalls = []; this.array = null; Worker.last = this;
    this.connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy: () => Promise.resolve({}) });
    this.ready = this.connector.init({ decisions: { deliver: () => {} } });
  }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  fetch(url, body, id, extra = {}, headers = {}) { this.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: { "content-type": "application/json", ...headers }, body, ...extra }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "adobeConsent") { this.array = m.consent; this.outId = m.id; }
    if (m.type === "setConsent" && this.array) {
      const arr = this.array; this.array = null;
      this.stockCalls.push(arr);
      const id = `sc${this.stockCalls.length}`;
      this.waiting = this.waiting || {};
      this.waiting[id] = this.outId;
      this.fetch(SETC, setConsentBody(arr), id, {}, { cookie: "kndctr_ORG_AdobeOrg_identity=ORIGINAL" });
    }
    if (m.type === "intercepted-fetch-response" && this.waiting && this.waiting[m.id] !== undefined) {
      this.emit({ type: "consent-outcome", id: this.waiting[m.id], ok: m.status >= 200 && m.status < 300, message: "status " + m.status });
    }
  }
}
Worker.last = null;

const toRes = (r) => ({ ok: true, status: 200, statusText: "S", headers: { get: () => "application/json" }, text: async () => JSON.stringify(r) });
// Every set-consent answer is held until the test releases it; other requests answer {}.
const deferSC = () => {
  respond = (url) => {
    if (!isSC(url)) return {};
    let res;
    const p = new Promise((r) => { res = r; });
    pendingSC.push({ res });
    return p;
  };
};

beforeEach(() => {
  pendingSC = []; fetchLog = []; diags = [];
  respond = () => FX.responseIn;
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn((url, init) => {
    fetchLog.push({ url, init });
    const r = respond(url, init);
    return r && typeof r.then === "function" ? r.then(toRes) : Promise.resolve(toRes(r));
  }));
});
afterEach(() => vi.unstubAllGlobals());

const boot = async (extra) => { const handle = await bootAlloy(entry({ onDiagnostic: (d) => diags.push(d), ...extra })); return { handle, worker: Worker.last }; };
const consentFetches = () => fetchLog.filter((f) => isSC(f.url));
const interactForwarded = () => fetchLog.some((f) => String(f.url).includes("/interact"));
const fireInteract = async (worker, id = "ix") => { worker.fetch(INTERACT, JSON.stringify({ events: [] }), id); await tick(50); };
const bridges = new WeakMap();
const setC = (handle, consent) => {
  if (!bridges.has(handle)) bridges.set(handle, createAlloyCommandBridge(handle, { onDiagnostic: (d) => diags.push(d) }));
  return Promise.resolve(bridges.get(handle)("setConsent", { consent }));
};
const quiet = (p) => { Promise.resolve(p).catch(() => {}); };

describe("071-53 finding 1: a late Edge `in` cannot re-grant after a later page refusal", () => {
  it("R53-1 (AC1): [TCF A] in flight, then an Adobe-only n, then the TCF `in` arrives: analytics stays denied and the seal holds", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    quiet(setC(handle, [FX.adobeN]));
    await tick(50);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    expect(diags.some((d) => d.disposition === "consent-verdict-ignored")).toBe(true);
    handle.dispose();
  });

  it("R53-2 (AC2): [TCF A] in flight, then handle.setConsent denied, then the TCF `in` arrives: still denied", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    handle.setConsent(DENIED);
    await tick(50);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("R53-11 (AC11): the page repeats [TCF A] after the n: nothing more is posted and analytics stays denied", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    quiet(setC(handle, [FX.adobeN]));
    await tick(50);
    const before = worker.stockCalls.length;
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    expect(worker.stockCalls.length).toBe(before);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G53-3 (AC3): a personalization-only update during the flight leaves the TCF verdict in force", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    handle.setConsent({ personalization: "denied" });
    await tick(50);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("G53-3b (AC3): an explicit pending update during the flight leaves the TCF verdict in force", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    handle.setConsent(PENDING);
    await tick(50);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("G53-d (AC4): a later TCF call after the refusal is a new registration whose own `in` grants", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    handle.setConsent(DENIED);
    await tick(50);
    quiet(setC(handle, FX.tcfB));
    await tick(50);
    const b = pendingSC[pendingSC.length - 1];
    b.res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("G53-e (AC4): a late Edge `out` after the refusal still denies", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    handle.setConsent(DENIED);
    await tick(50);
    pendingSC[0].res(FX.responseOut);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G53-e2 (AC4, Residual 4): a stale Edge `out` after a later explicit page grant still denies (fail-safe, as at base)", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    handle.setConsent(DENIED);
    await tick(50);
    handle.setConsent({ analytics_storage: "granted", personalization: "granted" });
    await tick(50);
    pendingSC[0].res(FX.responseOut);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G53-5 (AC5): the deny-early path still drops the earlier registration", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    quiet(setC(handle, [...FX.tcfA, FX.adobeN]));
    await tick(50);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G53-12 (AC12): after the refusal a retry of the in-flight set-consent is rejected with status 0 and nothing is sent", async () => {
    deferSC();
    const { handle, worker } = await boot();
    quiet(setC(handle, FX.tcfA));
    await tick(50);
    handle.setConsent(DENIED);
    await tick(50);
    const sent = consentFetches().length;
    worker.fetch(SETC, setConsentBody(FX.tcfA), "retry");
    await tick(50);
    expect(consentFetches().length).toBe(sent);
    const rej = worker.messages.filter((m) => m.type === "intercepted-fetch-response" && m.id === "retry");
    expect(rej.length).toBe(1);
    expect(rej[0].status).toBe(0);
    handle.dispose();
  });
});

// ---- host level: the exempt body allowlist (finding 2) and the opt-out entries filter (finding 5) ----
const HSC = "https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=x&requestId=y";
const CONSENT_N = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
const wait = () => new Promise((r) => setTimeout(r, 20));
function make({ pending = true } = {}) {
  const dispatched = [];
  const caps = { egress: { dispatch: async (req) => { dispatched.push(req); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
  const listeners = [];
  const chamber = { postMessage() {}, onMessage: (fn) => listeners.push(fn), emit: (m) => listeners.forEach((l) => l(m)) };
  const state = pending ? { analytics_storage: "pending", personalization: "pending" } : { analytics_storage: "denied", personalization: "denied" };
  const host = createWrappedSdkHost({
    chamber, caps, consent: state, egressPurposes: ["analytics_storage", "personalization"], flushOnGrant: true,
    consentEdge: ALLOY_CONSENT_EDGE, consentOptOut: ALLOY_CONSENT_OPT_OUT,
    endpointCeiling: ["https://adobedc.demdex.net/ee/v1/interact", "https://adobedc.demdex.net/ee/v1/privacy/set-consent"], onDiagnostic: () => {},
  });
  host.expectEdgeConsent([FX.tcfA]);
  host.expectOptOutConsent([CONSENT_N]);
  const fire = (id, body) => chamber.emit({ type: "intercepted-fetch", id, url: HSC, method: "POST", headers: {}, body: JSON.stringify(body) });
  return { dispatched, fire };
}
const sentBody = (d) => JSON.parse(d[0].body);
const stock = (over = {}) => ({
  consent: FX.tcfA,
  query: { identity: { fetch: ["ECID"] } },
  meta: {
    state: { domain: "x", cookiesEnabled: true, entries: [{ key: "kndctr_ORG_AdobeOrg_identity", value: "I" }, { key: "kndctr_ORG_AdobeOrg_consent", value: "general=in" }] },
    configOverrides: { com_adobe_analytics: { reportSuites: ["rs1"] } },
    sdkConfig: { datastream: { original: "ds-1" } },
    queueTimeMillis: 12,
  },
  ...over,
});

describe("071-53 finding 2: the exempt body is rebuilt from an allowlist", () => {
  it("R53-6 (AC6): top-level events with an identityMap, and an unknown top-level key, are dropped", async () => {
    const { dispatched, fire } = make();
    fire(1, stock({ events: [{ xdm: { identityMap: { CRM: [{ id: "u" }] } } }], exfil: "secret" }));
    await wait();
    expect(dispatched).toHaveLength(1);
    const b = sentBody(dispatched);
    expect(Object.keys(b).sort()).toEqual(["consent", "meta", "query"]);
    expect(b.query).toEqual({});
    expect(JSON.stringify(b)).not.toContain("secret");
  });

  it("G53-7 (AC7): the stock consent-call fields are kept; identity entries are filtered", async () => {
    const { dispatched, fire } = make();
    fire(1, stock());
    await wait();
    const b = sentBody(dispatched);
    expect(b.meta.configOverrides).toEqual({ com_adobe_analytics: { reportSuites: ["rs1"] } });
    expect(b.meta.sdkConfig).toEqual({ datastream: { original: "ds-1" } });
    expect(b.meta.queueTimeMillis).toBe(12);
    expect(b.meta.state.domain).toBe("x");
    expect(b.meta.state.cookiesEnabled).toBe(true);
    expect(b.meta.state.entries.map((e) => e.key)).toEqual(["kndctr_ORG_AdobeOrg_consent"]);
    expect(dispatched[0].init.credentials).toBe("omit");
  });

  it("R53-7 (AC7): unrecognised meta keys and the unsafe shape of a kept key are dropped; absent entries stay absent", async () => {
    const { dispatched, fire } = make();
    fire(1, stock({ meta: { state: { domain: "x", cookiesEnabled: true }, other: 1, configOverrides: { a: { b: { c: { d: { e: 1 } } } } }, sdkConfig: { datastream: { original: "d" }, extra: 1 }, queueTimeMillis: "soon" } }));
    await wait();
    const b = sentBody(dispatched);
    expect(Object.keys(b.meta).sort()).toEqual(["sdkConfig", "state"]);
    expect(b.meta.sdkConfig).toEqual({ datastream: { original: "d" } });
    expect(Object.hasOwn(b.meta.state, "entries")).toBe(false);
  });
});

describe("071-53 finding 5: the opt-out forward filters stored entries", () => {
  it("R53-8 (AC8): meta.state.entries keeps only the consent entry; credentials and the rest of meta are kept", async () => {
    const { dispatched, fire } = make({ pending: false });
    fire(1, { consent: CONSENT_N, query: { identity: { fetch: ["ECID"] } }, meta: stock().meta });
    await wait();
    expect(dispatched).toHaveLength(1);
    const b = sentBody(dispatched);
    expect(Object.keys(b).sort()).toEqual(["consent", "meta"]);
    expect(b.meta.state.entries.map((e) => e.key)).toEqual(["kndctr_ORG_AdobeOrg_consent"]);
    expect(b.meta.state.domain).toBe("x");
    expect(b.meta.queueTimeMillis).toBe(12);
    expect(dispatched[0].init?.credentials).not.toBe("omit");
  });
});
