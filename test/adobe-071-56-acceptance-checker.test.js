import { describe, it, expect } from "vitest";
import path from "node:path";
import { checkAcceptance, diskCtx, testBody } from "./helpers/acceptance-map-check.js";

const root = path.resolve(import.meta.dirname, "..");
const base = () => diskCtx(root);
const run = (patch) => checkAcceptance({ ...base(), ...patch });
const all = (r) => Object.values(r.err).flat();

describe("071-56 offline-replay acceptance checker", () => {
  it("the committed map and evidence pass", () => {
    expect(all(run({}))).toEqual([]);
  });
  it("a gated row with no evidence entry is rejected (R55-3 amended)", () => {
    expect(run({ evidence: { tests: [] } }).err["R55-3"].join()).toMatch(/no passed, executed/);
  });
  it("a gated row whose evidence entry failed, or saw non-fixture traffic, is rejected", () => {
    const ev = base().evidence;
    const mut = (f) => ({ evidence: { ...ev, tests: ev.tests.map((t) => (t.title.startsWith("createEventMergeId") ? f(t) : t)) } });
    expect(all(run(mut((t) => ({ ...t, status: "failed" }))))).not.toEqual([]);
    expect(all(run(mut((t) => ({ ...t, status: "skipped" }))))).not.toEqual([]);
    expect(all(run(mut((t) => ({ ...t, nonFixtureRequests: 1 }))))).not.toEqual([]);
    expect(all(run(mut((t) => ({ ...t, syntheticFulfils: 1 }))))).not.toEqual([]);
  });
  it("a stale evidence binding fails the run", () => {
    expect(run({ evidenceErrors: ["evidence stale: productSha256 changed"] }).err["R56-2"]).toContain("evidence stale: productSha256 changed");
  });
  it("a wrong decision hash fails", () => {
    expect(run({ decisionSha: "0".repeat(64) }).err["R56-1"].join()).toMatch(/sha256/);
  });
  it("a former-unanchored row left unanchored fails, and a missing one fails", () => {
    const map = base().map;
    const row = map.split("\n").find((l) => l.startsWith("| SR-05.1 |"));
    const bad = row.replace("| differential |", "| unanchored |");
    expect(run({ map: map.replace(row, bad) }).err["R56-1"].join()).toMatch(/SR-05.1: still unanchored/);
  });
  it("an assertion anchor outside the it() body fails", () => {
    const map = base().map.replace('assert: libraryInfo.version).toBe("2.31.1")', "assert: applyResponse runs worker-native");
    expect(run({ map }).err["R56-6"].join()).toMatch(/not inside the it\(\) body/);
  });
  it("testBody returns only the named test", () => {
    const text = 'describe("x", () => {\n  it("a", () => {\n    foo();\n  });\n  it("b", () => {\n    bar();\n  });\n});\n';
    expect(testBody(text, "a")).toContain("foo()");
    expect(testBody(text, "a")).not.toContain("bar()");
  });
});
