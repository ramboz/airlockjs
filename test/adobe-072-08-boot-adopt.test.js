// 072-08 S6c-3c-2b-ii: with the hub-session marker set, bootAlloy adopts the session (the prestarted chamber and the hub's
// RemoteHost) instead of starting a chamber or a host of its own. Test doubles only; nothing is sent.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";

const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { analytics_storage: "granted", personalization: "granted" };

class Worker {
  constructor() { Worker.count++; this.messages = []; this.handlers = []; Worker.last = this; }
  addEventListener(type, fn) { if (type === "message") this.handlers.push(fn); }
  removeEventListener() {}
  terminate() { this.terminated = true; }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { for (const h of this.handlers.slice()) h({ data: { type: "phase", name: "configured" } }); }, 0);
  }
}
Worker.count = 0;

const fakeSession = (over = {}) => {
  const chamber = new Worker();
  Worker.count--;
  const remote = {
    calls: [],
    init: vi.fn(async (a) => { remote.calls.push(["init", a]); }),
    driveEvent: vi.fn(async () => undefined),
    reconsider: vi.fn(async () => undefined),
    expectEdgeConsent: vi.fn(async () => undefined),
    expectOptOutConsent: vi.fn(async () => undefined),
    getState: vi.fn(async () => ({ phases: [], mainDispatch: { requests: [] } })),
    configSettled: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    ...over,
  };
  return { remote, chamber };
};

