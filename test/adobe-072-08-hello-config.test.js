// 072-08 S6c-3c-2b-iii-a: the additive `hello-config` message lets main narrow what hello set, once, before the first interact.
// It can only narrow: a wider grant, a wider ceiling, a consent key or an unsafe base path fails closed with a diagnostic.
import { describe, expect, it } from "vitest";
import { createHub } from "../core/hub.js";
import { createAlloyHubHandler } from "../connectors/alloy/hub-handler.js";
import { shapeAlloyConsent } from "../connectors/alloy/consent.js";

const GRANT = { analytics_storage: "granted", personalization: "granted" };
const ID = "kndctr_ORG_AdobeOrg_identity";
const CL = "kndctr_ORG_AdobeOrg_cluster";
const tick = () => new Promise((r) => setTimeout(r, 10));

function rig(helloConfig = { datastreamId: "dsid", orgId: "ORG@AdobeOrg" }, handlerOpts = {}, helloConsent = GRANT) {
  const toMain = [];
  const toChamber = [];
  const chamber = { postMessage: (m) => toChamber.push(m), onMessage: () => {} };
  const listeners = []; // like the real port: every host that registers keeps listening
  const chamberCb = (m) => listeners.slice().forEach((cb) => cb(m));
  chamber.onMessage = (cb) => { listeners.push(cb); };
  const handler = createAlloyHubHandler({ chamber, ...handlerOpts });
  const hub = createHub({ post: (m) => toMain.push(m), handlers: [handler] });
  hub.handle({ v: 1, t: "hello", ts: 1, consent: helloConsent, config: helloConfig, cookies: { [ID]: "a", [CL]: "va6" }, storage: {} });
  const hc = (config, over = {}) => hub.handle({ v: 1, t: "hello-config", ts: 2, config, ...over });
  const init = async (id = "c1") => { hub.handle({ v: 1, t: "cmd", ts: 3, id, sdk: "alloy", name: "init", args: [] }); await tick(); };
  const diag = (code) => toMain.find((m) => m.t === "diag" && m.code === code);
  const result = (id) => toMain.find((m) => m.t === "result" && m.id === id);
  const refusal = (id = "r1") => chamberCb({ type: "intercepted-fetch", id, url: "https://edge.adobedc.net/ee/v1/privacy/set-consent?configId=dsid", method: "POST", headers: {}, body: JSON.stringify({ consent: shapeAlloyConsent({ analytics_storage: "denied", personalization: "denied" }).consent }) });
  const consent = (vector, gen) => hub.handle({ v: 1, t: "consent", ts: 4, vector, gen });
  return { hub, handler, toMain, toChamber, hc, init, diag, result, refusal, consent, chamberCb };
}

