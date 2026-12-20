// 072-08 S6c-3c-2a: the hub-side grant filter on hello cookies/storage, grant narrowings carried in the hello config, and the main
// side of the session failing closed (malformed edgeDomain, unsafe edgeBasePath, personalizationStorageEnabled aligned with hello).
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHub } from "../core/hub.js";
import { createAlloyHubHandler } from "../connectors/alloy/hub-handler.js";
import { startHubSession } from "../adapters/eds/hub-start.js";

const GRANT = { analytics_storage: "granted", personalization: "granted" };
const tick = () => new Promise((r) => setTimeout(r, 10));

function rig() {
  const toMain = [];
  const toChamber = [];
  const chamber = { postMessage: (m) => toChamber.push(m), onMessage() {} };
  const handler = createAlloyHubHandler({ chamber });
  const hub = createHub({ post: (m) => toMain.push(m), handlers: [handler] });
  const hello = (config, over = {}) => hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config, cookies: {}, storage: {}, ...over });
  const init = async () => {
    hub.handle({ v: 1, t: "cmd", ts: 2, id: "c1", sdk: "alloy", name: "init", args: [] });
    await tick();
    return toChamber.find((m) => m.type === "init");
  };
  const invalid = () => toMain.find((m) => m.t === "diag" && m.code === "hello-config-invalid");
  return { handler, toMain, hello, init, invalid };
}
const CFG = { datastreamId: "dsid", orgId: "ORG@AdobeOrg" };
const ID = "kndctr_ORG_AdobeOrg_identity";
const LS = "com.adobe.reactor.core.dataElements.x";

describe("hub filters hello cookies and storage through the derived grant (N2)", () => {
  it("drops a cookie outside the grant even if main sent it", async () => {
    const r = rig();
    r.hello(CFG, { cookies: { [ID]: "a", session_cookie: "leak" } });
    const init = await r.init();
    expect(init.cookie).toBe(`${ID}=a`);
  });

  it("drops a storage key outside the grant and keeps a granted one", async () => {
    const r = rig();
    const granted = "com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0";
    r.hello(CFG, { storage: { localStorage: { [granted]: "h", [LS]: "leak" }, sessionStorage: {} } });
    const init = await r.init();
    expect(init.storage.localStorage).toEqual({ [granted]: "h" });
  });
});

describe("hub filter holds with an injected host config and for odd jars (N2, N3)", () => {
  it("N2: an injected configIntegrity does not switch the filter off", async () => {
    const toChamber = [];
    const chamber = { postMessage: (m) => toChamber.push(m), onMessage() {} };
    const handler = createAlloyHubHandler({ chamber, hostConfig: { configIntegrity: { pinnedHost: "edge.adobedc.net", extraHosts: [], tenantKey: "configId", pinnedTenant: "dsid", disposition: "hold" } } });
    const hub = createHub({ post() {}, handlers: [handler] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: CFG, cookies: { [ID]: "a", session_cookie: "leak" }, storage: {} });
    hub.handle({ v: 1, t: "cmd", ts: 2, id: "c1", sdk: "alloy", name: "init", args: [] });
    await tick();
    expect(toChamber.find((m) => m.type === "init").cookie).toBe(`${ID}=a`);
  });

  it("N5: an injected host config with no grants and a hello that derives none seeds no cookie and no storage (fail closed)", async () => {
    const toChamber = [];
    const chamber = { postMessage: (m) => toChamber.push(m), onMessage() {} };
    const handler = createAlloyHubHandler({ chamber, hostConfig: { configIntegrity: { pinnedHost: "edge.adobedc.net", extraHosts: [], tenantKey: "configId", pinnedTenant: "x", disposition: "hold" } } });
    const hub = createHub({ post() {}, handlers: [handler] });
    hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: {}, cookies: { [ID]: "a" }, storage: { localStorage: { k: "v" } } });
    hub.handle({ v: 1, t: "cmd", ts: 2, id: "c1", sdk: "alloy", name: "init", args: [] });
    await tick();
    const init = toChamber.find((m) => m.type === "init");
    expect(init.cookie).toBe("");
    expect(init.storage === undefined || Object.keys(init.storage.localStorage || {}).length === 0).toBe(true);
  });

  it("N3: a cookie whose value carries a ';' is dropped, not cut short or used to smuggle a name", async () => {
    const r = rig();
    r.hello(CFG, { cookies: { [ID]: "a; session_cookie=leak", kndctr_ORG_AdobeOrg_cluster: "va6" } });
    const init = await r.init();
    expect(init.cookie).toBe("kndctr_ORG_AdobeOrg_cluster=va6");
  });
});

