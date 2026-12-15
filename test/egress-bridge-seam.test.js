// Spec 064-18 (B2): the egress bridge seam. Browser-free: a fake chamber and fake caps drive the
// real seam, the real ceiling matcher and the real Alloy connector allowlist.
import { describe, it, expect, vi } from "vitest";
import { createWrappedSdkHost } from "../core/wrapped-sdk-host.js";
import { sanitizeFetchInit } from "../core/egress.js";
import { checkEndpointCeiling } from "../core/endpoint-ceiling.js";
import { createElementLoads } from "../connectors/alloy/chamber-element-loads.js";
import { ALLOY_STOCK_ENDPOINTS, ALLOY_EGRESS_PURPOSES, ALLOY_KNOWN_HANDLE_TYPES, allowlistForEdgeDomain } from "../connectors/alloy/connector.js";

const DS = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";

function fakeChamber() {
  let handler; const posted = []; let waiter;
  return {
    postMessage: (m) => { posted.push(m); waiter?.(m); },
    onMessage: (h) => { handler = h; },
    emit: (m) => handler(m),
    next: () => new Promise((r) => { waiter = r; }),
    posted,
  };
}

async function run({ url, init, beacon, response, diag = [], hostOpts = {} }) {
  const chamber = fakeChamber();
  const seen = [];
  const caps = { egress: { dispatch: async (req) => { seen.push(req); return response || { status: 200, statusText: "OK", headers: { "content-type": "application/json", "x-adobe-edge": "OR2;9" }, body: '{"handle":[]}' }; } } };
  createWrappedSdkHost({
    chamber, caps, onDiagnostic: (d) => diag.push(d),
    endpointCeiling: [...ALLOY_STOCK_ENDPOINTS, ...(hostOpts.edge ? allowlistForEdgeDomain(hostOpts.edge) : [])],
    knownHandleTypes: ALLOY_KNOWN_HANDLE_TYPES,
    configIntegrity: { pinnedHost: "adobedc.demdex.net", extraHosts: ["edge.adobedc.net", ...(hostOpts.edge ? [hostOpts.edge] : [])], tenantKey: "configId", pinnedTenant: DS },
  });
  const p = chamber.next();
  chamber.emit({ type: "intercepted-fetch", id: "t1", url, method: "POST", headers: {}, body: "{}", init, beacon });
  // 071-90 S-12.4: an allowed beacon gets no response relayed to the chamber, so bound the wait.
  const msg = beacon ? await Promise.race([p, new Promise((r) => setTimeout(r, 100))]) : await p;
  return { msg, seen, diag };
}

describe("AC1: the fetch init is carried, not dropped", () => {
  it("keeps only the known transport fields", () => {
    expect(sanitizeFetchInit({ cache: "no-cache", credentials: "include", referrerPolicy: "no-referrer-when-downgrade", mode: "no-cors", redirect: "x", keepalive: true })).toEqual({ cache: "no-cache", credentials: "include", referrerPolicy: "no-referrer-when-downgrade", keepalive: true });
    expect(sanitizeFetchInit({ credentials: "bogus", cache: 3 })).toEqual({});
    expect(sanitizeFetchInit(undefined)).toEqual({});
  });
  it("reaches caps.egress.dispatch and the response headers return to the chamber (AC3)", async () => {
    const { msg, seen } = await run({ url: `https://edge.adobedc.net/ee/or2/v1/interact?configId=${DS}`, init: { cache: "no-cache", credentials: "include", referrerPolicy: "no-referrer-when-downgrade" } });
    expect(seen[0].init).toEqual({ cache: "no-cache", credentials: "include", referrerPolicy: "no-referrer-when-downgrade" });
    expect(msg.status).toBe(200);
    expect(msg.headers["x-adobe-edge"]).toBe("OR2;9");
  });
});

describe("AC2: sendBeacon goes through the seal", () => {
  it("is dispatched as a keepalive POST when allowed", async () => {
    const { seen } = await run({ url: `https://edge.adobedc.net/ee/or2/v1/collect?configId=${DS}`, init: { credentials: "include" }, beacon: true, response: { status: 204, statusText: "", headers: {}, body: "" } });
    expect(seen[0].init).toMatchObject({ credentials: "include", keepalive: true });
  });
  it("is held visibly when off the allowlist", async () => {
    const diag = [];
    const { msg } = await run({ url: "https://evil.example/ee/v1/collect", beacon: true, diag });
    expect(msg.status).toBe(0);
    expect(diag.some((d) => d.kind === "endpoint-ceiling" && d.disposition === "held")).toBe(true);
  });
});

