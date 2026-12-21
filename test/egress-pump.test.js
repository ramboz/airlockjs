// Spec 072-08 S5 (ADR-0075): the main-thread egress pump -- the only egress. It RE-RUNS the consent verdict and the
// endpoint ceiling on every send (including unload sends from the cache) and drops a stale opt-out generation.
import { describe, expect, it, vi } from "vitest";
import { createEgressPump } from "../core/egress-pump.js";
import { HELIX_RUM_EGRESS_PURPOSES } from "../connectors/helix-rum/connector.js";

const URL_OK = "https://ot.aem.live/.rum/100";
const req = (over = {}) => ({ v: 1, t: "egress-req", ts: 1, id: "e1", url: URL_OK, method: "POST", headers: {}, body: "{\"a\":1}", keepalive: true, purposes: [], gen: 0, ...over });

function make(opts = {}) {
  const fetchImpl = vi.fn(() => Promise.resolve({ ok: true }));
  const diags = [];
  const pump = createEgressPump({ ceiling: [URL_OK], fetchImpl, diagnose: (d) => diags.push(d), ...opts });
  return { pump, fetchImpl, diags };
}

describe("egress-req", () => {
  it("sends one keepalive POST with the exact url/body (same init shape as the steady-state seam)", () => {
    const { pump, fetchImpl } = make();
    expect(pump.onEgressReq(req())).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(URL_OK, { method: "POST", body: "{\"a\":1}", keepalive: true });
  });

  it("a GET carries no body", () => {
    const { pump, fetchImpl } = make({ ceiling: ["https://px.example/c"] });
    pump.onEgressReq(req({ url: "https://px.example/c?x=1", method: "GET", body: undefined }));
    expect(fetchImpl).toHaveBeenCalledWith("https://px.example/c?x=1", { method: "GET", keepalive: true });
  });

  it("drops an off-ceiling url even though the hub approved it", () => {
    const { pump, fetchImpl, diags } = make();
    expect(pump.onEgressReq(req({ url: "https://evil.example/collect" }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(diags[0]).toMatchObject({ kind: "endpoint-ceiling", disposition: "dropped" });
    expect(pump.stats().dropped).toBe(1);
  });

  it("fails closed when no ceiling is declared", () => {
    const { pump, fetchImpl } = make({ ceiling: [] });
    expect(pump.onEgressReq(req())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("drops a stale opt-out generation, accepts the current one", () => {
    const { pump, fetchImpl, diags } = make();
    pump.setConsent({ measurement: "denied" }, 3);
    expect(pump.onEgressReq(req({ gen: 2, purposes: ["measurement"] }))).toBe("dropped");
    expect(diags[0]).toMatchObject({ kind: "stale-gen" });
    pump.setConsent({}, 3);
    expect(pump.onEgressReq(req({ gen: 3 }))).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a gated (not default-granted) purpose is dropped on a stale gen even if it is granted again", () => {
    const { pump } = make();
    pump.setConsent({ analytics_storage: "granted" }, 5);
    expect(pump.onEgressReq(req({ gen: 4, purposes: ["analytics_storage"] }))).toBe("dropped");
    expect(pump.onEgressReq(req({ gen: 5, purposes: ["analytics_storage"] }))).toBe("sent");
  });

  it("a request without a numeric gen is dropped, not exempt from the stale check", () => {
    const { pump, fetchImpl, diags } = make();
    expect(pump.onEgressReq(req({ gen: undefined }))).toBe("dropped");
    expect(diags[0]).toMatchObject({ kind: "bad-gen" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("an opt-out bump drops a stale request only if a purpose it governs is no longer granted (RUM survives while measurement is granted)", () => {
    const { pump } = make();
    pump.setConsent({ analytics_storage: "denied" }, 4);
    expect(pump.onEgressReq(req({ gen: 3, purposes: ["measurement"] }))).toBe("sent");
    expect(pump.onEgressReq(req({ gen: 3, purposes: ["analytics_storage"] }))).toBe("dropped");
  });

  it("re-runs the consent verdict on the pump's own current vector (strict drop after revoke; pending never sends)", () => {
    const { pump, fetchImpl } = make({ strict: true });
    pump.setConsent({ analytics_storage: "granted" }, 0);
    expect(pump.onEgressReq(req({ purposes: ["analytics_storage"] }))).toBe("sent");
    pump.setConsent({ analytics_storage: "denied" }, 0);
    expect(pump.onEgressReq(req({ purposes: ["analytics_storage"] }))).toBe("dropped");
    pump.setConsent({}, 0);
    expect(pump.onEgressReq(req({ purposes: ["analytics_storage"] }))).toBe("dropped"); // hold verdict: the pump has no buffer
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a purpose-less (ungated, RUM) request is not consent-gated", () => {
    const { pump } = make({ strict: true });
    expect(pump.onEgressReq(req({ purposes: [] }))).toBe("sent");
  });

  it("a synchronously throwing fetch is a drop, not an exception", () => {
    const { pump } = make({ fetchImpl: () => { throw new Error("boom"); } });
    expect(pump.onEgressReq(req())).toBe("dropped");
  });
});

describe("unload cache", () => {
  const cache = (requests, handler = "rum") => ({ v: 1, t: "unload-cache", ts: 1, handler, requests, gen: 0, purposes: ["measurement"] });

  it("sends the cached bodies synchronously on flushUnload, once, byte-for-byte", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache(cache([{ url: URL_OK, body: "A" }, { url: URL_OK, body: "B" }]));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(pump.flushUnload()).toEqual({ sent: 2, dropped: 0 });
    expect(fetchImpl.mock.calls.map((c) => c[1].body)).toEqual(["A", "B"]);
    expect(fetchImpl).toHaveBeenCalledWith(URL_OK, { method: "POST", body: "A", keepalive: true });
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 0 });
  });

  it("a later cache message replaces the earlier one for the same handler", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache(cache([{ url: URL_OK, body: "old" }]));
    pump.onUnloadCache(cache([{ url: URL_OK, body: "new" }]));
    pump.flushUnload();
    expect(fetchImpl.mock.calls.map((c) => c[1].body)).toEqual(["new"]);
  });

  it("fails closed for a handler whose purposes are unknown", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache({ v: 1, t: "unload-cache", ts: 1, handler: "x", requests: [{ url: URL_OK, body: "A" }], gen: 0 });
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 1 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("re-checks the ceiling and the consent verdict at send time for cached requests too", () => {
    const { pump, fetchImpl } = make({ strict: true, purposesFor: { rum: ["analytics_storage"] } });
    pump.setConsent({ analytics_storage: "granted" }, 0);
    pump.onUnloadCache(cache([{ url: URL_OK, body: "A" }, { url: "https://evil.example/x", body: "B" }]));
    pump.setConsent({ analytics_storage: "denied" }, 1); // revoked after caching
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 2 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a cached off-ceiling url is dropped while an on-ceiling sibling still goes", () => {
    const { pump, fetchImpl } = make();
    pump.onUnloadCache(cache([{ url: "https://evil.example/x", body: "B" }, { url: URL_OK, body: "A" }]));
    expect(pump.flushUnload()).toEqual({ sent: 1, dropped: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

// 072-08 S6c-3c-2b (ADR-0070 through the hub): the one exempt request. A pending TCF / Adobe 1.0 consent call may leave while the
// vector is pending, but only when MAIN itself registered that exact consent array, on the declared path, and only in the stripped form.
describe("edge consent exemption (ADR-0070)", () => {
  const EDGE_URL = "https://edge.adobedc.net/ee/v2/privacy/set-consent?configId=ds";
  const EDGE = { path: "/privacy/set-consent", dropPaths: [["query", "identity", "fetch"], ["identityMap"]], filterEntries: { path: ["meta", "state", "entries"], keyPattern: "^kndctr_.+_consent$" } };
  const TCF = [{ standard: "IAB TCF", version: "2.0", value: "CPx", gdprApplies: true }];
  const eq = (over = {}) => req({ id: "e9", url: EDGE_URL, reply: true, exempt: "edge", purposes: ["analytics_storage"], keepalive: false, body: JSON.stringify({ consent: TCF, query: { identity: { fetch: ["ECID"] } }, meta: { state: { entries: [{ key: "kndctr_x_consent", value: "general=in" }, { key: "kndctr_x_identity", value: "SECRET" }] } } }), ...over });
  function edgeMake(opts = {}) {
    const answers = [];
    const edgeResponses = [];
    const m = make({ ceiling: [EDGE_URL.split("?")[0]], strict: true, consentEdge: EDGE, respond: (x) => answers.push(x), onEdgeResponse: (x) => edgeResponses.push(x), ...opts });
    m.fetchImpl.mockImplementation(() => Promise.resolve({ ok: true, status: 200, text: async () => "{\"handle\":[]}", headers: new Map() }));
    return { ...m, answers, edgeResponses };
  }

  it("without a main-side registration, the exempt request is dropped like any pending one and reports no outcome", () => {
    const { pump, fetchImpl, edgeResponses } = edgeMake();
    pump.setConsent({ analytics_storage: "pending" }, 0);
    expect(pump.onEgressReq(eq())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(edgeResponses).toEqual([]); // an unregistered claim must not roll main's sent-hashes back
  });

  it("a registered exempt request that is refused still reports the failure (hashes roll back)", () => {
    const { pump, fetchImpl, edgeResponses } = edgeMake();
    pump.setConsent({ analytics_storage: "denied" }, 0);
    pump.expectEdge([TCF]);
    expect(pump.onEgressReq(eq())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(edgeResponses).toEqual([expect.objectContaining({ ok: false })]);
  });

  it("with main's registration it goes out stripped of identity and without credentials", () => {
    const { pump, fetchImpl } = edgeMake();
    pump.setConsent({ analytics_storage: "pending" }, 0);
    pump.expectEdge([TCF]);
    expect(pump.onEgressReq(eq())).toBe("sent");
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.credentials).toBe("omit");
    expect(init.body).not.toMatch(/SECRET|ECID/);
    expect(JSON.parse(init.body).consent).toEqual(TCF);
  });

  it("a different consent value than the registered one is dropped", () => {
    const { pump, fetchImpl } = edgeMake();
    pump.setConsent({ analytics_storage: "pending" }, 0);
    pump.expectEdge([TCF]);
    expect(pump.onEgressReq(eq({ body: JSON.stringify({ consent: [{ standard: "IAB TCF", version: "2.0", value: "OTHER" }] }) }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a request off the declared path is dropped", () => {
    const { pump, fetchImpl } = edgeMake({ ceiling: ["https://edge.adobedc.net/ee/v2/interact"] });
    pump.setConsent({ analytics_storage: "pending" }, 0);
    pump.expectEdge([TCF]);
    expect(pump.onEgressReq(eq({ url: "https://edge.adobedc.net/ee/v2/interact?configId=ds" }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a refusal on main outranks the exemption", () => {
    const { pump, fetchImpl } = edgeMake();
    pump.setConsent({ analytics_storage: "denied" }, 0);
    pump.expectEdge([TCF]);
    expect(pump.onEgressReq(eq())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("the endpoint ceiling still applies to an exempt request", () => {
    const { pump, fetchImpl } = edgeMake({ ceiling: ["https://other.example/x"] });
    pump.setConsent({ analytics_storage: "pending" }, 0);
    pump.expectEdge([TCF]);
    expect(pump.onEgressReq(eq())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("only an `exempt` request that asks for a reply is exempt (a plain pending request stays dropped)", () => {
    const { pump, fetchImpl } = edgeMake();
    pump.setConsent({ analytics_storage: "pending" }, 0);
    pump.expectEdge([TCF]);
    expect(pump.onEgressReq(eq({ exempt: undefined }))).toBe("dropped");
    expect(pump.onEgressReq(eq({ reply: false }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("hands main the answer the network gave (the verdict is read on main, not taken from the hub)", async () => {
    const { pump, fetchImpl, edgeResponses } = edgeMake();
    fetchImpl.mockImplementation(() => Promise.resolve({ ok: true, status: 200, text: async () => "RAW", headers: new Map() }));
    pump.setConsent({ analytics_storage: "pending" }, 0);
    pump.expectEdge([TCF]);
    pump.onEgressReq(eq());
    await vi.waitFor(() => expect(edgeResponses).toHaveLength(1));
    expect(edgeResponses[0]).toMatchObject({ ok: true, body: "RAW" });
    expect(JSON.parse(edgeResponses[0].request.body).consent).toEqual(TCF);
  });

  it("a failed exempt request reports the failure (hashes roll back on main)", async () => {
    const { pump, fetchImpl, edgeResponses } = edgeMake();
    fetchImpl.mockImplementation(() => Promise.reject(new Error("boom")));
    pump.setConsent({ analytics_storage: "pending" }, 0);
    pump.expectEdge([TCF]);
    pump.onEgressReq(eq());
    await vi.waitFor(() => expect(edgeResponses).toHaveLength(1));
    expect(edgeResponses[0]).toMatchObject({ ok: false });
  });
});

// 072-08 S6c-3c-2d (N2): the pump never trusts the hub's claimed purposes; main's own registry says what an endpoint requires.
describe("main-derived required purposes", () => {
  const ALLOY = "https://edge.adobedc.net/ee/v2/interact";
  const REQUIRED = ["analytics_storage", "personalization"];
  const registry = [{ endpoint: ALLOY, purposes: REQUIRED }, { endpoint: URL_OK, purposes: [...HELIX_RUM_EGRESS_PURPOSES] }];
  const mk = (opts = {}) => make({ ceiling: [ALLOY, URL_OK], requiredPurposes: registry, ...opts });
  const alloyReq = (purposes) => req({ url: `${ALLOY}?configId=ds`, purposes });

  it("sends a request that claims every required purpose", () => {
    const { pump, fetchImpl } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    expect(pump.onEgressReq(alloyReq(REQUIRED))).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([[[]], [["analytics_storage"]], [undefined]])("refuses claimed purposes %j that are empty or narrower, even when everything is granted", (claimed) => {
    const { pump, fetchImpl, diags } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    expect(pump.onEgressReq(alloyReq(claimed))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(diags[0]).toMatchObject({ kind: "purposes-narrower", disposition: "dropped", claimed: (claimed || []).join(",") });
  });

  it("overlapping registry entries add up: every matching entry's purposes are required", () => {
    const { pump, fetchImpl } = make({ ceiling: [ALLOY], requiredPurposes: [{ endpoint: ALLOY, purposes: ["analytics_storage"] }, { endpoint: ALLOY, purposes: ["personalization"] }] });
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    expect(pump.onEgressReq(alloyReq(["analytics_storage"]))).toBe("dropped");
    expect(pump.onEgressReq(alloyReq(["personalization"]))).toBe("dropped");
    expect(pump.onEgressReq(alloyReq(REQUIRED))).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("the registry is copied at construction: mutating the caller's array afterwards changes nothing", () => {
    const reg = [{ endpoint: ALLOY, purposes: [...REQUIRED] }];
    const { pump, fetchImpl } = make({ ceiling: [ALLOY], requiredPurposes: reg });
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    reg[0].purposes.length = 0;
    reg[0].endpoint = "https://other.example/x";
    reg.push({ endpoint: ALLOY, purposes: [] });
    expect(pump.onEgressReq(alloyReq(["analytics_storage"]))).toBe("dropped");
    expect(pump.onEgressReq(alloyReq(REQUIRED))).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a round trip refused for narrower purposes is answered as dropped", () => {
    const answers = [];
    const { pump, fetchImpl } = mk({ respond: (x) => answers.push(x) });
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    expect(pump.onEgressReq({ ...alloyReq([]), reply: true })).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(answers).toEqual([expect.objectContaining({ id: "e1", status: 0 })]);
  });

  it("a request to an endpoint main has no registry entry for is refused", () => {
    const { pump, fetchImpl, diags } = mk({ ceiling: [ALLOY, URL_OK, "https://other.example/x"] });
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    expect(pump.onEgressReq(req({ url: "https://other.example/x", purposes: REQUIRED }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(diags[0]).toMatchObject({ kind: "purposes-unregistered" });
  });

  it("an unload-cache request is held to the same registry", () => {
    const { pump, fetchImpl } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    pump.onUnloadCache({ handler: "alloy", requests: [alloyReq([])], gen: 0, purposes: [] });
    expect(pump.flushUnload()).toEqual({ sent: 0, dropped: 1 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("the default-granted RUM purpose still sends with no consent, and a denial still blocks it", () => {
    const { pump, fetchImpl } = mk({ strict: true });
    pump.setConsent({}, 0);
    expect(pump.onEgressReq(req({ purposes: [...HELIX_RUM_EGRESS_PURPOSES] }))).toBe("sent");
    pump.setConsent({ [HELIX_RUM_EGRESS_PURPOSES[0]]: "denied" }, 0);
    expect(pump.onEgressReq(req({ purposes: [...HELIX_RUM_EGRESS_PURPOSES] }))).toBe("dropped");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

// 072-08 S6c-3c-2e (2c-b N3): the coarse-consent split. Parity target: core/wrapped-sdk-host.js `applyConsent` (spec 034-01 AC1/AC2, tested in
// test/wrapped-sdk-host.test.js "analytics-granted + personalization-DENIED"): personalization un-granted while analytics is granted sends an
// analytics-only interact with `events[i].query.personalization` stripped; analytics un-granted still holds everything.
describe("coarse-consent split (034-01 parity)", () => {
  const ALLOY = "https://edge.adobedc.net/ee/v2/interact";
  const BOTH = ["analytics_storage", "personalization"];
  const body = JSON.stringify({ query: { identity: { fetch: ["ECID"] } }, events: [{ xdm: { a: 1 }, query: { personalization: { schemas: ["s"] }, other: 1 } }, { xdm: { b: 2 }, query: { personalization: {} } }] });
  const mk = (opts = {}) => make({ ceiling: [ALLOY], strict: true, requiredPurposes: [{ endpoint: ALLOY, purposes: BOTH }], ...opts });
  const r = (over = {}) => req({ url: `${ALLOY}?configId=ds`, purposes: BOTH, body, ...over });
  const stripped = { query: { identity: { fetch: ["ECID"] } }, events: [{ xdm: { a: 1 }, query: { other: 1 } }, { xdm: { b: 2 } }] };

  it.each(["pending", "denied"])("analytics granted + personalization %s: an analytics-only interact goes out, the personalization query stripped per event", (p) => {
    const { pump, fetchImpl, diags } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: p }, 0);
    expect(pump.onEgressReq(r())).toBe("sent");
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual(stripped);
    expect(diags.filter((d) => d.disposition === "personalization-stripped")).toHaveLength(2);
  });

  it("both granted: the body is sent byte-unchanged", () => {
    const { pump, fetchImpl, diags } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    expect(pump.onEgressReq(r())).toBe("sent");
    expect(fetchImpl.mock.calls[0][1].body).toBe(body);
    expect(diags).toEqual([]);
  });

  it.each([["pending"], ["denied"]])("analytics %s still holds the whole interact, personalization granted or not", (a) => {
    const { pump, fetchImpl } = mk();
    for (const p of ["granted", "pending", "denied"]) {
      pump.setConsent({ analytics_storage: a, personalization: p }, 0);
      expect(pump.onEgressReq(r())).toBe("dropped");
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("the split follows the pump's own consent, never the hub's claim: narrower claims are still refused", () => {
    const { pump, fetchImpl } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "denied" }, 0);
    expect(pump.onEgressReq(r({ purposes: ["analytics_storage"] }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ["Uint8Array", () => new TextEncoder().encode(body)],
    ["ArrayBuffer", () => new TextEncoder().encode(body).buffer],
    ["Blob", () => new Blob([body])],
    ["BOM-prefixed string", () => "\uFEFF" + body],
    ["non-JSON string", () => "not json"],
  ])("fail closed: a %s body the strip cannot verify is dropped while personalization is un-granted", (_n, mkBody) => {
    const { pump, fetchImpl, diags } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    expect(pump.onEgressReq(r({ body: mkBody() }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(diags.some((d) => d.kind === "personalization-unverifiable")).toBe(true);
  });

  it("the same unverifiable bodies are untouched when personalization is granted", () => {
    const { pump, fetchImpl } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "granted" }, 0);
    expect(pump.onEgressReq(r({ body: new TextEncoder().encode(body) }))).toBe("sent");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a claim padded with personalization where main requires only analytics is not split: the extra purpose just gates it (main's required purposes decide)", () => {
    const { pump, fetchImpl } = mk({ requiredPurposes: [{ endpoint: ALLOY, purposes: ["analytics_storage"] }] });
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    expect(pump.onEgressReq(r({ purposes: ["analytics_storage", "personalization"] }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a top-level query.personalization is stripped too, query.identity kept", () => {
    const { pump, fetchImpl } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    const b = JSON.stringify({ query: { identity: { fetch: ["ECID"] }, personalization: { x: 1 } }, events: [{ xdm: {} }] });
    expect(pump.onEgressReq(r({ body: b }))).toBe("sent");
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ query: { identity: { fetch: ["ECID"] } }, events: [{ xdm: {} }] });
  });

  it("no personalization-stripped diagnostic is emitted for a request the endpoint check refuses", () => {
    const { pump, diags } = mk({ ceiling: ["https://other.example/x"] });
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    expect(pump.onEgressReq(r())).toBe("dropped");
    expect(diags.some((d) => d.disposition === "personalization-stripped")).toBe(false);
  });

  it("array / non-object JSON bodies are dropped while personalization is un-granted", () => {
    for (const b of ["[]", "null", "42", "\"s\""]) {
      const { pump, fetchImpl } = mk();
      pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
      expect(pump.onEgressReq(r({ body: b }))).toBe("dropped");
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("the re-serialized copy is always sent, never the original bytes (duplicate keys cannot hide a query from the strip)", () => {
    const { pump, fetchImpl } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    const dup = '{"events":[{"xdm":{},"query":{"personalization":{"a":1},"personalization":{"b":2}}}],"events":[{"xdm":{"k":1}}]}';
    expect(pump.onEgressReq(r({ body: dup }))).toBe("sent");
    expect(fetchImpl.mock.calls[0][1].body).toBe('{"events":[{"xdm":{"k":1}}]}');
  });

  it("consent revoked by the diagnostic sink during the strip drops the request (re-check after strip)", () => {
    let pumpRef;
    const diags = [];
    const { pump, fetchImpl } = mk({ diagnose: (d) => { diags.push(d); if (d.disposition === "personalization-stripped") pumpRef.setConsent({ analytics_storage: "denied", personalization: "pending" }, 0); } });
    pumpRef = pump;
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    expect(pump.onEgressReq(r())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("the stripped diagnostic comes only after the endpoint check, so it is the last step before the send", () => {
    const order = [];
    const { pump } = mk({ ceiling: ["https://other.example/x"], diagnose: (d) => order.push(d.kind === "endpoint-ceiling" ? d.kind : d.disposition) });
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    expect(pump.onEgressReq(r())).toBe("dropped");
    expect(order).toContain("endpoint-ceiling");
    expect(order).not.toContain("personalization-stripped");
  });

  it("a stale opt-out generation still purges the split request, gated analytics included", () => {
    const { pump, fetchImpl } = mk();
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 1);
    expect(pump.onEgressReq(r({ gen: 0 }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("a round trip answers with the stripped request's response, and unload-cache sends split the same way", () => {
    const answers = [];
    const { pump, fetchImpl } = mk({ respond: (x) => answers.push(x) });
    pump.setConsent({ analytics_storage: "granted", personalization: "pending" }, 0);
    expect(pump.onEgressReq({ ...r(), reply: true })).toBe("sent");
    pump.onUnloadCache({ handler: "alloy", requests: [r({ id: "u1" })], gen: 0, purposes: BOTH });
    expect(pump.flushUnload()).toEqual({ sent: 1, dropped: 0 });
    for (const c of fetchImpl.mock.calls) expect(JSON.parse(c[1].body)).toEqual(stripped);
  });

  it("a non-personalization purpose set is never split (RUM stays as it was)", () => {
    const { pump, fetchImpl } = make({ strict: true });
    pump.setConsent({}, 0);
    expect(pump.onEgressReq(req({ purposes: [...HELIX_RUM_EGRESS_PURPOSES] }))).toBe("sent");
    expect(fetchImpl.mock.calls[0][1].body).toBe("{\"a\":1}");
  });
});

describe("f-4a G14: exempt:'optout' (port of 068-02, no new exemption class)", () => {
  const URL_SC = "https://edge.example/ee/v1/privacy/set-consent";
  const OPT = { path: "/privacy/set-consent", match: { path: ["consent", "*", "value", "collect", "val"], equals: "n" }, forward: ["consent", "meta"] };
  const CONSENT = [{ standard: "Adobe", version: "1.0", value: { collect: { val: "n" } } }];
  const body = (extra = {}) => JSON.stringify({ consent: CONSENT, meta: { x: 1 }, events: [{ xdm: { secret: 1 } }], ...extra });
  const mk = (vec, over = {}) => {
    const { pump, fetchImpl, diags } = make({ ceiling: [URL_SC], consentOptOut: OPT, strict: true, ...over });
    pump.expectOptOut([CONSENT]);
    pump.setConsent(vec, 0);
    return { pump, fetchImpl, diags };
  };
  const optReq = (o = {}) => req({ url: URL_SC, keepalive: false, purposes: ["analytics_storage"], reply: true, exempt: "optout", body: body(), ...o });
  const DENIED = { analytics_storage: "denied" };

  it("a denial forwards exactly the flag-off body (declared keys only), once-reported", () => {
    const { pump, fetchImpl, diags } = mk(DENIED, { respond() {} });
    expect(pump.onEgressReq(optReq())).toBe("sent");
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ consent: CONSENT, meta: { x: 1 } });
    expect(diags.filter((d) => d.disposition === "opt-out-forwarded")).toHaveLength(1);
  });
  it("pending never forwards", () => {
    const { pump, fetchImpl } = mk({}, { respond() {} });
    expect(pump.onEgressReq(optReq())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("a forged claim stays held: different path, unregistered consent value, no claim", () => {
    const { pump, fetchImpl } = mk(DENIED, { ceiling: [URL_SC, "https://edge.example/ee/v1/interact"], respond() {} });
    expect(pump.onEgressReq(optReq({ url: "https://edge.example/ee/v1/interact" }))).toBe("dropped");
    expect(pump.onEgressReq(optReq({ id: "e2", body: body({ consent: [{ standard: "Adobe", version: "1.0", value: { collect: { val: "n" }, extra: 1 } }] }) }))).toBe("dropped");
    expect(pump.onEgressReq(optReq({ id: "e3", exempt: undefined }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("a stale generation stays held", () => {
    const { pump, fetchImpl } = mk(DENIED, { respond() {} });
    pump.setConsent(DENIED, 2);
    expect(pump.onEgressReq(optReq({ gen: 0 }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("a claim padded with a denied purpose does not forward while analytics is pending", () => {
    const { pump, fetchImpl } = mk({ ad_storage: "denied" }, { respond() {} });
    expect(pump.onEgressReq(optReq({ purposes: ["analytics_storage", "ad_storage"] }))).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("the ceiling still applies after an opt-out forward is rebuilt", () => {
    const { pump, fetchImpl } = mk(DENIED, { ceiling: ["https://other.example/x"], respond() {} });
    expect(pump.onEgressReq(optReq())).toBe("dropped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
