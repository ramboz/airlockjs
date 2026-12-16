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
const setConsentBody = (consent) => JSON.stringify({ ...(Worker.bodyExtra || {}), consent, query: { identity: { fetch: ["ECID"] } }, meta: { ...((Worker.bodyExtra || {}).meta || {}), state: { domain: "x", cookiesEnabled: true, entries: cookieEntries() } } });

let diags;
let fetchLog;
let respond;
let pendingSC;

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
  fetch(url, body, id, extra = {}, headers = {}) { this.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: { "content-type": "application/json", ...headers }, body, ...extra }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); this.emit({ type: "link-filters", modern: false, legacy: false }); }, 0);
    if (m.type === "adobeConsent") { this.array = m.consent; this.outId = m.id; }
    if (m.type === "setConsent" && this.array) {
      const arr = this.array; this.array = null;
      this.stockCalls.push(arr);
      const id = `sc${this.stockCalls.length}`;
      this.waiting = this.waiting || {};
      this.waiting[id] = this.outId;
      this.fetch(Worker.setcUrl, setConsentBody(arr), id, {}, { cookie: "kndctr_ORG_AdobeOrg_identity=ORIGINAL" });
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
Worker.setcUrl = SETC;

// A response is a body, or { __status, body } for an error status.
const toRes = (r) => {
  const status = r && r.__status ? r.__status : 200;
  const body = r && r.__status ? (r.body ?? {}) : r;
  return { ok: status < 400, status, statusText: "S", headers: { get: () => "application/json" }, text: async () => JSON.stringify(body) };
};

beforeEach(() => {
  Worker.setcUrl = SETC;
  Worker.bodyExtra = {};
  pendingSC = [];
  fetchLog = [];
  diags = [];
  respond = () => FX.responseIn;
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn((url, init) => {
    fetchLog.push({ url, init });
    const r = respond(url, init);
    if (r instanceof Error) return Promise.reject(r);
    if (r && typeof r.then === "function") return r.then(toRes);
    return Promise.resolve(toRes(r));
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

  it("G50-i: an unregistered set-consent while pending stays held", async () => {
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

  it("G50-m: a stale verdict never applies: B then A, B's answer leaves requests held", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(100);
    expect(worker.stockCalls.length).toBe(2);
    expect(consentFetches().length).toBe(2);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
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
    const sent = consentFetches();
    expect(sent.length).toBe(1);
    expect(sent[0].init.credentials).not.toBe("omit");
    expect(JSON.parse(sent[0].init.body).meta.state.entries.map((e) => e.key)).toContain("kndctr_ORG_AdobeOrg_identity");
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

// ---- review v1 additions ----
const isSC = (u) => String(u).includes("set-consent");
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
const interactForwarded = () => fetchLog.some((f) => String(f.url).includes("/interact"));
const fireInteract = async (worker, id = "ix", extra = {}) => { worker.fetch(INTERACT, JSON.stringify({ events: [] }), id, extra); await tick(50); };
const GRANTED = { analytics_storage: "granted", personalization: "granted" };

describe("071-50 review v1: RED at a35948ff", () => {
  it("R50-12 (B1): a deny-early call drops the TCF registration, so the earlier call's stale in does not widen the refusal", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(50);
    Promise.resolve(setC(handle, [...FX.tcfA, FX.adobeN])).catch(() => {});
    await tick(50);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("R50-13 (B2): an identical TCF call while the first is in flight sends nothing more and settles with it", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(50);
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(50);
    expect(worker.stockCalls.length).toBe(1);
    expect(consentFetches().length).toBe(1);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("R50-14 (N6): the host never trusts an edgeConsent flag on a chamber message", async () => {
    respond = () => FX.responseIn;
    const { handle, worker } = await boot({ consent: GRANTED });
    await fireInteract(worker, "ix", { edgeConsent: true });
    expect(interactForwarded()).toBe(true);
    const rel = relayed(worker).filter(Boolean).pop();
    expect(rel.handle.some((h) => h.type === "identity:result")).toBe(true);
    handle.dispose();
  });

  it("R50-15 (N7): an error-status exempt response is filtered too and applies no verdict", async () => {
    respond = (url) => (isSC(url) ? { __status: 503, body: FX.responseIn } : {});
    const { handle, worker } = await boot();
    await Promise.race([Promise.resolve(setC(handle, FX.tcfA)).catch(() => {}), tick(200)]);
    const bodies = relayed(worker).filter(Boolean);
    expect(bodies.length).toBeGreaterThan(0);
    for (const b of bodies) {
      expect(b.handle.some((h) => h.type === "identity:result")).toBe(false);
      const keys = b.handle.flatMap((h) => (h.type === "state:store" ? h.payload.map((e) => e.key) : []));
      expect(keys.every((k) => k.endsWith("_consent"))).toBe(true);
    }
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });
});

describe("071-50 review v1: the chamber's applyConsent (real worker file)", () => {
  let fakeSelf;
  let alloy;
  const send = (m) => fakeSelf.onmessage({ data: m });
  const outcomes = () => fakeSelf.postMessage.mock.calls.map(([m]) => m).filter((m) => m.type === "consent-outcome");
  beforeEach(async () => {
    alloy = vi.fn(() => Promise.resolve({}));
    fakeSelf = { postMessage: vi.fn(), alloy, fetch: vi.fn() };
    globalThis.self = fakeSelf;
    vi.resetModules();
    await import("../connectors/alloy/alloy-chamber.worker.js");
  });
  afterEach(() => { delete globalThis.self; });

  it("G50-l (B3, killed by the chamber mutant): a TCF array is handed whole to stock setConsent while the vector is pending", async () => {
    send({ type: "adobeConsent", id: 1, consent: FX.tcfA });
    send({ type: "setConsent", consent: PENDING });
    await tick(10);
    expect(alloy).toHaveBeenCalledTimes(1);
    expect(alloy).toHaveBeenCalledWith("setConsent", { consent: FX.tcfA });
    expect(outcomes()).toEqual([{ type: "consent-outcome", id: 1, ok: true }]);
  });

  it("G50-j (B3): a non-edge object while the vector is pending is not handed to stock", async () => {
    send({ type: "adobeConsent", id: 2, consent: [FX.adobeY] });
    send({ type: "setConsent", consent: PENDING });
    await tick(10);
    expect(alloy).not.toHaveBeenCalled();
    expect(outcomes()[0].ok).toBe(false);
  });

  it("G50-k (B3): a rejected TCF object while pending has no vector retry and reports stock's message", async () => {
    alloy.mockImplementation(() => Promise.reject(new Error("bad tcf")));
    send({ type: "adobeConsent", id: 3, consent: FX.tcfA });
    send({ type: "setConsent", consent: PENDING });
    await tick(10);
    expect(alloy).toHaveBeenCalledTimes(1);
    expect(outcomes()).toEqual([{ type: "consent-outcome", id: 3, ok: false, message: "bad tcf" }]);
  });
});

// ---- review v1: the AC map (every ADR-0070 pinnable case, through the real bridge / adapter / host) ----
const adobe1 = (g = "in") => ({ standard: "Adobe", version: "1.0", value: { general: g } });
const settle = (p) => Promise.resolve(p).then((v) => ({ ok: true, v }), (e) => ({ ok: false, e }));
const vectorMsgs = (w) => w.sent("setConsent").length;
const scStock = (w) => w.stockCalls.length;
const identityRelayed = (w) => relayed(w).filter(Boolean).some((b) => b.handle.some((h) => h.type === "identity:result" || (h.type === "state:store" && h.payload.some((e) => /_identity$/.test(e.key)))));

describe("071-50 AC1/AC2/AC3/AC12: what is posted and forwarded", () => {
  it("G50-n (AC1): [Adobe 1.0, TCF] and [TCF, Adobe 2.0 y] each post the array whole, one pending vector message, one request", async () => {
    for (const arr of [[adobe1(), ...FX.tcfA], [...FX.tcfA, FX.adobeY], [FX.adobeY, ...FX.tcfA]]) {
      fetchLog = [];
      const { handle, worker } = await boot();
      const before = vectorMsgs(worker);
      await Promise.race([setC(handle, arr), tick(150)]);
      expect(worker.sent("adobeConsent").map((m) => m.consent)).toEqual([arr]);
      expect(vectorMsgs(worker) - before).toBe(1);
      expect(scStock(worker)).toBe(1);
      expect(consentFetches().length).toBe(1);
      await fireInteract(worker, "held-" + fetchLog.length);
      expect(interactForwarded()).toBe(true); // answered in by the default responder
      handle.dispose();
    }
  });

  it("G50-n2 (AC1, nit 5): [TCF, Adobe y] keeps an interact held until the Edge answers", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, [...FX.tcfA, FX.adobeY])).catch(() => {});
    await tick(60);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G50-o (AC2/AC12): the forwarded body keeps consent, meta.state domain and cookiesEnabled, drops the Cookie header and the ECID query, omits credentials", async () => {
    const { handle } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    const sent = consentFetches()[0];
    const body = JSON.parse(sent.init.body);
    expect(body.consent).toEqual(FX.tcfA);
    expect(body.meta.state.domain).toBe("x");
    expect(body.meta.state.cookiesEnabled).toBe(true);
    expect(Object.keys(sent.init.headers || {}).map((k) => k.toLowerCase())).not.toContain("cookie");
    expect(sent.init.credentials).toBe("omit");
    handle.dispose();
  });

  it("G50-p (AC2): credentials are omitted on a first-party edgeDomain boot too", async () => {
    Worker.setcUrl = `https://edge.example.com/ee/v1/privacy/set-consent?configId=${DS}`;
    const { handle } = await boot({ edgeDomain: "edge.example.com" });
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    expect(consentFetches().length).toBe(1);
    expect(consentFetches()[0].init.credentials).toBe("omit");
    handle.dispose();
  });

  it("G50-q (AC2): while pending, a request with a different consent value, or on another path, stays held", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(60);
    const before = fetchLog.length;
    worker.fetch(SETC, setConsentBody(FX.tcfB), "other-value");
    worker.fetch(`https://adobedc.demdex.net/ee/v1/privacy/other?configId=${DS}`, setConsentBody(FX.tcfA), "other-path");
    await tick(60);
    expect(fetchLog.slice(before).map((f) => f.url)).toEqual([]);
    handle.dispose();
  });

  it("G50-r (AC2): an event held before the call stays held until the verdict", async () => {
    deferSC();
    const { handle, worker } = await boot();
    await fireInteract(worker, "early");
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(60);
    expect(interactForwarded()).toBe(false);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker, "late");
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });
});

describe("071-50 AC4/AC5: the verdict", () => {
  it("G50-s (AC4): in grants analytics, leaves personalization pending (owner default a) and posts no second vector message or request", async () => {
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    const v = vectorMsgs(worker);
    const n = consentFetches().length;
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    expect(vectorMsgs(worker)).toBe(v);
    expect(consentFetches().length).toBe(n);
    handle.dispose();
  });

  it("G50-t (AC4): out denies, the interact stays held, and nothing else is posted", async () => {
    respond = (u) => (isSC(u) ? FX.responseOut : {});
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    const v = vectorMsgs(worker);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    expect(vectorMsgs(worker)).toBe(v);
    expect(consentFetches().length).toBe(1);
    handle.dispose();
  });

  it("G50-u (AC4): Adobe 1.0 alone settles by the same verdict, in and out", async () => {
    for (const [resp, expected] of [[FX.responseIn, true], [FX.responseOut, false]]) {
      fetchLog = [];
      respond = (u) => (isSC(u) ? resp : {});
      const { handle, worker } = await boot();
      const r = await settle(Promise.race([setC(handle, [adobe1()]), tick(300).then(() => "timeout")]));
      expect(r.ok).toBe(true);
      expect(r.v).not.toBe("timeout");
      await fireInteract(worker);
      expect(interactForwarded()).toBe(expected);
      handle.dispose();
    }
  });

  it("G50-v (AC4): a cookie write-back is not a verdict: a chamber write-back of the consent cookie leaves the page pending", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(50);
    worker.emit({ type: "cookie-writeback", value: "kndctr_ORG_AdobeOrg_consent=general=in; Path=/" });
    await tick(30);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G50-w (AC5): the verdict is applied before the response is relayed", async () => {
    const { handle, worker } = await boot();
    const order = [];
    const orig = worker.postMessage.bind(worker);
    worker.postMessage = (m) => { if (m.type === "intercepted-fetch-response") order.push(interactForwarded()); return orig(m); };
    await fireInteract(worker, "held-first");
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    await tick(50);
    // the exempt response reached the chamber only after the verdict had already released the held interact
    expect(order.length).toBeGreaterThan(0);
    expect(order.every(Boolean)).toBe(true);
    handle.dispose();
  });

  it("G50-x (AC5): a returning visitor keeps the original ECID: no identity result or identity cookie is relayed on in or out", async () => {
    for (const resp of [FX.responseIn, FX.responseOut]) {
      fetchLog = [];
      respond = (u) => (isSC(u) ? resp : {});
      const { handle, worker } = await boot();
      await Promise.race([setC(handle, FX.tcfA), tick(150)]);
      expect(relayed(worker).filter(Boolean).length).toBeGreaterThan(0);
      expect(identityRelayed(worker)).toBe(false);
      handle.dispose();
    }
  });

  it("G50-y (AC5, G50-d): on an ordinary hold boot a pending identity write-back is still allowed", async () => {
    const { handle, worker } = await boot({ onDiagnostic: (d) => diags.push(d) });
    worker.emit({ type: "cookie-writeback", value: "kndctr_ORG_AdobeOrg_identity=NEW; Path=/" });
    await tick(30);
    expect(diags.filter((d) => d.kind === "cookie-consent" || d.kind === "cookie-scope")).toEqual([]);
    handle.dispose();
  });
});

describe("071-50 AC6/AC7/AC8/AC9: mid-session changes, repeats, retries", () => {
  it("G50-z (AC6): B out then A re-grant is registered and settled by A's verdict; B in then A revoke leaves the page denied", async () => {
    const plan = [FX.responseOut, FX.responseIn];
    respond = (u) => (isSC(u) ? plan.shift() : {});
    let { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfB), tick(150)]);
    await fireInteract(worker, "i1");
    expect(interactForwarded()).toBe(false);
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    await fireInteract(worker, "i2");
    expect(interactForwarded()).toBe(true);
    handle.dispose();

    fetchLog = [];
    const plan2 = [FX.responseIn, FX.responseOut];
    respond = (u) => (isSC(u) ? plan2.shift() : {});
    ({ handle, worker } = await boot());
    await Promise.race([setC(handle, FX.tcfB), tick(150)]);
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    fetchLog = fetchLog.filter((f) => isSC(f.url));
    await fireInteract(worker, "i3");
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G50-aa (AC7): the seal drops a chamber write of the TCF consent-hash key", async () => {
    const { handle, worker } = await boot({ onDiagnostic: (d) => diags.push(d) });
    worker.emit({ type: "storage-writeback", area: "localStorage", key: "com.adobe.alloy.ORG_AdobeOrg.consentHashes.IAB TCF.2.0", value: "x" });
    worker.emit({ type: "storage-writeback", area: "localStorage", key: "com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0", value: "x" });
    await tick(20);
    const dropped = diags.filter((d) => d.kind === "storage-scope").map((d) => d.name);
    expect(dropped).toEqual(["com.adobe.alloy.ORG_AdobeOrg.consentHashes.IAB TCF.2.0"]);
    handle.dispose();
  });

  it("G50-ab (AC7): a second page load (fresh boot) re-sends the TCF call and gets a verdict", async () => {
    for (let i = 0; i < 2; i += 1) {
      fetchLog = [];
      const { handle, worker } = await boot();
      await Promise.race([setC(handle, FX.tcfA), tick(150)]);
      expect(consentFetches().length).toBe(1);
      await fireInteract(worker);
      expect(interactForwarded()).toBe(true);
      handle.dispose();
    }
  });

  it("G50-ac (AC8): an identical repeat, a reorder and [Adobe y, TCF A] then [TCF A] are no resets: nothing posted, the verdict stands", async () => {
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, [FX.adobeY, ...FX.tcfA]), tick(150)]);
    const base = worker.messages.length;
    await setC(handle, [...FX.tcfA, FX.adobeY]);
    await setC(handle, FX.tcfA);
    await setC(handle, [FX.adobeY, ...FX.tcfA]);
    expect(worker.messages.length).toBe(base);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("G50-ad (AC8): in then a changed TCF value resets to pending (held) and the Edge's out then denies", async () => {
    const plan = [FX.responseIn];
    deferSC();
    respond = (u) => {
      if (!isSC(u)) return {};
      if (plan.length) return plan.shift();
      let res; const p = new Promise((r) => { res = r; }); pendingSC.push({ res }); return p;
    };
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    await fireInteract(worker, "ok");
    expect(interactForwarded()).toBe(true);
    fetchLog = [];
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    await tick(60);
    await fireInteract(worker, "held");
    expect(interactForwarded()).toBe(false);
    pendingSC[0].res(FX.responseOut);
    await tick(60);
    await fireInteract(worker, "denied");
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G50-ae (AC9): a 503 on the exempt request restores the registration; the retry still matches and decides", async () => {
    let n = 0;
    respond = (u) => { if (!isSC(u)) return {}; n += 1; return n === 1 ? { __status: 503, body: {} } : FX.responseIn; };
    const { handle, worker } = await boot();
    await Promise.race([Promise.resolve(setC(handle, FX.tcfA)).catch(() => {}), tick(150)]);
    worker.fetch(SETC, setConsentBody(FX.tcfA), "retry");
    await tick(60);
    expect(consentFetches().length).toBe(2);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("G50-af (AC9): after B saved and A failed (503), repeating B posts nothing new here (the Adobe hash is unchanged)", async () => {
    let n = 0;
    respond = (u) => { if (!isSC(u)) return {}; n += 1; return n === 2 ? { __status: 503, body: {} } : FX.responseIn; };
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfB), tick(150)]); // B saved, in
    await Promise.race([Promise.resolve(setC(handle, FX.tcfA)).catch(() => {}), tick(150)]); // A: 503
    const before = scStock(worker);
    await Promise.race([Promise.resolve(setC(handle, FX.tcfB)).catch(() => {}), tick(150)]); // back to B
    expect(scStock(worker)).toBe(before);
    handle.dispose();
  });
});

