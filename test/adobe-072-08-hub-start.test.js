// 072-08 S6c-3b: hub-start claims the prestarted workers, sends only grant-scoped data and maps consent to a vector.
import { describe, expect, it } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { startHubSession, consentVectorOf } from "../adapters/eds/hub-start.js";

const mk = () => { const posts = []; return { posts, postMessage: (m) => posts.push(m), addEventListener() {}, terminate() { posts.push("terminated"); } }; };
const env = (hub, chamber, extra = {}) => {
  const claims = [];
  const win = { __airlockPrestart: { claim: (u) => { claims.push(u); return u.endsWith("hub.worker.js") ? hub : u.endsWith("alloy-chamber.worker.js") ? chamber : null; } } };
  return { claims, win, location: { href: "https://s.test/p" }, document: { cookie: "kndctr_ORG_AdobeOrg_identity=a; session_secret=zzz", referrer: "" }, ...extra };
};

describe("consentVectorOf", () => {
  it("maps collect and personalize to the seal vector", () => {
    expect(consentVectorOf({ collect: true, personalize: false })).toEqual({ analytics_storage: "granted", personalization: "denied" });
    expect(consentVectorOf({})).toEqual({ analytics_storage: "denied", personalization: "denied" });
  });
});

describe("startHubSession", () => {
  it("N1: a purpose seen in an earlier partial vector and withdrawn later still bumps the generation", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const send = e.win.__airlockHub.consent;
    const gens = [];
    for (const v of [{ analytics_storage: "granted" }, { personalization: "granted" }, { analytics_storage: "denied" }]) { send(v); gens.push(hub.posts.filter((m) => m.t === "consent").at(-1).gen); }
    expect(gens).toEqual([0, 0, 1]);
  });

  it("f-3b N4: a seal-only vector goes out marked, a plain one is not marked", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const send = e.win.__airlockHub.consent;
    send({ analytics_storage: "granted", personalization: "granted" }, { sealOnly: true });
    expect(hub.posts.filter((m) => m.t === "consent").at(-1).sealOnly).toBe(true);
    send({ analytics_storage: "denied", personalization: "denied" });
    expect(hub.posts.filter((m) => m.t === "consent").at(-1).sealOnly).toBeUndefined();
  });

  it("f-3b v2 N1: a plain grant that repeats a seal-only grant is still sent, so Alloy sees the choice; a seal-only denial is sent plain", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const send = e.win.__airlockHub.consent;
    const G = { analytics_storage: "granted", personalization: "granted" };
    const sent = () => hub.posts.filter((m) => m.t === "consent");
    send(G, { sealOnly: true });
    send(G);
    expect(sent().map((m) => m.sealOnly)).toEqual([true, undefined]);
    send(G);
    expect(sent()).toHaveLength(2);
    send({ analytics_storage: "denied", personalization: "denied" }, { sealOnly: true });
    expect(sent().at(-1).sealOnly).toBeUndefined();
  });

  it("N2: an unchanged vector (the loader and core announcing the same consent) is sent once", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const send = e.win.__airlockHub.consent;
    const count = () => hub.posts.filter((m) => m.t === "consent").length;
    send({ analytics_storage: "granted" });
    const n = count();
    send({ analytics_storage: "granted" });
    expect(count()).toBe(n);
    send({ personalization: "granted" });
    expect(hub.posts.filter((m) => m.t === "consent").at(-1).vector).toEqual({ analytics_storage: "granted", personalization: "granted" });
    send({ analytics_storage: "denied" });
    expect(count()).toBe(n + 2);
  });

  it("hello carries only granted cookies; sets the page marker", () => {
    const hub = mk(); const chamber = mk(); const e = env(hub, chamber);
    const s = startHubSession({ datastreamId: "d", orgId: "ORG@AdobeOrg" }, {}, e);
    const hello = hub.posts.find((m) => m && m.t === "hello");
    expect(hello.cookies).toEqual({ kndctr_ORG_AdobeOrg_identity: "a" });
    expect(JSON.stringify(hello)).not.toContain("zzz");
    expect(e.win.__airlockHubSession).toBe(true);
    s.consent({ collect: true });
    expect(hub.posts.at(-1)).toMatchObject({ t: "consent", vector: { analytics_storage: "granted" } });
  });

  it("pump runs strict: a denied purpose does not reach fetch", () => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = (...a) => { calls.push(a); return Promise.resolve(new Response("{}")); };
    try {
      const hub = mk(); const e = env(hub, mk());
      const s = startHubSession({ datastreamId: "d" }, {}, e);
      s.consent({ collect: false });
      s.session.pump.onEgressReq({ v: 1, t: "egress-req", ts: 1, id: "1", gen: 0, purposes: ["analytics_storage"], url: "https://edge.adobedc.net/ee/v1/interact", method: "POST", headers: {}, body: "{}" });
      expect(calls).toEqual([]);
      expect(s.session.pump.stats().sent).toBe(0);
    } finally { globalThis.fetch = real; }
  });

  it("f-3b: the replay rig's all-granted stand-in is only a vector; a denied vector sent after it holds at the seal and the pump refuses every purpose", () => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = (...a) => { calls.push(a); return Promise.resolve(new Response("{}")); };
    try {
      const hub = mk(); const e = env(hub, mk());
      const s = startHubSession({ datastreamId: "d" }, {}, e);
      const base = { v: 1, t: "egress-req", ts: 1, gen: 0, url: "https://edge.adobedc.net/ee/v1/interact", method: "POST", headers: {}, body: "{}" };
      e.win.__airlockHub.consent({ analytics_storage: "granted", personalization: "granted" });
      expect(s.session.pump.onEgressReq({ ...base, id: "1", purposes: ["analytics_storage", "personalization"] })).toBe("sent");
      e.win.__airlockHub.consent({ analytics_storage: "denied", personalization: "denied" });
      for (const [id, purposes] of [["2", ["analytics_storage"]], ["3", ["personalization"]], ["4", ["analytics_storage", "personalization"]]]) {
        expect(s.session.pump.onEgressReq({ ...base, id, purposes })).not.toBe("sent");
      }
      expect(calls).toHaveLength(1);
    } finally { globalThis.fetch = real; }
  });

  it("f-4a R2: the main opt-out wiring (marker registration and pump declaration) lets a refusal's opt-out through, and only then", () => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = (...a) => { calls.push(a); return Promise.resolve(new Response("{}")); };
    try {
      const hub = mk(); const e = env(hub, mk());
      const s = startHubSession({ datastreamId: "d" }, {}, e);
      const consent = [{ standard: "Adobe", version: "1.0", value: { collect: { val: "n" } } }];
      const reqOf = (id, gen = 0) => ({ v: 1, t: "egress-req", ts: 1, id, gen, reply: true, exempt: "optout", purposes: ["analytics_storage", "personalization"], url: "https://edge.adobedc.net/ee/v1/privacy/set-consent", method: "POST", headers: {}, body: JSON.stringify({ consent, events: [{ xdm: { x: 1 } }] }) });
      e.win.__airlockHub.expectOptOut([consent], []);
      e.win.__airlockHub.consent({ analytics_storage: "pending" });
      expect(s.session.pump.onEgressReq(reqOf("p"))).toBe("dropped");
      e.win.__airlockHub.consent({ analytics_storage: "denied" });
      expect(s.session.pump.onEgressReq(reqOf("d", 1))).toBe("sent");
      expect(JSON.parse(calls[0][1].body)).toEqual({ consent });
    } finally { globalThis.fetch = real; }
  });

  it("N2: main's registry makes the pump refuse a hub claim narrower than Alloy's egress purposes", () => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = (...a) => { calls.push(a); return Promise.resolve(new Response("{}")); };
    try {
      const hub = mk(); const e = env(hub, mk());
      const s = startHubSession({ datastreamId: "d" }, {}, e);
      s.consent({ collect: true, personalize: true });
      const base = { v: 1, t: "egress-req", ts: 1, gen: 0, url: "https://edge.adobedc.net/ee/v1/interact", method: "POST", headers: {}, body: "{}" };
      expect(s.session.pump.onEgressReq({ ...base, id: "1", purposes: [] })).toBe("dropped");
      expect(s.session.pump.onEgressReq({ ...base, id: "2", purposes: ["analytics_storage"] })).toBe("dropped");
      expect(calls).toEqual([]);
      expect(s.session.pump.onEgressReq({ ...base, id: "3", purposes: ["analytics_storage", "personalization"] })).toBe("sent");
      expect(calls).toHaveLength(1);
    } finally { globalThis.fetch = real; }
  });

  it("N3: analytics granted with personalization pending sends an analytics-only interact through the pump", () => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = (...a) => { calls.push(a); return Promise.resolve(new Response("{}")); };
    try {
      const hub = mk(); const e = env(hub, mk());
      const s = startHubSession({ datastreamId: "d" }, {}, e);
      e.win.__airlockHub.consent({ analytics_storage: "granted", personalization: "pending" });
      const body = JSON.stringify({ events: [{ xdm: {}, query: { personalization: { schemas: ["s"] } } }] });
      const out = s.session.pump.onEgressReq({ v: 1, t: "egress-req", ts: 1, id: "1", gen: 0, purposes: ["analytics_storage", "personalization"], url: "https://edge.adobedc.net/ee/v1/interact", method: "POST", headers: {}, body });
      expect(out).toBe("sent");
      expect(JSON.parse(calls[0][1].body)).toEqual({ events: [{ xdm: {} }] });
    } finally { globalThis.fetch = real; }
  });

  it("bumps the opt-out generation only when a granted purpose is withdrawn", () => {
    const hub = mk(); const e = env(hub, mk());
    const s = startHubSession({ datastreamId: "d" }, {}, e);
    const gens = [];
    for (const c of [{ collect: true }, { collect: true, personalize: true }, { collect: false }]) { s.consent(c); gens.push(hub.posts.at(-1).gen); }
    expect(gens).toEqual([0, 0, 1]);
  });

  it("N1: granted -> pending -> denied still bumps the generation", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const send = e.win.__airlockHub.consent;
    const gens = [];
    for (const v of [{ analytics_storage: "granted" }, { analytics_storage: "pending" }, { analytics_storage: "denied" }]) { send(v); gens.push(hub.posts.at(-1).gen); }
    expect(gens).toEqual([0, 0, 1]);
  });

  it("returns null and claims no chamber when the hub is missing", () => {
    const chamber = mk(); const e = env(null, chamber);
    expect(startHubSession({}, {}, e)).toBeNull();
    expect(e.claims.every((u) => !u.endsWith("alloy-chamber.worker.js"))).toBe(true);
    expect(e.win.__airlockHubSession).toBeUndefined();
  });

  it("terminates the hub and returns null when the chamber was already claimed", () => {
    const hub = mk(); const e = env(hub, null);
    expect(startHubSession({}, {}, e)).toBeNull();
    expect(hub.posts).toContain("terminated");
    expect(e.win.__airlockHubSession).toBeUndefined();
  });

  it("N2: a fallback leaves a visible marker with the reason, and a started session leaves none", () => {
    const e1 = env(null, mk());
    expect(startHubSession({ datastreamId: "d" }, {}, e1)).toBeNull();
    expect(e1.win.__airlockHubFallback).toMatch(/hub worker not prestarted/);
    const e2 = env(mk(), null);
    expect(startHubSession({ datastreamId: "d" }, {}, e2)).toBeNull();
    expect(e2.win.__airlockHubFallback).toMatch(/chamber/);
    const e3 = env(mk(), mk());
    expect(startHubSession({ datastreamId: "d" }, {}, e3)).toBeTruthy();
    expect(e3.win.__airlockHubFallback).toBeUndefined();
    const win = {};
    expect(startHubSession({ datastreamId: "d" }, {}, { win, location: { href: "https://s.test/" } })).toBeNull();
    expect(win.__airlockHubFallback).toMatch(/prestart/);
  });

  it("N1: an invalid narrowing falls back with the 'invalid hub config' marker and claims nothing", () => {
    const e = env(mk(), mk());
    expect(startHubSession({ datastreamId: "d", orgId: "ORG@AdobeOrg" }, { airlock: { cookieGrantNarrowing: ["not_a_stock_cookie"] } }, e)).toBeNull();
    expect(e.win.__airlockHubFallback).toBe("invalid hub config");
    expect(e.claims).toEqual([]);
  });

  it("returns null without a prestart", () => {
    expect(startHubSession({}, {}, { win: {}, location: { href: "https://s.test/" }, document: {} })).toBeNull();
  });
});

