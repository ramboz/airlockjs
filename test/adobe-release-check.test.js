// Spec 064-16 (B8): the release check. Hermetic: "live" captures are SYNTHETIC files in the real capture schema
// (airlock.adobe-capture) written to a tmpdir; the C-03 baseline is the retained s3-base fixture. No vendor traffic.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveOnlyItems, evaluateReleaseCheck, FACT_ROWS, FIXTURE_ROWS, EXIT } from "../rig/adobe-release-check.mjs";
import { FAMILIES } from "../rig/adobe-compat-rows.mjs";

const ROWS = FAMILIES.flatMap((f) => f.rows ?? f);
const items = liveOnlyItems(ROWS);
const checkable = items.filter((i) => !i.followUp);
const dir = mkdtempSync(join(tmpdir(), "rc-"));
let n = 0;

const S3 = JSON.parse(readFileSync(FIXTURE_ROWS["C-03"].fixture, "utf8"));
const interact = (doc) => doc.requests.find((r) => r.method === "POST" && /\/interact/.test(r.url));
const clone = (x) => JSON.parse(JSON.stringify(x));
const write = (doc) => {
  const text = JSON.stringify(doc);
  const path = join(dir, `live-${n++}.json`);
  writeFileSync(path, text);
  return { file: path, sha256: createHash("sha256").update(text).digest("hex") };
};

// C-03: a distinct recording of the same state; the mutator edits the copied exchange.
const c03 = (mutate = () => {}) => {
  const doc = clone(S3);
  doc.capture.recording_id = `live-${n}`;
  mutate(doc, interact(doc));
  return { id: "C-03", live: write(doc) };
};

// Fact rows: synthetic supporting traffic plus an owner attestation bound to it.
const support = (id) => ({
  schema: "airlock.adobe-capture", manifest: {}, capture: { state: "S1", recording_id: `live-${n}` },
  requests: [
    { method: "GET", url: "https://example.test/launch.js", resource_type: "script", status: 200 },
    { method: "POST", url: `https://edge.test/ee/v1/interact?${id === "A-13" ? "adobeAepValidationToken=t" : "x=1"}`, resource_type: "fetch", status: 200 },
  ],
});
const fact = (id, { attest = true, value = true, mutate } = {}) => {
  const doc = support(id);
  mutate?.(doc);
  const live = write(doc);
  const o = { id, live };
  if (attest) o.attestation = { source: "owner-attestation", fact: FACT_ROWS[id].fact, value, attested_by: "owner", attested_at: "2026-12-03T00:00:00Z", artifact_sha256: live.sha256 };
  return o;
};
const allFacts = () => items.map((i) => fact(i.id));
const run = (o) => evaluateReleaseCheck({ rows: ROWS, observations: o });

describe("release check scope (064-16 AC2)", () => {
  it("lists live-only rows, keeps gap rows out and marks downstream reporting as a nonblocking follow-up", () => {
    expect(items.some((i) => i.id === "DS-02" && i.followUp)).toBe(true);
    expect(items.some((i) => i.id === "DS-17")).toBe(false);
  });

  it("every in-scope live-only row has a shipped checker", () => {
    for (const i of items) expect(FACT_ROWS[i.id] ?? FIXTURE_ROWS[i.id]).toBeDefined();
  });

  it("with no observations every in-scope row is unchecked and the verdict is incomplete, never a pass", () => {
    const r = run([]);
    expect(r.verdict).toBe("incomplete");
    expect(r.unchecked.length).toBe(checkable.length);
    expect(r.matched).toEqual([]);
    expect(r.fullInventory).toBe(false);
  });

  it("passes only when every in-scope row has valid supporting traffic and a true attestation; claims no full inventory", () => {
    const r = run(allFacts());
    expect(r.verdict).toBe("pass");
    expect(r.matched).toEqual(items.map((i) => i.id));
    expect(r.fullInventory).toBe(false);
  });

  it("checks each row once, and rejects unknown, gap and malformed observations", () => {
    expect(() => run([fact("A-11"), fact("A-11")])).toThrow(/more than once/);
    for (const bad of [{ ...fact("A-11"), id: "ZZ-99" }, { ...fact("A-11"), id: "DS-17" }, { id: "A-11" }, null]) expect(() => run([bad])).toThrow();
    expect(() => run({ liveOnly: [] })).toThrow(/array/);
  });
});