describe("071-90 S-12.4: a timed-out dispatch", () => {
  const timedOut = async (beacon) => {
    const chamber = fakeChamber();
    const caps = { egress: { dispatch: () => new Promise(() => {}) } };
    createWrappedSdkHost({
      chamber, caps, onDiagnostic: () => {}, timeoutMs: 20,
      endpointCeiling: [...ALLOY_STOCK_ENDPOINTS],
      knownHandleTypes: ALLOY_KNOWN_HANDLE_TYPES,
      configIntegrity: { pinnedHost: "adobedc.demdex.net", extraHosts: ["edge.adobedc.net"], tenantKey: "configId", pinnedTenant: DS },
    });
    const p = chamber.next();
    chamber.emit({ type: "intercepted-fetch", id: "t1", url: `https://edge.adobedc.net/ee/or2/v1/collect?configId=${DS}`, method: "POST", headers: {}, body: "{}", beacon });
    return Promise.race([p, new Promise((r) => setTimeout(r, 150))]);
  };
  it("relays no response for a beacon send", async () => {
    expect(await timedOut(true)).toBeUndefined();
  });
  it("still relays the timeout for a non-beacon request", async () => {
    expect(await timedOut(false)).toMatchObject({ status: 0, id: "t1" });
  });
});

describe("AC4: an unknown handle type is loud", () => {
  const body = (types) => JSON.stringify({ handle: types.map((type) => ({ type, payload: [] })) });
  it("emits an error diagnostic for an unlisted type", async () => {
    const diag = [];
    await run({ url: `https://edge.adobedc.net/ee/or2/v1/interact?configId=${DS}`, diag, response: { status: 200, statusText: "OK", headers: { "content-type": "application/json" }, body: body(["state:store", "brand:new"]) } });
    const d = diag.find((x) => x.kind === "unknown-handle");
    expect(d).toMatchObject({ level: "error", disposition: "ignored", handleTypes: ["brand:new"] });
  });
  it("is silent for every known type, including the ignored ones", async () => {
    const diag = [];
    await run({ url: `https://edge.adobedc.net/ee/or2/v1/interact?configId=${DS}`, diag, response: { status: 200, statusText: "OK", headers: { "content-type": "application/json" }, body: body(["locationHint:result", "consent:preferences", "identity:exchange", "personalization:decisions"]) } });
    expect(diag.filter((x) => x.kind === "unknown-handle")).toEqual([]);
  });
});

describe("AC5: the default allowlist covers spec 064 section 2.2", () => {
  const ok = (u) => checkEndpointCeiling(u, ALLOY_STOCK_ENDPOINTS).verdict === "allow";
  it("allows every recorded destination", () => {
    for (const u of [
      "https://adobedc.demdex.net/ee/v1/interact?configId=x",
      "https://adobedc.demdex.net/ee/v1/identity/acquire?configId=x",
      "https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=x",
      "https://edge.adobedc.net/ee/v1/interact?configId=x",
      "https://edge.adobedc.net/ee/v1/privacy/set-consent?configId=x",
      "https://edge.adobedc.net/ee/or2/v1/interact?configId=x",
      "https://edge.adobedc.net/ee/or2/v1/collect?configId=x",
      "https://edge.adobedc.net/ee/or2/v1/identity/acquire?configId=x",
      "https://edge.adobedc.net/ee/or2/v1/privacy/set-consent?configId=x",
      "https://edge.adobedc.net/ee/or2/v1/interact?configId=x&adobeAepValidationToken=t",
    ]) expect(ok(u), u).toBe(true);
  });
  it("still holds foreign hosts and odd paths", () => {
    for (const u of ["https://evil.example/ee/v1/interact", "https://edge.adobedc.net/ee/a/b/v1/interact", "https://edge.adobedc.net/ee/OR2/v1/interact", "https://edge.adobedc.net/other"]) expect(ok(u), u).toBe(false);
  });
  it("a first-party edge domain is honored only when host-set", async () => {
    const fp = "https://data.example.com/ee/or2/v1/interact";
    expect(ok(fp)).toBe(false);
    const { seen } = await run({ url: `${fp}?configId=${DS}`, hostOpts: { edge: "data.example.com" } });
    expect(seen).toHaveLength(1);
    const wrong = await run({ url: "https://data.example.com/ee/or2/v1/interact?configId=other", hostOpts: { edge: "data.example.com" } });
    expect(wrong.seen).toHaveLength(0);
    expect(() => allowlistForEdgeDomain("https://x.example/path")).toThrow();
  });
});

