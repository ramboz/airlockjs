// 072-08 S6c-3c-1: the hub's Alloy handler builds its seams from `hello` (config, grant-scoped cookies and storage), runs a real
// view cache, and the loader's consent mapping matches the handle's. Nothing here lets a request out: egress stays hub -> pump.
import { describe, expect, it } from "vitest";
import { createHub } from "../core/hub.js";
import { createAlloyHubHandler } from "../connectors/alloy/hub-handler.js";
import { startHubSession, consentVectorOf, helloConfigOf } from "../adapters/eds/hub-start.js";
import { classifyAdobeConsent } from "../adapters/eds/alloy-bridge.js";
import { buildConsentObject } from "../adapters/eds/martech.js";

const GRANT = { analytics_storage: "granted", personalization: "granted" };
const EDGE = (id = "dsid") => `https://edge.adobedc.net/ee/v1/interact?configId=${id}`;
const tick = () => new Promise((r) => setTimeout(r, 10));

function rig() {
  const toMain = [];
  const toChamber = [];
  let chamberCb = null;
  const chamber = { postMessage: (m) => toChamber.push(m), onMessage: (cb) => { chamberCb = cb; } };
  const handler = createAlloyHubHandler({ chamber });
  const hub = createHub({ post: (m) => toMain.push(m), handlers: [handler] });
  const hello = (config, over = {}) => hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config, cookies: {}, storage: {}, ...over });
  const fetchOf = (url, id = "f1") => chamberCb({ type: "intercepted-fetch", id, url, method: "POST", headers: {}, body: JSON.stringify({ events: [{ xdm: {} }] }) });
  return { hub, handler, toMain, toChamber, hello, fetchOf };
}
const requests = (r) => r.toMain.filter((m) => m.t === "egress-req");

describe("hub calls the handler's onHello before the consent snapshot", () => {
  it("passes the whole hello message once, ahead of onConsent", () => {
    const order = [];
    const handler = { id: "x", accepts: [], onHello: (m) => order.push(["hello", m.config]), onConsent: () => order.push(["consent"]) };
    const hub = createHub({ post: () => {}, handlers: [handler] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: {}, config: { a: 1 } });
    expect(order).toEqual([["hello", { a: 1 }], ["consent"]]);
  });
});

