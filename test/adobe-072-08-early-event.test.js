// 072-08 S6f f-4b stage 4: the hub-fired first request. The head declares the propositions fetch; core claims the hub's request only for the very descriptor
// and stock context it declared, and drives its own for anything else. Test doubles only; nothing is sent.
import { describe, it, expect, vi, afterEach } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createLibraryAlloyBridge } from "../adapters/eds/alloy-bridge.js";
import { buildEarlyInit, canonical, firstEventOf } from "../adapters/eds/early-init.js";
import { collectEarlyStock } from "../adapters/eds/early-context.js";

import { createMartech } from "../adapters/eds/martech.js";
import { readFileSync } from "node:fs";
import { WEB_SDK_CONFIG, MARTECH_CONFIG, AIRLOCK_URLS, RESERVE_CONFIG } from "../demos/eds-target/scripts/demo-config.js";

const html = readFileSync(new URL("../demos/eds-target/index.html", import.meta.url), "utf8");
const headOptions = () => new Function(`return (${/window\.__airlockEarly = (\{ v: 1, options: \{[\s\S]*?\} \});/.exec(html)[1]})`)().options;

const DS = "12345678-1234-1234-1234-123456789012";
const ORG = "ORG@AdobeOrg";
const SCOPES = ["hero", "offer"];
const OPEN = { analytics_storage: "granted", personalization: "granted" };

describe("the declared first event", () => {
  it("is exactly what the real bridge and core build for martech's propositions fetch", async () => {
    const seen = [];
    const alloy = createLibraryAlloyBridge({ push: (e) => seen.push(e), sendEvent: async (e) => { seen.push(e); return {}; } }, { onDiagnostic() {} });
    await alloy("sendEvent", { type: "decisioning.propositionFetch", renderDecisions: false, personalization: { sendDisplayEvent: false, decisionScopes: SCOPES } });
    const { event: name, ...params } = seen[0];
    expect(canonical({ type: name, params })).toBe(firstEventOf(SCOPES).fp);
  });
  it("R6: a firstEvent without an explicit payloadDenylist (even []) is refused", () => {
    const { payloadDenylist: _d, ...o } = { ...headOptions(), firstEvent: "propositionFetch" };
    expect(buildEarlyInit(o).ok).toBe(false);
    expect(buildEarlyInit({ ...o, payloadDenylist: [], payloadDenylistOverride: null }).ok).toBe(true);
  });
  it("R11: a firstEvent without a declared payloadDenylistOverride (null = the built-in list) is refused; null keys like core's absent one", () => {
    const o = { ...headOptions(), firstEvent: "propositionFetch" };
    const { payloadDenylistOverride: _p, ...bare } = o;
    expect(buildEarlyInit(bare).ok).toBe(false);
    const a = buildEarlyInit({ ...o, payloadDenylistOverride: null });
    expect(a.ok).toBe(true);
    expect(a.denylist.payloadDenylistOverride).toBeUndefined();
    expect(buildEarlyInit({ ...o, payloadDenylistOverride: false }).key).not.toBe(a.key);
  });
  it("is declared only by firstEvent: propositionFetch, and any other value is refused", () => {
    const o = { bundleUrl: "https://s.test/a.js", orgId: ORG, datastreamId: DS, edgeDomain: "edge.example.net", decisionScopes: SCOPES, payloadDenylist: [], payloadDenylistOverride: null };
    expect(buildEarlyInit(o).event).toBeNull();
    expect(buildEarlyInit({ ...o, firstEvent: "propositionFetch" }).event.fp).toBe(firstEventOf(SCOPES).fp);
    expect(buildEarlyInit({ ...o, firstEvent: "page_view" }).ok).toBe(false);
  });
  it("the head collector says an empty page has an empty fingerprint, never a failure", () => {
    expect(collectEarlyStock(["web"], { location: { href: "https://a.test/", origin: "https://a.test", protocol: "https:", host: "a.test", hostname: "a.test" }, document: { referrer: "" } }).context).toBeTypeOf("object");
  });
});