describe("071-50 AC8/AC11/AC13/AC14: clicks, boot options, mixed calls, promise settlement", () => {
  it("G50-ag (AC11): a strict / regime option passed to bootAlloy has no effect on the exemption", async () => {
    const { handle } = await boot({ strict: true, consentStrict: true, regime: "strict" });
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    expect(consentFetches().length).toBe(1);
    handle.dispose();
  });

  it("G50-ah (AC13): [Adobe y with personalize, TCF] stays pending, then follows the verdict", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, [FX.adobeY, ...FX.tcfA])).catch(() => {});
    await tick(60);
    await fireInteract(worker, "a");
    expect(interactForwarded()).toBe(false);
    pendingSC[0].res(FX.responseOut);
    await tick(60);
    await fireInteract(worker, "b");
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G50-ai (AC13): [Adobe n, TCF] is denied at once and an in leaves it denied; one set-consent only", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, [FX.adobeN, ...FX.tcfA])).catch(() => {});
    await tick(60);
    expect(scStock(worker)).toBe(1);
    pendingSC[0]?.res(FX.responseIn);
    await tick(60);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G50-aj (AC14): the mixed pending call settles on its own exempt response", async () => {
    deferSC();
    const { handle } = await boot();
    const p = settle(setC(handle, [FX.adobeY, ...FX.tcfA]));
    let done = false;
    p.then(() => { done = true; });
    await tick(60);
    expect(done).toBe(false);
    pendingSC[0].res(FX.responseIn);
    await tick(60);
    expect(done).toBe(true);
    handle.dispose();
  });

  it("G50-ak (AC14): a superseded registration settles on its own response and applies no verdict", async () => {
    deferSC();
    const { handle, worker } = await boot();
    const pB = settle(setC(handle, FX.tcfB));
    let doneB = false;
    pB.then(() => { doneB = true; });
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(60);
    pendingSC[0].res(FX.responseIn);
    await tick(60);
    expect(doneB).toBe(true);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });

  it("G50-al (AC14): a missing verdict resolves {} and a failed request rejects", async () => {
    respond = (u) => (isSC(u) ? FX.responseNoVerdict : {});
    let { handle } = await boot();
    const r1 = await settle(Promise.race([setC(handle, FX.tcfA), tick(400).then(() => "timeout")]));
    expect(r1.ok).toBe(true);
    expect(r1.v).toEqual({});
    handle.dispose();
    respond = (u) => (isSC(u) ? { __status: 503, body: {} } : {});
    ({ handle } = await boot());
    const r2 = await settle(Promise.race([setC(handle, FX.tcfB), tick(400).then(() => "timeout")]));
    expect(r2.ok).toBe(false);
    handle.dispose();
  });

  it("G50-am (AC8): the reset to pending posts one vector message and no adobeConsent/vector for a no-reset repeat", async () => {
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    const v = vectorMsgs(worker);
    const a = worker.sent("adobeConsent").length;
    await setC(handle, FX.tcfA);
    expect(vectorMsgs(worker)).toBe(v);
    expect(worker.sent("adobeConsent").length).toBe(a);
    handle.dispose();
  });
});