describe("fixtureless live-only rows (A-11, A-13, DS-12): supporting traffic is not the fact", () => {
  it.each(checkable.map((i) => i.id))("%s: valid supporting traffic without an attestation stays unchecked", (id) => {
    const r = run([fact(id, { attest: false })]);
    expect(r.verdict).toBe("incomplete");
    expect(r.matched).toEqual([]);
    expect(r.unchecked.find((u) => u.id === id).reason).toMatch(/no attestation/);
  });

  it.each(checkable.map((i) => i.id))("%s: a false attestation is drift and fails", (id) => {
    const r = run([...allFacts().filter((o) => o.id !== id), fact(id, { value: false })]);
    expect(r.verdict).toBe("fail");
    expect(r.drift).toEqual([{ id }]);
  });

  it("A-13 needs the outbound validation token; A-11 needs a script request; all need a successful interact", () => {
    expect(() => run([fact("A-13", { mutate: (d) => { d.requests[1].url = "https://edge.test/ee/v1/interact"; } })])).toThrow(/supporting capture/);
    expect(() => run([fact("A-11", { mutate: (d) => { d.requests.shift(); } })])).toThrow(/supporting capture/);
    expect(() => run([fact("DS-12", { mutate: (d) => { d.requests[1].status = 500; } })])).toThrow(/supporting capture/);
  });

  it("an attestation must be a labelled owner attestation of the row's fact, bound to the supporting capture", () => {
    for (const patch of [{ source: "machine" }, { fact: "other" }, { value: "yes" }, { attested_by: "" }, { attested_at: "nope" }, { artifact_sha256: "0".repeat(64) }]) {
      const o = fact("A-11");
      o.attestation = { ...o.attestation, ...patch };
      expect(() => run([o])).toThrow(/attestation/);
    }
  });

  it("a retained fixture, a byte-identical copy of one, a bad hash or a non-capture cannot be the supporting capture", () => {
    const file = FIXTURE_ROWS["C-03"].fixture;
    const text = readFileSync(file, "utf8");
    const sha256 = createHash("sha256").update(text).digest("hex");
    expect(() => run([{ id: "A-11", live: { file, sha256 } }])).toThrow(/inside the retained corpus/);
    const copy = join(dir, "copy.json");
    writeFileSync(copy, text);
    expect(() => run([{ id: "A-11", live: { file: copy, sha256 } }])).toThrow(/byte-identical/);
    const bad = fact("A-11");
    bad.live.sha256 = "0".repeat(64);
    expect(() => run([bad])).toThrow(/sha256/);
    expect(() => run([{ id: "A-11", live: write({ schema: "other", requests: [], capture: {} }) }])).toThrow(/capture/);
  });

  it("a DS-02 false attestation is reported as follow-up drift and never fails the verdict", () => {
    const r = run([...allFacts().filter((o) => o.id !== "DS-02"), fact("DS-02", { value: false })]);
    expect(r.verdict).toBe("pass");
    expect(r.drift).toEqual([]);
    expect(r.followUps.find((f) => f.id === "DS-02").drift).toBe(true);
  });
});

