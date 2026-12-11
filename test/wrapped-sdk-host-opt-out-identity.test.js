import { describe, it, expect } from "vitest";
import { createWrappedSdkHost } from "../core/wrapped-sdk-host.js";
import { ALLOY_CONSENT_OPT_OUT } from "../connectors/alloy/connector.js";

// Slice 071-52 (ADR-0062 amendment, 2026-12-11): the opt-out forward carries a top-level `identityMap` only as a registered,
// page-validated map the wire map contains (multiset containment; the maximal one, ties to the newest), never as the chamber built it.
// R52-* are RED at base 686f44f5 by assertion; G52-* are green before and after (they kill mutants).
const SET_CONSENT = "https://adobedc.demdex.net/ee/v1/privacy/set-consent?configId=x&requestId=y";
const INTERACT = "https://adobedc.demdex.net/ee/v1/interact";
const CONSENT = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
const wait = () => new Promise((r) => setTimeout(r, 20));
const X = { id: "x", authenticatedState: "ambiguous", primary: true };
const Y = { id: "y", authenticatedState: "authenticated" };
const ECID = { id: "ECIDVALUE", authenticatedState: "ambiguous", primary: false };
const wire = (identityMap, consent = CONSENT) => JSON.stringify({ consent, ...(identityMap === undefined ? {} : { identityMap }), query: { identity: { fetch: ["ECID"] } }, meta: { state: { a: 1 } } });

function make(opts = {}) {
  const { optOut = ALLOY_CONSENT_OPT_OUT, expected = [CONSENT], companions } = opts;
  const dispatched = [];
  const caps = { egress: { dispatch: async (req) => { dispatched.push(req); return { status: 200, statusText: "OK", headers: {}, body: "{}" }; } } };
  const listeners = [];
  const chamber = { postMessage() {}, onMessage: (fn) => listeners.push(fn), emit: (m) => listeners.forEach((l) => l(m)) };
  const host = createWrappedSdkHost({
    chamber, caps, consent: { analytics_storage: "denied", personalization: "denied" }, egressPurposes: ["analytics_storage", "personalization"], flushOnGrant: true,
    consentOptOut: optOut, endpointCeiling: [INTERACT, "https://adobedc.demdex.net/ee/v1/privacy/set-consent"], onDiagnostic: () => {},
  });
  host.expectOptOutConsent(expected, companions);
  const fire = (id, body, url = SET_CONSENT) => chamber.emit({ type: "intercepted-fetch", id, url, method: "POST", headers: {}, body });
  return { dispatched, host, fire };
}
const forwarded = (d, i = 0) => JSON.parse(d[i].body);
const co = (...maps) => [{ identityMap: maps }];

