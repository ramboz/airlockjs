import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootAlloy, createAlloyCommandBridge } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";

// Slice 071-52 (hold H7, ADR-0062 amendment): setConsent identityMap. Real bootAlloy + command bridge + a hermetic fake chamber worker
// that, like stock, puts the page's map (plus an optional Alloy-added ECID) on the set-consent wire and lets each test decide when a request fires.
// SYNTHETIC: no real SDK, no stock message text. R52-* are RED at base 686f44f5 by assertion; G52-* are green before and after (R52-15b / G52-20 renamed after review; R52-16/17/19/22 fail at base).
const DS = "12345678-1234-1234-1234-123456789012";
const SETC = `https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=${DS}`;
const PENDING = { analytics_storage: "pending", personalization: "pending" };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const OUT = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
const TCF = { standard: "IAB TCF", version: "2.0", value: "CPxyz", gdprApplies: true };
const X = { id: "x", authenticatedState: "ambiguous", primary: true };
const Y = { id: "y", authenticatedState: "authenticated" };
const ECID = { id: "ECIDVALUE", authenticatedState: "ambiguous", primary: false };
const MAP_A = { CRM: [X] };
const MAP_B = { CRM: [X], ID: [Y] };
const entry = (extra = {}) => ({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", consent: PENDING, onDecisions: () => {}, ...extra });

let diags; let fetchLog; let respond;

class Worker {
  constructor() {
    this.handlers = []; this.messages = []; Worker.last = this;
    this.connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy: () => Promise.resolve({}) });
    this.connector.init({ decisions: { deliver: () => {} } });
  }
  addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
  removeEventListener(t, fn) { this.handlers = this.handlers.filter((h) => h !== fn); }
  terminate() {}
  emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
  postMessage(m) {
    this.messages.push(m);
    if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    if (m.type === "adobeConsent") { this.array = m.consent; this.outId = m.id; }
  }
  // The stock request for the last posted object: consent, the page's map as given, plus an optional Alloy-added ECID.
  fire(id, wireMap, consent = this.array) {
    const body = JSON.stringify({ consent, ...(wireMap === undefined ? {} : { identityMap: wireMap }), query: { identity: { fetch: ["ECID"] } }, meta: { state: { domain: "x", entries: [] } } });
    this.emit({ type: "intercepted-fetch", id, url: SETC, method: "POST", headers: { "content-type": "application/json" }, body });
  }
  sent(kind) { return this.messages.filter((m) => m.type === kind); }
  responses() { return this.messages.filter((m) => m.type === "intercepted-fetch-response"); }
}
Worker.last = null;

const toRes = (r) => {
  const status = r && r.__status ? r.__status : 200;
  const body = r && r.__status ? (r.body ?? {}) : r;
  return { ok: status < 400, status, statusText: "S", headers: { get: () => "application/json" }, text: async () => JSON.stringify(body) };
};
beforeEach(() => {
  diags = []; fetchLog = []; respond = () => ({ handle: [] });
  vi.stubGlobal("Worker", Worker);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn((url, init) => { fetchLog.push({ url, init }); const r = respond(url, init); return r && typeof r.then === "function" ? r.then(toRes) : Promise.resolve(toRes(r)); }));
});
afterEach(() => vi.unstubAllGlobals());

const boot = async (extra) => {
  const handle = await bootAlloy(entry({ onDiagnostic: (d) => diags.push(d), ...extra }));
  return { handle, worker: Worker.last, alloy: createAlloyCommandBridge(handle, { onDiagnostic: (d) => diags.push(d) }) };
};
const settle = async (p) => { await Promise.race([Promise.resolve(p).catch(() => {}), tick(60)]); };
const rejection = async (p) => { let err; await Promise.race([Promise.resolve(p).catch((e) => { err = e; }), tick(60)]); return err; };
const sentBodies = () => fetchLog.filter((f) => String(f.url).includes("privacy/set-consent")).map((f) => JSON.parse(f.init.body));
const BAD_MAPS = [
  ["a string", "abc"], ["a number", 5], ["true", true], ["an array", [1]], ["a non-array namespace", { CRM: "u1" }],
  ["a bare id string", { CRM: ["u1"] }], ["a non-object identity", { CRM: [5] }], ["an identity with an unknown field", { CRM: [{ id: "u", foo: 1 }] }],
  ["a non-string id", { CRM: [{ id: 7 }] }], ["a bad authenticatedState", { CRM: [{ id: "u", authenticatedState: "maybe" }] }],
  ["a non-boolean primary", { CRM: [{ id: "u", primary: "yes" }] }], ["an empty string", ""], ["false", false],
];

