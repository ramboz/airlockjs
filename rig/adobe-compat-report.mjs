// Adobe compatibility report generator and validator (spec 064-15).
//
// Renders docs/releases/adobe-compatibility-report.md from rig/adobe-compat-rows.mjs (the frozen
// spec 064 inventory rows with their class, fixture reference and result) and the measured
// performance-budget record docs/releases/adobe-compatibility-budget.json.
//
// Usage:
//   node rig/adobe-compat-report.mjs --check                    validate rows and the report on disk
//   node rig/adobe-compat-report.mjs --write                    validate and rewrite the report
//   node rig/adobe-compat-report.mjs --ingest-budget <out.txt>  parse the stdout of `npm run cwv:budget`
//                                                               into the budget record (see below)
//
// The budget is the one pinned in rig/cwv-budget.mjs (spec 007-03). This tool adds no threshold.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FAMILIES, RESIDUALS } from "./adobe-compat-rows.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = "docs/releases/adobe-compatibility-report.md";
export const BUDGET_PATH = "docs/releases/adobe-compatibility-budget.json";

export const STATUSES = Object.freeze({
  "compared-clean": "Recorded corpus replayed through the real chamber; no unexplained difference",
  differential: "Proven against stock Alloy 2.31.1 in a differential test, not against recorded vendor traffic",
  recorded: "Captured in the corpus; not replayed through the chamber",
  "source-derived": "Read from the pinned Alloy 2.31.1 source or bundle; no recording",
  synthetic: "In-memory inputs built for the check (SYNTHETIC)",
  incompatible: "Does not work through the airlock in v1.0",
  gap: "Known gap, outside v1.0",
  "live-only": "Needs a live vendor resource; not checked here",
  "not-claimed": "No row-specific comparison recorded; no claim made",
});

// The thresholds below are copied from rig/cwv-budget.mjs; validateBudget checks the record against them.
export const BUDGET_METRICS = Object.freeze([
  { key: "tbt", metric: "TBT delta (ms)", budget: "<= 50" },
  { key: "cls", metric: "CLS delta", budget: "<= 0.01" },
  { key: "inp", metric: "INP p75 delta worker-deferred", budget: "within +/-30ms band" },
  { key: "drain", metric: "drain-stage delivery (storm, worker, median)", budget: ">= 99%" },
  { key: "critical", metric: "pushCritical delivered-in-window", budget: "full count" },
  { key: "ringtail", metric: "ring-tail delivered-in-window", budget: "full count" },
]);

const read = (p) => readFileSync(join(ROOT, p), "utf8");

export function validateRows(families = FAMILIES, root = ROOT) {
  const errors = [];
  const ids = new Set();
  for (const f of families) {
    if (f.rows.length !== f.expect) errors.push(`${f.key}: ${f.rows.length} rows, the inventory has ${f.expect}`);
    for (const r of f.rows) {
      const at = `${f.key}/${r.id}`;
      if (ids.has(r.id)) errors.push(`${at}: duplicate id`);
      ids.add(r.id);
      if (!r.name) errors.push(`${at}: no name`);
      if (!r.class) errors.push(`${at}: no class`);
      if (!r.result) errors.push(`${at}: no result`);
      if (!Object.hasOwn(STATUSES, r.status)) errors.push(`${at}: unknown status ${r.status}`);
      if (!r.fixtures.length && !r.labels.length) errors.push(`${at}: no fixture reference and no label`);
      for (const p of [...r.fixtures, ...r.tests]) {
        if (!existsSync(join(root, p))) errors.push(`${at}: missing file ${p}`);
      }
      if (r.status === "compared-clean") {
        if (!r.fixtures.length || !r.tests.length) errors.push(`${at}: compared-clean needs fixtures and tests`);
        const bodies = r.tests.filter((t) => existsSync(join(root, t))).map((t) => readFileSync(join(root, t), "utf8"));
        const named = r.fixtures.some((p) => bodies.some((b) => b.includes(`"${p.split("/").pop().replace(/\.json$/, "")}"`)));
        if (r.fixtures.length && r.tests.length && !named) errors.push(`${at}: no listed test replays a listed fixture`);
      }
    }
  }
  return errors;
}

export function validateBudget(rec) {
  const errors = [];
  if (!rec || !Array.isArray(rec.metrics)) return ["budget record has no metrics"];
  for (const m of BUDGET_METRICS) {
    const hit = rec.metrics.find((x) => x.key === m.key);
    if (!hit) errors.push(`budget: ${m.key} not measured`);
    else {
      if (hit.budget !== m.budget) errors.push(`budget: ${m.key} threshold ${hit.budget} differs from the governing ${m.budget}`);
      if (hit.observed === undefined || hit.observed === "") errors.push(`budget: ${m.key} has no observed value`);
      if (!["PASS", "FAIL"].includes(hit.status)) errors.push(`budget: ${m.key} has no status`);
    }
  }
  if (rec.metrics.length !== BUDGET_METRICS.length) errors.push("budget: unexpected metric rows");
  return errors;
}

