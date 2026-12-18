import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createMartech } from "../adapters/eds/martech.js";

// Slice 072-02: `martechConfig.airlock.reservedPlacements` reaches `bootAlloy` unchanged (AC1), the eager
// `renderDecisions:false` fetch fills a reserved hero exactly once through its handle while an unreserved block keeps
// the `applyPropositions` path (AC2, AC3). AC2 runs through the real `bootAlloy` over a fake Worker (SYNTHETIC answers,
// no live network, no acceptance credit); AC1 and the omitted-key case use the `opts.boot` seam.
const DS = "12345678-1234-1234-1234-123456789012";
const CFG = { orgId: "ORG@AdobeOrg", datastreamId: DS };
const AIRLOCK = { bundleUrl: "https://airlock.example/alloy.js" };
const NS = "https://ns.adobe.com/personalization/";
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const HERO = "hero-scope";
const html = (id, content) => ({ id: `${id}-h`, schema: `${NS}html-content-item`, data: { content } });
const domAction = (id) => ({ id: `${id}-d`, schema: `${NS}dom-action`, data: { type: "setHtml", selector: "#xt", content: "xt" } });
const prop = (id, scope, items) => ({ id, scope, scopeDetails: { decisionProvider: "TGT", activity: { id: `act-${id}` } }, items });
const advance = (ms = 30) => vi.advanceTimersByTimeAsync(ms);
const mockHandle = () => ({
  sendEvent: vi.fn(async () => ({ propositions: [], decisions: [] })),
  applyPropositions: vi.fn(async () => ({ propositions: [] })),
  command: vi.fn(async () => ({})),
  setConsent: vi.fn(),
  setAdobeConsent: vi.fn(async () => ({})),
});
const reserve = (scope = HERO) => { const fill = vi.fn(); return { fill, map: { [scope]: Promise.resolve({ id: `r-${scope}`, fill, release() {} }) } }; };

describe("072-02 AC1 and AC5: the pass-through (opts.boot seam)", () => {
  it("forwards the reserved map to boot unchanged (same object) and accepts the key", async () => {
    const boot = vi.fn(async () => mockHandle());
    const { map } = reserve();
    await createMartech(undefined, { boot, onDiagnostic() {} }).initMartech(CFG, { airlock: { ...AIRLOCK, reservedPlacements: map } });
    expect(boot.mock.calls[0][0].reservedPlacements).toBe(map);
    expect(boot.mock.calls[0][0].bundleUrl).toBe(AIRLOCK.bundleUrl);
  });

  it("an omitted key leaves boot options without reservedPlacements and rejects unknown airlock keys as before", async () => {
    const boot = vi.fn(async () => mockHandle());
    await createMartech(undefined, { boot, onDiagnostic() {} }).initMartech(CFG, { airlock: AIRLOCK });
    expect("reservedPlacements" in boot.mock.calls[0][0]).toBe(false);
    await expect(createMartech(undefined, { boot, onDiagnostic() {} }).initMartech(CFG, { airlock: { ...AIRLOCK, consent: {} } })).rejects.toThrow(/airlock\.consent is not allowed/);
  });

  it("rejects a reservedPlacements that is not an object map", async () => {
    const boot = vi.fn(async () => mockHandle());
    await expect(createMartech(undefined, { boot, onDiagnostic() {} }).initMartech(CFG, { airlock: { ...AIRLOCK, reservedPlacements: "hero" } })).rejects.toThrow(/reservedPlacements/);
  });

  it("AC3: with no reserve, the eager fetch still renders DOM actions through applyPropositions (stock behaviour)", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { prerendering: false, body: { style: {} }, querySelector: (sel) => (sel.includes("block-status") ? {} : null), querySelectorAll: () => [], addEventListener: () => {} });
    vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} });
    try {
      const xt = prop("xt1", "__view__", [domAction("xt1")]);
      const handle = mockHandle();
      handle.sendEvent = vi.fn(async () => ({ propositions: [xt], decisions: [] }));
      const m = createMartech(handle, { onDiagnostic() {} });
      await m.initMartech(CFG, {});
      const eager = m.martechEager();
      await advance(50);
      await eager;
      await advance(50);
      expect(handle.applyPropositions).toHaveBeenCalledTimes(1);
      expect(handle.applyPropositions.mock.calls[0][0].propositions.map((p) => p.id)).toEqual(["xt1"]);
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
  it("a reserved handle that is still pending does not delay applyPropositions for the unreserved placements", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { prerendering: false, body: { style: {} }, querySelector: (sel) => (sel.includes("block-status") ? {} : null), querySelectorAll: () => [], addEventListener: () => {} });
    vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} });
    try {
      let release;
      const fill = vi.fn();
      const map = { [HERO]: new Promise((r) => { release = r; }) };
      const handle = mockHandle();
      handle.sendEvent = vi.fn(async () => ({ propositions: [prop("hero1", HERO, [html("hero1", "<b>hero</b>")]), prop("xt1", "__view__", [domAction("xt1")])], decisions: [] }));
      const m = createMartech(handle, { onDiagnostic() {} });
      await m.initMartech(CFG, { airlock: { reservedPlacements: map } });
      const eager = m.martechEager();
      await advance(50);
      expect(handle.applyPropositions).toHaveBeenCalledTimes(1);
      expect(handle.applyPropositions.mock.calls[0][0].propositions.map((p) => p.id)).toEqual(["xt1"]);
      release({ id: "r", fill, release() {} });
      await advance(50);
      await eager;
      expect(fill).toHaveBeenCalledWith("<b>hero</b>");
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
});