describe("071-52 AC1/AC13: a malformed identityMap rejects before any consent is applied", () => {
  it.each(BAD_MAPS)("R52-7: %s rejects, 0 chamber consent messages, consent unchanged", async (_n, bad) => {
    const { handle, worker, alloy } = await boot();
    await tick();
    const before = worker.messages.length;
    expect(await rejection(alloy("setConsent", { consent: OUT, identityMap: bad }))).toBeInstanceOf(Error);
    expect(worker.messages.length).toBe(before);
    handle.dispose();
  });

  it("R52-8: consentHold:false rejects a bad map too (no consent ref, still refused)", async () => {
    const { handle, worker, alloy } = await boot({ consentHold: false, consent: undefined });
    await tick();
    const before = worker.messages.length;
    expect(await rejection(alloy("setConsent", { consent: OUT, identityMap: { CRM: "u1" } }))).toBeInstanceOf(Error);
    expect(worker.messages.length).toBe(before);
    handle.dispose();
  });

  it("R52-9: a direct handle.setAdobeConsent with a bad map rejects with no chamber message (AC13, vector boot)", async () => {
    const { handle, worker } = await boot();
    await tick();
    const before = worker.messages.length;
    expect(await rejection(handle.setAdobeConsent(OUT, { identityMap: { CRM: "u1" } }))).toBeInstanceOf(Error);
    expect(worker.messages.length).toBe(before);
    handle.dispose();
  });

  it.each([["undefined", undefined], ["null", null], ["a valid map", MAP_A]])("G52-7: %s applies consent", async (_n, map) => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, ...(map === undefined ? {} : { identityMap: map }) }));
    expect(worker.sent("adobeConsent")).toHaveLength(1);
    handle.dispose();
  });
});

describe("071-52 AC3/AC11: the map rides the one adobeConsent message", () => {
  it("R52-10: a valid map is inside the single adobeConsent message and no second message is added", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    const before = worker.messages.length;
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    const posted = worker.messages.slice(before);
    expect(posted.filter((m) => m.type === "adobeConsent")).toHaveLength(1);
    expect(posted.find((m) => m.type === "adobeConsent").identityMap).toEqual(MAP_A);
    expect(posted.map((m) => m.type)).toEqual(["adobeConsent", "setConsent"]);
    handle.dispose();
  });

  it("G52-8: with no map the message carries no identityMap key", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT }));
    expect(Object.hasOwn(worker.sent("adobeConsent")[0], "identityMap")).toBe(false);
    handle.dispose();
  });

  it("R52-11: the map is passed by value (mutating the caller's object afterwards changes nothing)", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    const m = { CRM: [{ ...X }] };
    await settle(alloy("setConsent", { consent: OUT, identityMap: m }));
    m.CRM[0].id = "mutated";
    expect(worker.sent("adobeConsent")[0].identityMap).toEqual(MAP_A);
    handle.dispose();
  });
});