describe("071-50 AC8: the reset keeps the saved click, an out verdict spends it", () => {
  let listeners;
  const el = () => ({ tagName: "A", nodeName: "A", nodeType: 1, href: "https://site.example/next", innerText: "Go", textContent: "Go", childNodes: [], parentNode: { id: "box", nodeName: "DIV", parentNode: null }, getAttribute: () => null });
  const named = (name) => ({ web: { webPageDetails: { name } } });
  const eventsCarryingClick = (w) => w.messages.filter((m) => m.type === "event").map((m) => JSON.stringify(m)).filter((e) => e.includes('"webInteraction":{"name":"Go"'));
  beforeEach(() => {
    listeners = [];
    vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
    vi.stubGlobal("window", { location: globalThis.location });
    vi.stubGlobal("document", { cookie: "", documentElement: {}, createElement: () => ({}), querySelectorAll: () => [], addEventListener: (t, fn) => { if (t === "click") listeners.push(fn); }, removeEventListener(t, fn) { listeners = listeners.filter((l) => l !== fn); } });
  });

  const run = async (verdictResp, sendFirst = true) => {
    const plan = [FX.responseIn];
    deferSC();
    const base = respond;
    respond = (u, i) => (isSC(u) && plan.length ? plan.shift() : base(u, i));
    const { handle, worker } = await boot({ clickCollection: { eventGroupingEnabled: true } });
    await Promise.race([setC(handle, FX.tcfA), tick(150)]);
    listeners[listeners.length - 1]({ target: el() });
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    await tick(60);
    pendingSC[0].res(verdictResp);
    await tick(80);
    if (!sendFirst) return { handle, worker };
    const alloy = bridges.get(handle);
    const p = Promise.resolve(alloy("sendEvent", { xdm: named("N1") })).catch(() => {});
    await tick(60);
    worker.emit({ type: "result", summary: { dropped: [], validationRejected: false }, ready: [] });
    await p;
    return { handle, worker };
  };

  it("G50-an: a reset to pending (changed TCF) does not drop the grouped click; the next event carries it", async () => {
    const { handle, worker } = await run(FX.responseIn);
    expect(eventsCarryingClick(worker).length).toBe(1);
    handle.dispose();
  });

  it("G50-ao: an out verdict spends the grouped click (clear + opt-out generation), so no later event carries it", async () => {
    const { handle, worker } = await run(FX.responseOut, false);
    // re-grant afterwards: the spent click must not resurface on the first event
    const again = Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(60);
    pendingSC[pendingSC.length - 1].res(FX.responseIn);
    await again;
    const p2 = Promise.resolve(bridges.get(handle)("sendEvent", { xdm: named("N2") })).catch(() => {});
    await tick(60);
    worker.emit({ type: "result", summary: { dropped: [], validationRejected: false }, ready: [] });
    await p2;
    expect(eventsCarryingClick(worker).length).toBe(0);
    handle.dispose();
  });
});

