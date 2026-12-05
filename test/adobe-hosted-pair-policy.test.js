import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compareRequest, governedIdentityKey, isValidKndctrIdentity } from "../probes/adobe-compatibility/hosted-pair/compare.mjs";
import { CONSENTED_BASELINE_SHA, compareArms, loadBaseline } from "../probes/adobe-compatibility/hosted-pair/runner.mjs";
import { extractConsentedBaseline } from "../probes/adobe-compatibility/hosted-pair/extract-consented-baseline.mjs";
import { setupPairRepo } from "./helpers/pair-repo.js";

// The comparison policy: the request's identity-cookie echo is validated against the SDK's real encoding and is then
// incomparable (never equal); the gating baseline is the pinned, verbatim consented stock capture.
const REPO = resolve(import.meta.dirname, "..");
const base = loadBaseline(REPO);

// Same encoding the SDK decodes: protobuf { 1: ECID (string), 10: bytes, 30: varint }, standard base64.
const varint = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n >>>= 7; } o.push(n); return o; };
const field = (no, bytes) => [...varint(no * 8 + 2), ...varint(bytes.length), ...bytes];
const identity = (ecid, { extra = true } = {}) => Buffer.from([...field(1, Buffer.from(ecid)), ...(extra ? [...field(10, Buffer.alloc(18, 7)), ...varint(30 * 8), ...varint(1)] : [])]).toString("base64");
const ECID = (n) => String(n).padStart(38, "1");

const bodyWith = (mut) => {
  const b = JSON.parse(base.consented.interact.request_body);
  mut(b.meta.state.entries);
  return JSON.stringify(b);
};
const req = (body) => ({ url: base.consented.interact.url, method: "POST", headers: base.consented.interact.request_headers, body });
const IK = governedIdentityKey(base.orgId);
const cmp = (a, b) => compareRequest(req(a), req(b), { identityKey: IK }).body;
const idx = base.consented ? JSON.parse(base.consented.interact.request_body).meta.state.entries.findIndex((e) => /_identity$/.test(e.key)) : -1;

describe("identity-cookie echo: validated, then incomparable, never equal", () => {
  it("the committed baseline's own identity is a valid SDK encoding", () => {
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(isValidKndctrIdentity(JSON.parse(base.consented.interact.request_body).meta.state.entries[idx].value)).toBe(true);
  });

  it("two different valid identities are incomparable, not different", () => {
    const r = cmp(bodyWith((e) => { e[idx].value = identity(ECID(1)); }), bodyWith((e) => { e[idx].value = identity(ECID(2)); }));
    expect(r.different).toEqual([]);
    expect(r.malformed).toEqual([]);
    expect(r.incomparable.map((x) => x.path)).toEqual([`.meta.state.entries.${IK}.value`]);
  });

  it("an identical valid identity is still incomparable, never counted as identical", () => {
    const v = identity(ECID(1));
    const r = cmp(bodyWith((e) => { e[idx].value = v; }), bodyWith((e) => { e[idx].value = v; }));
    expect(r.incomparable.map((x) => x.path)).toEqual([`.meta.state.entries.${IK}.value`]);
  });

  it.each([
    ["not base64", "%%%not-base64%%%"],
    ["truncated protobuf", Buffer.from([0x0a, 0x26, 0x31]).toString("base64")],
    ["no ECID field", Buffer.from(field(10, Buffer.alloc(18, 1))).toString("base64")],
    ["non-digit ECID", identity("x".repeat(38))],
    ["too-short ECID", identity("12345")],
    ["37-digit ECID", identity("1".repeat(37))],
    ["39-digit ECID", identity("1".repeat(39))],
    ["18-digit ECID", identity("1".repeat(18))],
    ["unknown wire type", Buffer.from([0x0b, 0x01]).toString("base64")],
    ["empty", ""],
    ["length that overruns the buffer", Buffer.from([0x0a, 0x7f, 0x31]).toString("base64")],
  ])("a %s identity is malformed and a difference", (_n, bad) => {
    const r = cmp(bodyWith((e) => { e[idx].value = bad; }), bodyWith((e) => { e[idx].value = identity(ECID(2)); }));
    expect([...r.different, ...r.malformed].map((x) => x.path)).toContain(`.meta.state.entries.${IK}.value`);
  });

  it("a non-string identity is a difference", () => {
    const r = cmp(bodyWith((e) => { e[idx].value = 12345; }), bodyWith((e) => { e[idx].value = identity(ECID(2)); }));
    expect([...r.different, ...r.malformed].length).toBeGreaterThan(0);
  });

  it("the rule needs the identity key on BOTH sides: a wrong key makes valid-looking values different", () => {
    const wrong = bodyWith((e) => { e[idx].key = "kndctr_908936ED5D35CC220A495CD4_AdobeOrg_cluster"; e[idx].value = identity(ECID(1)); });
    const r = cmp(wrong, bodyWith((e) => { e[idx].value = identity(ECID(2)); }));
    expect(r.different.length).toBeGreaterThan(0);
  });

  it("the governed key is derived from the pinned org id", () => {
    expect(IK).toBe(JSON.parse(base.consented.interact.request_body).meta.state.entries[idx].key);
    expect(governedIdentityKey("nonsense")).toBeNull();
  });

  it("identical valid identities under a FOREIGN org key are never incomparable", () => {
    const v = identity(ECID(1));
    const foreign = bodyWith((e) => { e[idx].key = "kndctr_AAAAAAAAAAAAAAAAAAAAAAAA_AdobeOrg_identity"; e[idx].value = v; });
    const r = cmp(foreign, foreign);
    expect(r.incomparable).toEqual([]);
    expect(r.different.some((x) => x.why === "state entry key is not governed")).toBe(true);
    const r2 = cmp(foreign, bodyWith((e) => { e[idx].key = "kndctr_AAAAAAAAAAAAAAAAAAAAAAAA_AdobeOrg_identity"; e[idx].value = identity(ECID(2)); }));
    expect(r2.different.map((x) => x.path)).toContain(`.meta.state.entries[${idx}].key`);
  });

  it("without a governed key supplied the identity stays an exact comparison", () => {
    const a = bodyWith((e) => { e[idx].value = identity(ECID(1)); }), b = bodyWith((e) => { e[idx].value = identity(ECID(2)); });
    const r = compareRequest(req(a), req(b)).body;
    expect(r.incomparable).toEqual([]);
    expect(r.different.length).toBeGreaterThan(0);
  });

  it("a missing identity entry on one side is a difference", () => {
    const r = cmp(bodyWith((e) => { e.splice(idx, 1); }), base.consented.interact.request_body);
    expect(r.different.length).toBeGreaterThan(0);
  });

  it("the other state entries (cluster, consent) stay exact comparisons", () => {
    for (const i of [0, 1, 2].filter((n) => n !== idx)) {
      const r = cmp(bodyWith((e) => { e[i].value = `${e[i].value}x`; }), base.consented.interact.request_body);
      expect(r.different.map((x) => x.path)).toContain(`.meta.state.entries.${JSON.parse(base.consented.interact.request_body).meta.state.entries[i].key}.value`);
    }
  });
});

