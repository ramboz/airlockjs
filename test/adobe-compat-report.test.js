// Spec 064-15: the compatibility report covers every frozen inventory row with a class, a fixture reference and a
// result, and states and measures the pinned performance budget. Hermetic: reads the rows, the corpus and the report.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { ASSERTS, FAMILIES } from "../rig/adobe-compat-rows.mjs";
import { ADOBE_PATH, BUDGET_METRICS, BUDGET_PATH, REPORT_PATH, governing, parseBudgetOutput, render, validateAdobePath, validateBudget, validateRows } from "../rig/adobe-compat-report.mjs";

const budget = JSON.parse(readFileSync(BUDGET_PATH, "utf8"));
const adobe = JSON.parse(readFileSync(ADOBE_PATH, "utf8"));
const clone = () => FAMILIES.map((f) => ({ ...f, rows: f.rows.map((r) => ({ ...r })) }));

describe("compatibility report rows (AC1)", () => {
  it("covers the frozen inventory counts and passes validation", () => {
    expect(Object.fromEntries(FAMILIES.map((f) => [f.key, f.rows.length]))).toEqual({
      commands: 17, functions: 6, areas: 13, handles: 10, fields: 27, states: 14, datastream: 36,
    });
    expect(validateRows()).toEqual([]);
  });

  it("keeps the seven datastream gap rows and does not turn them into passes", () => {
    const gaps = FAMILIES.find((f) => f.key === "datastream").rows.filter((r) => r.status === "gap").map((r) => r.id);
    expect(gaps).toEqual(["DS-17", "DS-18", "DS-19", "DS-20", "DS-22", "DS-24", "DS-34"]);
  });

  it("rejects a missing class, a missing fixture file and a dropped row", () => {
    const a = clone();
    a[0].rows[0].class = "";
    expect(validateRows(a).join("\n")).toMatch(/no class/);
    const b = clone();
    b[0].rows[1].fixtures = ["test/fixtures/adobe-capture/nope.json"];
    expect(validateRows(b).join("\n")).toMatch(/missing file/);
    const c = clone();
    c[6].rows.pop();
    expect(validateRows(c).join("\n")).toMatch(/datastream: 35 rows/);
  });

  it("rejects a compared-clean row whose tests never name its fixture", () => {
    const a = clone();
    const r = a[0].rows.find((x) => x.status === "compared-clean");
    r.tests = ["test/adobe-b1-replay.test.js"];
    r.fixtures = ["test/fixtures/adobe-capture/s13-vpn-ch.json"];
    expect(validateRows(a).join("\n")).toMatch(/no listed test replays/);
  });

  it("matches the committed report", () => {
    expect(existsSync(REPORT_PATH)).toBe(true);
    expect(readFileSync(REPORT_PATH, "utf8")).toBe(render(budget, adobe));
  });
});

const SHA = "a".repeat(40);
const prov = { commit: SHA, tree: SHA, date: "2026-01-01T00:00:00Z", n: 3 };
const table = (over = {}) => [
  "cwv_budget report:",
  "metric  observed  budget  status",
  `TBT delta (ms)    ${over.tbt ?? "3"}    ${over.tbtB ?? "<= 50"}    ${over.status ?? "PASS"}`,
  "CLS delta    0    <= 0.01    PASS",
  `INP p75 delta worker-deferred (median of 3)    ${over.inp ?? "2ms"}    ${over.inpB ?? "within +/-30ms band"}    PASS`,
  "drain-stage delivery (storm, worker, median)    100.0%    >= 99%    PASS",
  "pushCritical delivered-in-window    5/5    full count    PASS",
  "ring-tail delivered-in-window    50/50    full count    PASS",
  "INP samples: deferred=[8,8,8] worker=[8,8,8]",
  `exit=${over.exit ?? 0}`,
].join("\n");
const parsed = (over) => ({ ...prov, ...parseBudgetOutput(table(over)) });

describe("compatibility report rows: per-row assertions", () => {
  it("rejects a compared-clean row whose named assertion is not in the test file", () => {
    const asserts = { ...ASSERTS, "C-01": [["test/adobe-b1-replay.test.js", "this fragment is nowhere"]] };
    expect(validateRows(FAMILIES, undefined, asserts).join("\n")).toMatch(/C-01: assertion .* not found/);
  });
  it("rejects a compared-clean row with no assertion and a non-clean row with one", () => {
    const { "C-01": _drop, ...rest } = ASSERTS;
    expect(validateRows(FAMILIES, undefined, rest).join("\n")).toMatch(/C-01: compared-clean has no named assertion/);
    expect(validateRows(FAMILIES, undefined, { ...ASSERTS, "H-04": ASSERTS["H-01"] }).join("\n")).toMatch(/H-04: has assertions/);
  });
  it("rejects a label that names a missing file", () => {
    const a = clone();
    a[0].rows[0].labels = ["see test/adobe-b9-nothing.test.js"];
    expect(validateRows(a).join("\n")).toMatch(/label names a missing file/);
  });
  it("keeps the inventory classes for the rows the first review corrected", () => {
    const cls = Object.fromEntries(FAMILIES.flatMap((f) => f.rows).map((r) => [r.id, r]));
    expect(cls["A-04"].class).toBe("mediated");
    expect(cls["A-07"].class).toBe("mediated");
    expect(cls["A-13"].class).toBe("mixed");
    expect(cls["C-05"].class).toMatch(/^mediated/);
    expect(cls["C-08"].class).toMatch(/^mediated/);
    for (const id of ["S-11", "DS-36"]) expect(cls[id].status).toBe("compared-clean");
  });
});