describe("071-52 AC3/AC4/AC6: the out refusal carries the registered map end to end", () => {
  it("R52-12: out + map: the refusal forwards identityMap (Alloy ECID dropped); the rest is stripped as before", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    worker.fire("c1", { ECID: [ECID], ...MAP_A });
    await tick();
    const bodies = sentBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0].identityMap).toEqual(MAP_A);
    expect(JSON.stringify(bodies[0])).not.toContain("ECIDVALUE");
    expect(bodies[0].query).toBeUndefined();
    handle.dispose();
  });

  it("G52-9: out with no map: a wire identityMap the chamber added is stripped, the refusal forwards", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT }));
    worker.fire("c1", { CRM: [X] });
    await tick();
    expect(sentBodies()).toHaveLength(1);
    expect(sentBodies()[0].identityMap).toBeUndefined();
    handle.dispose();
  });

  it("G52-10: a chamber-altered map (changed identity) is stripped, not forwarded and not held", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    worker.fire("c1", { CRM: [{ ...X, id: "evil" }] });
    await tick();
    expect(sentBodies()).toHaveLength(1);
    expect(sentBodies()[0].identityMap).toBeUndefined();
    handle.dispose();
  });

  it("R52-13: a wire map `{A:[x],B:[]}` registers in stock wire form: it forwards {A:[x]}", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: { A: [X], B: [] } }));
    worker.fire("c1", { A: [X] });
    await tick();
    expect(sentBodies()[0].identityMap).toEqual({ A: [X] });
    handle.dispose();
  });

  it("G52-11: an empty map registers nothing; a wire map is stripped", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: { A: [] } }));
    worker.fire("c1", { A: [X] });
    await tick();
    expect(sentBodies()[0].identityMap).toBeUndefined();
    handle.dispose();
  });

  it("R52-14: two same-consent calls post two adobeConsent messages, each with its own map; mapA's outstanding request forwards mapA", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    const fireA = () => worker.fire("a1", MAP_A);
    await settle(alloy("setConsent", { consent: OUT, identityMap: { CRM: [Y] } }));
    expect(worker.sent("adobeConsent").map((m) => m.identityMap)).toEqual([MAP_A, { CRM: [Y] }]);
    fireA();
    await tick();
    expect(sentBodies()[0].identityMap).toEqual(MAP_A);
    handle.dispose();
  });

  it("R52-15: mapB subset of mapA, mapA outstanding: mapA's request still forwards mapA", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_B }));
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    worker.fire("a1", MAP_B);
    await tick();
    expect(sentBodies()[0].identityMap).toEqual(MAP_B);
    handle.dispose();
  });

  it("R52-16: mapA's request failed (429) after it left, then mapB (superset): the re-send forwards mapB", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    respond = () => ({ __status: 429, body: {} });
    worker.fire("a1", MAP_A);
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_B }));
    respond = () => ({ handle: [] });
    worker.fire("a2", { ECID: [ECID], ...MAP_B });
    await tick();
    const bodies = sentBodies();
    expect(bodies.at(-1).identityMap).toEqual(MAP_B);
    handle.dispose();
  });

  it("R52-17: mapA in flight and retired, then mapB, then mapA fails for good: the re-send forwards mapB", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    let release;
    respond = () => new Promise((r) => { release = () => r({ __status: 503, body: {} }); });
    worker.fire("a1", MAP_A);
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_B }));
    release();
    await tick(80);
    respond = () => ({ handle: [] });
    worker.fire("a2", MAP_B);
    await tick();
    expect(sentBodies().at(-1).identityMap).toEqual(MAP_B);
    handle.dispose();
  });

  it("R52-15b: mapA's request succeeds while mapB was appended to its generation: mapB's replay is held (stock's hash stops it; no second generation)", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_B }));
    worker.fire("a1", MAP_A);
    await tick();
    expect(sentBodies()).toHaveLength(1);
    worker.fire("a2", MAP_B);
    await tick();
    expect(sentBodies()).toHaveLength(1);
    handle.dispose();
  });

  it("R52-24: with a handle that has no setAdobeConsent, the bridge itself rejects a bad map before the vector is applied", async () => {
    const setConsent = vi.fn();
    const bridge = createAlloyCommandBridge({ setConsent });
    for (const bad of [{ CRM: "u1" }, { CRM: [{ id: "u", foo: 1 }] }, [], "x", { CRM: [{ id: 1 }] }]) {
      expect(await rejection(bridge("setConsent", { consent: OUT, identityMap: bad }))).toBeInstanceOf(Error);
    }
    expect(setConsent).not.toHaveBeenCalled();
  });

  it("R52-23: repeat visit: out+mapA lingers unsent, then in, then out+mapB with an Alloy ECID: the request forwards mapB and retires the newer generation; a replay is held (064-34)", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    await settle(alloy("setConsent", { consent: IN }));
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_B }));
    worker.fire("r1", { ECID: [ECID], ...MAP_B });
    await tick();
    expect(sentBodies()).toHaveLength(1);
    expect(sentBodies()[0].identityMap).toEqual(MAP_B);
    worker.fire("r2", { ECID: [ECID], ...MAP_B });
    await tick();
    expect(sentBodies()).toHaveLength(1);
    handle.dispose();
  });

  it("G52-12: in + mapA then out + mapB: the in map never rides the refusal", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: IN, identityMap: { CRM: [{ id: "inmap" }] } }));
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_B }));
    worker.fire("c1", { CRM: [{ id: "inmap" }], ...MAP_B }, OUT);
    await tick();
    const refusals = sentBodies().filter((b) => b.consent[0].value.collect.val === "n");
    expect(refusals).toHaveLength(1);
    expect(JSON.stringify(refusals[0])).not.toContain("inmap");
    handle.dispose();
  });

  it("G52-13: the out response's kndctr identity write-back is dropped at the seal (cookie-consent)", async () => {
    const writes = [];
    vi.stubGlobal("document", { get cookie() { return ""; }, set cookie(v) { writes.push(String(v)); } });
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    worker.fire("c1", MAP_A);
    await tick();
    worker.emit({ type: "cookie-writeback", value: "kndctr_ORG_AdobeOrg_identity=NEWECID; Path=/" });
    await tick();
    expect(writes.join("|")).not.toContain("NEWECID");
    expect(diags.some((d) => d.kind === "cookie-consent" && d.name === "kndctr_ORG_AdobeOrg_identity")).toBe(true);
    handle.dispose();
  });
});

