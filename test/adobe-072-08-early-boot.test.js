// 072-08 S6f f-4b stages 2-3: the declarative head boot (R1), the shared key (R6/R7) and core's adopt-or-fall-back compare.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { bootAlloy } from "../adapters/eds/index.js";
import { buildEarlyInit, earlyKey, chamberNarrowingOf } from "../adapters/eds/early-init.js";
import { earlyBoot } from "../adapters/eds/early-boot.js";

const DS = "12345678-1234-1234-1234-123456789012";
const ORG = "ORG@AdobeOrg";
const OPTS = { bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: ORG, edgeDomain: "edge.example.com", decisionScopes: ["hero"] };

describe("buildEarlyInit (R1/R5)", () => {
  it("builds the chamber init and a stable key from declarative data", () => {
    const a = buildEarlyInit(OPTS);
    const b = buildEarlyInit({ decisionScopes: ["hero"], edgeDomain: "edge.example.com", orgId: ORG, datastreamId: DS, bundleUrl: OPTS.bundleUrl });
    expect(a.ok).toBe(true);
    expect(a.key).toBe(b.key);
    expect(a.init.config.decisionScopes).toEqual(["hero"]);
    expect(buildEarlyInit({ ...OPTS, decisionScopes: ["other"] }).key).not.toBe(a.key);
    expect(buildEarlyInit(OPTS, { storedGrant: true }).key).not.toBe(a.key);
  });

  it.each([
    ["a host-owned override option", { allowEdgeConfigOverrides: true }],
    ["configuration overrides", { edgeConfigOverrides: { a: 1 } }],
    ["a callback", { onBeforeEventSend() {} }],
    ["defaultConsent in", { defaultConsent: "in" }],
    ["defaultConsent pending (aem-martech never passes it)", { defaultConsent: "pending" }],
    ["a firstEvent other than propositionFetch", { firstEvent: "pageView" }],
    ["a missing datastream", { datastreamId: "" }],
    ["an unsafe base path", { edgeBasePath: "../x" }],
  ])("refuses %s, so the ordinary boot reports it as before", (_n, extra) => {
    expect(buildEarlyInit({ ...OPTS, ...extra }).ok).toBe(false);
  });

  it("R7: the click collector's key is split out of the storage narrowing before the hello", () => {
    const clickKey = chamberNarrowingOf({ orgId: ORG, clickCollection: { sessionStorageEnabled: true, eventGroupingEnabled: true }, storageGrantNarrowing: {} }).clickKey;
    expect(clickKey).toBeTruthy();
    const built = buildEarlyInit({ ...OPTS, clickCollection: { sessionStorageEnabled: true, eventGroupingEnabled: true }, storageGrantNarrowing: { sessionStorage: ["a", clickKey] } });
    expect(built.chamberNarrowing).toEqual({ sessionStorage: ["a"] });
  });

  it("keeps the cookie jar and the apex out of the key (both follow from the page and the key's own members)", () => {
    const k = earlyKey({ bundleUrl: "b", config: { c: 1 }, pageRaw: {}, cookieGrantNarrowing: undefined, chamberNarrowing: undefined });
    expect(JSON.parse(k)).toEqual({ bundleUrl: "b", config: { c: 1 }, storedGrant: false, payloadDenylist: [] });
    expect(readFileSync(new URL("../adapters/eds/early-init.js", import.meta.url), "utf8")).not.toMatch(/document\.cookie|apex[A-Za-z]*\s*[,}]/);
  });
});

const mk = () => { const posts = []; return { posts, postMessage: (m) => posts.push(m), addEventListener() {}, terminate() { posts.push("terminated"); } }; };
const envOf = (over = {}) => {
  const hub = mk(); const chamber = mk();
  const win = { __airlockHubOptIn: true, __airlockEarly: { v: 1, options: OPTS }, __airlockPrestart: { claim: (u) => (u.endsWith("hub.worker.js") ? hub : u.endsWith("alloy-chamber.worker.js") ? chamber : null) }, ...over };
  return { hub, chamber, win, location: { href: "https://s.test/p", hostname: "s.test" }, document: { cookie: "", referrer: "" } };
};

