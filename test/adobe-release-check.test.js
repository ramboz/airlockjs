// Spec 064-16 (B8): the release check. Hermetic: observations are SYNTHETIC in-memory values, no vendor traffic.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveOnlyItems, evaluateReleaseCheck, EXIT } from "../rig/adobe-release-check.mjs";
import { FAMILIES } from "../rig/adobe-compat-rows.mjs";

const ROWS = FAMILIES.flatMap((f) => f.rows ?? f);
const items = liveOnlyItems(ROWS);
const checkable = items.filter((i) => !i.followUp);

const allObserved = () => ({
  liveOnly: checkable.map((i) => ({ id: i.id, expected: { v: 1 }, observed: { v: 1 } })),
  comparisons: [],
});

describe("release check scope (064-16 AC2)", () => {
  it("lists live-only rows, keeps gap rows out and marks downstream reporting as a nonblocking follow-up", () => {
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((i) => i.id === "DS-02" && i.followUp)).toBe(true);
    expect(items.some((i) => i.id === "DS-17")).toBe(false);
  });

  it("with no observations every in-scope live-only row is unchecked and the verdict is incomplete, never a pass", () => {
    const r = evaluateReleaseCheck({ rows: ROWS, observations: {} });
    expect(r.verdict).toBe("incomplete");
    expect(r.unchecked.length).toBe(checkable.length);
    expect(r.matched).toEqual([]);
    expect(r.fullInventory).toBe(false);
  });

  it("checks each live-only row once: a duplicate observation is rejected", () => {
    const o = allObserved();
    o.liveOnly.push({ ...o.liveOnly[0] });
    expect(() => evaluateReleaseCheck({ rows: ROWS, observations: o })).toThrow(/more than once/);
  });

  it("rejects an unknown row, a gap row and a malformed observation", () => {
    for (const bad of [
      { id: "ZZ-99", expected: 1, observed: 1 },
      { id: "DS-17", expected: 1, observed: 1 },
      { id: checkable[0].id, observed: 1 },
    ]) {
      expect(() => evaluateReleaseCheck({ rows: ROWS, observations: { liveOnly: [bad] } })).toThrow();
    }
  });

  it("passes for the live-only scope only when every in-scope row matched, and still claims no full inventory", () => {
    const r = evaluateReleaseCheck({ rows: ROWS, observations: allObserved() });
    expect(r.verdict).toBe("pass");
    expect(r.followUps.map((f) => f.id)).toContain("DS-02");
    expect(r.fullInventory).toBe(false);
  });

  it("one unobserved row keeps the verdict incomplete even when the others match", () => {
    const o = allObserved();
    o.liveOnly.pop();
    expect(evaluateReleaseCheck({ rows: ROWS, observations: o }).verdict).toBe("incomplete");
  });
});

describe("fixture versus live drift (064-16 AC1)", () => {
  it("any difference, however small, is drift and fails", () => {
    const o = allObserved();
    o.comparisons = [{ id: "C-03", fixture: { a: 1, b: [1, 2] }, live: { a: 1, b: [1, 3] } }];
    const r = evaluateReleaseCheck({ rows: ROWS, observations: o });
    expect(r.verdict).toBe("fail");
    expect(r.drift.map((d) => d.id)).toEqual(["C-03"]);
  });

  it("an identical pair matches", () => {
    const o = allObserved();
    o.comparisons = [{ id: "C-03", fixture: { a: 1 }, live: { a: 1 } }];
    const r = evaluateReleaseCheck({ rows: ROWS, observations: o });
    expect(r.verdict).toBe("pass");
    expect(r.matched).toContain("C-03");
  });

  it("a live-only observation whose observed value differs from expected is drift", () => {
    const o = allObserved();
    o.liveOnly[0].observed = { v: 2 };
    expect(evaluateReleaseCheck({ rows: ROWS, observations: o }).verdict).toBe("fail");
  });

  it("drift outranks incomplete", () => {
    const o = allObserved();
    o.liveOnly.pop();
    o.comparisons = [{ id: "C-03", fixture: 1, live: 2 }];
    expect(evaluateReleaseCheck({ rows: ROWS, observations: o }).verdict).toBe("fail");
  });
});

describe("release check CLI", () => {
  const run = (args) => spawnSync(process.execPath, ["rig/adobe-release-check.mjs", ...args], { encoding: "utf8" });
  const write = (o) => {
    const p = join(mkdtempSync(join(tmpdir(), "rc-")), "obs.json");
    writeFileSync(p, JSON.stringify(o));
    return p;
  };

  it("refuses to run without the explicit --release flag", () => {
    const r = run([write({})]);
    expect(r.status).toBe(EXIT.USAGE);
  });

  it("exits incomplete (not 0) when rows are unchecked", () => {
    const r = run(["--release", write({ liveOnly: [], comparisons: [] })]);
    expect(r.status).toBe(EXIT.INCOMPLETE);
    expect(r.stdout).toMatch(/incomplete/);
  });

  it("exits drift on a mismatch and 0 only for a complete matching scope", () => {
    const drift = allObserved();
    drift.comparisons = [{ id: "C-03", fixture: 1, live: 2 }];
    expect(run(["--release", write(drift)]).status).toBe(EXIT.DRIFT);
    const ok = run(["--release", write(allObserved())]);
    expect(ok.status).toBe(EXIT.OK);
    expect(ok.stdout).toMatch(/not a full-inventory/);
  });

  it("rejects an unreadable or malformed observations file", () => {
    expect(run(["--release", "/nonexistent/obs.json"]).status).toBe(EXIT.USAGE);
  });
});