describe("hub Alloy handler derives its seams from hello", () => {
  it("lets the pinned datastream's stock interact through to main, and holds anything else", async () => {
    const r = rig();
    r.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" });
    r.fetchOf(EDGE("dsid"), "ok");
    r.fetchOf(EDGE("someone-elses"), "retenant");
    r.fetchOf("https://evil.test/ee/v1/interact?configId=dsid", "evil");
    await tick();
    expect(requests(r).map((m) => m.url)).toEqual([EDGE("dsid")]);
  });

  it("admits the first-party edge domain and its base path only when hello names them", async () => {
    const r = rig();
    r.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg", edgeDomain: "data.example.com", edgeBasePath: "ee" });
    r.fetchOf("https://data.example.com/ee/v1/interact?configId=dsid");
    await tick();
    expect(requests(r)).toHaveLength(1);
    const other = rig();
    other.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" });
    other.fetchOf("https://data.example.com/ee/v1/interact?configId=dsid");
    await tick();
    expect(requests(other)).toHaveLength(0);
  });

  it("fails closed without a datastream id: nothing is built, a diagnostic is posted, commands are refused", async () => {
    const r = rig();
    r.hello({ orgId: "ORG@AdobeOrg" });
    expect(r.toMain.find((m) => m.t === "diag" && m.code === "hello-config-invalid")).toBeTruthy();
    r.hub.handle({ v: 1, t: "cmd", ts: 2, id: "c1", sdk: "alloy", name: "init", args: [] });
    await tick();
    expect(r.toMain.find((m) => m.t === "result" && m.id === "c1")).toMatchObject({ ok: false });
  });

  it("an unsafe edgeBasePath in hello is refused, not widened into the ceiling", async () => {
    const r = rig();
    r.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg", edgeBasePath: "../x" });
    expect(r.toMain.find((m) => m.t === "diag" && m.code === "hello-config-invalid")).toBeTruthy();
  });

  it("the first hello wins: a later hello cannot reconfigure the handler, even after a fail-closed first one", () => {
    const bad = rig();
    bad.hello({ orgId: "ORG@AdobeOrg" });
    bad.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" });
    expect(bad.handler.host).toBeNull();
    const good = rig();
    good.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" });
    good.hello({ datastreamId: "other", orgId: "ORG@AdobeOrg" });
    expect(good.handler.host).toBeTruthy();
    good.hub.handle({ v: 1, t: "cmd", ts: 2, id: "c1", sdk: "alloy", name: "init", args: [] });
    return tick().then(() => expect(good.toChamber.find((m) => m.type === "init").config.datastreamId).toBe("dsid"));
  });

  it("a malformed edgeDomain fails closed with a diagnostic instead of throwing", () => {
    const r = rig();
    expect(() => r.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg", edgeDomain: "https://bad/path" })).not.toThrow();
    expect(r.toMain.find((m) => m.t === "diag" && m.code === "hello-config-invalid")).toBeTruthy();
    expect(r.handler.host).toBeNull();
  });

  it("a denied consent snapshot still holds at the hub even with a valid config", async () => {
    const r = rig();
    r.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" }, { consent: { analytics_storage: "denied", personalization: "denied" } });
    r.fetchOf(EDGE("dsid"));
    await tick();
    expect(requests(r)).toHaveLength(0);
  });

  it("init gets the granted cookie jar, storage and config from hello unless the caller gives its own", async () => {
    const r = rig();
    r.hello(
      { datastreamId: "dsid", orgId: "ORG@AdobeOrg", context: ["web"] },
      { cookies: { kndctr_ORG_AdobeOrg_identity: "a", kndctr_ORG_AdobeOrg_cluster: "va6" }, storage: { localStorage: { "com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0": "v" } } },
    );
    r.hub.handle({ v: 1, t: "cmd", ts: 2, id: "c1", sdk: "alloy", name: "init", args: [{ bundleUrl: "https://c.test/alloy.js" }] });
    await tick();
    const init = r.toChamber.find((m) => m.type === "init");
    expect(init).toMatchObject({ bundleUrl: "https://c.test/alloy.js", config: { datastreamId: "dsid", orgId: "ORG@AdobeOrg", context: ["web"] }, storage: { localStorage: { "com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0": "v" } } });
    expect(init.cookie.split("; ").sort()).toEqual(["kndctr_ORG_AdobeOrg_cluster=va6", "kndctr_ORG_AdobeOrg_identity=a"]);
    const own = rig();
    own.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" }, { cookies: { kndctr_ORG_AdobeOrg_identity: "a" } });
    own.hub.handle({ v: 1, t: "cmd", ts: 2, id: "c2", sdk: "alloy", name: "init", args: [{ cookie: "given=1", config: { datastreamId: "mine" } }] });
    await tick();
    expect(own.toChamber.find((m) => m.type === "init")).toMatchObject({ cookie: "given=1", config: { datastreamId: "mine" } });
  });

  it("owns a real view cache the engine feeds (not the inert stub)", () => {
    const r = rig();
    r.hello({ datastreamId: "dsid", orgId: "ORG@AdobeOrg" });
    const cache = r.handler.viewCache;
    expect(typeof cache.isInitialized).toBe("function");
    expect(cache.isInitialized()).toBe(false);
    cache.markInitialized();
    expect(cache.isInitialized()).toBe(true);
  });
});

describe("loader side: what hello carries and how consent maps", () => {
  const mk = () => { const posts = []; return { posts, postMessage: (m) => posts.push(m), addEventListener() {}, terminate() {} }; };
  const start = (webSDKConfig, martechConfig = {}) => {
    const hub = mk();
    const win = { __airlockPrestart: { claim: (u) => (u.endsWith("hub.worker.js") ? hub : mk()) } };
    const s = startHubSession(webSDKConfig, martechConfig, { win, location: { href: "https://s.test/p" }, document: { cookie: "", referrer: "" } });
    return { s, hello: hub.posts.find((m) => m && m.t === "hello") };
  };

  it("hello config carries only the options the library carries, with the library's default context", () => {
    const { hello } = start({ datastreamId: "d", orgId: "O@AdobeOrg", edgeDomain: "data.example.com", targetMigrationEnabled: true, debugEnabled: true, secret: "x", onBeforeEventSend: "no" });
    expect(hello.config).toEqual({ datastreamId: "d", orgId: "O@AdobeOrg", edgeDomain: "data.example.com", targetMigrationEnabled: true, context: ["web", "device", "environment"] });
  });

  it("defaultConsent 'in' is not honoured: it never reaches hello and the snapshot stays pending", () => {
    const { hello } = start({ datastreamId: "d", orgId: "O@AdobeOrg", defaultConsent: "in" });
    expect(hello.config.defaultConsent).toBeUndefined();
    expect(hello.consent).toEqual({});
  });

  it("an unsafe edgeBasePath still reaches hello (so the hub diagnoses and fails closed) but never widens the main-side ceiling", () => {
    expect(helloConfigOf({ datastreamId: "d", orgId: "O", edgeBasePath: "a/b" }).edgeBasePath).toBe("a/b");
    expect(helloConfigOf({ datastreamId: "d", orgId: "O", edgeBasePath: "ee2" }).edgeBasePath).toBe("ee2");
  });

  it("the loader's consent vector equals the one the handle derives from the same Adobe 2.0 object", () => {
    for (const c of [{}, { collect: true }, { collect: true, personalize: true }, { collect: false, personalize: true }, { collect: true, marketing: { email: true } }]) {
      expect(consentVectorOf(c)).toEqual(classifyAdobeConsent(buildConsentObject(c)).vector);
    }
  });

  it("a withdrawn purpose posts the denied vector and bumps the generation, so an explicit deny still blocks", () => {
    const hub = mk();
    const win = { __airlockPrestart: { claim: (u) => (u.endsWith("hub.worker.js") ? hub : mk()) } };
    const s = startHubSession({ datastreamId: "d", orgId: "O@AdobeOrg" }, {}, { win, location: { href: "https://s.test/p" }, document: { cookie: "", referrer: "" } });
    s.consent({ collect: true, personalize: true });
    s.consent({ collect: false, personalize: true });
    expect(hub.posts.at(-1)).toMatchObject({ t: "consent", vector: { analytics_storage: "denied", personalization: "granted" }, gen: 1 });
  });
});