describe("bootAlloy beside the hub session", () => {
  it("refuses to start a second chamber while the page marker is set", async () => {
    globalThis.window = { __airlockHubSession: true };
    let made = 0;
    globalThis.Worker = class { constructor() { made++; } };
    try {
      await expect(bootAlloy({ bundleUrl: "https://x.test/a.js", orgId: "O@AdobeOrg", datastreamId: "d", consentHold: false })).rejects.toThrow(/hub session/);
      expect(made).toBe(0);
    } finally { delete globalThis.window; delete globalThis.Worker; }
  });
});

describe("3c-2b-iii-b: the page marker carries the one hello-config sender", () => {
  it("sends a hello-config once, and publishes the started base path and narrowing", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d", orgId: "ORG@AdobeOrg", edgeBasePath: "ee-x" }, { airlock: { cookieGrantNarrowing: ["kndctr_ORG_AdobeOrg_identity"] } }, e);
    const m = e.win.__airlockHub;
    expect(m.edgeBasePath).toBe("ee-x");
    expect(m.narrowing.cookieGrantNarrowing).toEqual(["kndctr_ORG_AdobeOrg_identity"]);
    expect(m.helloConfig({ cookieGrantNarrowing: [] })).toBe(true);
    expect(m.helloConfig({ cookieGrantNarrowing: ["b"] })).toBe(false);
    expect(hub.posts.filter((p) => p.t === "hello-config")).toHaveLength(1);
  });
});

