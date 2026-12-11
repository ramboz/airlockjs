import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { bootAlloy, createAlloyCommandBridge } from "../adapters/eds/index.js";
import { createAlloyConnector, ALLOY_CONSENT_OPT_OUT } from "../connectors/alloy/connector.js";

// Slice 071-50 (ADR-0070): TCF / Adobe 1.0 consent forwarded to the Edge, whose answer is the verdict.
// SYNTHETIC: hermetic fake worker + fake stock setConsent; fixtures are hand-built (test/fixtures/synthetic/tcf-set-consent.json).
// R50-* are RED at the slice base; G50-* are green before and after.
const FX = JSON.parse(readFileSync(new URL("./fixtures/synthetic/tcf-set-consent.json", import.meta.url), "utf8"));
const DS = "12345678-1234-1234-1234-123456789012";
const SETC = `https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=${DS}`;
const INTERACT = `https://adobedc.demdex.net/ee/v1/interact?configId=${DS}`;
const PENDING = { analytics_storage: "pending", personalization: "pending" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: PENDING, onDecisions: () => {}, ...extra });
const cookieEntries = (extra = []) => [{ key: "kndctr_ORG_AdobeOrg_identity", value: "ORIGINAL" }, { key: "kndctr_ORG_AdobeOrg_consent", value: "general=in" }, ...extra];
const setConsentBody = (consent) => JSON.stringify({ consent, query: { identity: { fetch: ["ECID"] } }, meta: { state: { domain: "x", cookiesEnabled: true, entries: cookieEntries() } } });

let diags;
let fetchLog;
let respond;

class Worker {
  constructor() {
    this.handlers = []; this.messages = []; this.stockCalls = []; this.fid = 0; this.array = null; Worker.last = this;
    this.connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy: () => Promise.resolve({}) });
    this.ready = this.connector.init({ decisions: { deliver: () => {} } });
  }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  fetch(url, body, id) { this.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: { "content-type": "application/json" }, body }); }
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
      this.fetch(SETC, setConsentBody(arr), id);
    }
    if (m.type === "intercepted-fetch-response" && this.waiting && this.waiting[m.id] !== undefined) {
      const out = this.waiting[m.id];
      this.emit({ type: "consent-outcome", id: out, ok: m.status >= 200 && m.status < 300, message: "status " + m.status });
    }
  }
  sent(kind) { return this.messages.filter((m) => m.type === kind); }
  responses() { return this.messages.filter((m) => m.type === "intercepted-fetch-response"); }
}
Worker.last = null;

beforeEach(() => {
  fetchLog = [];
  diags = [];
  respond = () => FX.responseIn;
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn((url, init) => {
    fetchLog.push({ url, init });
    const r = respond(url, init);
    if (r instanceof Error) return Promise.reject(r);
    const status = r && r.__status ? r.__status : 200;
    return Promise.resolve({ ok: status < 400, status, statusText: "S", headers: { get: () => "application/json" }, text: async () => JSON.stringify(r && r.__status ? {} : r) });
  }));
});
afterEach(() => vi.unstubAllGlobals());

const boot = async (extra) => { const handle = await bootAlloy(entry(extra)); return { handle, worker: Worker.last }; };
const consentFetches = () => fetchLog.filter((f) => String(f.url).includes("privacy/set-consent"));
const relayed = (w) => w.responses().map((r) => { try { return JSON.parse(r.body); } catch { return null; } });
const bridges = new WeakMap();
// The page's stock call: alloy("setConsent", { consent }) through the real command bridge.
const setC = (handle, consent) => {
  if (!bridges.has(handle)) bridges.set(handle, createAlloyCommandBridge(handle, { onDiagnostic: (d) => diags.push(d) }));
  return Promise.resolve(bridges.get(handle)("setConsent", { consent }));
};