describe("071-50 review v2: RED at 7e04b1f7", () => {
  it("R50-16 (B1): a failed TCF call (503) then the identical call answered in releases the held interact", async () => {
    let n = 0;
    respond = (u) => { if (!isSC(u)) return {}; n += 1; return n === 1 ? { __status: 503, body: {} } : FX.responseIn; };
    const { handle, worker } = await boot();
    const first = await settle(setC(handle, FX.tcfA));
    expect(first.ok).toBe(false);
    await Promise.race([settle(setC(handle, FX.tcfA)), tick(200)]);
    expect(consentFetches().length).toBe(2);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });
});

// ---- review v2 pins ----
const personalizeBody = JSON.stringify({ events: [{ xdm: {}, query: { personalization: { schemas: ["https://ns.adobe.com/personalization/html-content-item"] } } }] });
const interactBodies = () => fetchLog.filter((f) => String(f.url).includes("/interact")).map((f) => JSON.parse(f.init.body));
const firePers = async (worker, id) => { worker.fetch(INTERACT, personalizeBody, id); await tick(50); };

describe("071-50 review v2: personalization follows the verdict (owner default a, AC13)", () => {
  it("G50-ap (a, b, d): pending holds; in with TCF only forwards without personalization; in with [Adobe y+personalize, TCF] keeps it; out denies (the AC4 ref-level 'c' is G50-aw and R50-17)", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, FX.tcfA)).catch(() => {});
    await tick(60);
    await firePers(worker, "p0");
    expect(interactBodies().length).toBe(0);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await firePers(worker, "p1");
    // the parked p0 is released with p1; neither carries personalization (default a)
    expect(interactBodies().length).toBe(2);
    expect(interactBodies().every((b) => b.events[0].query === undefined)).toBe(true);

    Promise.resolve(setC(handle, [FX.adobeY, ...FX.tcfB])).catch(() => {});
    await tick(60);
    await firePers(worker, "p2");
    expect(interactBodies().length).toBe(2); // pending again: held
    pendingSC[pendingSC.length - 1].res(FX.responseIn);
    await tick(80);
    await firePers(worker, "p3");
    expect(interactBodies().length).toBe(4);
    expect(interactBodies().slice(2).every((b) => b.events[0].query && b.events[0].query.personalization)).toBe(true);

    Promise.resolve(setC(handle, [FX.adobeY, ...FX.tcfA])).catch(() => {});
    await tick(60);
    pendingSC[pendingSC.length - 1].res(FX.responseOut);
    await tick(80);
    await firePers(worker, "p4");
    expect(interactBodies().length).toBe(4);
    handle.dispose();
  });
});