describe("3c-2c-a: hub worker lifetime", () => {
  it("release terminates the hub worker, and only the hub worker", () => {
    const hub = mk(); const chamber = mk(); const e = env(hub, chamber);
    startHubSession({ datastreamId: "d" }, {}, e);
    e.win.__airlockHub.release();
    expect(hub.posts).toContain("terminated");
    expect(chamber.posts).not.toContain("terminated");
  });

  it("f-4a: release closes the session's pump (no listener left, nothing sent after)", () => {
    const hub = mk(); const chamber = mk(); const e = env(hub, chamber);
    const added = []; const removed = [];
    hub.addEventListener = (k, f) => added.push(f); hub.removeEventListener = (k, f) => removed.push(f);
    startHubSession({ datastreamId: "d" }, {}, e);
    e.win.__airlockHub.release();
    expect(removed).toEqual(added);
    expect(added.length).toBe(1);
  });
  it("N2: release clears the marker, so a re-boot cannot adopt the dead session, and a second release is a no-op", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const { release } = e.win.__airlockHub;
    release();
    expect(e.win.__airlockHubSession).toBeUndefined();
    expect(e.win.__airlockHub).toBeUndefined();
    release();
    expect(hub.posts.filter((p) => p === "terminated")).toHaveLength(1);
  });

  it("a partial vector is never dropped as a duplicate: only a repeat of what the hub holds is", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const send = e.win.__airlockHub.consent;
    const sent = () => hub.posts.filter((m) => m.t === "consent");
    send({ analytics_storage: "granted", personalization: "granted" });
    const n = sent().length;
    send({ analytics_storage: "granted" });
    expect(sent().length).toBe(n);
    send({ personalization: "denied" });
    expect(sent().length).toBe(n + 1);
    expect(sent().at(-1).vector).toEqual({ analytics_storage: "granted", personalization: "denied" });
  });
});

