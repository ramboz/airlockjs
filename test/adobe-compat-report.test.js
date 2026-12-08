// Spec 064-15: the compatibility report covers every frozen inventory row with a class, a fixture reference and a
// result, and states and measures the pinned performance budget. Hermetic: reads the rows, the corpus and the report.
import { describe, it, expect } from "vitest";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { summarise, sourceIdentity, INP_CEILING_MS } from "../rig/adobe-path-summary.mjs";
import { ASSERTS, FAMILIES } from "../rig/adobe-compat-rows.mjs";
import { ADOBE_PATH, BUDGET_METRICS, BUDGET_PATH, REPORT_PATH, governing, parseBudgetOutput, render, validateAdobePath, validateBudget, validateRows } from "../rig/adobe-compat-report.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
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

const sample = (over = {}) => ({ tbt_ms: 0, lcp_ms: 10, cls: 0, inp_ms: null, inp_state: "censored", trusted_clicks: 1, edge_calls: 4, complete: true, error: null, journey_ms: 300, first_edge_ms: 120, render_ms: 5, rendered: true, ...over });
const none = (over = {}) => sample({ edge_calls: 0, complete: null, journey_ms: null, first_edge_ms: null, render_ms: null, rendered: null, ...over });
let identity;
const build = (stockOver) => {
  const samples = { none: [none(), none(), none()], stock: [sample(stockOver), sample(), sample()], chamber: [sample(), sample(), sample()] };
  return {
    schema: "airlock.adobe-path-budget.v2", ...prov, dirty: false, source_files: (identity ??= sourceIdentity(ROOT, "HEAD")), n: 3,
    delay_ms: 100, delay_label: "SYNTHETIC edge latency", offer_label: "SYNTHETIC offer", inp_ceiling_ms: INP_CEILING_MS,
    bands: { tbt_ms: 50, cls: 0.01, inp_ms: 30, status: "reused generic bands, not approved for the Adobe path" },
    samples, ...summarise(samples, governing()), errors: [], limits: [],
  };
};
const good = () => build();

