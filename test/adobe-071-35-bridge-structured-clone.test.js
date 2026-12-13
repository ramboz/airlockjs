// 071-35 (R-G of 071-26, 071-29 bridge items): the stock-shaped alloy("sendEvent") bridge hands Alloy the validated `personalization`
// values as the caller passed them (structuredClone, falling back to the JSON copy where stock accepts what structuredClone rejects),
// and forwards a non-object `personalization` and unknown top-level options so Alloy's own validation rejects the call, as stock does.
// Claim boundary: the options the bridge hands to its handle and the connector hands to Alloy's `sendEvent` (a fake Alloy applying the
// carried stock rules: boolean flags, an `isObject` personalization/decisionContext, no unknown top-level options). No real-SDK claim.
// R-* tests are RED at 2fed2648 (by assertion); G-* tests are green before and after.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { bootAlloy, createAlloyCommandBridge } from "../adapters/eds/index.js";

const quiet = { onDiagnostic: () => {} };
const fakeHandle = () => {
  const sent = [];
  const handle = { sendEvent: vi.fn(async (e) => { sent.push(e); return {}; }), push: vi.fn(), setConsent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), subscribeRulesetItems: vi.fn() };
  return { handle, sent };
};
const bridge = () => { const h = fakeHandle(); return { ...h, alloy: createAlloyCommandBridge(h.handle, quiet) }; };
const rejection = async (p) => { try { await p; } catch (e) { return e; } return undefined; };

describe("071-35 bridge: personalization values reach the handle as passed", () => {
  it("R35-1: a Date as decisionContext or nested in it stays a Date; NaN and Infinity inside decisionContext stay numbers", async () => {
    const { alloy, sent } = bridge();
    const when = new Date(0);
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: when } });
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: { at: when, n: NaN, i: Infinity, u: [undefined] } } });
    expect(sent[0].personalization.decisionContext).toBeInstanceOf(Date);
    const dc = sent[1].personalization.decisionContext;
    expect(dc.at).toBeInstanceOf(Date);
    expect(dc.n).toBeNaN();
    expect(dc.i).toBe(Infinity);
    expect(dc.u).toHaveLength(1);
    expect(dc.u[0]).toBeUndefined();
    expect(Object.keys(dc)).toEqual(["at", "n", "i", "u"]);
  });

  it("R35-2 and R35-9: a function or Symbol as a flag, decisionScopes or surfaces rejects with DataCloneError; hook and handle never run", async () => {
    for (const key of ["defaultPersonalizationEnabled", "sendDisplayEvent", "includeRenderedPropositions", "decisionScopes", "surfaces"]) {
      for (const bad of [() => 1, Symbol("s")]) {
        const { alloy, sent, handle } = bridge();
        const hook = vi.fn();
        await alloy("configure", { onBeforeEventSend: hook });
        const err = await rejection(alloy("sendEvent", { xdm: {}, personalization: { [key]: bad } }));
        expect(err, key).toBeDefined();
        expect(err.name).toBe("DataCloneError");
        expect(hook).not.toHaveBeenCalled();
        expect(sent).toHaveLength(0);
        expect(handle.push).not.toHaveBeenCalled();
      }
    }
  });

  it("R35-3: NaN and Infinity as a flag or a scope or surface entry reach the handle as numbers", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, personalization: { sendDisplayEvent: NaN, includeRenderedPropositions: Infinity, surfaces: [NaN], decisionScopes: [Infinity] } });
    const p = sent[0].personalization;
    expect(p.sendDisplayEvent).toBeNaN();
    expect(p.includeRenderedPropositions).toBe(Infinity);
    expect(p.surfaces[0]).toBeNaN();
    expect(p.decisionScopes[0]).toBe(Infinity);
  });

  it("R35-4: a string, number, boolean, falsy, BigInt or array personalization is forwarded as given", async () => {
    for (const v of ["abc", "", 5, 0, false, NaN, 1n, [], ["a"]]) {
      const { alloy, sent } = bridge();
      await alloy("sendEvent", { xdm: {}, personalization: v });
      expect(sent).toHaveLength(1);
      expect("personalization" in sent[0], String(v)).toBe(true);
      expect(sent[0].personalization).toStrictEqual(v);
    }
  });

  it("R35-8: BigInt and a cycle inside decisionContext are cloned and the call resolves; a BigInt flag is forwarded for Alloy to reject", async () => {
    const { alloy, sent } = bridge();
    const cyc = { k: 1 };
    cyc.self = cyc;
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: { big: 5n, cyc } } });
    const dc = sent[0].personalization.decisionContext;
    expect(dc.big).toBe(5n);
    expect(dc.cyc.self).toBe(dc.cyc);
    await alloy("sendEvent", { xdm: {}, personalization: { sendDisplayEvent: 1n } });
    expect(sent[1].personalization.sendDisplayEvent).toBe(1n);
  });

  it("R35-5: unknown top-level options are forwarded in unknownOptions; a function or Symbol value rejects with DataCloneError", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, foo: 1, bar: { n: NaN }, event: "x", viewCacheWarm: true, viewCacheCold: true, decisionScopes: ["web://a"] });
    expect(sent[0].unknownOptions).toBeDefined();
    expect(sent[0].unknownOptions.foo).toBe(1);
    expect(sent[0].unknownOptions.bar.n).toBeNaN();
    expect(sent[0].unknownOptions.event).toBe("x");
    expect(sent[0].unknownOptions.viewCacheWarm).toBe(true);
    expect(sent[0].unknownOptions.viewCacheCold).toBe(true);
    expect(Object.keys(sent[0].unknownOptions).sort()).toEqual(["bar", "event", "foo", "viewCacheCold", "viewCacheWarm"]);
    expect(sent[0].event).toBe("page_view");
    expect(sent[0].viewCacheWarm).toBeUndefined();
    for (const bad of [() => 1, Symbol("s")]) {
      const h = bridge();
      const err = await rejection(h.alloy("sendEvent", { xdm: {}, foo: bad }));
      expect(err).toBeDefined();
      expect(err.name).toBe("DataCloneError");
      expect(h.sent).toHaveLength(0);
    }
  });
});