describe("hello-config narrows what hello granted", () => {
  it("applies a cookie narrowing that is inside the hello grant: init seeds only the narrowed cookie", async () => {
    const r = rig();
    r.hc({ cookieGrantNarrowing: [ID] });
    await r.init();
    expect(r.diag("hello-config-rejected")).toBeUndefined();
    expect(r.toChamber.find((m) => m.type === "init").cookie).toBe(`${ID}=a`);
  });

  it("narrows further than a narrowing hello already carried, never back out", async () => {
    const r = rig({ datastreamId: "dsid", orgId: "ORG@AdobeOrg", cookieGrantNarrowing: [ID] });
    r.hc({ cookieGrantNarrowing: [ID, CL] });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
    await r.init();
    expect(r.result("c1")).toMatchObject({ ok: false });
  });

  it("refuses a cookie narrowing outside the stock set (a widening): fails closed", async () => {
    const r = rig();
    r.hc({ cookieGrantNarrowing: [ID, "some_other_cookie"] });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
    await r.init();
    expect(r.result("c1")).toMatchObject({ ok: false });
    expect(r.toChamber.find((m) => m.type === "init")).toBeUndefined();
  });

  it("refuses a storage narrowing outside the stock set", async () => {
    const r = rig();
    r.hc({ storageGrantNarrowing: { localStorage: ["not.a.stock.key"] } });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
    await r.init();
    expect(r.result("c1")).toMatchObject({ ok: false });
  });

  it("accepts an edgeBasePath that leaves the ceiling unchanged, and refuses one that moves it (the ceiling cannot widen)", async () => {
    const same = rig();
    same.hc({ edgeBasePath: "ee" });
    await same.init();
    expect(same.diag("hello-config-rejected")).toBeUndefined();
    expect(same.result("c1")).toMatchObject({ ok: true });
    const moved = rig();
    moved.hc({ edgeBasePath: "other" });
    expect(moved.diag("hello-config-rejected")).toBeTruthy();
    await moved.init();
    expect(moved.result("c1")).toMatchObject({ ok: false });
  });

  it("refuses an unsafe edgeBasePath", async () => {
    for (const bad of ["../x", "a/b", "", 7]) {
      const r = rig();
      r.hc({ edgeBasePath: bad });
      expect(r.diag("hello-config-rejected"), JSON.stringify(bad)).toBeTruthy();
      await r.init();
      expect(r.result("c1")).toMatchObject({ ok: false });
    }
  });

  it("refuses any key other than the narrowings and edgeBasePath (consent, datastream, edge domain, org)", async () => {
    for (const extra of [{ consent: GRANT }, { datastreamId: "mine" }, { edgeDomain: "evil.test" }, { orgId: "X@AdobeOrg" }, { targetMigrationEnabled: true }]) {
      const r = rig();
      r.hc({ cookieGrantNarrowing: [ID], ...extra });
      expect(r.diag("hello-config-rejected"), JSON.stringify(extra)).toBeTruthy();
      await r.init();
      expect(r.result("c1")).toMatchObject({ ok: false });
    }
  });

  it("refuses a consent field on the message itself and leaves the consent as hello set it", async () => {
    const r = rig();
    r.hc({ cookieGrantNarrowing: [ID] }, { consent: { analytics_storage: "granted" }, vector: GRANT });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
  });

  it("is accepted once: a second hello-config is rejected and changes nothing", async () => {
    const r = rig();
    r.hc({ cookieGrantNarrowing: [ID, CL] });
    r.hc({ cookieGrantNarrowing: [ID] });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
    await r.init();
    expect(r.toChamber.find((m) => m.type === "init").cookie.split("; ").sort()).toEqual([`${CL}=va6`, `${ID}=a`]);
  });

  it("is refused after the first interact", async () => {
    const r = rig();
    await r.init();
    r.hc({ cookieGrantNarrowing: [ID] });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
  });

  it("is refused before hello has built anything", () => {
    const toMain = [];
    const handler = createAlloyHubHandler({ chamber: { postMessage() {}, onMessage() {} } });
    const hub = createHub({ post: (m) => toMain.push(m), handlers: [handler] });
    hub.handle({ v: 1, t: "hello-config", ts: 1, config: { cookieGrantNarrowing: [ID] } });
    expect(toMain.find((m) => m.t === "diag" && m.code === "hello-config-rejected")).toBeTruthy();
  });
});

describe("the hub session can send hello-config", () => {
  it("posts one hello-config message to the hub worker", async () => {
    const { createHubSession } = await import("../adapters/eds/hub-session.js");
    const posts = [];
    const worker = { postMessage: (m) => posts.push(m), addEventListener() {} };
    const s = createHubSession({ hubWorker: worker, chamberWorker: { postMessage() {}, addEventListener() {} }, makeChannel: () => ({ port1: {}, port2: {} }), cookieNames: [ID] });
    s.sendHelloConfig({ edgeBasePath: "ee" });
    expect(posts.find((m) => m.t === "hello-config")).toMatchObject({ v: 1, config: { edgeBasePath: "ee" } });
  });
});