// A host whose dispatch the test controls, to observe keepalive accounting and failure shapes.
function controlled(dispatch) {
  const chamber = fakeChamber();
  const diag = [];
  const replies = [];
  const orig = chamber.postMessage;
  chamber.postMessage = (m) => { replies.push(m); orig(m); };
  createWrappedSdkHost({
    chamber, caps: { egress: { dispatch } }, onDiagnostic: (d) => diag.push(d),
    endpointCeiling: [...ALLOY_STOCK_ENDPOINTS],
    knownHandleTypes: ALLOY_KNOWN_HANDLE_TYPES,
    configIntegrity: { pinnedHost: "adobedc.demdex.net", extraHosts: ["edge.adobedc.net"], tenantKey: "configId", pinnedTenant: DS },
  });
  const send = (id, extra) => chamber.emit({ type: "intercepted-fetch", id, url: `https://edge.adobedc.net/ee/or2/v1/collect?configId=${DS}`, method: "POST", headers: {}, body: "{}", ...extra });
  return { send, diag, replies };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("AC5 / 067-06: keepalive requests share the in-flight quota", () => {
  const big = (kib) => "x".repeat(kib * 1024);
  it("a large keepalive fetch goes out once as a plain fetch, not rejected, not dropped", async () => {
    const seen = [];
    const { send } = controlled(async (req) => { seen.push(req); return { status: 200, body: "{}" }; });
    send("a", { body: big(70), init: { keepalive: true, credentials: "include" } });
    await tick(); await tick();
    expect(seen).toHaveLength(1);
    expect(seen[0].init).toEqual({ keepalive: false, credentials: "include" });
  });
  it("concurrent beacons that exceed the quota together: the overflow is plain, none dropped, bytes are freed on settle", async () => {
    const seen = []; const gates = [];
    const { send } = controlled((req) => { seen.push(req); return new Promise((r) => gates.push(() => r({ status: 204, body: "" }))); });
    for (const id of ["b1", "b2", "b3"]) send(id, { body: big(30), beacon: true, init: { keepalive: true } });
    await tick(); await tick();
    expect(seen.map((r) => r.init.keepalive)).toEqual([true, true, false]);
    gates.forEach((g) => g());
    await tick(); await tick();
    send("b4", { body: big(30), beacon: true, init: { keepalive: true } });
    await tick(); await tick();
    expect(seen).toHaveLength(4);
    expect(seen[3].init.keepalive).toBe(true);
  });
  it("a non-keepalive fetch is untouched and uses no quota", async () => {
    const seen = [];
    const { send } = controlled(async (req) => { seen.push(req); return { status: 200, body: "{}" }; });
    send("n1", { body: big(70), init: { credentials: "include" } });
    await tick(); await tick();
    expect(seen[0].init).toEqual({ credentials: "include" });
  });
});

describe("a seal hold is not a network failure", () => {
  it("a held request replies status 0 without networkError, with exactly one diagnostic", async () => {
    const seen = [];
    const { send, diag, replies } = controlled(async (req) => { seen.push(req); return { status: 200, body: "{}" }; });
    send("h1", { url: "https://evil.example/ee/v1/interact" });
    await tick();
    expect(seen).toHaveLength(0);
    expect(replies).toHaveLength(1);
    expect(replies[0].status).toBe(0);
    expect(replies[0].networkError).toBeUndefined();
    expect(diag.filter((d) => d.kind === "endpoint-ceiling")).toHaveLength(1);
  });
  it("a rejected dispatch is flagged as a network failure", async () => {
    const { send, replies } = controlled(async () => { throw new TypeError("Failed to fetch"); });
    send("f1", {});
    await tick(); await tick();
    expect(replies[0]).toMatchObject({ status: 0, networkError: true });
  });
});

describe("a throwing unknown-handle diagnostic does not turn a response into a network failure", () => {
  const SECRET = "SECRET-DIAGNOSTIC-FAILURE";
  const response = { status: 200, statusText: "OK", headers: { "content-type": "application/json", "x-adobe-edge": "OR2;9" }, body: JSON.stringify({ handle: [{ type: "brand:new", payload: [] }] }) };
  const host = (onDiagnostic) => {
    const chamber = fakeChamber();
    const replies = [];
    const orig = chamber.postMessage;
    chamber.postMessage = (m) => { replies.push(m); orig(m); };
    const seen = [];
    createWrappedSdkHost({
      chamber, caps: { egress: { dispatch: async (req) => { seen.push(req); return response; } } }, onDiagnostic,
      endpointCeiling: [...ALLOY_STOCK_ENDPOINTS],
      knownHandleTypes: ALLOY_KNOWN_HANDLE_TYPES,
      configIntegrity: { pinnedHost: "adobedc.demdex.net", extraHosts: ["edge.adobedc.net"], tenantKey: "configId", pinnedTenant: DS },
    });
    chamber.emit({ type: "intercepted-fetch", id: "u1", url: `https://edge.adobedc.net/ee/or2/v1/interact?configId=${DS}`, method: "POST", headers: {}, body: "{}" });
    return { replies, seen };
  };

  it("delivers the original response once and records only a fixed redacted fallback", async () => {
    const calls = [];
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { replies, seen } = host((d) => { calls.push(d.kind); if (d.kind === "unknown-handle") throw new Error(SECRET); });
    await tick(); await tick();
    expect(seen).toHaveLength(1);
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ status: 200, statusText: "OK", headers: response.headers, body: response.body });
    expect(replies[0].networkError).toBeUndefined();
    expect(calls.filter((k) => k === "unknown-handle")).toHaveLength(1);
    expect(err.mock.calls).toEqual([[ "airlock:", { level: "error", kind: "diagnostic-sink", disposition: "ignored", reason: "unknown-handle diagnostic callback threw" } ]]);
    expect(JSON.stringify(err.mock.calls)).not.toContain(SECRET);
    err.mockRestore();
  });
});