export function parseBudgetOutput(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith("cwv_budget report:"));
  if (start < 0) throw new Error("no cwv_budget report in the output");
  const metrics = [];
  for (const m of BUDGET_METRICS) {
    const line = lines.slice(start).find((l) => l.startsWith(m.metric));
    if (!line) throw new Error(`metric row not found: ${m.metric}`);
    const cols = line.trim().split(/\s{2,}/);
    const status = cols[cols.length - 1];
    const observed = cols[1];
    metrics.push({ key: m.key, metric: m.metric, observed, budget: m.budget, status });
  }
  const samples = lines.find((l) => l.startsWith("INP samples:")) ?? "";
  const exit = text.match(/^exit=(\d+)$/m);
  return { metrics, inpSamples: samples.replace(/^INP samples:\s*/, ""), exit: exit ? Number(exit[1]) : null };
}

const esc = (s) => String(s).replace(/\|/g, "&#124;");
const code = (p) => `\`${p.replace("test/fixtures/adobe-capture/", "")}\``;

export function render(budget) {
  const out = [];
  const total = FAMILIES.reduce((n, f) => n + f.rows.length, 0);
  const tally = {};
  for (const f of FAMILIES) for (const r of f.rows) tally[r.status] = (tally[r.status] ?? 0) + 1;
  out.push("# Adobe compatibility report", "");
  out.push("> Generated by `rig/adobe-compat-report.mjs` from `rig/adobe-compat-rows.mjs` and `docs/releases/adobe-compatibility-budget.json`. Do not edit by hand. Slice 064-15, SDK pinned to Alloy 2.31.1.", "");
  out.push("## Summary", "");
  out.push(`This report lists every row of the frozen spec 064 inventory (${total} rows in ${FAMILIES.length} families). Each row has a class, a fixture reference and a result. It shows **incomplete parity**. It is not a claim of full Alloy compatibility or of a release.`, "");
  out.push("| Status | Rows | Meaning |", "|---|---|---|");
  for (const [k, v] of Object.entries(STATUSES)) if (tally[k]) out.push(`| \`${k}\` | ${tally[k]} | ${v} |`);
  out.push("", "Fixtures are the frozen real-tag corpus in `test/fixtures/adobe-capture/`. Where a row has no fixture, a label says why. Responses built for a check are labelled SYNTHETIC. Booting the SDK is not proof of a row.", "");
  for (const f of FAMILIES) {
    out.push(`## ${f.title}`, "", `${f.rows.length} rows.`, "");
    out.push("| ID | Row | Class | Fixture reference | Status | Result |", "|---|---|---|---|---|---|");
    for (const r of f.rows) {
      const fx = [...r.fixtures.map(code), ...r.labels.map((l) => `_${esc(l)}_`)].join(", ");
      out.push(`| ${r.id} | ${esc(r.name)} | ${esc(r.class)} | ${fx} | \`${r.status}\` | ${esc(r.result)} |`);
    }
    out.push("");
  }
  out.push("## Carried residuals", "", "These stay open and keep their own owners. Nothing here closes them.", "");
  for (const r of RESIDUALS) out.push(`- ${r}`);
  out.push("", "## Performance budget", "");
  out.push("**Stated.** The only pinned numeric budget is the one in `rig/cwv-budget.mjs` (spec 007-03, `npm run cwv:budget`). This report reuses it unchanged and adds no threshold. Spec 057 is a draft and no Adobe-path numeric band has been approved.", "");
  out.push("| Metric | Budget |", "|---|---|");
  for (const m of BUDGET_METRICS) out.push(`| ${m.metric} | ${m.budget} |`);
  out.push("", "**Measured.**", "");
  out.push("| Metric | Observed | Budget | Result |", "|---|---|---|---|");
  for (const m of budget.metrics) out.push(`| ${esc(m.metric)} | ${esc(m.observed)} | ${esc(m.budget)} | ${m.status} |`);
  out.push("", `INP p75 samples (ms, N=3 per mode): ${budget.inpSamples}`, "");
  out.push(`Run: ${budget.run}`, "");
  out.push("**Scope.** `cwv:budget` measures the generic airlock worker path against the deferred control on the test page and the EDS testbed. It does not run Alloy or an Adobe flow. So it states and measures the pinned budget, but it is **not** an Alloy/Adobe-path budget. Total blocking time and INP of the Adobe path against stock Alloy remain unmeasured. The enqueued-last-beacon loss on unload (OQ10) is outside this budget, as in `rig/cwv-budget.mjs`. The check is advisory in CI.", "");
  return out.join("\n");
}

function main() {
  const [mode, arg] = process.argv.slice(2);
  if (mode === "--ingest-budget") {
    const parsed = parseBudgetOutput(readFileSync(arg, "utf8"));
    const rec = { schema: "airlock.adobe-compat-budget", run: process.env.BUDGET_RUN ?? "", ...parsed };
    const errs = validateBudget(rec);
    if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
    writeFileSync(join(ROOT, BUDGET_PATH), JSON.stringify(rec, null, 2) + "\n");
    console.log(`wrote ${BUDGET_PATH}`);
    return;
  }
  const errors = validateRows();
  const rec = JSON.parse(read(BUDGET_PATH));
  errors.push(...validateBudget(rec));
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  const text = render(rec);
  if (mode === "--write") { writeFileSync(join(ROOT, REPORT_PATH), text); console.log(`wrote ${REPORT_PATH}`); return; }
  if (mode === "--check") {
    if (!existsSync(join(ROOT, REPORT_PATH)) || read(REPORT_PATH) !== text) { console.error(`${REPORT_PATH} is stale: run --write`); process.exit(1); }
    console.log("report is current");
    return;
  }
  console.error("usage: --check | --write | --ingest-budget <file>");
  process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