describe("compatibility report budget (AC2, generic)", () => {
  it("records every pinned metric against the governing threshold with provenance", () => {
    expect(validateBudget(budget)).toEqual([]);
    expect(budget.metrics.map((m) => m.budget)).toEqual(BUDGET_METRICS.map((m) => m.budget));
    expect(budget.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("ties the thresholds to rig/cwv-budget.mjs", () => {
    expect(governing()).toEqual({ tbt: 50, cls: 0.01, inp: 30, drain: 99 });
  });

  it("parses the observed budget column, so an INP band override is not hidden", () => {
    expect(parsed().metrics.find((m) => m.key === "inp").budget).toBe("within +/-30ms band");
    const over = parsed({ inpB: "within +/-90ms band", inp: "80ms" });
    expect(over.metrics.find((m) => m.key === "inp").budget).toBe("within +/-90ms band");
    expect(validateBudget(over).join("\n")).toMatch(/inp threshold "within \+\/-90ms band" differs/);
  });

  it("rejects FAIL, a non-zero exit, an observed value outside the threshold and missing provenance", () => {
    expect(validateBudget(parsed())).toEqual([]);
    expect(validateBudget(parsed({ status: "FAIL" })).join("\n")).toMatch(/status is FAIL/);
    expect(validateBudget(parsed({ exit: 1 })).join("\n")).toMatch(/exit was 1/);
    expect(validateBudget(parsed({ tbt: "75" })).join("\n")).toMatch(/tbt observed "75" does not satisfy/);
    expect(validateBudget(parsed({ inp: "45ms" })).join("\n")).toMatch(/inp observed "45ms"/);
    const { commit: _c, ...noCommit } = parsed();
    expect(validateBudget(noCommit).join("\n")).toMatch(/no commit SHA/);
  });

  it("rejects a loosened threshold or a missing metric", () => {
    const loose = { ...budget, metrics: budget.metrics.map((m) => (m.key === "tbt" ? { ...m, budget: "<= 500" } : m)) };
    expect(validateBudget(loose).join("\n")).toMatch(/differs from the governing/);
    expect(validateBudget({ ...budget, metrics: budget.metrics.slice(1) }).join("\n")).toMatch(/not measured/);
  });
});

describe("compatibility report budget (AC2, Adobe path)", () => {
  const arm = { tbt_ms: 0, inp_ms: 0, lcp_ms: 10, cls: 0, journey_ms: 1, first_edge_ms: 1 };
  const pair = { tbt_ms: 0, inp_ms: 0, lcp_ms: 1, cls: 0, journey_ms: 1, first_edge_ms: 1 };
  const ok = { tbt_ms: true, cls: true, inp_ms: true };
  const good = () => ({
    schema: "airlock.adobe-path-budget.v1", ...prov, dirty: false, sample_counts: { none: 3, stock: 3, chamber: 3 },
    delay_ms: 100, delay_label: "SYNTHETIC edge latency", bands: { tbt_ms: 50, cls: 0.01, inp_ms: 30, status: "reused generic bands, not approved for the Adobe path" },
    median: { none: arm, stock: arm, chamber: arm },
    deltas: { "stock-none": pair, "chamber-none": pair, "chamber-stock": pair },
    bandResult: { "stock-none": ok, "chamber-none": ok, "chamber-stock": ok }, errors: [], limits: [],
  });
  it("accepts a complete record and the committed one", () => {
    expect(validateAdobePath(good())).toEqual([]);
    expect(validateAdobePath(adobe)).toEqual([]);
  });
  it("rejects a dirty tree, a short arm, looser bands, approved-band wording and a disagreeing band result", () => {
    expect(validateAdobePath({ ...good(), dirty: true }).join("\n")).toMatch(/dirty tree/);
    expect(validateAdobePath({ ...good(), sample_counts: { none: 3, stock: 2, chamber: 3 } }).join("\n")).toMatch(/arm stock has 2 samples/);
    expect(validateAdobePath({ ...good(), bands: { ...good().bands, tbt_ms: 500 } }).join("\n")).toMatch(/bands differ/);
    expect(validateAdobePath({ ...good(), bands: { ...good().bands, status: "approved" } }).join("\n")).toMatch(/not approved/);
    const bad = good();
    bad.deltas["chamber-stock"] = { ...pair, tbt_ms: 80 };
    expect(validateAdobePath(bad).join("\n")).toMatch(/chamber-stock bandResult disagrees/);
  });
  it("is rendered with its commit, N, the reused-band wording and the lab limits", () => {
    const text = readFileSync(REPORT_PATH, "utf8");
    expect(text).toMatch(/## Adobe-path measurement/);
    expect(text).toMatch(/not approved for the Adobe path/);
    expect(text).toMatch(/Lab limits/);
    expect(text).toContain(`N=${adobe.n} per arm`);
  });
});