describe("3c-2c-b: marker carries the main-side consent and edge hooks; release checks ownership", () => {
  it("adobeConsent reaches the hub as adobe-consent, and edge hooks reach the pump", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const m = e.win.__airlockHub;
    m.adobeConsent({ id: 1, consent: [] });
    expect(hub.posts.find((p) => p.t === "adobe-consent")).toMatchObject({ id: 1 });
    expect(m.configureEdge({ consentEdge: { path: "x" } })).toBe(true);
    expect(m.configureEdge({ consentEdge: { path: "y" } })).toBe(false);
    expect(() => m.expectEdge([[{ a: 1 }]])).not.toThrow();
  });

  it("an adobe-consent object is always paired with a vector message after it, even when the vector repeats what the hub holds", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const m = e.win.__airlockHub;
    m.consent({ analytics_storage: "granted" });
    m.adobeConsent({ id: 1, consent: [] });
    m.consent({ analytics_storage: "granted" });
    const types = hub.posts.filter((p) => p.t === "consent" || p.t === "adobe-consent").map((p) => p.t);
    expect(types).toEqual(["consent", "adobe-consent", "consent"]);
    m.consent({ analytics_storage: "granted" });
    expect(hub.posts.filter((p) => p.t === "consent")).toHaveLength(2);
  });

  it("stockContext reaches the hub, since the chamber ignores the worker scope once linked", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    e.win.__airlockHub.stockContext({ web: { url: "https://s.test/" } });
    expect(hub.posts.at(-1)).toMatchObject({ t: "stock-context", context: { web: { url: "https://s.test/" } } });
  });

  it("a release from a replaced marker does not delete the newer session's marker", () => {
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d" }, {}, e);
    const { release } = e.win.__airlockHub;
    const newer = { remote: {}, chamber: {} };
    e.win.__airlockHub = newer;
    release();
    expect(e.win.__airlockHub).toBe(newer);
  });
});