describe("071-35 bridge guards (green before and after)", () => {
  it("G35-a: valid plain-JSON personalization is deeply equal with the same key order; no unknownOptions field", async () => {
    const { alloy, sent } = bridge();
    const pzn = { surfaces: ["web://a#b"], foo: 1, decisionScopes: ["s1", "s2"], decisionContext: { z: 1, a: { b: [1, "x", null, true] } }, defaultPersonalizationEnabled: true, sendDisplayEvent: false, includeRenderedPropositions: true };
    await alloy("sendEvent", { xdm: {}, personalization: pzn });
    expect(sent[0].personalization).toStrictEqual(pzn);
    expect(Object.keys(sent[0].personalization)).toEqual(Object.keys(pzn));
    expect(Object.keys(sent[0].personalization.decisionContext)).toEqual(["z", "a"]);
    expect("unknownOptions" in sent[0]).toBe(false);
  });

  it("G35-b: xdm and data keep the JSON copy (a Date is a string at the hook)", async () => {
    const { alloy } = bridge();
    const seen = [];
    await alloy("configure", { onBeforeEventSend: (c) => { seen.push({ xdm: c.xdm, data: c.data }); } });
    await alloy("sendEvent", { xdm: { at: new Date(0) }, data: { at: new Date(0) } });
    expect(typeof seen[0].xdm.at).toBe("string");
    expect(typeof seen[0].data.at).toBe("string");
  });

  it("G35-c: undefined and null personalization are not forwarded; the decisionScopes array copy and null drop are unchanged (the non-array drop is superseded by 071-39)", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, personalization: undefined, decisionScopes: ["a"] });
    await alloy("sendEvent", { xdm: {}, personalization: null, decisionScopes: null });
    expect("personalization" in sent[0]).toBe(false);
    expect(sent[0].decisionScopes).toEqual(["a"]);
    expect("personalization" in sent[1]).toBe(false);
    expect("decisionScopes" in sent[1]).toBe(false);
  });

  it("G35-d: edgeConfigOverrides, datasetId, renderDecisions and documentUnloading handling is unchanged", async () => {
    const diag = [];
    const h = fakeHandle();
    const alloy = createAlloyCommandBridge(h.handle, { onDiagnostic: (r) => diag.push(r) });
    await alloy("sendEvent", { xdm: {}, edgeConfigOverrides: { a: 1 }, datasetId: "d", documentUnloading: true });
    expect(diag.some((r) => r.option === "edgeConfigOverrides")).toBe(false); // the handle diagnoses a drop (bug 011)
    expect(h.sent[0].edgeConfigOverrides).toEqual({ a: 1 });
    expect(h.sent[0].datasetId).toBe("d");
    expect(h.sent[0].documentUnloading).toBe(true);
    expect(h.sent[0].renderDecisions).toBe(false);
    expect("unknownOptions" in h.sent[0]).toBe(false);
  });

  it("G35-e: applyPropositions, subscribeRulesetItems and an unknown command receive their options unchanged", async () => {
    const { alloy, handle } = bridge();
    const opts = { propositions: [{ id: 1 }], foo: () => 1 };
    await alloy("applyPropositions", opts);
    expect(handle.applyPropositions).toHaveBeenCalledWith(opts);
    const sub = { a: 1 };
    await alloy("subscribeRulesetItems", sub);
    expect(handle.subscribeRulesetItems).toHaveBeenCalledWith(sub);
    await alloy("someCommand", sub);
    expect(handle.command).toHaveBeenCalledWith("someCommand", sub);
  });

  it("R35-7 / G35-h / G35-k: functions, Symbols and Proxies fall back to the JSON copy and resolve as today", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: { f() {}, s: Symbol("s"), k: 1, m: new Map([[1, 2]]), d: new Set([1]), c: new (class X { constructor() { this.p = 2; } })() } } });
    const dc = sent[0].personalization.decisionContext;
    expect(dc.k).toBe(1);
    expect("f" in dc).toBe(false);
    expect("s" in dc).toBe(false);
    expect(dc.c).toEqual({ p: 2 });

    await alloy("sendEvent", { xdm: {}, personalization: new Proxy({ decisionContext: { k: 2 } }, {}) });
    expect(sent[1].personalization.decisionContext).toEqual({ k: 2 });
    await alloy("sendEvent", { xdm: {}, personalization: { decisionContext: new Proxy({ k: 3 }, {}) } });
    expect(sent[2].personalization.decisionContext).toEqual({ k: 3 });
    await alloy("sendEvent", { xdm: {}, personalization: { decisionScopes: new Proxy(["a"], {}), surfaces: new Proxy(["web://x"], {}) } });
    expect(sent[3].personalization.decisionScopes).toEqual(["a"]);
    expect(sent[3].personalization.surfaces).toEqual(["web://x"]);

    // 071-45: stock rejects a function or Symbol decisionContext or personalization.
    for (const v of [() => 1, Symbol("s")]) {
      await expect(alloy("sendEvent", { xdm: {}, personalization: { decisionContext: v } })).rejects.toBeDefined();
      await expect(alloy("sendEvent", { xdm: {}, personalization: v })).rejects.toBeDefined();
    }
    expect(sent).toHaveLength(4);
  });

  it("G35-l / G35-i: unvalidated nested keys that are functions, Symbols or undefined are dropped; the rest of personalization is intact", async () => {
    const { alloy, sent } = bridge();
    await alloy("sendEvent", { xdm: {}, personalization: { foo() {}, sym: Symbol("s"), u: undefined, keep: 1, decisionContext: { k: 1 } } });
    expect(sent[0].personalization).toEqual({ keep: 1, decisionContext: { k: 1 } });
    expect("foo" in sent[0].personalization).toBe(false);
    expect("sym" in sent[0].personalization).toBe(false);
    expect("u" in sent[0].personalization).toBe(false);
    await alloy("sendEvent", { xdm: {}, personalization: { n: 7, big: undefined } });
    expect(sent[1].personalization).toEqual({ n: 7 });
  });
});