describe("review v1 closures", () => {
  const DENY = { analytics_storage: "denied", personalization: "denied" };
  const egress = (r) => r.toMain.filter((m) => m.t === "egress-req");

  it("B1: a refusal given before hello-config is still forwarded once (the engine keeps its consent state)", async () => {
    const control = rig();
    control.consent(DENY, 1);
    await control.init();
    control.refusal();
    await tick();
    expect(egress(control)).toHaveLength(1);
    const r = rig();
    r.consent(DENY, 1);
    r.hc({ cookieGrantNarrowing: [ID] });
    expect(r.diag("hello-config-rejected")).toBeUndefined();
    await r.init();
    r.refusal();
    await tick();
    expect(egress(r)).toHaveLength(1);
  });

  it("B1: the retired host no longer answers the chamber, so one fetch is handled once", async () => {
    const r = rig();
    r.hc({ cookieGrantNarrowing: [ID] });
    await r.init();
    r.chamberCb({ type: "intercepted-fetch", id: "f1", url: "https://edge.adobedc.net/ee/v1/interact?configId=dsid", method: "POST", headers: {}, body: JSON.stringify({ events: [{ xdm: {} }] }) });
    await tick();
    expect(egress(r)).toHaveLength(1);
  });

  it("B2: a storage narrowing may not widen back what hello narrowed (both keys stock)", async () => {
    const stock = (await import("../connectors/alloy/connector.js")).alloyStorageGrant("ORG@AdobeOrg", {}).names;
    const [k0, k1] = stock.localStorage;
    expect(k1).toBeTruthy();
    const r = rig({ datastreamId: "dsid", orgId: "ORG@AdobeOrg", storageGrantNarrowing: { localStorage: [k0] } });
    r.hc({ storageGrantNarrowing: { localStorage: [k0, k1] } });
    const d = r.diag("hello-config-rejected");
    expect(d).toBeTruthy();
    expect(JSON.stringify(d)).toContain("localStorage");
    await r.init();
    expect(r.result("c1")).toMatchObject({ ok: false });
    expect(r.toChamber.find((m) => m.type === "init")).toBeUndefined();
  });

  it("N1: after a fail-closed update a later consent raises no handler error and nothing reaches the chamber", async () => {
    const r = rig();
    await new Promise((x) => x());
    r.hc({ cookieGrantNarrowing: [ID, "nope"] });
    const before = r.toChamber.length;
    r.consent(DENY, 1);
    await tick();
    expect(r.toMain.find((m) => m.t === "diag" && m.code === "handler-error")).toBeUndefined();
    expect(r.toChamber.length).toBe(before);
  });

  it("N4: the envelope id is allowed", async () => {
    const r = rig();
    r.hc({ cookieGrantNarrowing: [ID] }, { id: "x1" });
    expect(r.diag("hello-config-rejected")).toBeUndefined();
  });

  it("N7: a hello-config after dispose, and one on a handler with an injected host config, are refused without changing anything", async () => {
    const r = rig();
    r.hub.handle({ v: 1, t: "cmd", ts: 3, id: "d1", sdk: "alloy", name: "dispose", args: [] });
    await tick();
    r.hc({ cookieGrantNarrowing: [ID] });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
    const inj = rig({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" }, { hostConfig: { configIntegrity: { pinnedHost: "edge.adobedc.net", extraHosts: [], tenantKey: "configId", pinnedTenant: "dsid", disposition: "hold" } } });
    inj.hc({ cookieGrantNarrowing: [ID] });
    expect(inj.diag("hello-config-rejected")).toBeTruthy();
    await inj.init();
    expect(inj.result("c1")).toMatchObject({ ok: true });
  });

  it("N7: a hello-config on a handler whose hello was refused is refused", () => {
    const r = rig({ orgId: "ORG@AdobeOrg" });
    r.hc({ cookieGrantNarrowing: [ID] });
    expect(r.diag("hello-config-rejected")).toBeTruthy();
  });
});

describe("review v2 closures", () => {
  const TCF = [{ standard: "IAB TCF", version: "2.0", value: "CPxyz", gdprApplies: true }];
  const egress = (r) => r.toMain.filter((m) => m.t === "egress-req");
  const cmd = (r, name, args) => { r.hub.handle({ v: 1, t: "cmd", ts: 5, id: `k-${name}`, sdk: "alloy", name, args }); return tick(); };
  const edgeFetch = (r, id) => r.chamberCb({ type: "intercepted-fetch", id, url: "https://edge.adobedc.net/ee/v1/privacy/set-consent?configId=dsid", method: "POST", headers: {}, body: JSON.stringify({ consent: TCF }) });

  it("B1 control: without a registration the same fetch is held", async () => {
    const r = rig(undefined, {}, { analytics_storage: "pending", personalization: "pending" });
    await r.init();
    edgeFetch(r, "e0");
    await tick();
    expect(egress(r)).toHaveLength(0);
  });

  it("B1 control: an Edge consent registered through cmd forwards the set-consent once", async () => {
    const r = rig(undefined, {}, { analytics_storage: "pending", personalization: "pending" });
    await cmd(r, "expectEdgeConsent", [[TCF]]);
    await r.init();
    edgeFetch(r, "e1");
    await tick();
    expect(egress(r)).toHaveLength(1);
  });

  it("B1: it still forwards once after a hello-config swapped the host (the registration is replayed)", async () => {
    const r = rig(undefined, {}, { analytics_storage: "pending", personalization: "pending" });
    await cmd(r, "expectEdgeConsent", [[TCF]]);
    r.hc({ cookieGrantNarrowing: [ID] });
    expect(r.diag("hello-config-rejected")).toBeUndefined();
    await r.init();
    edgeFetch(r, "e1");
    await tick();
    expect(egress(r)).toHaveLength(1);
  });

  it("N1: after a fail-closed update a chamber fetch is not served by the old host", async () => {
    const r = rig();
    r.hc({ cookieGrantNarrowing: [ID, "nope"] });
    r.chamberCb({ type: "intercepted-fetch", id: "n1", url: "https://edge.adobedc.net/ee/v1/interact?configId=dsid", method: "POST", headers: {}, body: "{}" });
    await tick();
    expect(egress(r)).toHaveLength(0);
  });

  it("N2: the response of a request the old host sent is not relayed to the chamber from the retired host", async () => {
    const r = rig();
    r.chamberCb({ type: "intercepted-fetch", id: "h1", url: "https://edge.adobedc.net/ee/v1/interact?configId=dsid", method: "POST", headers: {}, body: "{}" });
    await tick();
    const req = egress(r)[0];
    expect(req).toBeTruthy();
    r.hc({ cookieGrantNarrowing: [ID] });
    await tick();
    const n = r.toChamber.length;
    r.hub.handle({ v: 1, t: "egress-res", ts: 6, id: req.id, status: 200, headers: {}, body: "{}" });
    await tick();
    expect(r.toChamber.length).toBe(n);
  });

  const DEN = { analytics_storage: "denied", personalization: "denied" };
  const D = shapeAlloyConsent(DEN).consent;
  const optOutOnce = async (swap, pre) => {
    const r = rig(undefined, {}, swap === "n/a" ? DEN : { analytics_storage: "pending", personalization: "pending" });
    await pre(r);
    if (swap) r.hc({ cookieGrantNarrowing: [ID] });
    await r.init();
    r.refusal();
    await tick();
    return egress(r).length;
  };

  it("B1: an opt-out registered through cmd still forwards the refusal once after the swap (with a control)", async () => {
    const pre = async (r) => { r.consent(DEN, 1); await cmd(r, "expectOptOutConsent", [[D]]); };
    expect(await optOutOnce(false, pre)).toBe(1);
    expect(await optOutOnce(true, pre)).toBe(1);
  });

  it("N1: a newer opt-out registered by the engine is not overwritten by an older cmd registration at the swap", async () => {
    const pre = async (r) => {
      await cmd(r, "expectOptOutConsent", [[{ standard: "Adobe", version: "1.0", value: { general: "out" } }]]);
      r.consent(DEN, 1);
    };
    expect(await optOutOnce(false, pre)).toBe(1);
    expect(await optOutOnce(true, pre)).toBe(1);
  });
});

describe("3c-2b-iii-b: a premature hello-config does not use up the one allowed", () => {
  it("refused before hello, then the real one after hello is accepted", async () => {
    const toMain = [];
    const toChamber = [];
    const handler = createAlloyHubHandler({ chamber: { postMessage: (m) => toChamber.push(m), onMessage() {} } });
    const hub = createHub({ post: (m) => toMain.push(m), handlers: [handler] });
    hub.handle({ v: 1, t: "hello-config", ts: 1, config: { cookieGrantNarrowing: [ID] } });
    expect(toMain.find((m) => m.t === "diag" && m.code === "hello-config-rejected")).toBeTruthy();
    hub.handle({ v: 1, t: "hello", ts: 2, consent: GRANT, config: { datastreamId: "dsid", orgId: "ORG@AdobeOrg" }, cookies: { [ID]: "a", [CL]: "va6" }, storage: {} });
    toMain.length = 0;
    hub.handle({ v: 1, t: "hello-config", ts: 3, config: { cookieGrantNarrowing: [ID] } });
    expect(toMain.find((m) => m.t === "diag" && m.code === "hello-config-rejected")).toBeFalsy();
    hub.handle({ v: 1, t: "cmd", ts: 4, id: "c1", sdk: "alloy", name: "init", args: [] });
    await tick();
    expect(toChamber.find((m) => m.type === "init").cookie).toBe(`${ID}=a`);
  });
});