describe("state entries are compared by governed key, not by list position", () => {
  const entriesOf = () => JSON.parse(base.consented.interact.request_body).meta.state.entries;
  const withEntries = (f) => { const b = JSON.parse(base.consented.interact.request_body); b.meta.state.entries = f(b.meta.state.entries); return JSON.stringify(b); };
  const orgKey = (suffix) => IK.replace(/_identity$/, suffix);

  it("a reordered list is not a difference and the raw order is untouched", () => {
    const reordered = withEntries((e) => [...e].reverse());
    const r = cmp(reordered, base.consented.interact.request_body);
    expect(r.different).toEqual([]);
    expect(r.malformed).toEqual([]);
    expect(JSON.parse(reordered).meta.state.entries.map((e) => e.key)).toEqual(entriesOf().map((e) => e.key).reverse());
  });

  it("a reordered list with a different valid identity stays incomparable for identity only", () => {
    const a = withEntries((e) => [...e].reverse().map((x) => (x.key === IK ? { ...x, value: identity(ECID(1)) } : x)));
    const r = cmp(a, withEntries((e) => e.map((x) => (x.key === IK ? { ...x, value: identity(ECID(2)) } : x))));
    expect(r.different).toEqual([]);
    expect(r.incomparable.map((x) => x.path)).toEqual([`.meta.state.entries.${IK}.value`]);
  });

  it("a duplicated, foreign or malformed key fails", () => {
    const dup = cmp(withEntries((e) => [...e, e[0]]), base.consented.interact.request_body);
    expect(dup.different.some((x) => x.why === "duplicate state entry key")).toBe(true);
    const foreign = cmp(withEntries((e) => e.map((x, i) => (i === 0 ? { ...x, key: "kndctr_000000000000000000000000_AdobeOrg_cluster" } : x))), base.consented.interact.request_body);
    expect(foreign.different.some((x) => x.why === "state entry key is not governed")).toBe(true);
    const bad = cmp(withEntries((e) => [...e, "x"]), base.consented.interact.request_body);
    expect(bad.malformed.some((x) => x.why === "state entry is malformed")).toBe(true);
  });

  it("a changed cluster or consent value or a missing governed key fails even when reordered", () => {
    for (const suffix of ["_cluster", "_consent"]) {
      const r = cmp(withEntries((e) => [...e].reverse().map((x) => (x.key === orgKey(suffix) ? { ...x, value: `${x.value}x` } : x))), base.consented.interact.request_body);
      expect(r.different.map((x) => x.path)).toContain(`.meta.state.entries.${orgKey(suffix)}.value`);
    }
    expect(cmp(withEntries((e) => e.filter((x) => x.key !== orgKey("_consent"))), base.consented.interact.request_body).different.length).toBeGreaterThan(0);
  });
});