// Connector level: a fake Alloy applying the carried stock rules to the options it receives.
const KNOWN = new Set(["xdm", "data", "type", "documentUnloading", "decisionScopes", "personalization", "renderDecisions", "edgeConfigOverrides", "datasetId"]);
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function validatingAlloy() {
  const calls = [];
  const fn = vi.fn((command, options) => {
    calls.push({ command, options });
    if (command === "sendEvent") {
      for (const k of Object.keys(options || {})) if (!KNOWN.has(k)) return Promise.reject(new Error(`unknown option ${k}`));
      const p = options.personalization;
      if (p !== undefined && p !== null) {
        if (!isObj(p)) return Promise.reject(new Error("personalization must be an object"));
        for (const k of ["defaultPersonalizationEnabled", "sendDisplayEvent", "includeRenderedPropositions"]) if (p[k] != null && typeof p[k] !== "boolean") return Promise.reject(new Error(`${k} must be a boolean`));
        if (p.decisionContext != null && !isObj(p.decisionContext)) return Promise.reject(new Error("decisionContext must be an object"));
      }
      fn.sent += 1;
    }
    return Promise.resolve();
  });
  fn.calls = calls;
  fn.sent = 0;
  return fn;
}
const baseConfig = () => ({ datastreamId: "00000000-0000-0000-0000-000000000000", orgId: "SPIKE@AdobeOrg" });
const event = (xdmType, params = {}) => ({
  seq: 1, type: "page_view", ts: 10,
  params: { page_location: "https://airlock.example/", page_title: "airlock", xdm: { eventType: xdmType, web: { webPageDetails: { name: "p" } } }, ...params },
  payload: {}, snapshot: {},
});
const run = async (config, ...events) => {
  const alloy = validatingAlloy();
  const connector = createAlloyConnector({ ...baseConfig(), alloy, ...config });
  await connector.init({});
  const outcomes = [];
  for (const e of events) { try { outcomes.push({ ok: true, value: await connector.handle(e) }); } catch (err) { outcomes.push({ ok: false, error: err }); } }
  return { alloy, outcomes, options: alloy.calls.filter((c) => c.command === "sendEvent").map((c) => c.options) };
};