describe("072-02 AC2 and AC3: eager routing through the real bootAlloy (fake Worker)", () => {
  let responseBody;
  let worker;
  class W {
    constructor() { this.handlers = []; this.messages = []; this.n = 0; this.pending = null; worker = this; }
    addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
    removeEventListener() {}
    terminate() {}
    emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
    postMessage(m) {
      this.messages.push(m);
      if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
      if (m.type === "adobeConsent") setTimeout(() => this.emit({ type: "consent-outcome", id: m.id, ok: true }), 0);
      if (m.type === "event") {
        const answer = () => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] });
        const xdm = (m.event.params && m.event.params.xdm) || {};
        if (xdm.eventType === "decisioning.propositionDisplay" || xdm.eventType === "web.webpagedetails.pageViews") { setTimeout(answer, 0); return; }
        this.pending = answer;
        this.n += 1;
        this.emit({ type: "intercepted-fetch", id: `f${this.n}`, url: `${INTERACT}?configId=${DS}`, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [] } } }] }) });
      }
      if (m.type === "intercepted-fetch-response" && m.status !== 0 && this.pending) {
        const f = this.pending; this.pending = null;
        const props = JSON.parse(responseBody).handle[0].payload;
        setTimeout(() => { this.emit({ type: "decisions", decisions: props.map((p) => ({ scope: p.scope, content: p })) }); f(); }, 0);
      }
    }
  }
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", W);
    vi.stubGlobal("location", { href: "https://site.example/p", hostname: "site.example", pathname: "/p", search: "" });
    vi.stubGlobal("window", { location: globalThis.location });
    vi.stubGlobal("document", { prerendering: false, body: { style: {} }, cookie: "", documentElement: {}, createElement: () => ({}), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => responseBody })));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const run = async (props, reservedPlacements, personalizationTimeout = 1000) => {
    responseBody = JSON.stringify({ handle: [{ type: "personalization:decisions", payload: props }] });
    const diags = [];
    const m = createMartech(undefined, { onDiagnostic: (d) => diags.push(d) });
    const booted = m.initMartech(CFG, { airlock: { ...AIRLOCK, ...(reservedPlacements ? { reservedPlacements } : {}) }, decisionScopes: [HERO], personalizationTimeout });
    await advance(5);
    await booted;
    const consent = m.updateUserConsent({ collect: true, personalize: true });
    await advance(5);
    await consent;
    const eager = m.martechEager();
    await advance(200);
    await eager;
    await advance(200);
    return { m, diags };
  };

  it("fills the reserved hero exactly once from the renderDecisions:false fetch and leaves the XT block to applyPropositions", async () => {
    const { fill, map } = reserve();
    const hero = prop("hero1", HERO, [html("hero1", "<b>hero</b>")]);
    const xt = prop("xt1", "__view__", [domAction("xt1")]);
    const { diags } = await run([hero, xt], map);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(fill).toHaveBeenCalledWith("<b>hero</b>");
    const rendered = worker.messages.filter((x) => JSON.stringify(x).includes("applyPropositions") && JSON.stringify(x).includes("hero1"));
    expect(rendered).toEqual([]);
    expect(diags.filter((d) => d.kind === "decisions" && d.disposition === "dropped")).toEqual([]);
  });

  it("an html proposition whose scope has no reserve is not rendered and not diagnosed by the library (stock behaviour)", async () => {
    const hero = prop("hero1", HERO, [html("hero1", "<b>hero</b>")]);
    const { fill, map } = reserve("other-scope");
    const { diags } = await run([hero], map);
    expect(fill).not.toHaveBeenCalled();
    expect(diags.filter((d) => d.kind === "decisions")).toEqual([]);
  });

  it("a reserved scope with no html item is dropped with a diagnostic, never filled", async () => {
    const { fill, map } = reserve();
    const { diags } = await run([prop("hero1", HERO, [domAction("hero1")])], map);
    expect(fill).not.toHaveBeenCalled();
    expect(diags.some((d) => d.kind === "decisions" && d.disposition === "dropped" && d.scope === HERO)).toBe(true);
  });
  it("a reserved handle whose fill throws is dropped with a diagnostic and does not reject the eager path", async () => {
    const fill = vi.fn(() => { throw new Error("boom"); });
    const map = { [HERO]: Promise.resolve({ id: "r", fill, release() {} }) };
    const { diags } = await run([prop("hero1", HERO, [html("hero1", "<b>hero</b>")]), prop("xt1", "__view__", [domAction("xt1")])], map);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(diags.some((d) => d.kind === "decisions" && d.disposition === "dropped" && d.scope === HERO && /threw/.test(d.reason))).toBe(true);
    expect(diags.some((d) => d.kind === "apply-propositions-failed")).toBe(false);
  });

});