describe("compatibility report budget (AC2, Adobe path)", () => {
  it("accepts a complete record and the committed one", () => {
    expect(validateAdobePath(good())).toEqual([]);
    expect(validateAdobePath(adobe)).toEqual([]);
  });
  it("rejects a dirty tree, a short arm, looser bands, approved-band wording and a disagreeing band result", () => {
    expect(validateAdobePath({ ...good(), dirty: true }).join("\n")).toMatch(/dirty/);
    const short = good();
    short.samples.stock = short.samples.stock.slice(0, 2);
    expect(validateAdobePath(short).join("\n")).toMatch(/arm stock has 2 samples/);
    expect(validateAdobePath({ ...good(), bands: { ...good().bands, tbt_ms: 500 } }).join("\n")).toMatch(/bands differ/);
    expect(validateAdobePath({ ...good(), bands: { ...good().bands, status: "approved" } }).join("\n")).toMatch(/not approved/);
    const bad = good();
    bad.bandResult["chamber-stock"] = { ...bad.bandResult["chamber-stock"], tbt_ms: false };
    expect(validateAdobePath(bad).join("\n")).toMatch(/bandResult does not match the raw samples/);
  });
  it("is rendered with its commit, N, the reused-band wording and the lab limits", () => {
    const text = readFileSync(REPORT_PATH, "utf8");
    expect(text).toMatch(/## Adobe-path measurement/);
    expect(text).toMatch(/not approved for the Adobe path/);
    expect(text).toMatch(/Lab limits/);
    expect(text).toContain(`N=${adobe.n} per arm`);
  });
});

describe("round 2: stricter evidence checks", () => {
  const rowOf = (id) => FAMILIES.flatMap((f) => f.rows).find((r) => r.id === id);
  it("does not call a row compared-clean when a SYNTHETIC assertion backs it", () => {
    for (const id of ["A-11", "S-10", "R-02"]) expect(rowOf(id).status, id).not.toBe("compared-clean");
  });
  it("needs every cited fixture replayed by a listed test", () => {
    const a = clone();
    const r = a[0].rows.find((x) => x.status === "compared-clean");
    r.tests = ["test/adobe-b1-replay.test.js"];
    r.fixtures = [...r.fixtures, "test/fixtures/adobe-capture/s13-vpn-ch.json"];
    expect(validateRows(a).join("\n")).toMatch(/no listed test replays/);
  });
  it("does not accept an assertion that only appears in a comment", () => {
    const file = "test/adobe-compat-report.test.js";
    const frag = ["with a class, a fixture", "reference and a"].join(" ");
    const a = clone();
    const r = a[0].rows.find((x) => x.status === "compared-clean");
    r.tests = [...r.tests, file];
    const errs = validateRows(a, undefined, { ...ASSERTS, [r.id]: [[file, frag]] });
    expect(errs.join("\n")).toMatch(/not found/);
  });
  it("rejects an incomplete journey, too few edge calls and a missing click", () => {
    expect(validateAdobePath(build({ complete: false, error: "timeout" })).join("\n")).toMatch(/incomplete/);
    expect(validateAdobePath(build({ edge_calls: 2 })).join("\n")).toMatch(/edge calls/);
    expect(validateAdobePath(build({ trusted_clicks: 0 })).join("\n")).toMatch(/click/);
  });
  it("rejects medians that the raw samples do not support", () => {
    const r = good();
    r.median.stock.tbt_ms = 0;
    r.samples.stock = r.samples.stock.map((x) => ({ ...x, tbt_ms: 400 }));
    expect(validateAdobePath(r).join("\n")).toMatch(/median does not match the raw samples/);
  });
  it("treats a missing INP entry as censored at the ceiling, never zero, and rejects a fake value", () => {
    const r = good();
    expect(r.median.stock.inp_upper_ms).toBe(INP_CEILING_MS);
    expect(r.median.stock.inp_censored).toBe(3);
    expect(validateAdobePath(build({ inp_state: "censored", inp_ms: 0 })).join("\n")).toMatch(/censored INP must carry no value/);
    expect(validateAdobePath(build({ inp_state: "observed", inp_ms: 4 })).join("\n")).toMatch(/observed INP is not a finite value/);
    expect(validateAdobePath(build({ inp_state: "missing" })).join("\n")).toMatch(/INP state is missing/);
  });
  it("rejects a record whose measured source files differ from HEAD", () => {
    const r = good();
    r.source_files = { ...r.source_files, [Object.keys(r.source_files)[0]]: "0".repeat(40) };
    expect(validateAdobePath(r).join("\n")).toMatch(/source/);
  });
});

describe("compatibility report validation spawn cost", () => {
  // Every git spawn is a scheduler round-trip: serial per-path spawns made one validation cost 16 round-trips, so a few
  // validations in one test exceeded the 5 s test budget on a loaded host. The real spawn path is counted through a
  // counting `git` on PATH; the budget is one spawn per validation, whatever the number of measured paths.
  it("resolves the measured source identity of a record with one git spawn", () => {
    const dir = mkdtempSync(join(tmpdir(), "git-count-"));
    const real = execFileSync("/bin/sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
    const log = join(dir, "spawns.log");
    writeFileSync(join(dir, "git"), `#!/bin/sh\necho x >> '${log}'\nexec '${real}' "$@"\n`);
    chmodSync(join(dir, "git"), 0o755);
    const before = process.env.PATH;
    process.env.PATH = `${dir}${delimiter}${before}`;
    try {
      expect(validateAdobePath(adobe)).toEqual([]);
      const spawns = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0;
      expect(spawns).toBe(1);
    } finally { process.env.PATH = before; rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("S-13 egress pair: recorded response field paths", () => {
  const load = (name) => JSON.parse(readFileSync(join(ROOT, `test/fixtures/adobe-capture/${name}.json`), "utf8"));
  const key = (q) => { const u = new URL(q.url); return `${q.method} ${u.origin}${u.pathname}`; };
  // Field paths only, never values: array elements merge under one "[]" step, so order and length do not matter.
  const paths = (v, p = "") => {
    if (Array.isArray(v)) return new Set([`${p}[]`, ...v.flatMap((x) => [...paths(x, `${p}[]`)])]);
    if (v && typeof v === "object") {
      const ks = Object.keys(v);
      return ks.length ? new Set(ks.flatMap((k) => [...paths(v[k], `${p}.${k}`)])) : new Set([`${p}{}`]);
    }
    return new Set([p]);
  };
  const withBody = (f) => f.requests.filter((q) => q.response_body);
  const [a, b] = [load("s13-default"), load("s13-vpn-ch")];

  it("pairs the same recorded calls and finds identical response field paths", () => {
    const [ra, rb] = [withBody(a), withBody(b)];
    expect(ra.length).toBeGreaterThan(0);
    expect(ra.map(key)).toEqual(rb.map(key));
    for (const [x, y] of ra.map((q, i) => [q, rb[i]])) {
      expect(x.response_body_truncated || y.response_body_truncated).toBeFalsy();
      const [pa, pb] = [paths(JSON.parse(x.response_body)), paths(JSON.parse(y.response_body))];
      expect(pa.size).toBeGreaterThan(1);
      expect([...pa].sort()).toEqual([...pb].sort());
    }
  });

  it("detects a missing, added or renamed field path", () => {
    const base = { handle: [{ type: "t", payload: [{ k: 1 }] }], requestId: "x" };
    expect([...paths(base)].sort()).toEqual([...paths({ requestId: "y", handle: [{ payload: [{ k: 2 }, { k: 3 }], type: "u" }] })].sort());
    for (const changed of [{ handle: base.handle }, { ...base, extra: 1 }, { handle: [{ type: "t", payload: [{ j: 1 }] }], requestId: "x" }]) {
      expect([...paths(changed)].sort()).not.toEqual([...paths(base)].sort());
    }
  });
});