describe("071-35 connector: a non-object personalization reaches Alloy as given in every branch", () => {
  const BAD = ["abc", 5, false, 0, "", ["a"]];
  const branches = {
    plain: (v) => [{}, event("decisioning.propositionFetch", { personalization: v })],
    notification: (v) => [{}, event("decisioning.propositionDisplay", { personalization: v })],
    "notification with query": (v) => [{}, event("decisioning.propositionDisplay", { decisionScopes: ["web://s"], personalization: v })],
    viewCacheCold: (v) => [{}, event("decisioning.propositionFetch", { personalization: v, viewCacheCold: true })],
    "boot scopes without __view__": (v) => [{ decisionScopes: ["web://s"] }, event("decisioning.propositionFetch", { personalization: v })],
  };
  for (const [name, build] of Object.entries(branches)) {
    it(`R35-4 (${name}): rejected by Alloy, nothing sent, value never re-objectified or dropped`, async () => {
      for (const v of BAD) {
        const [config, ev] = build(v);
        const { alloy, outcomes, options } = await run(config, ev);
        expect(outcomes[0].ok, String(JSON.stringify(v))).toBe(false);
        expect(alloy.sent).toBe(0);
        expect(options).toHaveLength(1);
        expect(options[0].personalization).toStrictEqual(v);
      }
    });
  }
});

describe("071-35 connector: unknownOptions", () => {
  it("R35-5: a genuinely unknown option reaches Alloy and the call is rejected; event, viewCacheWarm and viewCacheCold are unknown too", async () => {
    for (const unknownOptions of [{ foo: 1 }, { event: "x" }, { viewCacheWarm: true }, { viewCacheCold: true }]) {
      const { alloy, outcomes, options } = await run({}, event("decisioning.propositionFetch", { unknownOptions }));
      expect(outcomes[0].ok, JSON.stringify(unknownOptions)).toBe(false);
      expect(alloy.sent).toBe(0);
      expect(options[0]).toMatchObject(unknownOptions);
    }
  });

  it("R35-6: host-owned and known keys never come from unknownOptions", async () => {
    const plain = await run({ decisionScopes: ["web://s"] }, event("decisioning.propositionFetch", {}));
    for (const unknownOptions of [{ edgeConfigOverrides: { datastreamId: "x" } }, { decisionScopes: ["web://evil"] }, { personalization: { surfaces: ["web://evil"] } }, { xdm: { a: 1 } }, { data: { a: 1 } }, { documentUnloading: true }, { datasetId: "x" }, { renderDecisions: true }, { type: "t" }]) {
      const { outcomes, options } = await run({ decisionScopes: ["web://s"] }, event("decisioning.propositionFetch", { unknownOptions }));
      expect(outcomes[0].ok, JSON.stringify(unknownOptions)).toBe(true);
      expect(options[0]).toStrictEqual(plain.options[0]);
    }
    const mixed = await run({}, event("decisioning.propositionFetch", { unknownOptions: { edgeConfigOverrides: { a: 1 }, foo: 1 } }));
    expect(mixed.options[0].foo).toBe(1);
    expect("edgeConfigOverrides" in mixed.options[0]).toBe(false);
    expect(mixed.outcomes[0].ok).toBe(false);
  });

  it("R35-6: an own __proto__ key in unknownOptions cannot set the options prototype; Alloy sees it as an unknown key and rejects", async () => {
    const smuggled = JSON.parse('{"__proto__":{"edgeConfigOverrides":{"datastreamId":"x"},"personalization":{"surfaces":["web://evil"]}}}');
    const { outcomes, options } = await run({}, event("decisioning.propositionFetch", { unknownOptions: smuggled }));
    expect(Object.getPrototypeOf(options[0])).toBe(Object.prototype);
    expect(options[0].edgeConfigOverrides).toBeUndefined();
    expect(options[0].personalization).toBeUndefined();
    expect(Object.keys(options[0])).toContain("__proto__");
    expect(outcomes[0].ok).toBe(false);
  });

  it("R35-6: a non-plain-object unknownOptions is ignored", async () => {
    for (const v of ["abc", 5, ["a"], null]) {
      const { outcomes } = await run({}, event("decisioning.propositionFetch", { unknownOptions: v }));
      expect(outcomes[0].ok).toBe(true);
    }
  });
});