describe("evidence basis and unknown visibility (064-16 round 5)", () => {
  it("a C-03 match discloses it is machine-compared, with the comparison summary and unknown incomparable fields", () => {
    const e = run([c03()]).evidence.find((x) => x.id === "C-03");
    expect(e.basis).toBe("machine-compared");
    expect(e.statement).toMatch(/no drift among comparable fields/);
    expect(e.unknown).toBe(e.comparison.request.body.incomparable + e.comparison.response.body.incomparable
      + e.comparison.request.url.incomparable + e.comparison.request.headers.incomparable + e.comparison.response.headers.incomparable);
    expect(e.unknown).toBeGreaterThan(0);
    expect(e.statement).toMatch(/unknown, not equal/);
    expect(e.comparison.note).toMatch(/^drift: none among comparable fields/);
  });

  it("a failing C-03 comparison never reports no drift in the returned shape", () => {
    const d = c03((x, req) => { req.status = 500; });
    const r = run([d]);
    const e = r.evidence.find((x) => x.id === "C-03");
    expect(r.drift).toEqual([{ id: "C-03" }]);
    expect(e.drift).toBe(true);
    expect(e.statement).toMatch(/DRIFT detected/);
    expect(e.statement).not.toMatch(/^no drift/);
    expect(e.comparison.response.status).not.toBe("identical");
    expect(JSON.stringify(r)).not.toMatch(/drift: none/);
    expect(e.comparison.note).toMatch(/^DRIFT detected/);
  });

  it("an owner-attested match is labelled as an attestation with its provenance, never as a machine comparison", () => {
    const e = run(allFacts()).evidence.find((x) => x.id === "A-11");
    expect(e.basis).toBe("owner-attested");
    expect(e).toMatchObject({ attested_by: "owner", attested_at: "2026-12-03T00:00:00Z" });
    expect(e.artifact_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(e.statement).toMatch(/proxy-only/);
  });
});

describe("fixture-backed C-03: whole request/response against the retained baseline (064-16 AC1)", () => {
  it("an identical exchange in a distinct recording matches", () => {
    const r = run([c03()]);
    expect(r.matched).toEqual(["C-03"]);
    expect(r.drift).toEqual([]);
  });

  it("a changed request payload at an unchanged HTTP 200 is drift", () => {
    const r = run([c03((d, req) => { const b = JSON.parse(req.request_body); b.events[0].xdm.eventType = "other.event"; req.request_body = JSON.stringify(b); })]);
    expect(r.verdict).toBe("fail");
    expect(r.drift).toEqual([{ id: "C-03" }]);
  });

  it("a changed response body at an unchanged HTTP 200 is drift", () => {
    const r = run([c03((d, req) => { const b = JSON.parse(req.response_body); b.handle.push({ type: "extra:handle", payload: [{ x: 1 }] }); req.response_body = JSON.stringify(b); })]);
    expect(r.drift).toEqual([{ id: "C-03" }]);
  });

  it("a changed status is drift", () => {
    expect(run([c03((d, req) => { req.status = 500; })]).drift).toEqual([{ id: "C-03" }]);
  });

  it("truncated, missing, null, ambiguous or failed evidence is refused, never a match", () => {
    expect(() => run([c03((d, req) => { req.response_body_truncated = true; })])).toThrow(/truncated/);
    expect(() => run([c03((d, req) => { req.response_body = null; })])).toThrow(/missing/);
    expect(() => run([c03((d, req) => { req.failure = "net::ERR"; })])).toThrow(/failed/);
    expect(() => run([c03((d, req) => { d.requests.push(clone(req)); })])).toThrow(/exactly one/);
    expect(() => run([c03((d) => { d.requests.length = 1; })])).toThrow(/exactly one/);
  });

  it("refuses a different state, the same recording id and a fixture copy", () => {
    expect(() => run([c03((d) => { d.capture.state = "S99"; })])).toThrow(/state/);
    expect(() => run([c03((d) => { d.capture.recording_id = S3.capture.recording_id; })])).toThrow(/distinct recording/);
    const text = JSON.stringify(S3);
    const copy = join(dir, "c03copy.json");
    writeFileSync(copy, text);
    expect(() => run([{ id: "C-03", live: { file: copy, sha256: createHash("sha256").update(text).digest("hex") } }])).toThrow(/byte-identical|inside|distinct recording/);
  });
});

describe("release check CLI (shipped paths)", () => {
  const cli = (args) => spawnSync(process.execPath, ["rig/adobe-release-check.mjs", ...args], { encoding: "utf8" });
  const file = (o) => {
    const p = join(mkdtempSync(join(tmpdir(), "rc-")), "obs.json");
    writeFileSync(p, JSON.stringify(o));
    return p;
  };

  it("the CLI prints the basis and unknown counts for matched rows and never raw values", () => {
    const out = cli(["--release", file([c03(), ...allFacts().filter((o) => o.id !== "C-03")])]).stdout;
    expect(out).toMatch(/evidence C-03: machine-compared; no drift among comparable fields; \d+ incomparable/);
    expect(out).toMatch(/evidence A-11: owner-attested \(owner, 2026-12-03T00:00:00Z, capture sha256 [0-9a-f]{64}\)/);
  });

  it("the CLI never prints no drift for a failing C-03 comparison", () => {
    const d = c03((x, req) => { req.status = 500; });
    const out = cli(["--release", file([d])]).stdout;
    expect(out).toMatch(/drift: C-03/);
    expect(out).toMatch(/evidence C-03: machine-compared; DRIFT detected/);
    expect(out).not.toMatch(/evidence C-03: machine-compared; no drift/);
    expect(JSON.stringify(run([d]))).not.toMatch(/drift: none/);
  });

  it("refuses to run without the explicit --release flag", () => {
    expect(cli([file([])]).status).toBe(EXIT.USAGE);
  });

  it("exits incomplete (not 0) with no observations or an unattested row", () => {
    expect(cli(["--release", file([])]).status).toBe(EXIT.INCOMPLETE);
    const r = cli(["--release", file([fact("A-11", { attest: false })])]);
    expect(r.status).toBe(EXIT.INCOMPLETE);
    expect(r.stdout).toMatch(/not a full-inventory/);
  });

  it("exits drift on a changed payload and 0 only for a complete attested scope", () => {
    const d = c03((x, req) => { req.status = 500; });
    expect(cli(["--release", file([d])]).status).toBe(EXIT.DRIFT);
    const good = cli(["--release", file(allFacts())]);
    expect(good.status).toBe(EXIT.OK);
    expect(good.stdout).toMatch(/matched: A-11/);
  });

  it("refuses malformed evidence and an unreadable file", () => {
    expect(cli(["--release", file([c03((d, req) => { req.response_body = null; })])]).status).toBe(EXIT.USAGE);
    expect(cli(["--release", "/nonexistent/obs.json"]).status).toBe(EXIT.USAGE);
  });
});