describe("071-52 AC5/AC11: TCF / Adobe 1.0 carries no map; the vector fallback carries none", () => {
  it.each([["TCF only", [TCF]], ["mixed [Adobe, TCF]", [...OUT, TCF]]])("R52-18: %s with a valid map posts no identityMap and warns consent-identity-dropped", async (_n, consent) => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent, identityMap: MAP_A }));
    expect(worker.sent("adobeConsent").every((m) => !Object.hasOwn(m, "identityMap"))).toBe(true);
    expect(diags.filter((d) => d.kind === "consent-identity-dropped")).toHaveLength(1);
    handle.dispose();
  });

  it("R52-19: the exempt TCF request is identity-stripped even if the chamber puts a top-level identityMap on it", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: [TCF], identityMap: MAP_A }));
    worker.fire("t1", { CRM: [X] });
    await tick();
    const bodies = sentBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0].identityMap).toBeUndefined();
    expect(bodies[0].query?.identity?.fetch).toBeUndefined();
    handle.dispose();
  });

  it("G52-20: the mixed [Adobe n, TCF] refusal registers no companion: its wire identityMap is stripped", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: [...OUT, TCF], identityMap: MAP_A }));
    worker.fire("t1", MAP_A);
    await tick();
    expect(sentBodies().every((b) => b.identityMap === undefined)).toBe(true);
    handle.dispose();
  });
});

describe("071-52 AC11: the chamber hands the map to stock's setConsent and the vector retry carries none (real worker file)", () => {
  let fakeSelf; let alloy;
  const send = (m) => fakeSelf.onmessage({ data: m });
  const GRANT = { analytics_storage: "granted", personalization: "granted" };
  beforeEach(async () => {
    alloy = vi.fn(() => Promise.resolve({}));
    fakeSelf = { postMessage: vi.fn(), alloy, fetch: vi.fn() };
    globalThis.self = fakeSelf;
    vi.resetModules();
    await import("../connectors/alloy/alloy-chamber.worker.js");
  });
  afterEach(() => { delete globalThis.self; });

  it("R52-21: the object call carries the map; a later vector-only message carries none (it is used once)", async () => {
    send({ type: "adobeConsent", consent: IN, identityMap: MAP_A });
    send({ type: "setConsent", consent: GRANT });
    await tick(5);
    expect(alloy).toHaveBeenCalledWith("setConsent", { consent: IN, identityMap: MAP_A });
    send({ type: "setConsent", consent: GRANT });
    await tick(5);
    expect(alloy.mock.calls[1][1]).not.toHaveProperty("identityMap");
  });

  it("R52-22: after Alloy rejects the object, the vector-shaped retry calls setConsent without an identityMap", async () => {
    alloy.mockImplementationOnce(() => Promise.reject(new Error("invalid consent")));
    send({ type: "adobeConsent", consent: IN, identityMap: MAP_A });
    send({ type: "setConsent", consent: GRANT });
    await tick(10);
    expect(alloy).toHaveBeenCalledTimes(2);
    expect(alloy.mock.calls[0][1]).toEqual({ consent: IN, identityMap: MAP_A });
    expect(alloy.mock.calls[1][1]).not.toHaveProperty("identityMap");
  });

  it("G52-14: a map that is not plain data is dropped; the object call goes without it", async () => {
    send({ type: "adobeConsent", consent: IN, identityMap: { CRM: [{ id: "x", fn() {} }] } });
    send({ type: "setConsent", consent: GRANT });
    await tick(5);
    expect(alloy.mock.calls[0][1]).toEqual({ consent: IN });
  });
});