describe("startHubSession write-backs to the page (G2)", () => {
  const live = () => { const l = []; const hub = { posts: [], postMessage: (m) => hub.posts.push(m), addEventListener: (_t, f) => l.push(f), terminate() {} }; return { hub, send: (m) => l.forEach((f) => f({ data: { v: 1, ts: 1, ...m } })) }; };
  const store = () => { const d = new Map(); return { d, setItem: (k, v) => d.set(k, v), removeItem: (k) => d.delete(k), getItem: (k) => d.get(k) ?? null }; };
  const setup = () => {
    const { hub, send } = live();
    const e = env(hub, mk(), { document: { cookie: "", referrer: "" } });
    const writes = [];
    Object.defineProperty(e.document, "cookie", { get: () => "", set: (v) => { writes.push(v); } });
    const local = store();
    const prev = globalThis.localStorage;
    globalThis.localStorage = local;
    startHubSession({ datastreamId: "d", orgId: "ORG@AdobeOrg" }, {}, e);
    return { send, writes, local, restore: () => { globalThis.localStorage = prev; } };
  };

  it("applies a granted cookie and storage write, and a removal", () => {
    const t = setup();
    try {
      t.send({ t: "cookie-write", value: "kndctr_ORG_AdobeOrg_identity=abc", withAttrs: "kndctr_ORG_AdobeOrg_identity=abc; SameSite=Lax" });
      expect(t.writes).toEqual(["kndctr_ORG_AdobeOrg_identity=abc"]);
      t.send({ t: "storage-write", area: "localStorage", key: "com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0", value: "x" });
      expect(t.local.d.get("com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0")).toBe("x");
      t.send({ t: "storage-write", area: "localStorage", key: "com.adobe.alloy.ORG_AdobeOrg.consentHashes.Adobe.2.0", value: null });
      expect(t.local.d.size).toBe(0);
    } finally { t.restore(); }
  });

  it("drops a cookie or storage write outside the grant or with a malformed shape", () => {
    const t = setup();
    try {
      for (const value of ["session_secret=zzz", "bad name=1", "=x", 5, undefined]) t.send({ t: "cookie-write", value });
      expect(t.writes).toEqual([]);
      for (const m of [{ area: "localStorage", key: "evil", value: "1" }, { area: "cookie", key: "x", value: "1" }, { area: "localStorage", key: 3, value: "1" }, { area: "localStorage", key: "evil", value: {} }]) t.send({ t: "storage-write", ...m });
      expect([...t.local.d.keys()]).toEqual([]);
    } finally { t.restore(); }
  });
});


