// Spec 064-16 (B8): the release check. Hermetic: the "live" captures are SYNTHETIC files in the real capture
// schema (airlock.adobe-capture); expected values are read from the retained corpus fixtures. No vendor traffic.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveOnlyItems, evaluateReleaseCheck, EXIT } from "../rig/adobe-release-check.mjs";
import { FAMILIES } from "../rig/adobe-compat-rows.mjs";

const ROWS = FAMILIES.flatMap((f) => f.rows ?? f);
const items = liveOnlyItems(ROWS);
const checkable = items.filter((i) => !i.followUp);
const byId = new Map(ROWS.map((r) => [r.id, r]));
const dir = mkdtempSync(join(tmpdir(), "rc-"));
let n = 0;

// Writes a synthetic live capture (real capture schema) and returns the observation that points at it.
const capture = (id, value, { schema = "airlock.adobe-capture", file } = {}) => {
  const doc = { schema, manifest: { vendor: value } };
  const text = JSON.stringify(doc);
  const path = join(dir, `live-${n++}.json`);
  writeFileSync(path, text);
  return {
    id,
    fixture: { file: file ?? byId.get(id).fixtures[0], pointer: "/manifest/vendor" },
    live: { file: path, sha256: createHash("sha256").update(text).digest("hex"), pointer: "/manifest/vendor" },
  };
};
const ok = (id) => capture(id, "adobe");
const allObserved = () => items.map((i) => ok(i.id));
const run = (obs) => evaluateReleaseCheck({ rows: ROWS, observations: obs });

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
    o.push(ok(o[0].id));
    expect(() => run(o)).toThrow(/more than once/);
  });

  it("rejects an unknown row, a gap row and a malformed observation", () => {
    for (const bad of [{ ...ok(checkable[0].id), id: "ZZ-99" }, { ...ok(checkable[0].id), id: "DS-17" }, { id: checkable[0].id }, null]) {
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
    const o = allObserved().filter((x) => x.id !== checkable[0].id);
    expect(run(o).verdict).toBe("incomplete");
  });
});

describe("evidence contract: an unknown value is never a match", () => {
  it("rejects a null/missing value on either side instead of treating null === null as a match", () => {
    const nullLive = capture(checkable[0].id, null);
    expect(() => run([nullLive])).toThrow(/null|undefined|missing/);
    const missing = ok(checkable[0].id);
    missing.live.pointer = "/manifest/absent";
    expect(() => run([missing])).toThrow(/does not resolve/);
    const noFixtureValue = ok(checkable[0].id);
    noFixtureValue.fixture.pointer = "/manifest/absent";
    expect(() => run([noFixtureValue])).toThrow(/does not resolve/);
  });

  it("rejects a fixture that is not one of the row's retained fixtures", () => {
    const o = ok(checkable[0].id);
    o.fixture.file = "test/fixtures/adobe-capture/s1-base.json";
    if (byId.get(checkable[0].id).fixtures.includes(o.fixture.file)) o.fixture.file = "package.json";
    expect(() => run([o])).toThrow(/retained fixture/);
  });

  it("rejects a live file whose hash does not match or that is not a capture document", () => {
    const bad = ok(checkable[0].id);
    bad.live.sha256 = "0".repeat(64);
    expect(() => run([bad])).toThrow(/sha256/);
    expect(() => run([capture(checkable[0].id, "adobe", { schema: "other" })])).toThrow(/capture/);
  });
});

describe("fixture versus live drift (064-16 AC1)", () => {
  it("a retained-fixture value that differs from the live capture is drift and fails", () => {
    const o = allObserved().filter((x) => x.id !== "C-03");
    o.push(capture("C-03", "not-adobe"));
    const r = run(o);
    expect(r.verdict).toBe("fail");
    expect(r.drift.map((d) => d.id)).toEqual(["C-03"]);
  });

  it("an identical pair matches", () => {
    const o = [...allObserved(), ok("C-03")];
    const r = run(o);
    expect(r.verdict).toBe("pass");
    expect(r.matched).toContain("C-03");
  });

  it("a live-only row whose live value differs from the fixture is drift", () => {
    const o = allObserved().filter((x) => x.id !== checkable[0].id);
    o.push(capture(checkable[0].id, "other"));
    expect(run(o).verdict).toBe("fail");
  });

  it("drift outranks incomplete", () => {
    const o = allObserved().filter((x) => x.id !== checkable[0].id);
    o.push(capture("C-03", "other"));
    expect(run(o).verdict).toBe("fail");
  });

  it("a DS-02 mismatch is reported as follow-up drift and never fails the verdict", () => {
    const o = allObserved().filter((x) => x.id !== "DS-02");
    o.push(capture("DS-02", "other"));
    const r = run(o);
    expect(r.verdict).toBe("pass");
    expect(r.drift).toEqual([]);
    expect(r.followUps.find((f) => f.id === "DS-02").drift).toBe(true);
  });
});

describe("release check CLI", () => {
  const cli = (args) => spawnSync(process.execPath, ["rig/adobe-release-check.mjs", ...args], { encoding: "utf8" });
  const write = (o) => {
    const p = join(mkdtempSync(join(tmpdir(), "rc-")), "obs.json");
    writeFileSync(p, JSON.stringify(o));
    return p;
  };

  it("refuses to run without the explicit --release flag", () => {
    expect(cli([write([])]).status).toBe(EXIT.USAGE);
  });

  it("exits incomplete (not 0) when rows are unchecked", () => {
    const r = cli(["--release", write([])]);
    expect(r.status).toBe(EXIT.INCOMPLETE);
    expect(r.stdout).toMatch(/incomplete/);
  });

  it("exits drift on a mismatch and 0 only for a complete matching scope", () => {
    const drift = [...allObserved().filter((x) => x.id !== "C-03"), capture("C-03", "other")];
    expect(cli(["--release", write(drift)]).status).toBe(EXIT.DRIFT);
    const good = cli(["--release", write(allObserved())]);
    expect(good.status).toBe(EXIT.OK);
    expect(good.stdout).toMatch(/not a full-inventory/);
  });

  it("refuses null evidence and an unreadable observations file", () => {
    expect(cli(["--release", write([capture(checkable[0].id, null)])]).status).toBe(EXIT.USAGE);
    expect(cli(["--release", "/nonexistent/obs.json"]).status).toBe(EXIT.USAGE);
  });
});