const ADOBE1 = [{ standard: "Adobe", version: "1.0", value: { general: "in" } }];
const MAP_Z = { CRM: [{ id: "z", authenticatedState: "ambiguous" }] };

describe("071-52 review v1: AC7 a failed request re-sends the same body with the registered map", () => {
  const failures = [
    ["429", () => ({ __status: 429, body: {} })],
    ["500", () => ({ __status: 500, body: {} })],
    ["a thrown fetch", () => { throw new Error("network down"); }],
  ];
  it.each(failures)("R52-25: after %s the re-send forwards the map again; a different map never matches the restored generation", async (_n, failing) => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    respond = failing;
    worker.fire("f1", { ECID: [ECID], ...MAP_A });
    await tick();
    respond = () => ({ handle: [] });
    worker.fire("f2", { ECID: [ECID], ...MAP_A });
    await tick();
    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[0].identityMap).toEqual(MAP_A);
    expect(bodies[1].identityMap).toEqual(MAP_A);
    worker.fire("f3", MAP_Z);
    await tick();
    expect(sentBodies().filter((b) => b.identityMap && JSON.stringify(b.identityMap).includes('"z"'))).toHaveLength(0);
    handle.dispose();
  });

  it("R52-25b: while the failed generation is restored, a request with a different map forwards consent+meta without identityMap", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    respond = () => ({ __status: 500, body: {} });
    worker.fire("f1", MAP_A);
    await tick();
    respond = () => ({ handle: [] });
    worker.fire("f2", MAP_Z);
    await tick();
    const bodies = sentBodies();
    const last = bodies[bodies.length - 1];
    expect(last).toBeDefined();
    expect(last.consent).toBeDefined();
    expect(Object.hasOwn(last, "identityMap")).toBe(false);
    handle.dispose();
  });

  it("R52-26: after the host's own timeout (egress.onTimeout) the re-send forwards the map again", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    respond = () => new Promise(() => {});
    worker.fire("t1", MAP_A);
    await tick(5300);
    respond = () => ({ handle: [] });
    worker.fire("t2", MAP_A);
    await tick();
    const bodies = sentBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[1].identityMap).toEqual(MAP_A);
    handle.dispose();
  }, 15000);
});

describe("071-52 review v1: AC1/AC2/AC13 the reject leaves everything untouched", () => {
  it("R52-16: a bad map rejects with no diagnostic, no state change and no chamber message; a bad map beside a bad consent rejects without the consent warning", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    const stateBefore = JSON.stringify(handle.getState());
    const before = worker.messages.length;
    const nd = diags.length;
    expect(await rejection(alloy("setConsent", { consent: OUT, identityMap: { CRM: "u1" } }))).toBeInstanceOf(Error);
    expect(await rejection(alloy("setConsent", { consent: "garbage", identityMap: { CRM: "u1" } }))).toBeInstanceOf(Error);
    expect(diags.length).toBe(nd);
    expect(JSON.stringify(handle.getState())).toBe(stateBefore);
    expect(worker.messages.length).toBe(before);
    handle.dispose();
  });

  it("R52-17: a handle.setAdobeConsent reject leaves the consent state unchanged", async () => {
    const { handle, worker } = await boot();
    await tick();
    const stateBefore = JSON.stringify(handle.getState());
    const before = worker.messages.length;
    expect(await rejection(handle.setAdobeConsent(IN, { identityMap: { CRM: "u1" } }))).toBeInstanceOf(Error);
    expect(JSON.stringify(handle.getState())).toBe(stateBefore);
    expect(worker.messages.length).toBe(before);
    handle.dispose();
  });

  it.each([["an empty map", {}, false], ["a null identity entry (stock items are nullable)", { CRM: [null] }, false], ["an empty identity object", { CRM: [{}] }, false]])("G52-18: %s", async (_n, map, rejects) => {
    const { handle, worker, alloy } = await boot();
    await tick();
    const before = worker.sent("adobeConsent").length;
    const err = await rejection(alloy("setConsent", { consent: OUT, identityMap: map }));
    if (rejects) expect(err).toBeInstanceOf(Error);
    else { expect(err).toBeUndefined(); expect(worker.sent("adobeConsent").length).toBe(before + 1); }
    handle.dispose();
  });
});