describe("startHubSession keeps a stored consent cookie until Alloy has seen a choice", () => {
  const CK = "kndctr_ORG_AdobeOrg_consent";
  const gone = { t: "cookie-write", value: `${CK}=; path=/; expires=Mon, 21 Dec 2026 16:45:53 GMT` };
  const setup = (jar) => {
    const l = []; const hub = { posts: [], postMessage: (m) => hub.posts.push(m), addEventListener: (_t, f) => l.push(f), terminate() {} };
    const e = env(hub, mk(), { document: { referrer: "" } });
    const writes = [];
    Object.defineProperty(e.document, "cookie", { get: () => jar, set: (v) => { writes.push(v); } });
    startHubSession({ datastreamId: "d", orgId: "ORG@AdobeOrg" }, {}, e);
    return { writes, e, send: (m) => l.forEach((f) => f({ data: { v: 1, ts: 1, ...m } })) };
  };

  it("a returning visitor: the chamber's start-up removal of the stored grant never reaches the page", () => {
    const t = setup(`${CK}=general%3Din`);
    t.send(gone);
    expect(t.writes).toEqual([]);
    t.send({ t: "cookie-write", value: `${CK}=general=in; path=/` });
    expect(t.writes).toEqual([`${CK}=general=in; path=/`]);
  });

  it("the removal passes once Alloy has been told a plain choice", () => {
    const t = setup(`${CK}=general%3Din`);
    t.e.win.__airlockHub.consent({ analytics_storage: "denied", personalization: "denied" });
    t.send(gone);
    expect(t.writes).toHaveLength(1);
  });

  it("a cold visit, or a stored refusal, is passed through unchanged", () => {
    for (const jar of ["", `${CK}=general%3Dout`]) {
      const t = setup(jar);
      t.send(gone);
      expect(t.writes).toHaveLength(1);
    }
  });
});

describe("f-4b R4: the early init rides hello", () => {
  it("startHubSession puts air.early in the hello and exposes its key on the marker", () => {
    const hub = mk(); const chamber = mk();
    const early = { key: "k9", init: { bundleUrl: "https://s.test/a.js", config: { datastreamId: "d", orgId: "o@AdobeOrg" } } };
    const e = env(hub, chamber);
    startHubSession({ datastreamId: "d", orgId: "o@AdobeOrg" }, { airlock: { early } }, e);
    expect(e.win.__airlockHub.early).toMatchObject({ key: "k9", eventFp: null });
    expect(hub.posts.find((p) => p && p.t === "hello").early).toEqual(early);
    const hub2 = mk();
    const e2 = env(hub2, mk());
    startHubSession({ datastreamId: "d", orgId: "o@AdobeOrg" }, {}, e2);
    expect(e2.win.__airlockHub.early).toBeNull();
    expect(hub2.posts.find((p) => p && p.t === "hello").early).toBeUndefined();
  });

  it("A': the marker's dropHeldDecisions forgets decisions no sink has claimed", () => {
    const hub = mk(); const handlers = [];
    hub.addEventListener = (_t, fn) => handlers.push(fn);
    hub.emit = (data) => handlers.forEach((fn) => fn({ data }));
    const e = env(hub, mk());
    startHubSession({ datastreamId: "d", orgId: "o@AdobeOrg" }, {}, e);
    hub.emit({ v: 1, t: "decisions", ts: 1, decisions: [{ id: "a" }] });
    e.win.__airlockHub.dropHeldDecisions();
    const got = [];
    e.win.__airlockHub.onDecisions(() => got.push(1));
    expect(got).toEqual([]);
  });

  it("A': setStock settles stockReady with the fingerprint and relays the context; a failed chunk settles null and relays an empty one", async () => {
    const mkEarly = (event) => ({ key: "k", init: { bundleUrl: "https://s.test/a.js", config: { datastreamId: "d", orgId: "o@AdobeOrg" } }, awaitContext: true, ...(event ? { event } : {}) });
    const hub = mk(); const e = env(hub, mk());
    startHubSession({ datastreamId: "d", orgId: "o@AdobeOrg" }, { airlock: { early: mkEarly({ descriptor: {}, fp: "FP" }) } }, e);
    const early = e.win.__airlockHub.early;
    expect(early.eventFp).toBe("FP");
    early.setStock({ context: { web: { host: "s.test" } }, fp: "STOCK" });
    expect(await early.stockReady).toBe("STOCK");
    expect(hub.posts.filter((p) => p && p.t === "stock-context").map((p) => p.context)).toEqual([{ web: { host: "s.test" } }]);
    const hub2 = mk(); const e2 = env(hub2, mk());
    startHubSession({ datastreamId: "d", orgId: "o@AdobeOrg" }, { airlock: { early: mkEarly() } }, e2);
    e2.win.__airlockHub.early.setStock(null);
    expect(await e2.win.__airlockHub.early.stockReady).toBeNull();
    expect(hub2.posts.filter((p) => p && p.t === "stock-context").map((p) => p.context)).toEqual([{}]);
  });
});