describe("072-08 bootAlloy adopts the hub session", () => {
  beforeEach(() => {
    Worker.count = 0;
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("fetch must not be called"); }));
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const setup = (over) => {
    const s = fakeSession(over);
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true, __airlockHub: s });
    return s;
  };
  const boot = (extra = {}) => bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false, ...extra });

  it("f-3b v2 N3: a stored general=in cookie reaches the session as a seal-only grant, never as a plain one", async () => {
    const { remote, chamber } = setup();
    const consent = vi.fn();
    window.__airlockHub = { remote, chamber, consent };
    vi.stubGlobal("document", { cookie: "kndctr_ORG_AdobeOrg_identity=abc; kndctr_ORG_AdobeOrg_consent=general=in", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    await boot({ consent: undefined });
    expect(consent).toHaveBeenCalledWith({ analytics_storage: "granted", personalization: "granted" }, { sealOnly: true });
  });

  // R22 (owner decision): stock Alloy clears a consent cookie that has no identity cookie, so the seal stays pending as well (071-94 uses the shared storedAlloyGrantIn).
  it("R22: a stored general=in cookie with no identity cookie leaves the seal pending", async () => {
    const { remote, chamber } = setup();
    const consent = vi.fn();
    window.__airlockHub = { remote, chamber, consent };
    vi.stubGlobal("document", { cookie: "kndctr_ORG_AdobeOrg_consent=general=in", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    await boot({ consent: undefined });
    expect(consent).not.toHaveBeenCalledWith(expect.objectContaining({ analytics_storage: "granted" }), expect.anything());
  });

  it("R22: a same-org consent cookie next to another org's identity cookie leaves the seal pending", async () => {
    const { remote, chamber } = setup();
    const consent = vi.fn();
    window.__airlockHub = { remote, chamber, consent };
    vi.stubGlobal("document", { cookie: "kndctr_OTHER_AdobeOrg_identity=abc; kndctr_ORG_AdobeOrg_consent=general=in", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    await boot({ consent: undefined });
    expect(consent).not.toHaveBeenCalledWith(expect.objectContaining({ analytics_storage: "granted" }), expect.anything());
  });

  it("starts no worker, runs one init on the session's host, and keeps the boot handle shape", async () => {
    const { remote } = setup();
    const handle = await boot();
    expect(Worker.count).toBe(0);
    expect(remote.init).toHaveBeenCalledTimes(1);
    const init = remote.init.mock.calls[0][0];
    expect(init.bundleUrl).toBe("https://airlock.example/alloy.js");
    expect(init.consent).toEqual({}); // only the "a vector is wired" marker, never main's values
    vi.unstubAllGlobals();
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn());
    const plain = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
    plain.dispose();
    expect(Object.keys(handle).sort()).toEqual(Object.keys(plain).sort());
  });

  it("push and pushCritical stay synchronous and return nothing", async () => {
    setup();
    const handle = await boot();
    expect(handle.push({ event: "x" })).toBeUndefined();
    expect(handle.pushCritical({ event: "x" })).toBeUndefined();
  });

  it("boot waits for the session's config settle and fails when it rejects (N1: a real promise, not a function)", async () => {
    setup({ configSettled: vi.fn(() => Promise.reject(Object.assign(new Error("bad"), { detail: { name: "TypeError", message: "bad" } }))) });
    await expect(boot()).rejects.toThrow();
  });

  it("boot does not resolve before the session's config settles", async () => {
    let release;
    setup({ configSettled: vi.fn(() => new Promise((r) => { release = r; })) });
    let done = false;
    const p = boot().then((h) => { done = true; return h; });
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    release();
    await p;
    expect(done).toBe(true);
  });

  it("dispose tears the session host down", async () => {
    const { remote } = setup();
    const handle = await boot();
    handle.dispose();
    expect(remote.dispose).toHaveBeenCalledTimes(1);
  });

  it("f-4a: a boot that starts while the session is disposing is refused, and neither adopts it nor starts a worker", async () => {
    const { remote, chamber } = setup();
    window.__airlockHub = { remote, chamber, consent: vi.fn(), disposing: true, release: vi.fn() };
    await expect(boot()).rejects.toThrow(/disposing/);
    expect(Worker.count).toBe(0);
    expect(remote.init).not.toHaveBeenCalled();
    expect(chamber.terminated).toBeUndefined();
    expect(window.__airlockHub.release).not.toHaveBeenCalled();
  });

  it("f-4a: the handle's dispose marks the session as disposing at once, before the hub answers", async () => {
    let answer;
    const { remote, chamber } = setup({ dispose: vi.fn(() => new Promise((r) => { answer = r; })) });
    const beginDispose = vi.fn();
    window.__airlockHub = { remote, chamber, consent: vi.fn(), beginDispose, release: vi.fn() };
    const handle = await boot();
    handle.dispose();
    expect(beginDispose).toHaveBeenCalledTimes(1);
    answer();
  });

  it("the marker without an adoptable session never starts a second chamber", async () => {
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true });
    await expect(boot()).rejects.toThrow(/not adoptable/);
    expect(Worker.count).toBe(0);
  });

  describe("B1: consent withdrawn on main reaches the hub before the next event", () => {
    const withConsent = () => {
      const sent = [];
      const s = setup();
      const order = [];
      s.remote.driveEvent = vi.fn(async () => { order.push("drive"); });
      s.remote.reconsider = vi.fn(async () => { order.push("reconsider"); });
      window.__airlockHub.consent = (v) => { sent.push(v); order.push(`consent:${v.analytics_storage}`); };
      return { s, sent, order };
    };

    it("handle.setConsent(denied) sends a consent message, and no event is driven afterwards", async () => {
      const { s, sent, order } = withConsent();
      const handle = await boot();
      handle.setConsent({ analytics_storage: "denied", personalization: "denied" });
      expect(sent.at(-1)).toMatchObject({ analytics_storage: "denied" });
      handle.push({ event: "after-denial" });
      await new Promise((r) => setTimeout(r, 20));
      expect(s.remote.driveEvent).not.toHaveBeenCalled();
      expect(order.some((o) => o === "drive")).toBe(false);
    });

    it("setAdobeConsent 'n' reaches the hub as a consent message before any later event", async () => {
      const { s, sent } = withConsent();
      const handle = await boot();
      handle.setAdobeConsent([{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" }, personalize: { content: { val: "n" } } } }]).catch(() => {});
      expect(sent.some((v) => v.analytics_storage === "denied")).toBe(true);
      handle.push({ event: "later" });
      await new Promise((r) => setTimeout(r, 20));
      expect(s.remote.driveEvent).not.toHaveBeenCalled();
    });

    it("events pushed before any consent are not dropped on main: they are driven once consent is granted (B1 v2)", async () => {
      const s = setup();
      window.__airlockHub.consent = () => {};
      const handle = await boot({ consent: undefined, consentHold: true });
      handle.push({ event: "early" });
      await new Promise((r) => setTimeout(r, 20));
      handle.setConsent({ analytics_storage: "granted", personalization: "granted" });
      await new Promise((r) => setTimeout(r, 30));
      expect(s.remote.driveEvent).toHaveBeenCalledTimes(1);
    });

    it("a stored general=in cookie grant is published to the hub on the adopted path (N2)", async () => {
      const sent = [];
      setup();
      window.__airlockHub.consent = (v) => sent.push(v);
      document.cookie = "kndctr_ORG_AdobeOrg_identity=abc; kndctr_ORG_AdobeOrg_consent=general%3Din";
      await boot({ consent: undefined, consentHold: true });
      expect(sent.some((v) => v.analytics_storage === "granted")).toBe(true);
    });

    it("a hub-not-ready rejection becomes a hub boot error with its code (N3)", async () => {
      setup({ configSettled: vi.fn(() => Promise.reject(Object.assign(new Error("nope"), { detail: { code: "hub-not-ready" } }))) });
      await expect(boot()).rejects.toMatchObject({ code: "hub-not-ready" });
    });

    it("the session host's reconsider sends the live ref first (the Edge verdict path)", async () => {
      const { createSessionHost } = await import("../adapters/eds/session-host.js");
      const sent = [];
      const calls = [];
      const remote = { init: async () => {}, configSettled: async () => {}, reconsider: async () => { calls.push("reconsider"); }, getState: async () => ({}), driveEvent: async () => { calls.push("drive"); }, dispose: async () => {} };
      const host = createSessionHost(remote, { sendConsent: (v) => { sent.push(v); calls.push("consent"); } });
      const ref = { analytics_storage: "granted", personalization: "granted" };
      host.init({ consent: ref });
      ref.analytics_storage = "denied";
      await host.reconsider();
      expect(calls).toEqual(["consent", "reconsider"]);
      expect(sent[0]).toEqual({ analytics_storage: "denied", personalization: "granted" });
      expect(sent[0]).not.toBe(ref);
      await host.driveEvent({});
      expect(calls).not.toContain("drive");
    });
  });

  it("3c-2b-iii-b: fails closed with hub-config-mismatch when the resolved base path differs from the one the hub started with", async () => {
    const { remote } = setup();
    window.__airlockHub.edgeBasePath = "ee";
    await expect(boot({ edgeBasePath: "ee-other" })).rejects.toMatchObject({ code: "hub-config-mismatch" });
    expect(remote.init).not.toHaveBeenCalled();
  });

  it("3c-2b-iii-b: sends the chamber-file narrowing to the hub before init, and not the one the loader already sent", async () => {
    const { remote } = setup();
    const log = [];
    window.__airlockHub.edgeBasePath = "ee";
    window.__airlockHub.narrowing = { cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity", "kndctr_ORG_AdobeOrg_cluster"] };
    window.__airlockHub.consent = () => log.push("consent");
    window.__airlockHub.helloConfig = (u) => log.push(["hello-config", u]);
    remote.init.mockImplementation(async () => { log.push("init"); });
    await boot({ cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"] });
    expect(log.map((x) => (Array.isArray(x) ? x[0] : x))).toEqual(["consent", "hello-config", "init"]);
    expect(log[1][1]).toEqual({ cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"] });
  });

  it("3c-2b-iii-b N1: does not re-send a narrowing the loader's hello already carries", async () => {
    setup();
    const sent = [];
    window.__airlockHub.edgeBasePath = "ee";
    window.__airlockHub.narrowing = { cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"] };
    window.__airlockHub.helloConfig = (u) => { sent.push(u); return true; };
    await boot({ cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"] });
    expect(sent).toEqual([]);
  });

  it("3c-2b-iii-b N3: fails closed with a diagnostic when the hub's hello-config is already used", async () => {
    const { remote } = setup();
    const diags = [];
    window.__airlockHub.edgeBasePath = "ee";
    window.__airlockHub.narrowing = { cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity", "kndctr_ORG_AdobeOrg_cluster"] };
    window.__airlockHub.helloConfig = () => false;
    await expect(boot({ cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"], onDiagnostic: (d) => diags.push(d) })).rejects.toMatchObject({ code: "hub-hello-config-unavailable" });
    expect(diags.some((d) => d.kind === "hub-session" && d.disposition === "refused")).toBe(true);
    expect(remote.init).not.toHaveBeenCalled();
  });

  describe("3c-2c-a v1: the hub worker's end of life", () => {
    const withRelease = (over) => {
      const s = setup(over);
      window.__airlockHub.release = vi.fn();
      return s;
    };

    it("B1: handle.dispose() releases the hub worker once the hub answered dispose, exactly once", async () => {
      let answer;
      withRelease({ dispose: vi.fn(() => new Promise((r) => { answer = r; })) });
      const handle = await boot();
      handle.dispose();
      await new Promise((r) => setTimeout(r, 5));
      expect(window.__airlockHub.release).not.toHaveBeenCalled();
      answer();
      await new Promise((r) => setTimeout(r, 5));
      expect(window.__airlockHub.release).toHaveBeenCalledTimes(1);
      handle.dispose();
      await new Promise((r) => setTimeout(r, 5));
      expect(window.__airlockHub.release).toHaveBeenCalledTimes(1);
    });

    it("B1: a failed hub dispose still releases the hub worker", async () => {
      withRelease({ dispose: vi.fn(() => Promise.reject(new Error("gone"))) });
      const handle = await boot({ onDiagnostic: () => {} });
      handle.dispose();
      await new Promise((r) => setTimeout(r, 5));
      expect(window.__airlockHub.release).toHaveBeenCalledTimes(1);
    });

    it("N1: a base-path mismatch releases the hub worker and ends the chamber", async () => {
      const { chamber } = withRelease();
      window.__airlockHub.edgeBasePath = "other";
      await expect(boot()).rejects.toMatchObject({ code: "hub-config-mismatch" });
      expect(window.__airlockHub.release).toHaveBeenCalledTimes(1);
      expect(chamber.terminated).toBe(true);
    });

    it("N1: a hello-config refusal releases the hub worker and ends the chamber", async () => {
      const { chamber } = withRelease();
      window.__airlockHub.edgeBasePath = "ee";
      window.__airlockHub.narrowing = { cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity", "kndctr_ORG_AdobeOrg_cluster"] };
      window.__airlockHub.helloConfig = () => false;
      await expect(boot({ cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"], onDiagnostic: () => {} })).rejects.toMatchObject({ code: "hub-hello-config-unavailable" });
      expect(window.__airlockHub.release).toHaveBeenCalledTimes(1);
      expect(chamber.terminated).toBe(true);
    });
  });

  describe("3c-2c-b: setAdobeConsent through the hub", () => {
    const NO = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" }, personalize: { content: { val: "n" } } } }];
    const withHub = () => {
      const s = setup();
      const hubMsgs = [];
      let sink = null;
      Object.assign(window.__airlockHub, {
        adobeConsent: (m) => hubMsgs.push(m),
        onConsentOutcome: (fn) => { sink = fn; },
        configureEdge: vi.fn(),
        expectEdge: vi.fn(),
        consent: (v) => hubMsgs.push({ vector: v }),
      });
      return { s, hubMsgs, outcome: (m) => sink(m) };
    };

    it("the consent object goes to the hub, never straight to the chamber, and the hub's outcome settles the promise", async () => {
      const { s, hubMsgs, outcome } = withHub();
      const handle = await boot();
      const p = handle.setAdobeConsent(NO);
      const am = hubMsgs.find((m) => m.consent);
      expect(am).toBeTruthy();
      expect(s.chamber.messages.some((m) => m.type === "adobeConsent")).toBe(false);
      outcome({ id: am.id, ok: true });
      await expect(p).resolves.toBeDefined();
    });

    it("a failed outcome rejects with the hub's message", async () => {
      const { hubMsgs, outcome } = withHub();
      const handle = await boot();
      const p = handle.setAdobeConsent(NO);
      outcome({ id: hubMsgs.find((m) => m.consent).id, ok: false, message: "bad" });
      await expect(p).rejects.toThrow("bad");
    });

    it("an outcome with an unknown id settles nothing", async () => {
      const { outcome } = withHub();
      const handle = await boot();
      const p = handle.setAdobeConsent(NO);
      let done = false; p.then(() => { done = true; }, () => { done = true; });
      outcome({ id: 9999, ok: true });
      await new Promise((r) => setTimeout(r, 10));
      expect(done).toBe(false);
    });

    describe("Edge/TCF end to end: the answer the pump reads on main decides the vector", () => {
      const TCF = [{ standard: "IAB TCF", version: "2.0", value: "CPA", gdprApplies: true }];
      const PENDING = { analytics_storage: "pending", personalization: "pending" };
      const answer = (v) => JSON.stringify({ handle: [{ type: "state:store", payload: [{ key: "kndctr_ORG_AdobeOrg_consent", value: v, maxAge: 1 }] }] });
      const run = async (verdict) => {
        const { s, hubMsgs, outcome } = withHub();
        const handle = await boot({ consent: PENDING });
        const p = handle.setAdobeConsent(TCF).catch(() => {});
        await new Promise((r) => setTimeout(r, 5));
        const registered = window.__airlockHub.expectEdge.mock.calls.at(-1);
        const { onEdgeResponse } = window.__airlockHub.configureEdge.mock.calls[0][0];
        const before = hubMsgs.filter((m) => m.vector).length;
        onEdgeResponse({ request: { body: JSON.stringify({ consent: TCF }) }, ok: true, body: answer(verdict) });
        await new Promise((r) => setTimeout(r, 5));
        const am = hubMsgs.find((m) => m.consent);
        outcome({ id: am.id, ok: true });
        await p;
        return { registered, vectors: hubMsgs.filter((m) => m.vector).slice(before).map((m) => m.vector), s };
      };

      it("main registers the TCF array with the pump before the hub can see the request", async () => {
        const { registered } = await run("general=in");
        expect(registered[0]).toEqual([TCF]);
      });

      it("an Edge answer of general=in grants the vector sent to the hub", async () => {
        const { vectors } = await run("general=in");
        expect(vectors.at(-1)).toMatchObject({ analytics_storage: "granted" });
      });

      it("an Edge answer of general=out denies it", async () => {
        const { vectors } = await run("general=out");
        expect(vectors.at(-1)).toMatchObject({ analytics_storage: "denied" });
      });

      it("a failed exempt request leaves consent pending and sends no grant", async () => {
        const { hubMsgs } = withHub();
        const diags = [];
        const handle = await boot({ consent: PENDING, onDiagnostic: (d) => diags.push(d) });
        handle.setAdobeConsent(TCF).catch(() => {});
        await new Promise((r) => setTimeout(r, 5));
        const { onEdgeResponse } = window.__airlockHub.configureEdge.mock.calls[0][0];
        onEdgeResponse({ request: { body: JSON.stringify({ consent: TCF }) }, ok: false, body: "" });
        await new Promise((r) => setTimeout(r, 5));
        expect(diags.some((d) => d.disposition === "consent-request-failed")).toBe(true);
        expect(hubMsgs.some((m) => m.vector && m.vector.analytics_storage === "granted")).toBe(false);
      });
    });

    it("N4: a refused Edge declaration is reported, not silent", async () => {
      withHub();
      window.__airlockHub.configureEdge = vi.fn(() => false);
      const diags = [];
      await boot({ onDiagnostic: (d) => diags.push(d) });
      expect(diags.some((d) => d.disposition === "edge-consent-unavailable")).toBe(true);
    });

    it("the pump is given the connector's edge declaration and a response sink", async () => {
      withHub();
      await boot();
      const arg = window.__airlockHub.configureEdge.mock.calls[0][0];
      expect(arg.consentEdge).toBeTruthy();
      expect(typeof arg.onEdgeResponse).toBe("function");
    });
  });
});