describe("071-52 review v1: AC6 in/out interleaving", () => {
  it("R52-19: in+mapA, out+mapB, in+mapC: only mapB rides the refusal", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    const A = { CRM: [{ id: "amap" }] };
    const C = { CRM: [{ id: "cmap" }] };
    await settle(alloy("setConsent", { consent: IN, identityMap: A }));
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_B }));
    worker.fire("o1", { ECID: [ECID], ...MAP_B }, OUT);
    await tick();
    await settle(alloy("setConsent", { consent: IN, identityMap: C }));
    const refusals = sentBodies().filter((b) => b.consent[0].value.collect.val === "n");
    expect(refusals).toHaveLength(1);
    expect(refusals[0].identityMap).toEqual(MAP_B);
    expect(JSON.stringify(refusals[0])).not.toMatch(/amap|cmap/);
    handle.dispose();
  });
});

describe("071-52 review v1: AC10 boot modes", () => {
  it("R52-27: no consent input: an out call forwards the checked map and drops the Alloy ECID", async () => {
    const { handle, worker, alloy } = await boot({ consent: undefined });
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    worker.fire("n1", { ECID: [ECID], ...MAP_A });
    await tick();
    const bodies = sentBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0].identityMap).toEqual(MAP_A);
    expect(JSON.stringify(bodies[0])).not.toContain("ECIDVALUE");
    handle.dispose();
  });

  it("G52-21: consentHold:false without a vector: a valid map resolves and posts no chamber message", async () => {
    const { handle, worker, alloy } = await boot({ consentHold: false, consent: undefined });
    await tick();
    const before = worker.messages.length;
    expect(await rejection(alloy("setConsent", { consent: OUT, identityMap: MAP_A }))).toBeUndefined();
    expect(worker.messages.length).toBe(before);
    handle.dispose();
  });

  it("R52-22: strict regime behaves as a vector boot: out + map forwards the checked map", async () => {
    const { handle, worker, alloy } = await boot({ consentStrict: true });
    await tick();
    await settle(alloy("setConsent", { consent: OUT, identityMap: MAP_A }));
    worker.fire("s1", { ECID: [ECID], ...MAP_A });
    await tick();
    expect(sentBodies().at(-1).identityMap).toEqual(MAP_A);
    handle.dispose();
  });
});

describe("071-52 review v1: AC5 warn half and the double-warn nit", () => {
  it.each([["[Adobe y, TCF]", [...IN, TCF]], ["Adobe 1.0", ADOBE1]])("R52-28: %s + map posts no identityMap and emits exactly one consent-identity-dropped", async (_n, consent) => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent, identityMap: MAP_A }));
    expect(worker.sent("adobeConsent").length).toBeGreaterThan(0);
    expect(worker.sent("adobeConsent").every((m) => !Object.hasOwn(m, "identityMap"))).toBe(true);
    expect(diags.filter((d) => d.kind === "consent-identity-dropped")).toHaveLength(1);
    handle.dispose();
  });

  it("R52-29: a TCF + map call whose chamber post throws warns consent-identity-dropped once", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    const post = worker.postMessage.bind(worker);
    worker.postMessage = (m) => { if (m.type === "adobeConsent") throw new Error("post failed"); return post(m); };
    await settle(alloy("setConsent", { consent: [...OUT, TCF], identityMap: MAP_A }));
    expect(diags.filter((d) => d.kind === "consent-identity-dropped")).toHaveLength(1);
    handle.dispose();
  });
});

describe("071-52 review v1: AC9 responses relay whole for in, exempt-filtered for TCF", () => {
  const IDENTITY_STATE = { handle: [{ type: "state:store", payload: [{ key: "kndctr_ORG_AdobeOrg_identity", value: "NEWECID", maxAge: 100 }] }] };
  it("G52-23: an in + map response carrying a kndctr identity state:store reaches the chamber whole", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: IN, identityMap: MAP_A }));
    respond = () => IDENTITY_STATE;
    worker.fire("i1", MAP_A, IN);
    await tick();
    expect(JSON.stringify(worker.responses())).toContain("NEWECID");
    handle.dispose();
  });

  it("G52-24: the TCF-exempt response to a call with a map relays no identity state", async () => {
    const { handle, worker, alloy } = await boot();
    await tick();
    await settle(alloy("setConsent", { consent: [TCF], identityMap: MAP_A }));
    respond = () => IDENTITY_STATE;
    worker.fire("x1", MAP_A);
    await tick();
    expect(worker.responses().length).toBeGreaterThan(0);
    expect(JSON.stringify(worker.responses())).not.toContain("NEWECID");
    handle.dispose();
  });
});