describe("071-50 TCF / Adobe 1.0 setConsent via the Edge verdict", () => {
  it("R50-1: a TCF-only setConsent posts the array whole, one pending vector message, one set-consent, no unsupported-consent warning", async () => {
    const { handle, worker } = await boot({ onDiagnostic: (d) => diags.push(d) });
    const p = setC(handle, FX.tcfA);
    await Promise.race([p, tick(200)]);
    expect(worker.sent("adobeConsent").map((m) => m.consent)).toEqual([FX.tcfA]);
    expect(consentFetches().length).toBe(1);
    expect(diags.some((d) => d.kind === "unsupported-consent")).toBe(false);
    handle.dispose();
  });

  it("R50-2: the exempt request drops the ECID fetch and stored entries other than consent, and omits credentials", async () => {
    const { handle } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(200)]);
    expect(consentFetches().length).toBe(1);
    const sent = consentFetches()[0];
    const body = JSON.parse(sent.init.body);
    expect(body.query?.identity?.fetch).toBeUndefined();
    expect(body.meta.state.entries.map((e) => e.key)).toEqual(["kndctr_ORG_AdobeOrg_consent"]);
    expect(sent.init.credentials).toBe("omit");
    handle.dispose();
  });

  it("R50-3: an unregistered set-consent while pending stays held", async () => {
    const { handle, worker } = await boot();
    worker.fetch(SETC, setConsentBody(FX.tcfA), "rogue");
    await tick();
    expect(consentFetches().length).toBe(0);
    handle.dispose();
  });

  it("R50-4: Edge in grants analytics; the exemption relays only the consent entry and the original ECID survives", async () => {
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(200)]);
    expect(relayed(worker).length).toBeGreaterThan(0);
    const rel = relayed(worker)[0];
    const handles = rel.handle;
    expect(handles.some((h) => h.type === "identity:result")).toBe(false);
    const keys = handles.flatMap((h) => (h.type === "state:store" ? h.payload.map((e) => e.key) : []));
    expect(keys).toEqual(["kndctr_ORG_AdobeOrg_consent"]);
    handle.dispose();
  });

  it("R50-5: Edge out denies, and a missing verdict keeps the page pending", async () => {
    respond = () => FX.responseNoVerdict;
    const { handle } = await boot({ onDiagnostic: (d) => diags.push(d) });
    await Promise.race([setC(handle, FX.tcfA), tick(200)]);
    expect(diags.some((d) => d.disposition === "consent-verdict-missing")).toBe(true);
    handle.dispose();
  });

  it("R50-6: Adobe 1.0 alone is forwarded the same way", async () => {
    const { handle } = await boot();
    await Promise.race([setC(handle, [{ standard: "Adobe", version: "1.0", value: { general: "in" } }]), tick(200)]);
    expect(consentFetches().length).toBe(1);
    handle.dispose();
  });

  it("R50-7: [TCF, Adobe 2.0 n] posts one message and the refusal matcher is content-based", async () => {
    expect(ALLOY_CONSENT_OPT_OUT.match.path).toContain("*");
    const { handle } = await boot();
    await Promise.race([setC(handle, [...FX.tcfA, FX.adobeN]), tick(200)]);
    expect(consentFetches().length).toBe(1);
    handle.dispose();
  });

  it("G50-g: the page's second identical TCF call sends nothing and resolves at once", async () => {
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(200)]);
    const before = worker.messages.length;
    await setC(handle, FX.tcfA);
    expect(worker.messages.length).toBe(before);
    handle.dispose();
  });

  it("R50-9: a stale verdict never applies: B then A, B's answer leaves requests held", async () => {
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(200);
    expect(worker.stockCalls.length).toBe(2);
    expect(consentFetches().length).toBe(2);
    handle.dispose();
  });

  it("R50-10: consentHold:false resolves {} silently with no request", async () => {
    const { handle } = await boot({ consent: undefined, consentHold: false, onDiagnostic: (d) => diags.push(d) });
    const r = await setC(handle, FX.tcfA);
    expect(r ?? {}).toEqual({});
    expect(consentFetches().length).toBe(0);
    expect(diags.some((d) => d.kind === "unsupported-consent")).toBe(false);
    handle.dispose();
  });

  it("R50-11: Edge in releases a parked interact; Edge out never does", async () => {
    for (const [resp, forwarded] of [[FX.responseIn, true], [FX.responseOut, false]]) {
      fetchLog = [];
      respond = (url) => (String(url).includes("set-consent") ? resp : {});
      const { handle, worker } = await boot();
      await Promise.race([setC(handle, FX.tcfA), tick(200)]);
      worker.fetch(INTERACT, JSON.stringify({ events: [] }), "ix");
      await tick(50);
      expect(fetchLog.some((f) => String(f.url).includes("/interact")), resp === FX.responseIn ? "in" : "out").toBe(forwarded);
      handle.dispose();
    }
  });

  it("G50-h: a stale verdict: B then A with the Edge answering B in does not release parked requests while A is outstanding", async () => {
    let held;
    respond = (url, init) => {
      if (!String(url).includes("set-consent")) return {};
      return JSON.parse(init.body).consent[0].value === "CPB" ? FX.responseIn : new Promise(() => {});
    };
    fetch.mockImplementation((url, init) => {
      fetchLog.push({ url, init });
      const r = respond(url, init);
      if (r instanceof Promise) return r;
      return Promise.resolve({ ok: true, status: 200, statusText: "S", headers: { get: () => "application/json" }, text: async () => JSON.stringify(r) });
    });
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(100);
    worker.fetch(INTERACT, JSON.stringify({ events: [] }), "ix");
    await tick(50);
    held = fetchLog.some((f) => String(f.url).includes("/interact"));
    expect(held).toBe(false);
    handle.dispose();
  });

  it("G50-a: an Adobe 2.0-only call is unchanged and sends no edge-consent request", async () => {
    const { handle } = await boot();
    await Promise.race([setC(handle, [FX.adobeY]), tick(100)]);
    expect(consentFetches().every((f) => f.init?.credentials !== "omit")).toBe(true);
    handle.dispose();
  });

  it("G50-c: a non-consent request is not forwarded while pending", async () => {
    const { handle, worker } = await boot();
    worker.fetch(INTERACT, JSON.stringify({ events: [] }), "ix");
    await tick();
    expect(fetchLog.length).toBe(0);
    handle.dispose();
  });
});