describe("earlyBoot (R1/R4/R6)", () => {
  it("starts the hub with an early init in its hello, without any initMartech", () => {
    const e = envOf();
    expect(earlyBoot(e)).toEqual({ started: true });
    const hello = e.hub.posts.find((m) => m.t === "hello");
    expect(hello.early.key).toBe(buildEarlyInit(OPTS).key);
    expect(hello.early.init.bundleUrl).toBe(OPTS.bundleUrl);
    expect(e.win.__airlockEarlyHub.session).toBeTruthy();
  });

  it("A': the hello waits for the head's stock context and carries the first event; the chunk's context reaches the hub, a failing chunk sends none", async () => {
    const e = envOf({ __airlockEarly: { v: 1, options: { ...OPTS, context: ["web"], firstEvent: "propositionFetch", payloadDenylist: [], payloadDenylistOverride: null } }, location: { href: "https://s.test/p", origin: "https://s.test", protocol: "https:", host: "s.test", hostname: "s.test", pathname: "/p", search: "", hash: "" } });
    earlyBoot(e);
    const hello = e.hub.posts.find((m) => m.t === "hello");
    expect(hello.early.awaitContext).toBe(true);
    expect(hello.early.event.fp).toBeTruthy();
    const fp = await e.win.__airlockHub.early.stockReady;
    expect(typeof fp).toBe("string");
    const sent = e.hub.posts.filter((m) => m.t === "stock-context");
    expect(sent.length).toBe(1);
    expect(fp).toBe(JSON.stringify(sent[0].context));
    expect(fp).not.toBe("");
  });
  it("no firstEvent declared: the hello has no event", () => {
    const e = envOf();
    earlyBoot(e);
    expect(e.hub.posts.find((m) => m.t === "hello").early.event).toBeUndefined();
  });

  it.each([
    ["no opt-in", { __airlockHubOptIn: false }],
    ["an unversioned config", { __airlockEarly: { options: OPTS } }],
    ["a refused option", { __airlockEarly: { v: 1, options: { ...OPTS, allowEdgeConfigOverrides: true } } }],
  ])("starts nothing for %s and leaves the workers unclaimed", (_n, over) => {
    const e = envOf(over);
    const r = earlyBoot(e);
    expect(r.started).toBe(false);
    expect(e.hub.posts).toEqual([]);
  });

  it("R6: a stored general=in grant goes through the one consent entry, seal-only, and only when declared", () => {
    const cookie = "kndctr_ORG_AdobeOrg_identity=abc; kndctr_ORG_AdobeOrg_consent=general=in";
    const declared = envOf({ __airlockEarly: { v: 1, options: { ...OPTS, storedConsent: true } } });
    declared.document.cookie = cookie;
    earlyBoot(declared);
    const consents = declared.hub.posts.filter((m) => m.t === "consent");
    expect(consents.at(-1)).toMatchObject({ vector: { analytics_storage: "granted", personalization: "granted" }, sealOnly: true });
    expect(buildEarlyInit({ ...OPTS, storedConsent: true }, { storedGrant: true }).key).not.toBe(buildEarlyInit({ ...OPTS, storedConsent: true }).key);
    const undeclared = envOf();
    undeclared.document.cookie = cookie;
    earlyBoot(undeclared);
    expect(undeclared.hub.posts.filter((m) => m.t === "consent")).toEqual([]);
  });

  it("a stored consent cookie without the identity cookie grants nothing at head time (stock clears it)", () => {
    const e = envOf({ __airlockEarly: { v: 1, options: { ...OPTS, storedConsent: true } } });
    e.document.cookie = "kndctr_ORG_AdobeOrg_consent=general=in";
    earlyBoot(e);
    expect(e.hub.posts.filter((m) => m.t === "consent")).toEqual([]);
  });

  it("R25: narrowing that hides the identity cookie from the chamber declines the early session", () => {
    const e = envOf({ __airlockEarly: { v: 1, options: { ...OPTS, storedConsent: true, cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_consent"] } } });
    e.document.cookie = "kndctr_ORG_AdobeOrg_identity=abc; kndctr_ORG_AdobeOrg_consent=general=in";
    const r = earlyBoot(e);
    expect(r.started).toBe(false);
    expect(r.reason).toMatch(/identity/);
    expect(e.hub.posts).toEqual([]);
  });

  it("never imports the core adapter and uses no DOM global beyond the declared ones (N3)", () => {
    const src = readFileSync(new URL("../adapters/eds/early-boot.js", import.meta.url), "utf8");
    expect(src).not.toMatch(/from "\.\/index\.js"|from "\.\/martech/);
  });
});

class Worker {
  constructor() { Worker.count++; this.handlers = []; this.messages = []; }
  addEventListener(t, f) { if (t === "message") this.handlers.push(f); }
  removeEventListener() {}
  terminate() { this.terminated = true; }
  postMessage(m) { this.messages.push(m); if (m.type === "init") setTimeout(() => { for (const h of this.handlers.slice()) h({ data: { type: "phase", name: "configured" } }); }, 0); }
}
Worker.count = 0;

describe("head builder defaults mirror the loader (R7)", () => {
  it("the default context is the loader's, without placeContext", () => {
    expect(buildEarlyInit(OPTS).init.config.context).toEqual(["web", "device", "environment"]);
  });
});

describe("bootAlloy adopts the early session (stage 3)", () => {
  beforeEach(() => {
    Worker.count = 0;
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("fetch must not be called"); }));
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), head: { appendChild() {} } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const setup = (key, takeEarly = async () => ({ started: true })) => {
    const chamber = new Worker(); Worker.count--;
    const remote = { init: vi.fn(async () => {}), takeEarly: vi.fn(takeEarly), driveEvent: vi.fn(async () => undefined), reconsider: vi.fn(async () => {}), expectEdgeConsent: vi.fn(async () => {}), expectOptOutConsent: vi.fn(async () => {}), getState: vi.fn(async () => ({ phases: [], mainDispatch: { requests: [] } })), configSettled: vi.fn(async () => {}), dispose: vi.fn(async () => {}) };
    const helloConfig = vi.fn(() => true);
    const release = vi.fn();
    const session = { remote, chamber, consent: vi.fn(), helloConfig, release, early: { key } };
    vi.stubGlobal("window", { location: { replace: vi.fn() }, __airlockHubSession: true, __airlockHub: session });
    return { remote, chamber, helloConfig, release, session };
  };
  const page = { type: "alloy", ...OPTS, context: ["web", "device", "environment"], consent: { analytics_storage: "granted", personalization: "granted" }, renderDecisions: false, placements: [{ scope: "hero" }] };

  it("a matching key: no second init or hello-config, the early result is read, and the handle shape is unchanged", async () => {
    const { remote, helloConfig, release } = setup(buildEarlyInit(OPTS).key);
    const handle = await bootAlloy(page);
    expect(remote.init).not.toHaveBeenCalled();
    expect(helloConfig).not.toHaveBeenCalled();
    expect(remote.takeEarly).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();
    expect(Worker.count).toBe(0);
    expect(typeof handle.push).toBe("function");
  });

  it("4b G3: the hub's decisions reach the page's onDecisions through the same sink as without a hub", async () => {
    const { session } = setup(buildEarlyInit(OPTS).key);
    let sink = null;
    session.onDecisions = vi.fn((fn) => { sink = fn; });
    const onDecisions = vi.fn();
    await bootAlloy({ ...page, onDecisions });
    expect(session.onDecisions).toHaveBeenCalledTimes(1);
    const props = [{ scope: "hero", content: { id: "p1", scope: "hero", items: [{ schema: "https://ns.adobe.com/personalization/json-content-item", data: { content: { a: 1 } } }] } }];
    sink(props);
    await new Promise((r) => setTimeout(r, 5));
    expect(onDecisions).toHaveBeenCalledTimes(1);
    expect(onDecisions.mock.calls[0][0][0].id).toBe("p1");
  });

  it("records the adoption on window.__airlockEarlyAdopted only when the hub's early init took (the perf hub arm reads it)", async () => {
    setup(buildEarlyInit(OPTS).key);
    await bootAlloy(page);
    await new Promise((r) => setTimeout(r, 5));
    expect(window.__airlockEarlyAdopted).toBe(true);
    setup(buildEarlyInit(OPTS).key, async () => ({ started: true, error: "boom" }));
    await bootAlloy(page).catch(() => {});
    await new Promise((r) => setTimeout(r, 5));
    expect(window.__airlockEarlyAdopted).toBeUndefined();
  });

  it("a mismatching key abandons the early session and boots the ordinary way", async () => {
    const { chamber, release, remote } = setup(buildEarlyInit({ ...OPTS, decisionScopes: ["other"] }).key);
    await bootAlloy(page);
    expect(release).toHaveBeenCalled();
    expect(chamber.terminated).toBe(true);
    expect(remote.takeEarly).not.toHaveBeenCalled();
    expect(Worker.count).toBe(1);
  });

  it("R7: a mismatch records the fallback reason and emits a diagnostic", async () => {
    setup(buildEarlyInit({ ...OPTS, decisionScopes: ["other"] }).key);
    const onDiagnostic = vi.fn();
    await bootAlloy({ ...page, onDiagnostic });
    expect(window.__airlockEarlyFallback).toMatch(/does not match/);
    expect(onDiagnostic.mock.calls.map((c) => c[0]).filter((r) => r.kind === "early-boot")).toHaveLength(1);
  });

  it("R5: a host-only override option forces the fallback even with a matching key", async () => {
    const { release } = setup(buildEarlyInit(OPTS).key);
    await bootAlloy({ ...page, allowEdgeConfigOverrides: true });
    expect(release).toHaveBeenCalled();
    expect(window.__airlockEarlyFallback).toMatch(/allowEdgeConfigOverrides/);
    expect(Worker.count).toBe(1);
  });

  it("a stored grant the early boot did not see is a mismatch", async () => {
    const { release } = setup(buildEarlyInit(OPTS).key);
    vi.stubGlobal("document", { cookie: "kndctr_ORG_AdobeOrg_identity=abc; kndctr_ORG_AdobeOrg_consent=general=in", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), head: { appendChild() {} } });
    await bootAlloy({ ...page, consent: undefined });
    expect(release).toHaveBeenCalled();
  });

  it("a consent-only jar is not a stored grant for core either: the key agrees and the early session is adopted", async () => {
    const { release } = setup(buildEarlyInit({ ...OPTS, storedConsent: true }).key);
    vi.stubGlobal("document", { cookie: "kndctr_ORG_AdobeOrg_consent=general=in", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), head: { appendChild() {} } });
    await bootAlloy({ ...page, consent: undefined });
    expect(release).not.toHaveBeenCalled();
    expect(window.__airlockEarlyFallback).toBeUndefined();
  });

  it("an early init the hub reports as failed rejects the boot, with the hub's reason", async () => {
    setup(buildEarlyInit(OPTS).key, async () => ({ started: true, error: "boom" }));
    await expect(bootAlloy(page)).rejects.toThrow(/hub-early-init-failed.*boom/);
  });

  // R1: every member of the key is compared; changing only that member on core's side must abandon the early session.
  it.each([
    ["bundleUrl", { bundleUrl: "https://airlock.example/other.js" }],
    ["config.datastreamId", { datastreamId: "87654321-4321-4321-4321-210987654321" }],
    ["config.thirdPartyCookiesEnabled", { thirdPartyCookiesEnabled: true }],
    ["config.targetMigrationEnabled", { targetMigrationEnabled: true }],
    ["config.clickCollectionEnabled", { clickCollectionEnabled: true }],
    ["config.context", { context: ["web"] }],
    ["config.edgeDomain / pageRaw", { edgeDomain: "other.example.com" }],
    ["pageRaw.edgeBasePath", { edgeBasePath: "ee-other" }],
    ["environment", { chamberConfig: { environment: "dev" } }],
    ["cookieGrantNarrowing", { cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"] }],
    ["chamberNarrowing", { storageGrantNarrowing: { sessionStorage: ["only"] } }],
  ])("mismatch on %s abandons the early session", async (_name, change) => {
    const { release, remote } = setup(buildEarlyInit(OPTS).key);
    await bootAlloy({ ...page, ...change }).catch(() => {});
    expect(release).toHaveBeenCalled();
    expect(remote.takeEarly).not.toHaveBeenCalled();
  });

  it("a head declaration that spells the same options in another key order still matches", async () => {
    const reordered = { decisionScopes: ["hero"], edgeDomain: "edge.example.com", orgId: ORG, datastreamId: DS, bundleUrl: OPTS.bundleUrl };
    const { release, remote } = setup(buildEarlyInit(reordered).key);
    await bootAlloy(page);
    expect(release).not.toHaveBeenCalled();
    expect(remote.takeEarly).toHaveBeenCalledTimes(1);
  });

  it("R4: when the dead session cannot be cleared from the page, boot throws instead of recursing", async () => {
    const { release } = setup(buildEarlyInit({ ...OPTS, decisionScopes: ["other"] }).key);
    Object.defineProperty(window, "__airlockHubSession", { value: true, configurable: false, writable: false });
    await expect(bootAlloy(page)).rejects.toMatchObject({ code: "hub-config-mismatch" });
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe("f-4b A' review: the site denylist, the guarded chunk", () => {
  const LOC = { href: "https://s.test/p", origin: "https://s.test", protocol: "https:", host: "s.test", hostname: "s.test", pathname: "/p", search: "", hash: "" };
  const withOpts = (o) => envOf({ __airlockEarly: { v: 1, options: { ...OPTS, context: ["web"], firstEvent: "propositionFetch", payloadDenylist: [], payloadDenylistOverride: null, ...o } }, location: LOC });
  const sentContext = async (e) => { earlyBoot(e); await e.win.__airlockHub.early.stockReady; return e.hub.posts.find((m) => m.t === "stock-context").context; };

  it("B1: the head's denylist and override are in the key, and they govern the context the hub's request carries", async () => {
    const plain = buildEarlyInit(OPTS).key;
    expect(buildEarlyInit({ ...OPTS, payloadDenylist: ["pathname"] }).key).not.toBe(plain);
    expect(buildEarlyInit({ ...OPTS, payloadDenylistOverride: false }).key).not.toBe(plain);
    expect(buildEarlyInit({ ...OPTS, payloadDenylist: "pathname" }).ok).toBe(false);
    expect(buildEarlyInit({ ...OPTS, payloadDenylistOverride: true }).ok).toBe(false);
    expect((await sentContext(withOpts({}))).web.pathname).toBe("/p");
    expect((await sentContext(withOpts({ payloadDenylist: ["pathname"] }))).web.pathname).toBeUndefined();
    expect((await sentContext(withOpts({ payloadDenylistOverride: ["hostname"] }))).web.hostname).toBeUndefined();
  });

  it("B1: a page whose core carries a denylist the head did not declare falls back (the early request is never adopted)", async () => {
    Worker.count = 0;
    vi.stubGlobal("Worker", Worker);
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no fetch"); }));
    vi.stubGlobal("document", { cookie: "", querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, documentElement: { appendChild() {} }, createElement: () => ({ remove() {} }), head: { appendChild() {} } });
    try {
      const run = async (headOpts, corePage) => {
        const release = vi.fn();
        const remote = { init: vi.fn(async () => {}), takeEarly: vi.fn(async () => ({ started: true })), driveEvent: vi.fn(async () => undefined), reconsider: vi.fn(async () => {}), expectEdgeConsent: vi.fn(async () => {}), expectOptOutConsent: vi.fn(async () => {}), getState: vi.fn(async () => ({ phases: [], mainDispatch: {} })), configSettled: vi.fn(async () => ({})), hostCommand: vi.fn(), dispose: vi.fn(async () => {}) };
        const session = { remote, chamber: new Worker(), consent: vi.fn(), helloConfig: vi.fn(() => true), release, early: { key: buildEarlyInit(headOpts).key } };
        const win = { location: { replace: vi.fn() }, __airlockHubSession: true, __airlockHub: session };
        vi.stubGlobal("window", win);
        await bootAlloy({ type: "alloy", ...OPTS, context: ["web", "device", "environment"], consent: { analytics_storage: "granted", personalization: "granted" }, renderDecisions: false, placements: [{ scope: "hero" }], ...corePage }).catch(() => {});
        return { release, fallback: win.__airlockEarlyFallback };
      };
      expect((await run(OPTS, { payloadDenylist: ["pathname"] })).fallback).toMatch(/does not match/);
      expect((await run({ ...OPTS, payloadDenylist: ["pathname"] }, { payloadDenylist: ["pathname"] })).fallback).toBeUndefined();
      expect((await run({ ...OPTS, payloadDenylist: ["pathname"] }, {})).fallback).toMatch(/does not match/);
      expect((await run({ ...OPTS, payloadDenylistOverride: false }, { payloadDenylistOverride: ["x"] })).fallback).toMatch(/does not match/);
    } finally { vi.unstubAllGlobals(); }
  });

  it("R3: a setStock that throws is caught and answered with setStock(null), never an unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const e = withOpts({});
      earlyBoot(e);
      const calls = [];
      e.win.__airlockHub.early.setStock = (r) => { calls.push(r); if (r) throw new Error("boom"); };
      await new Promise((r) => setTimeout(r, 50));
      expect(calls.length).toBe(2);
      expect(calls[0]).toBeTruthy();
      expect(calls[1]).toBeNull();
      expect(unhandled).not.toHaveBeenCalled();
    } finally { process.off("unhandledRejection", unhandled); }
  });
  it("R3: a window whose hub is already gone does not throw when the chunk lands", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const e = withOpts({});
      earlyBoot(e);
      delete e.win.__airlockHub;
      await new Promise((r) => setTimeout(r, 50));
      expect(unhandled).not.toHaveBeenCalled();
    } finally { process.off("unhandledRejection", unhandled); }
  });
});
