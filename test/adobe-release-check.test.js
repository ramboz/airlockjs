// Spec 064-16 (B8): the release check. Hermetic: the "live" captures are SYNTHETIC files in the real capture
// schema (airlock.adobe-capture); expected behavior is read from retained corpus fixtures. No vendor traffic.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveOnlyItems, evaluateReleaseCheck, ROW_EVIDENCE, EXIT } from "../rig/adobe-release-check.mjs";
import { FAMILIES } from "../rig/adobe-compat-rows.mjs";

const ROWS = FAMILIES.flatMap((f) => f.rows ?? f);
const items = liveOnlyItems(ROWS);
const checkable = items.filter((i) => !i.followUp);
const byId = new Map(ROWS.map((r) => [r.id, r]));
const dir = mkdtempSync(join(tmpdir(), "rc-"));
let n = 0;

// Synthetic contracts so the pass path is testable: the shipped ROW_EVIDENCE has none for the live-only rows.
const synthetic = (ids) => Object.fromEntries(ids.map((id) => [id, {
  fixture: byId.get(id).fixtures[0], select: { method: "POST", pathSuffix: "/interact" }, fields: ["method", "status"],
}]));
const CONTRACTS = { ...ROW_EVIDENCE, ...synthetic(items.map((i) => i.id)) };

// A synthetic live capture: a different recording of the same state, with the contract's request.
const liveDoc = (id, { status = 200, state, recording = `live-${n}`, requests } = {}) => {
  const fx = JSON.parse(readFileSync(CONTRACTS[id].fixture, "utf8"));
  return {
    schema: "airlock.adobe-capture", manifest: {}, capture: { state: state ?? fx.capture.state, recording_id: recording },
    requests: requests ?? [{ method: "POST", url: "https://adobedc.demdex.net/ee/v1/interact?x=1", status }],
  };
};
const write = (doc) => {
  const text = JSON.stringify(doc);
  const path = join(dir, `live-${n++}.json`);
  writeFileSync(path, text);
  return { file: path, sha256: createHash("sha256").update(text).digest("hex") };
};
const obs = (id, o) => ({ id, live: write(liveDoc(id, o)) });
const allObserved = () => items.map((i) => obs(i.id));
const run = (o, contracts = CONTRACTS) => evaluateReleaseCheck({ rows: ROWS, observations: o, contracts });

describe("release check scope (064-16 AC2)", () => {
  it("lists live-only rows, keeps gap rows out and marks downstream reporting as a nonblocking follow-up", () => {
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((i) => i.id === "DS-02" && i.followUp)).toBe(true);
    expect(items.some((i) => i.id === "DS-17")).toBe(false);
  });

  it("with no observations every in-scope live-only row is unchecked and the verdict is incomplete, never a pass", () => {
    const r = run([]);
    expect(r.verdict).toBe("incomplete");
    expect(r.unchecked.length).toBe(checkable.length);
    expect(r.matched).toEqual([]);
    expect(r.fullInventory).toBe(false);
  });

  it("checks each row once: a duplicate observation is rejected", () => {
    const o = allObserved();
    o.push(obs(o[0].id));
    expect(() => run(o)).toThrow(/more than once/);
  });

  it("rejects an unknown row, a gap row and a malformed observation", () => {
    for (const bad of [{ ...obs(checkable[0].id), id: "ZZ-99" }, { ...obs(checkable[0].id), id: "DS-17" }, { id: checkable[0].id }, null]) {
      expect(() => run([bad])).toThrow();
    }
    expect(() => run({ liveOnly: [] })).toThrow(/array/);
  });

  it("passes for the live-only scope only when every in-scope row matched, and still claims no full inventory", () => {
    const r = run(allObserved());
    expect(r.verdict).toBe("pass");
    expect(r.followUps.map((f) => f.id)).toContain("DS-02");
    expect(r.fullInventory).toBe(false);
  });

  it("one unobserved row keeps the verdict incomplete even when the others match", () => {
    expect(run(allObserved().filter((x) => x.id !== checkable[0].id)).verdict).toBe("incomplete");
  });
});

