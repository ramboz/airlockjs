// Spec 064-15: the compatibility report covers every frozen inventory row with a class, a fixture reference and a
// result, and states and measures the pinned performance budget. Hermetic: reads the rows, the corpus and the report.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { FAMILIES } from "../rig/adobe-compat-rows.mjs";
import { BUDGET_METRICS, BUDGET_PATH, REPORT_PATH, parseBudgetOutput, render, validateBudget, validateRows } from "../rig/adobe-compat-report.mjs";

const budget = JSON.parse(readFileSync(BUDGET_PATH, "utf8"));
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
    expect(readFileSync(REPORT_PATH, "utf8")).toBe(render(budget));
  });
});

describe("compatibility report budget (AC2)", () => {
  it("records every pinned metric against the governing threshold", () => {
    expect(validateBudget(budget)).toEqual([]);
    expect(budget.metrics.map((m) => m.budget)).toEqual(BUDGET_METRICS.map((m) => m.budget));
  });

  it("rejects a loosened threshold or a missing metric", () => {
    const loose = { metrics: budget.metrics.map((m) => (m.key === "tbt" ? { ...m, budget: "<= 500" } : m)) };
    expect(validateBudget(loose).join("\n")).toMatch(/differs from the governing/);
    expect(validateBudget({ metrics: budget.metrics.slice(1) }).join("\n")).toMatch(/not measured/);
  });

  it("parses the cwv:budget table", () => {
    const text = [
      "cwv_budget report:",
      "metric  observed  budget  status",
      "TBT delta (ms)    3    <= 50    PASS",
      "CLS delta    0    <= 0.01    PASS",
      "INP p75 delta worker-deferred (median of 3)    2ms    within +/-30ms band    PASS",
      "drain-stage delivery (storm, worker, median)    100.0%    >= 99%    PASS",
      "pushCritical delivered-in-window    5/5    full count    PASS",
      "ring-tail delivered-in-window    50/50    full count    PASS",
      "INP samples: deferred=[8] worker=[8]",
      "exit=0",
    ].join("\n");
    const p = parseBudgetOutput(text);
    expect(p.exit).toBe(0);
    expect(validateBudget(p)).toEqual([]);
    expect(p.metrics[0].observed).toBe("3");
  });

  it("states that this is not an Alloy/Adobe-path budget", () => {
    expect(readFileSync(REPORT_PATH, "utf8")).toMatch(/not\*\* an Alloy\/Adobe-path budget/);
  });
});