describe("071-50 review v2: retries, deny-early mirror, exempt body", () => {
  it("G50-aq (AC9 e): A sent, 503, stock's retry succeeds, then the page returns to X: X still produces a stock call", async () => {
    let n = 0;
    respond = (u) => { if (!isSC(u)) return {}; n += 1; return n === 2 ? { __status: 503, body: {} } : FX.responseIn; };
    const { handle, worker } = await boot();
    await Promise.race([setC(handle, FX.tcfB), tick(150)]); // X = B saved, in
    await Promise.race([settle(setC(handle, FX.tcfA)), tick(150)]); // A: 503, mirror rolled back to B
    worker.fetch(SETC, setConsentBody(FX.tcfA), "retry"); // stock's own retry succeeds, saves A
    await tick(60);
    const before = scStock(worker);
    await Promise.race([settle(setC(handle, FX.tcfB)), tick(150)]);
    expect(scStock(worker)).toBe(before + 1);
    handle.dispose();
  });

  it("G50-ar (AC9, B2 corner): an in-flight identical repeat settles at once; if the first then fails the page stays pending and held, with a diagnostic, until a later changed call re-sends", async () => {
    deferSC();
    const diags = [];
    const { handle, worker } = await boot({ onDiagnostic: (d) => diags.push(d) });
    const first = settle(setC(handle, FX.tcfA));
    await tick(50);
    const repeat = await Promise.race([settle(setC(handle, FX.tcfA)), tick(100).then(() => "stuck")]);
    expect(repeat.ok).toBe(true);
    pendingSC[0].res({ __status: 503, body: {} });
    expect((await first).ok).toBe(false);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    await tick(20);
    expect(consentFetches().length).toBe(1);
    expect(diags.some((d) => d.disposition === "consent-request-failed")).toBe(true);
    // Stock never retries after the call settled; a later changed call re-sends and lifts the hold.
    pendingSC.length = 0;
    deferSC();
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    await tick(60);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    await fireInteract(worker, "after");
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("G50-as (AC9 nit 3): a retry on a failover host of the edgeDomain is still the registered request", async () => {
    Worker.setcUrl = `https://edge.example.com/ee/v1/privacy/set-consent?configId=${DS}`;
    let n = 0;
    respond = (u) => { if (!isSC(u)) return {}; n += 1; return n === 1 ? { __status: 503, body: {} } : FX.responseIn; };
    const { handle, worker } = await boot({ edgeDomain: "edge.example.com" });
    await Promise.race([settle(setC(handle, FX.tcfA)), tick(150)]);
    worker.fetch(`https://edge.adobedc.net/ee/v1/privacy/set-consent?configId=${DS}`, setConsentBody(FX.tcfA), "failover");
    await tick(60);
    expect(consentFetches().length).toBe(2);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(true);
    handle.dispose();
  });

  it("G50-at (AC8 f): after [Adobe n, TCF A], [TCF A] alone posts no adobeConsent, no stock call and no request", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, [FX.adobeN, ...FX.tcfA])).catch(() => {});
    await tick(60);
    const msgs = worker.sent("adobeConsent").length;
    const stock = scStock(worker);
    const reqs = fetchLog.length;
    const r = await Promise.race([settle(setC(handle, FX.tcfA)), tick(100).then(() => "stuck")]);
    expect(r.ok).toBe(true);
    expect(worker.sent("adobeConsent").length).toBe(msgs);
    expect(scStock(worker)).toBe(stock);
    expect(fetchLog.length).toBe(reqs);
    handle.dispose();
  });

  // 071-53 (2026-12-11, dated edit): stock puts configOverrides at meta.configOverrides (alloy-core createRequestPayload), not top level.
  it("G50-au (AC2 nit 1): meta.configOverrides on the exempt request are forwarded unchanged", async () => {
    Worker.bodyExtra = { meta: { configOverrides: { com_adobe_analytics: { reportSuites: ["rs1"] } } } };
    const { handle } = await boot();
    await Promise.race([settle(setC(handle, FX.tcfA)), tick(150)]);
    expect(JSON.parse(consentFetches()[0].init.body).meta.configOverrides).toEqual({ com_adobe_analytics: { reportSuites: ["rs1"] } });
    handle.dispose();
  });

  it("G50-av (AC13 nit 2): [Adobe n, TCF] posts one deny-early vector message, one stock call and one forwarded request; an in leaves it denied", async () => {
    const { handle, worker } = await boot();
    const before = vectorMsgs(worker);
    await Promise.race([settle(setC(handle, [FX.adobeN, ...FX.tcfA])), tick(150)]);
    expect(vectorMsgs(worker) - before).toBe(1);
    expect(scStock(worker)).toBe(1);
    expect(consentFetches().length).toBe(1);
    await fireInteract(worker);
    expect(interactForwarded()).toBe(false);
    handle.dispose();
  });
});