describe("consented stock baseline: pinned, verbatim, truthfully labelled", () => {
  it("is pinned by digest and says it is a live capture, not an SDK fixture", () => {
    expect(createHash("sha256").update(readFileSync(resolve(REPO, "test/fixtures/adobe-capture/consented-stock-attempt3.json"))).digest("hex")).toBe(CONSENTED_BASELINE_SHA);
    expect(base.consented.provenance.kind).toMatch(/actual live capture.*not an SDK recording/);
    expect(base.consented.provenance.source.head).toMatch(/^[0-9a-f]{40}$/);
  });

  it("holds exactly one consent and one interact, with the historical S1 recording untouched", () => {
    expect(base.consented.consent.url).toMatch(/\/privacy\/set-consent\?/);
    expect(base.consented.interact.url).toMatch(/\/v1\/interact\?/);
    expect(createHash("sha256").update(readFileSync(resolve(REPO, "test/fixtures/adobe-capture/s1-base.json"))).digest("hex")).toBe("e4da26251b69efe5fb72da4ba3ac5d8856701f8ab414c3a677c6a8c1a5515019");
  });

  it("the extractor refuses a run that is not an admissible clean stock capture", () => {
    expect(() => extractConsentedBaseline(resolve(REPO, "test"))).toThrow();
  });
});

describe("production runPair path against the consented baseline", () => {
  let ctx, pair;
  beforeAll(async () => { ctx = await setupPairRepo(); pair = ctx.pair; });
  afterAll(() => ctx.cleanup());
  const compareFailures = (r) => r.result.failures.filter((p) => /^compare:/.test(p));
  const setIdentity = (value) => (f) => { f.mutate = (x) => { if (x.kind !== "interact" || x.arm !== "airlock") return undefined; const b = JSON.parse(x.body); b.meta.state.entries[idx].value = value; const body = JSON.stringify(b); return { ...x, body, headers: { ...x.headers, "content-length": String(Buffer.byteLength(body)) } }; }; };

  it("completes when each arm carries its own, different, valid identity", async () => {
    const r = await pair(setIdentity(identity(ECID(7))));
    expect(compareFailures(r)).toEqual([]);
    expect(r.result.outcome).toBe("complete");
    expect(r.result.summary.arms.request.body.incomparable).toBeGreaterThan(0);
    expect(r.result.summary.historical_non_gating).toBeTypeOf("object");
  });

  it("is incomplete when an arm's identity is not a valid SDK encoding", async () => {
    const r = await pair(setIdentity("%%%not-base64%%%"));
    expect(compareFailures(r).join()).toMatch(/drift in a comparable field/);
    expect(r.result.outcome).toBe("incomplete");
  });

  it("is incomplete when any other state entry differs", async () => {
    const r = await pair((f) => { f.mutate = (x) => { if (x.kind !== "interact" || x.arm !== "airlock") return undefined; const b = JSON.parse(x.body); const i = idx === 0 ? 1 : 0; b.meta.state.entries[i].value += "x"; const body = JSON.stringify(b); return { ...x, body, headers: { ...x.headers, "content-length": String(Buffer.byteLength(body)) } }; }; });
    expect(r.result.outcome).toBe("incomplete");
  });

  it("historical S1/s6 differences are reported but never gate, and a cache-header difference is not masked", async () => {
    const live = await pair();
    const { comparison } = compareArms({ base, stockWire: [], airlockWire: [] });
    expect(comparison).toBeNull();
    expect(Object.keys(live.result.summary.historical_non_gating).sort()).toEqual(["airlock_consent_vs_baseline", "airlock_vs_baseline", "airlock_vs_consented", "stock_consent_vs_baseline", "stock_vs_baseline", "stock_vs_consented"]);
    const drift = await pair((f) => { f.mutate = (x) => (x.arm === "airlock" && x.kind === "interact" ? { ...x, headers: { ...x.headers, "cache-control": "max-age=0" } } : undefined); });
    expect(compareFailures(drift).join()).toMatch(/drift in a comparable field/);
  });
});
