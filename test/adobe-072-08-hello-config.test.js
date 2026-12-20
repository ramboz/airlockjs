// 072-08 S6c-3c-2b-iii-a: the additive `hello-config` message lets main narrow what hello set, once, before the first interact.
// It can only narrow: a wider grant, a wider ceiling, a consent key or an unsafe base path fails closed with a diagnostic.
import { describe, expect, it } from "vitest";
import { createHub } from "../core/hub.js";
import { createAlloyHubHandler } from "../connectors/alloy/hub-handler.js";

const GRANT = { analytics_storage: "granted", personalization: "granted" };
const ID = "kndctr_ORG_AdobeOrg_identity";
const CL = "kndctr_ORG_AdobeOrg_cluster";
const tick = () => new Promise((r) => setTimeout(r, 10));

function rig(helloConfig = { datastreamId: "dsid", orgId: "ORG@AdobeOrg" }) {
  const toMain = [];
  const toChamber = [];
  const chamber = { postMessage: (m) => toChamber.push(m), onMessage: () => {} };
  const handler = createAlloyHubHandler({ chamber });
  const hub = createHub({ post: (m) => toMain.push(m), handlers: [handler] });
  hub.handle({ v: 1, t: "hello", ts: 1, consent: GRANT, config: helloConfig, cookies: { [ID]: "a", [CL]: "va6" }, storage: {} });
  const hc = (config, over = {}) => hub.handle({ v: 1, t: "hello-config", ts: 2, config, ...over });
  const init = async (id = "c1") => { hub.handle({ v: 1, t: "cmd", ts: 3, id, sdk: "alloy", name: "init", args: [] }); await tick(); };
  const diag = (code) => toMain.find((m) => m.t === "diag" && m.code === code);
  const result = (id) => toMain.find((m) => m.t === "result" && m.id === id);
  return { hub, handler, toMain, toChamber, hc, init, diag, result };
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