describe("071-50 review v2: the seal ref (read through the pending vector message, which carries the live ref)", () => {
  const refOf = (w) => ({ ...w.sent("setConsent").at(-1).consent });
  it("G50-aw (c, d): a TCF-only reset keeps the vector's personalization, an Adobe personalize value resets it to pending, an out denies both", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, [FX.adobeY, ...FX.tcfA])).catch(() => {});
    await tick(60);
    expect(refOf(worker)).toEqual(PENDING);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    expect(refOf(worker)).toEqual(GRANTED);
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    await tick(60);
    expect(refOf(worker)).toEqual({ analytics_storage: "pending", personalization: "granted" }); // ADR point 3
    pendingSC[1].res(FX.responseIn);
    await tick(80);
    expect(refOf(worker)).toEqual(GRANTED);
    Promise.resolve(setC(handle, [FX.adobeY, ...FX.tcfA])).catch(() => {});
    await tick(60);
    expect(refOf(worker)).toEqual(PENDING); // the call carries an Adobe personalize value
    pendingSC[2].res(FX.responseOut);
    await tick(80);
    expect(refOf(worker)).toEqual({ analytics_storage: "denied", personalization: "denied" });
    handle.dispose();
  });
});

describe("071-50 review v3: RED at 09f170ef", () => {
  it("R50-17 (B1): [Adobe y+p, TCF A] in, [TCF B] in, then [Adobe y+p, TCF B] keeps personalization (ADR point 3: the vector's value stays)", async () => {
    deferSC();
    const { handle, worker } = await boot();
    Promise.resolve(setC(handle, [FX.adobeY, ...FX.tcfA])).catch(() => {});
    await tick(60);
    pendingSC[0].res(FX.responseIn);
    await tick(80);
    Promise.resolve(setC(handle, FX.tcfB)).catch(() => {});
    await tick(60);
    pendingSC[1].res(FX.responseIn);
    await tick(80);
    await Promise.race([settle(setC(handle, [FX.adobeY, ...FX.tcfB])), tick(100)]);
    const before = interactBodies().length;
    await firePers(worker, "trap");
    const bodies = interactBodies();
    expect(bodies.length).toBe(before + 1);
    expect(bodies.at(-1).events[0].query && bodies.at(-1).events[0].query.personalization).toBeDefined();
    handle.dispose();
  });
});