// DS-12 / SR-40: an IMG load in the chamber crosses the same seam gate as a chamber fetch.
// Real createWrappedSdkHost, real ceiling matcher, real ALLOY_STOCK_ENDPOINTS and the real chamber
// element-load module. Only the chamber's fetch shim is modelled (it posts `intercepted-fetch` and
// settles on `intercepted-fetch-response` as the worker's self.fetch / resolveInterceptedFetch do).
// SYNTHETIC addresses: the in-ceiling one is invented for this test; the off-ceiling one is invented too.
// The recorded DS-30 ID-sync shapes (s9-05) are not DS-12 URL destinations (none is recorded): cm/dd is
// and dpm `/ibs:` (ADR-0068 typed id tail) are both on the ceiling (see the DS-30 describe).
describe("DS-12: IMG loads cross the governed seam", () => {
  const IN_CEILING = `https://edge.adobedc.net/ee/or2/v1/collect?configId=${DS}&synthetic=pixel`; // SYNTHETIC
  const SYNC_CM = "https://cm.everesttech.net/cm/dd?d_uuid=synthetic-id"; // recorded s9-05 shape, SYNTHETIC id
  const SYNC_DPM = "https://dpm.demdex.net/ibs:dpid=411&dpuuid=synthetic-id"; // recorded s9-05 shape, SYNTHETIC id

  function rig({ consent, egressPurposes, flushOnGrant, dispatch, hostOpts = {} }) {
    const chamber = fakeChamber();
    const diag = [];
    const seen = [];
    const posts = [];
    let seq = 0;
    const pending = new Map();
    const origPost = chamber.postMessage;
    chamber.postMessage = (m) => {
      origPost(m);
      if (m.type !== "intercepted-fetch-response") return;
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.status === 0) p.reject(m.networkError ? new TypeError(m.statusText) : new Error(m.statusText));
      else p.resolve({ ok: m.status >= 200 && m.status < 300, status: m.status });
    };
    const caps = { egress: { dispatch: async (req) => { seen.push(req); return dispatch ? dispatch(req) : { status: 200, statusText: "OK", headers: {}, body: "" }; } } };
    const host = createWrappedSdkHost({
      chamber, caps, onDiagnostic: (d) => diag.push(d),
      endpointCeiling: [...ALLOY_STOCK_ENDPOINTS],
      knownHandleTypes: ALLOY_KNOWN_HANDLE_TYPES,
      configIntegrity: { pinnedHost: "adobedc.demdex.net", extraHosts: ["edge.adobedc.net"], tenantKey: "configId", pinnedTenant: DS },
      ...(consent ? { consent, egressPurposes, flushOnGrant } : {}),
      ...hostOpts,
    });
    const fetchShim = (url, init) => new Promise((resolve, reject) => {
      const id = `img-${++seq}`;
      pending.set(id, { resolve, reject });
      chamber.emit({ type: "intercepted-fetch", id, url, method: init.method, headers: {}, body: undefined, init: {} });
    });
    const { reportLoad } = createElementLoads({ post: (type, body) => posts.push({ type, ...body }), fetch: fetchShim });
    const load = (tag, url) => {
      const events = [];
      const el = { tagName: tag, onload: () => events.push("load"), onerror: () => events.push("error") };
      reportLoad(el, url);
      return { events };
    };
    return { load, seen, diag, posts, host };
  }

  it("dispatches an in-ceiling image as a GET and fires onload", async () => {
    const { load, seen, posts } = rig({});
    const { events } = load("IMG", IN_CEILING);
    await tick(); await tick();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ url: IN_CEILING, method: "GET" });
    expect(events).toEqual(["load"]);
    expect(posts).toEqual([]);
  });

  it("holds an off-ceiling image with the endpoint-ceiling diagnostic: no dispatch, onerror", async () => {
    const { load, seen, diag } = rig({});
    const { events } = load("IMG", "https://pixel.example.invalid/sync?x=1"); // SYNTHETIC, off the ceiling
    await tick(); await tick();
    expect(seen).toEqual([]);
    expect(events).toEqual(["error"]);
    expect(diag.filter((d) => d.kind === "endpoint-ceiling" && d.disposition === "held" && d.destination === "https://pixel.example.invalid/sync")).toHaveLength(1);
  });

  it("parks the image while consent is pending (flushOnGrant): no dispatch, neither callback fires", async () => {
    const { load, seen, host } = rig({ consent: { analytics_storage: "pending" }, egressPurposes: ["analytics_storage"], flushOnGrant: true });
    const { events } = load("IMG", IN_CEILING);
    await tick(); await tick();
    expect(seen).toEqual([]);
    expect(events).toEqual([]);
    expect(host.getState().consentHeld).toBe(1);
  });

  it("without flushOnGrant a pending image is held and refused: no dispatch, onerror", async () => {
    const { load, seen, host } = rig({ consent: { analytics_storage: "pending" }, egressPurposes: ["analytics_storage"] });
    const { events } = load("IMG", IN_CEILING);
    await tick(); await tick();
    expect(seen).toEqual([]);
    expect(events).toEqual(["error"]);
    expect(host.getState().consentHeld).toBe(1);
  });

  it("sends nothing after an explicit denial and fires onerror", async () => {
    const { load, seen } = rig({ consent: { analytics_storage: "denied" }, egressPurposes: ["analytics_storage"] });
    const { events } = load("IMG", IN_CEILING);
    await tick(); await tick();
    expect(seen).toEqual([]);
    expect(events).toEqual(["error"]);
  });

  it("fires onerror when the dispatch fails", async () => {
    const { load, seen } = rig({ dispatch: async () => { throw new TypeError("Failed to fetch"); } });
    const { events } = load("IMG", IN_CEILING);
    await tick(); await tick();
    expect(seen).toHaveLength(1);
    expect(events).toEqual(["error"]);
  });

  it("keeps SCRIPT and IFRAME tagged, never dispatched", async () => {
    const { load, seen, posts } = rig({});
    const s = load("SCRIPT", "https://cdn.example/x.js");
    const f = load("IFRAME", "https://pixel.everesttech.net/1/gr?x=1");
    await tick(); await tick();
    expect(seen).toEqual([]);
    expect(posts.map((p) => [p.type, p.tag, p.reason.split(":")[0]])).toEqual([["unbridged-load", "SCRIPT", "script-not-bridged"], ["unbridged-load", "IFRAME", "iframe-not-bridged"]]);
    expect(s.events).toEqual(["error"]);
    expect(f.events).toEqual(["error"]);
  });

  // DS-30 (recorded S9-05 ID-sync; ADR-0062 point 7), distinct from DS-12 activation:push. Mirrors the
  // configured path of adapters/eds/index.js: the stock ceiling + ALLOY_EGRESS_PURPOSES.
  describe("DS-30: the recorded cm/dd and dpm ID-syncs through the configured stock ceiling", () => {
    const granted = { analytics_storage: "granted", personalization: "granted" };
    const cfg = (extra = {}) => ({ consent: granted, egressPurposes: ALLOY_EGRESS_PURPOSES, flushOnGrant: true, ...extra });

    it("dispatches exactly one GET to the recorded URL and fires onload", async () => {
      const { load, seen, diag } = rig(cfg());
      const { events } = load("IMG", SYNC_CM);
      await tick(); await tick();
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ url: SYNC_CM, method: "GET" });
      expect(events).toEqual(["load"]);
      expect(diag.filter((d) => d.kind === "endpoint-ceiling")).toEqual([]);
    });

    it("is gated by the same purposes as every egress: pending holds, denied sends nothing", async () => {
      const pending = rig(cfg({ consent: { analytics_storage: "pending", personalization: "pending" }, flushOnGrant: false }));
      const p = pending.load("IMG", SYNC_CM);
      const denied = rig(cfg({ consent: { analytics_storage: "denied", personalization: "denied" } }));
      const d = denied.load("IMG", SYNC_CM);
      await tick(); await tick();
      expect(pending.seen).toEqual([]);
      expect(p.events).toEqual(["error"]);
      expect(denied.seen).toEqual([]);
      expect(d.events).toEqual(["error"]);
    });

    it("is held when a site narrowing excludes it", async () => {
      const { load, seen, diag } = rig(cfg({ hostOpts: { endpointCeiling: undefined, stockEndpoints: ALLOY_STOCK_ENDPOINTS, endpointNarrowing: ["https://edge.adobedc.net/ee/v1/interact"] } }));
      const { events } = load("IMG", SYNC_CM);
      await tick(); await tick();
      expect(seen).toEqual([]);
      expect(events).toEqual(["error"]);
      expect(diag.filter((d) => d.kind === "endpoint-ceiling" && d.disposition === "held" && d.destination === "https://cm.everesttech.net/cm/dd")).toHaveLength(1);
    });

    it.each([
      ["a longer path", "https://cm.everesttech.net/cm/ddx?d_uuid=x"],
      ["a shorter path", "https://cm.everesttech.net/cm?d_uuid=x"],
      ["a lookalike host", "https://cm.everesttech.net.evil.test/cm/dd?d_uuid=x"],
      ["a different scheme", "http://cm.everesttech.net/cm/dd?d_uuid=x"],
    ])("holds %s", async (_label, url) => {
      const { load, seen, diag } = rig(cfg());
      const { events } = load("IMG", url);
      await tick(); await tick();
      expect(seen).toEqual([]);
      expect(events).toEqual(["error"]);
      expect(diag.filter((d) => d.kind === "endpoint-ceiling" && d.disposition === "held")).toHaveLength(1);
    });

    it("dispatches the recorded dpm /ibs: ID-sync GET through the configured ceiling (ADR-0068)", async () => {
      const { load, seen, diag } = rig(cfg());
      const { events } = load("IMG", SYNC_DPM);
      await tick(); await tick();
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ url: SYNC_DPM, method: "GET" });
      expect(events).toEqual(["load"]);
      expect(diag.filter((d) => d.kind === "endpoint-ceiling")).toEqual([]);
    });

    it.each([
      ["an extended dpid", "https://dpm.demdex.net/ibs:dpid=4110&dpuuid=x"],
      ["a slash in the id", "https://dpm.demdex.net/ibs:dpid=411&dpuuid=a/b"],
      ["an encoded delimiter in the id", "https://dpm.demdex.net/ibs:dpid=411&dpuuid=a%3Bb"],
      ["a lookalike host", "https://dpm.demdex.net.evil.test/ibs:dpid=411&dpuuid=x"],
    ])("holds a dpm shape with %s", async (_l, url) => {
      const { load, seen, diag } = rig(cfg());
      const { events } = load("IMG", url);
      await tick(); await tick();
      expect(seen).toEqual([]);
      expect(events).toEqual(["error"]);
      expect(diag.filter((d) => d.kind === "endpoint-ceiling" && d.disposition === "held")).toHaveLength(1);
    });
  });
});