describe("071-35 connector guards (green before and after)", () => {
  it("G35-f / G35-g: object personalization keeps its 071-26, 071-29 and 071-30 shapes", async () => {
    const n = await run({}, event("decisioning.propositionDisplay"), event("decisioning.propositionDisplay", { personalization: { decisionContext: { k: "v" }, sendDisplayEvent: true } }));
    expect(n.options[0].personalization).toStrictEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false });
    expect(n.options[1].personalization).toStrictEqual({ defaultPersonalizationEnabled: false, sendDisplayEvent: false, decisionContext: { k: "v" } });
    const bad = await run({}, event("decisioning.propositionFetch", { personalization: { sendDisplayEvent: "yes" } }));
    expect(bad.outcomes[0].ok).toBe(false);
    const q = await run({}, event("decisioning.propositionDisplay", { decisionScopes: ["web://s"], personalization: { sendDisplayEvent: true } }));
    expect(q.options[0].personalization.sendDisplayEvent).toBe(false);
    const cold = await run({}, event("decisioning.propositionFetch", { personalization: { sendDisplayEvent: false }, viewCacheCold: true }));
    expect(cold.options[0].personalization).toStrictEqual({ sendDisplayEvent: false, defaultPersonalizationEnabled: true });
    const none = await run({}, event("decisioning.propositionFetch", { personalization: null }));
    expect(none.outcomes[0].ok).toBe(true);
  });
});

// End to end through bootAlloy with a fake Worker: the event message the chamber receives.
const DS = "12345678-1234-1234-1234-123456789012";
const OPEN = { analytics_storage: "granted", personalization: "granted" };
class Worker {
  constructor() { this.handlers = []; this.messages = []; Worker.last = this; }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "event") setTimeout(() => this.emit({ type: "result", summary: { booted: true, dropped: [] }, ready: [] }), 0);
  }
}

describe("071-35 through bootAlloy", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("window", { location: { replace: vi.fn() } });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), getElementById: () => null });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200, statusText: "OK", headers: { get: () => "application/json" }, text: async () => "{}" })));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const boot = () => bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: OPEN, renderDecisions: false });
  const eventMessages = () => Worker.last.messages.filter((m) => m.type === "event");

  it("R35-1 end to end: a Date decisionContext and a non-object personalization reach the chamber event message as passed", async () => {
    const handle = await boot();
    const alloy = createAlloyCommandBridge(handle, quiet);
    await alloy("sendEvent", { xdm: { eventType: "decisioning.propositionDisplay" }, personalization: { decisionContext: { at: new Date(0) } } });
    await alloy("sendEvent", { xdm: { eventType: "decisioning.propositionFetch" }, personalization: "abc" });
    const [a, b] = eventMessages();
    expect(a.event.params.personalization.decisionContext.at).toBeInstanceOf(Date);
    expect(b.event.params.personalization).toBe("abc");
  });

  it("R35-6 end to end: a page viewCacheWarm option rides unknownOptions and never sets the host's cache hint", async () => {
    const handle = await boot();
    const alloy = createAlloyCommandBridge(handle, quiet);
    await alloy("sendEvent", { xdm: { eventType: "decisioning.propositionFetch" }, viewCacheWarm: true, foo: 1 });
    const [m] = eventMessages();
    expect(m.event.params.viewCacheWarm).toBeUndefined();
    expect(m.event.params.unknownOptions).toEqual({ viewCacheWarm: true, foo: 1 });
  });
});