describe("evidence must be row-specific behavior, never a retained fixture standing in for live", () => {
  it("ships no contract for the live-only rows, so none of them can be checked or marked matched", () => {
    for (const i of items) expect(ROW_EVIDENCE[i.id]).toBeUndefined();
    for (const i of checkable) {
      expect(() => evaluateReleaseCheck({ rows: ROWS, observations: [obs(i.id)], contracts: ROW_EVIDENCE })).toThrow(/no row-specific evidence contract/);
    }
    const r = evaluateReleaseCheck({ rows: ROWS, observations: [], contracts: ROW_EVIDENCE });
    expect(r.unchecked.map((u) => u.id)).toEqual(checkable.map((i) => i.id));
  });

  it("refuses the retained fixture itself as the live evidence", () => {
    const id = checkable[0].id;
    const file = CONTRACTS[id].fixture;
    const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
    expect(() => run([{ id, live: { file, sha256 } }])).toThrow(/inside the retained corpus/);
  });

  it("refuses a byte-identical copy of a fixture placed outside the corpus", () => {
    const id = checkable[0].id;
    const text = readFileSync(CONTRACTS[id].fixture, "utf8");
    const path = join(dir, "copy.json");
    writeFileSync(path, text);
    expect(() => run([{ id, live: { file: path, sha256: createHash("sha256").update(text).digest("hex") } }])).toThrow(/byte-identical/);
  });

  it("refuses a live capture of a different state or the same recording id", () => {
    const id = checkable[0].id;
    expect(() => run([obs(id, { state: "S99" })])).toThrow(/state/);
    const fx = JSON.parse(readFileSync(CONTRACTS[id].fixture, "utf8"));
    expect(() => run([obs(id, { recording: fx.capture.recording_id })])).toThrow(/distinct recording/);
  });

  it("refuses a live capture without the contract's request or with a null field", () => {
    const id = checkable[0].id;
    expect(() => run([obs(id, { requests: [{ method: "GET", url: "https://x.test/a", status: 200 }] })])).toThrow(/no POST request/);
    expect(() => run([obs(id, { status: null })])).toThrow(/null or missing/);
  });

  it("refuses a hash that does not match and a non-capture document", () => {
    const id = checkable[0].id;
    const bad = obs(id);
    bad.live.sha256 = "0".repeat(64);
    expect(() => run([bad])).toThrow(/sha256/);
    expect(() => run([{ id, live: write({ schema: "other", requests: [], capture: {} }) }])).toThrow(/capture/);
  });
});

describe("fixture versus live drift (064-16 AC1)", () => {
  it("a different wire status than the retained fixture is drift and fails (shipped C-03 contract)", () => {
    const o = [...allObserved(), obs("C-03", { status: 500 })];
    const r = run(o);
    expect(r.verdict).toBe("fail");
    expect(r.drift.map((d) => d.id)).toEqual(["C-03"]);
  });

  it("an identical wire status matches", () => {
    const r = run([...allObserved(), obs("C-03")]);
    expect(r.verdict).toBe("pass");
    expect(r.matched).toContain("C-03");
  });

  it("drift outranks incomplete", () => {
    const o = allObserved().filter((x) => x.id !== checkable[0].id);
    o.push(obs("C-03", { status: 500 }));
    expect(run(o).verdict).toBe("fail");
  });

  it("a DS-02 mismatch is reported as follow-up drift and never fails the verdict", () => {
    const o = allObserved().filter((x) => x.id !== "DS-02");
    o.push(obs("DS-02", { status: 500 }));
    const r = run(o);
    expect(r.verdict).toBe("pass");
    expect(r.drift).toEqual([]);
    expect(r.followUps.find((f) => f.id === "DS-02").drift).toBe(true);
  });
});

describe("release check CLI (shipped contracts only)", () => {
  const cli = (args) => spawnSync(process.execPath, ["rig/adobe-release-check.mjs", ...args], { encoding: "utf8" });
  const file = (o) => {
    const p = join(mkdtempSync(join(tmpdir(), "rc-")), "obs.json");
    writeFileSync(p, JSON.stringify(o));
    return p;
  };

  it("refuses to run without the explicit --release flag", () => {
    expect(cli([file([])]).status).toBe(EXIT.USAGE);
  });

  it("exits incomplete (not 0) when rows are unchecked", () => {
    const r = cli(["--release", file([])]);
    expect(r.status).toBe(EXIT.INCOMPLETE);
    expect(r.stdout).toMatch(/incomplete/);
  });

  it("exits drift on a wire mismatch; a matching row alone stays incomplete and claims no full inventory", () => {
    expect(cli(["--release", file([obs("C-03", { status: 500 })])]).status).toBe(EXIT.DRIFT);
    const good = cli(["--release", file([obs("C-03")])]);
    expect(good.status).toBe(EXIT.INCOMPLETE);
    expect(good.stdout).toMatch(/matched: C-03/);
    expect(good.stdout).toMatch(/not a full-inventory/);
  });

  it("refuses a live-only row without a contract, null evidence and an unreadable file", () => {
    expect(cli(["--release", file([obs(checkable[0].id)])]).status).toBe(EXIT.USAGE);
    expect(cli(["--release", file([obs("C-03", { status: null })])]).status).toBe(EXIT.USAGE);
    expect(cli(["--release", "/nonexistent/obs.json"]).status).toBe(EXIT.USAGE);
  });
});