describe("core claims the hub-fired first request", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const FETCH = { event: "page_view", xdm: { eventType: "decisioning.propositionFetch" }, personalization: { sendDisplayEvent: false, decisionScopes: ["demo-hero", "demo-xt-offer"] }, renderDecisions: false };
  const setup = async ({ stockFp = "", take = async () => ({ fired: true, driven: { summary: { ok: 1 }, ready: [] } }) } = {}) => {
    let captured = null;
    const m = createMartech(undefined, { onDiagnostic() {}, boot: async (o) => { captured = o; throw new Error("stop"); } });
    await m.initMartech(WEB_SDK_CONFIG, { ...MARTECH_CONFIG, airlock: { ...AIRLOCK_URLS, reservedPlacements: Object.fromEntries(RESERVE_CONFIG.connectors[0].placements.map((p) => [p.scope, {}])) } }).catch(() => {});
    const o = { ...headOptions(), firstEvent: "propositionFetch" };
    const built = buildEarlyInit(o);
    const takeEarlyEvent = vi.fn(take);
    const driveEvent = vi.fn(async () => ({ summary: { own: 1 }, ready: [] }));
    const dropHeldDecisions = vi.fn();
    const onDecisions = vi.fn();
    const session = { remote: { takeEarly: async () => ({ started: true }), takeEarlyEvent, configSettled: async () => ({}), init: vi.fn(), driveEvent, reconsider: vi.fn(), expectEdgeConsent: vi.fn(), expectOptOutConsent: vi.fn(), getState: async () => ({ phases: [], mainDispatch: { requests: [] } }) },
      chamber: { postMessage() {}, addEventListener() {}, removeEventListener() {}, terminate() {} }, consent: vi.fn(), helloConfig: vi.fn(() => true), release: vi.fn(), onDecisions, dropHeldDecisions,
      early: { key: built.key, eventFp: firstEventOf(o.decisionScopes).fp, stockReady: Promise.resolve().then(() => (stockFp === "" ? collectEarlyStock(o.context, globalThis).fp : stockFp)), setStock() {} } };
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true, __airlockHub: session });
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), head: { appendChild() {} } });
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no fetch"); }));
    const handle = await bootAlloy({ ...captured, consent: OPEN });
    return { handle, session, takeEarlyEvent, driveEvent, dropHeldDecisions, onDecisions };
  };
  it("the declared event with the same stock context takes the hub's answer: no second request, and the decisions sink is wired", async () => {
    const r = await setup();
    const out = await r.handle.sendEvent(FETCH);
    expect(r.takeEarlyEvent).toHaveBeenCalledTimes(1);
    expect(r.takeEarlyEvent.mock.calls[0][0]).toBe(firstEventOf(["demo-hero", "demo-xt-offer"]).fp);
    expect(r.driveEvent).not.toHaveBeenCalled();
    expect(r.dropHeldDecisions).not.toHaveBeenCalled();
    expect(r.onDecisions).toHaveBeenCalledTimes(1);
    expect(out).toBeTypeOf("object");
  });
  it("a different first event drives its own and drops what the hub's request answered", async () => {
    const r = await setup({ take: async (fp) => (fp === firstEventOf(["demo-hero", "demo-xt-offer"]).fp ? { fired: true, driven: {} } : { fired: false }) });
    await r.handle.sendEvent({ ...FETCH, personalization: { sendDisplayEvent: false, decisionScopes: ["other"] } });
    expect(r.takeEarlyEvent.mock.calls[0][0]).toBe(firstEventOf(["other"]).fp);
    expect(r.driveEvent).toHaveBeenCalledTimes(1);
    expect(r.dropHeldDecisions).toHaveBeenCalledTimes(1);
  });
  it("a different stock context (or a chunk that failed) drives its own", async () => {
    const r = await setup({ stockFp: null, take: async () => ({ fired: false }) });
    await r.handle.sendEvent(FETCH);
    expect(r.takeEarlyEvent.mock.calls[0][0]).toBe("");
    expect(r.driveEvent).toHaveBeenCalledTimes(1);
  });
  it("an answer the hub discarded (a refusal in flight) is never delivered: the event drives its own, held back by the seal", async () => {
    const r = await setup({ take: async () => ({ fired: true, discarded: true }) });
    await r.handle.sendEvent(FETCH);
    expect(r.driveEvent).toHaveBeenCalledTimes(1);
    expect(r.dropHeldDecisions).toHaveBeenCalledTimes(1);
  });
  it("a head stock context that differs from core's is not claimed: the event drives its own", async () => {
    const r = await setup({ stockFp: "{\"web\":{\"x\":1}}", take: async (fp) => (fp ? { fired: true, driven: {} } : { fired: false }) });
    await r.handle.sendEvent(FETCH);
    expect(r.takeEarlyEvent.mock.calls[0][0]).toBe("");
    expect(r.driveEvent).toHaveBeenCalledTimes(1);
  });
  it("R4/M15: the decisions sink is wired only after the claim resolves, so nothing is delivered before it", async () => {
    let release;
    const r = await setup({ take: () => new Promise((res) => { release = () => res({ fired: true, driven: {} }); }) });
    const sent = r.handle.sendEvent(FETCH);
    await new Promise((res) => setTimeout(res, 10));
    expect(r.takeEarlyEvent).toHaveBeenCalledTimes(1);
    expect(r.onDecisions).not.toHaveBeenCalled();
    release();
    await sent;
    expect(r.onDecisions).toHaveBeenCalledTimes(1);
  });
  it("B2: core offers the hub the stock fingerprint it holds, so the hub can refuse a request that carried another", async () => {
    const r = await setup();
    await r.handle.sendEvent(FETCH);
    expect(r.takeEarlyEvent.mock.calls[0][1]).toBe(collectEarlyStock(headOptions().context, globalThis).fp);
  });
  it("only the first event is offered the claim", async () => {
    const r = await setup();
    await r.handle.sendEvent(FETCH);
    await r.handle.sendEvent(FETCH);
    expect(r.takeEarlyEvent).toHaveBeenCalledTimes(1);
    expect(r.driveEvent).toHaveBeenCalledTimes(1);
  });
});