describe("071-52 the opt-out forward and the identityMap (core seal)", () => {
  it("G52-1: with no companion registered the chamber's identityMap is stripped and the refusal still forwards", async () => {
    const { dispatched, fire } = make();
    fire(1, wire({ CRM: [X] }));
    await wait();
    expect(dispatched).toHaveLength(1);
    expect(Object.keys(forwarded(dispatched)).sort()).toEqual(["consent", "meta"]);
  });

  it("R52-1: a wire map equal to the registered map forwards it, with consent and meta only besides", async () => {
    const { dispatched, fire } = make({ companions: co({ CRM: [X] }) });
    fire(1, wire({ CRM: [X] }));
    await wait();
    expect(forwarded(dispatched).identityMap).toEqual({ CRM: [X] });
    expect(Object.keys(forwarded(dispatched)).sort()).toEqual(["consent", "identityMap", "meta"]);
  });

  it.each([
    ["an altered value", { CRM: [{ ...X, id: "evil" }] }],
    ["an identity with an extra field", { CRM: [{ ...X, extra: 1 }] }],
    ["a missing identity", { CRM: [] }],
    ["a missing namespace", {}],
    ["a non-object map", "abc"],
  ])("G52-2: %s is stripped, the refusal still forwards", async (_n, w) => {
    const { dispatched, fire } = make({ companions: co({ CRM: [X] }) });
    fire(1, wire(w));
    await wait();
    expect(dispatched).toHaveLength(1);
    expect(forwarded(dispatched).identityMap).toBeUndefined();
  });

  it("R52-2: a key-reordered identity forwards", async () => {
    const { dispatched, fire } = make({ companions: co({ CRM: [X] }) });
    fire(1, wire({ CRM: [{ primary: true, authenticatedState: "ambiguous", id: "x" }] }));
    await wait();
    expect(forwarded(dispatched).identityMap).toEqual({ CRM: [X] });
  });

  it("R52-3: an Alloy-added ECID (extra namespace, extra identity) is dropped; the registered map forwards", async () => {
    const { dispatched, fire } = make({ companions: co({ CRM: [X] }) });
    fire(1, wire({ ECID: [ECID], CRM: [X, Y] }));
    await wait();
    expect(forwarded(dispatched).identityMap).toEqual({ CRM: [X] });
    expect(dispatched[0].body).not.toContain("ECIDVALUE");
  });

  it("R52-4: a reordered list forwards, in the registered order", async () => {
    const { dispatched, fire } = make({ companions: co({ CRM: [X, Y] }) });
    fire(1, wire({ CRM: [Y, X] }));
    await wait();
    expect(forwarded(dispatched).identityMap).toEqual({ CRM: [X, Y] });
  });

  it("G52-3: a dropped duplicate is stripped (multiset, not set)", async () => {
    const { dispatched, fire } = make({ companions: co({ CRM: [X, X] }) });
    fire(1, wire({ CRM: [X] }));
    await wait();
    expect(forwarded(dispatched).identityMap).toBeUndefined();
  });

  it("R52-5: the maximal contained map wins; a smaller newer map does not shadow it", async () => {
    const A = { CRM: [X], ID: [Y] };
    const B = { CRM: [X] };
    const { dispatched, fire } = make({ companions: co(A, B) });
    fire(1, wire(A));
    await wait();
    expect(forwarded(dispatched).identityMap).toEqual(A);
  });

  it("R52-6: with disjoint contained maps the newest wins; a larger newer map wins over a smaller older one", async () => {
    const small = { CRM: [X] };
    const big = { CRM: [X], ID: [Y] };
    const { dispatched, fire } = make({ companions: co(small, big) });
    fire(1, wire({ ECID: [ECID], CRM: [X], ID: [Y] }));
    fire(2, wire({ CRM: [X] }));
    await wait();
    expect(forwarded(dispatched, 0).identityMap).toEqual(big);
    expect(forwarded(dispatched, 1).identityMap).toEqual(small);
  });

  it("R52-6b: two incomparable contained maps: the newest wins the tie", async () => {
    const older = { CRM: [X] };
    const newer = { ID: [Y] };
    const { dispatched, fire } = make({ companions: co(older, newer) });
    fire(1, wire({ ECID: [ECID], CRM: [X], ID: [Y] }));
    await wait();
    expect(forwarded(dispatched).identityMap).toEqual(newer);
  });

  it("G52-4: a companion registered beside a different consent never rides another consent's refusal", async () => {
    const other = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" }, other: 1 } }];
    const { dispatched, fire } = make({ expected: [other, CONSENT], companions: [{ identityMap: [{ CRM: [X] }] }, null] });
    fire(1, wire({ CRM: [X] }));
    await wait();
    expect(dispatched).toHaveLength(1);
    expect(forwarded(dispatched).identityMap).toBeUndefined();
  });

  it("G52-5: a connector that declares no forwardChecked never forwards the map even with a companion", async () => {
    const { dispatched, fire } = make({ optOut: { ...ALLOY_CONSENT_OPT_OUT, forwardChecked: undefined }, companions: co({ CRM: [X] }) });
    fire(1, wire({ CRM: [X] }));
    await wait();
    expect(forwarded(dispatched).identityMap).toBeUndefined();
  });

  it("G52-6: a request carrying the map on a path other than the declared opt-out stays held", async () => {
    const { dispatched, fire } = make({ companions: co({ CRM: [X] }) });
    fire(1, wire({ CRM: [X] }), INTERACT);
    await wait();
    expect(dispatched).toHaveLength(0);
  });
});