describe("grant narrowings carried in the hello config", () => {
  it("the narrowings are not forwarded to the chamber's Alloy config", async () => {
    const r = rig();
    r.hello({ ...CFG, cookieGrantNarrowing: [ID], storageGrantNarrowing: { localStorage: [] } });
    const init = await r.init();
    expect(init.config).toEqual(expect.objectContaining({ datastreamId: "dsid" }));
    expect(init.config).not.toHaveProperty("cookieGrantNarrowing");
    expect(init.config).not.toHaveProperty("storageGrantNarrowing");
  });

  it("a cookie narrowing restricts the seeded jar and the host's write grant", async () => {
    const r = rig();
    r.hello({ ...CFG, cookieGrantNarrowing: [ID] }, { cookies: { [ID]: "a", kndctr_ORG_AdobeOrg_cluster: "va6" } });
    expect(r.invalid()).toBeUndefined();
    const init = await r.init();
    expect(init.cookie).toBe(`${ID}=a`);
  });

  it("a narrowing that names something outside the stock grant fails closed", () => {
    const r = rig();
    r.hello({ ...CFG, cookieGrantNarrowing: ["not_in_stock"] });
    expect(r.invalid()).toBeTruthy();
    expect(r.handler.host).toBeNull();
  });

  it("a malformed storage narrowing fails closed", () => {
    const r = rig();
    r.hello({ ...CFG, storageGrantNarrowing: ["x"] });
    expect(r.invalid()).toBeTruthy();
    expect(r.handler.host).toBeNull();
  });
});

describe("main side of the hub session", () => {
  const mk = () => { const posts = []; return { posts, postMessage: (m) => posts.push(m), addEventListener() {}, terminate() {} }; };
  const env = (claims) => {
    const hub = mk();
    const win = { __airlockPrestart: { claim: (u) => { claims.push(u); return u.endsWith("hub.worker.js") ? hub : mk(); } } };
    return { hub, win, e: { win, location: { href: "https://s.test/p" }, document: { cookie: "", referrer: "" } } };
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  it("a malformed edgeDomain claims nothing and starts no session (N9)", () => {
    const claims = [];
    const { win, e } = env(claims);
    expect(startHubSession({ datastreamId: "d", orgId: "O@AdobeOrg", edgeDomain: "https://bad/path" }, {}, e)).toBeNull();
    expect(claims).toEqual([]);
    expect(win.__airlockHubSession).toBeUndefined();
  });

  it("an unsafe edgeBasePath never widens the main-side ceiling (N7): the pump refuses it and still admits the default path", async () => {
    const fetchSpy = vi.fn(() => Promise.resolve({ ok: true, status: 200, statusText: "OK", headers: new Map(), text: () => Promise.resolve("{}") }));
    vi.stubGlobal("fetch", fetchSpy);
    const { e } = env([]);
    const s = startHubSession({ datastreamId: "d", orgId: "O@AdobeOrg", edgeBasePath: "a/b" }, {}, e);
    s.consent({ collect: true, personalize: true });
    const req = (id, url) => ({ v: 1, t: "egress-req", ts: 1, id, url, method: "POST", headers: {}, body: "{}", reply: true, purposes: ["analytics_storage", "personalization"], gen: 0 });
    s.session.pump.onEgressReq(req("r1", "https://edge.adobedc.net/a/b/v1/interact?configId=d"));
    await tick();
    expect(fetchSpy).not.toHaveBeenCalled();
    s.session.pump.onEgressReq(req("r2", "https://edge.adobedc.net/ee/v1/interact?configId=d"));
    await tick();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("personalizationStorageEnabled is carried in hello so the hub and main derive the same storage grant (N4)", () => {
    const key = "com.adobe.alloy.O_AdobeOrg.decisioning.events";
    const store = { length: 1, key: () => key, getItem: () => "v" };
    vi.stubGlobal("localStorage", store);
    const { hub, e } = env([]);
    startHubSession({ datastreamId: "d", orgId: "O@AdobeOrg", personalizationStorageEnabled: true }, {}, e);
    const hello = hub.posts.find((m) => m && m.t === "hello");
    expect(hello.config.personalizationStorageEnabled).toBe(true);
    expect(hello.storage.localStorage).toEqual({ [key]: "v" });
  });

  it("an invalid page narrowing starts no session and claims nothing", () => {
    const claims = [];
    const { e } = env(claims);
    expect(startHubSession({ datastreamId: "d", orgId: "O@AdobeOrg" }, { airlock: { cookieGrantNarrowing: ["nope"] } }, e)).toBeNull();
    expect(claims).toEqual([]);
  });

  it("a valid page narrowing reaches hello", () => {
    const { hub, e } = env([]);
    startHubSession({ datastreamId: "d", orgId: "O@AdobeOrg" }, { airlock: { cookieGrantNarrowing: [ID] } }, e);
    expect(hub.posts.find((m) => m && m.t === "hello").config.cookieGrantNarrowing).toEqual([ID]);
  });
});
