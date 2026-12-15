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
//   node rig/adobe-compat-report.mjs --ingest-adobe-path <out.json>  validate the output of
//                                                               `node rig/adobe-path-budget.mjs` into its record
//
// The budget is the one pinned in rig/cwv-budget.mjs (spec 007-03). This tool adds no threshold.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ASSERTS, FAMILIES, RESIDUALS } from "./adobe-compat-rows.mjs";
import { INP_CEILING_MS, SOURCE_PATHS, validateSamples } from "./adobe-path-summary.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = "docs/releases/adobe-compatibility-report.md";
export const BUDGET_PATH = "docs/releases/adobe-compatibility-budget.json";
export const ADOBE_PATH = "docs/releases/adobe-compatibility-adobe-path.json";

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

const num = (v) => Number(v);

/** The thresholds pinned in rig/cwv-budget.mjs, read from its source so the report cannot drift from it. */
export function governing(root = ROOT) {
  const src = readFileSync(join(root, "rig/cwv-budget.mjs"), "utf8");
  const pick = (re, what) => {
    const m = src.match(re);
    if (!m) throw new Error(`rig/cwv-budget.mjs: cannot find the ${what} threshold`);
    return num(m[1]);
  };
  return {
    tbt: pick(/tbtDelta\s*<=\s*([0-9.]+)/, "TBT"),
    cls: pick(/Math\.abs\(clsDelta\)\s*<=\s*([0-9.]+)/, "CLS"),
    inp: pick(/INP_BAND_MS\s*=\s*Number\(process\.env\.INP_BAND_MS\s*\|\|\s*([0-9.]+)\)/, "INP band"),
    drain: pick(/deliveryMedian\s*>=\s*([0-9.]+)/, "drain delivery") * 100,
  };
}

export function budgetMetrics(g = governing()) {
  return [
    { key: "tbt", metric: "TBT delta (ms)", budget: `<= ${g.tbt}` },
    { key: "cls", metric: "CLS delta", budget: `<= ${g.cls}` },
    { key: "inp", metric: "INP p75 delta worker-deferred", budget: `within +/-${g.inp}ms band` },
    { key: "drain", metric: "drain-stage delivery (storm, worker, median)", budget: `>= ${g.drain}%` },
    { key: "critical", metric: "pushCritical delivered-in-window", budget: "full count" },
    { key: "ringtail", metric: "ring-tail delivered-in-window", budget: "full count" },
  ];
}
export const BUDGET_METRICS = Object.freeze(budgetMetrics());

const read = (p) => readFileSync(join(ROOT, p), "utf8");
/** Source lines that are not comments: a fixture name or an assertion fragment in a comment proves nothing. */
const codeLines = (text) => text.split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l));
const IT = /^\s*(?:it|test)(?:\.\w+)?\(/;
/** True when a non-comment line holds the fragment and sits inside an it()/test() body (or title line) that contains an expect(). */
const asserted = (text, frag) => {
  const lines = text.split("\n");
  return lines.some((l, i) => {
    if (/^\s*(\/\/|\/\*|\*)/.test(l) || !l.includes(frag)) return false;
    let a = i;
    while (a > 0 && !IT.test(lines[a])) a -= 1;
    let b = i + 1;
    while (b < lines.length && !IT.test(lines[b])) b += 1;
    return IT.test(lines[a]) && lines.slice(a, b).some((x) => /\bexpect\w*\(/.test(x));
  });
};

export function validateRows(families = FAMILIES, root = ROOT, asserts_ = ASSERTS) {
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
      for (const l of r.labels) {
        for (const p of l.match(/\b(?:test|rig|docs|adapters)\/[\w./-]+\.(?:js|mjs|md|json)\b/g) ?? []) {
          if (!existsSync(join(root, p))) errors.push(`${at}: label names a missing file ${p}`);
        }
      }
      if (r.status === "compared-clean") {
        if (!r.fixtures.length || !r.tests.length) errors.push(`${at}: compared-clean needs fixtures and tests`);
        const bodies = r.tests.filter((t) => existsSync(join(root, t))).map((t) => readFileSync(join(root, t), "utf8"));
        if (r.tests.length) {
          for (const p of r.fixtures) {
            const stem = `"${p.split("/").pop().replace(/\.json$/, "")}"`;
            if (!bodies.some((b) => codeLines(b).some((l) => l.includes(stem)))) errors.push(`${at}: no listed test replays fixture ${p}`);
          }
        }
        const asserts = asserts_[r.id] ?? [];
        if (!asserts.length) errors.push(`${at}: compared-clean has no named assertion`);
        for (const [file, frag] of asserts) {
          if (!r.tests.includes(file)) errors.push(`${at}: assertion file ${file} is not in the row's tests`);
          else if (existsSync(join(root, file)) && !asserted(readFileSync(join(root, file), "utf8"), frag)) errors.push(`${at}: assertion "${frag}" not found in ${file}`);
        }
      } else if (asserts_[r.id]) errors.push(`${at}: has assertions but status is ${r.status}`);
    }
  }
  return errors;
}

const SHA = /^[0-9a-f]{40}$/;
const provenance = (rec, at) => {
  const e = [];
  if (!SHA.test(rec.commit ?? "")) e.push(`${at}: no commit SHA`);
  if (!SHA.test(rec.tree ?? "")) e.push(`${at}: no tree SHA`);
  if (!(Date.parse(rec.date ?? "") > 0)) e.push(`${at}: no date`);
  if (!(Number.isInteger(rec.n) && rec.n > 0)) e.push(`${at}: no sample count`);
  return e;
};

export function validateBudget(rec, g = governing()) {
  const errors = [];
  if (!rec || !Array.isArray(rec.metrics)) return ["budget record has no metrics"];
  errors.push(...provenance(rec, "budget"));
  if (rec.exit !== 0) errors.push(`budget: harness exit was ${rec.exit}, expected 0`);
  for (const m of budgetMetrics(g)) {
    const hit = rec.metrics.find((x) => x.key === m.key);
    if (!hit) { errors.push(`budget: ${m.key} not measured`); continue; }
    if (hit.budget !== m.budget) errors.push(`budget: ${m.key} threshold "${hit.budget}" differs from the governing "${m.budget}"`);
    if (hit.status !== "PASS") errors.push(`budget: ${m.key} status is ${hit.status}, expected PASS`);
    const v = String(hit.observed ?? "");
    const n = parseFloat(v);
    let ok;
    if (m.key === "tbt") ok = Number.isFinite(n) && n <= g.tbt;
    else if (m.key === "cls") ok = Number.isFinite(n) && Math.abs(n) <= g.cls;
    else if (m.key === "inp") ok = /^-?[0-9.]+ms$/.test(v) && Math.abs(n) <= g.inp;
    else if (m.key === "drain") ok = /^[0-9.]+%$/.test(v) && n >= g.drain;
    else { const x = v.match(/^(\d+)\/(\d+)$/); ok = !!x && x[1] === x[2] && Number(x[2]) > 0; }
    if (!ok) errors.push(`budget: ${m.key} observed "${v}" does not satisfy "${m.budget}"`);
  }
  if (rec.metrics.length !== 6) errors.push("budget: unexpected metric rows");
  return errors;
}

export const ADOBE_PATH_SCHEMA = "airlock.adobe-path-budget.v2";

/** Same ids as sourceIdentity(), resolved in one git spawn: a spawn per path is a scheduler round-trip per path on a loaded host. */
function currentSourceIdentity(root) {
  const ids = execFileSync("git", ["rev-parse", ...SOURCE_PATHS.map((p) => `HEAD:${p}`)], { cwd: root, encoding: "utf8" }).trim().split("\n");
  return Object.fromEntries(SOURCE_PATHS.map((p, i) => [p, ids[i]]));
}

export function validateAdobePath(rec, g = governing()) {
  const errors = [];
  if (!rec || rec.schema !== ADOBE_PATH_SCHEMA) return ["adobe-path: wrong or missing schema"];
  errors.push(...provenance(rec, "adobe-path"));
  if (rec.dirty) errors.push("adobe-path: measured on a dirty tree");
  if (rec.errors?.length) errors.push("adobe-path: the run recorded errors");
  if (rec.bands?.tbt_ms !== g.tbt || rec.bands?.cls !== g.cls || rec.bands?.inp_ms !== g.inp) errors.push("adobe-path: bands differ from the governing thresholds");
  if (!/not approved/.test(rec.bands?.status ?? "")) errors.push("adobe-path: bands must be labelled not approved for the Adobe path");
  if (!/SYNTHETIC/.test(rec.delay_label ?? "")) errors.push("adobe-path: synthetic delay not labelled");
  if (!/SYNTHETIC/.test(rec.offer_label ?? "")) errors.push("adobe-path: synthetic offer not labelled");
  if (rec.inp_ceiling_ms !== INP_CEILING_MS) errors.push("adobe-path: the INP measurement ceiling is not stated");
  const now = currentSourceIdentity(ROOT);
  if (!rec.source_files || SOURCE_PATHS.some((p) => rec.source_files[p] !== now[p])) errors.push("adobe-path: measured source files differ from the current tree");
  errors.push(...validateSamples(rec, g));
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
    if (cols.length < 4) throw new Error(`metric row malformed: ${m.metric}`);
    metrics.push({ key: m.key, metric: m.metric, observed: cols[1], budget: cols[2], status: cols[3] });
  }
  const samples = lines.find((l) => l.startsWith("INP samples:")) ?? "";
  const exit = text.match(/^exit=(\d+)$/m);
  return { metrics, inpSamples: samples.replace(/^INP samples:\s*/, ""), exit: exit ? Number(exit[1]) : null };
}

const esc = (s) => String(s).replace(/\|/g, "&#124;");
const code = (p) => `\`${p.replace("test/fixtures/adobe-capture/", "")}\``;

export function render(budget, adobe) {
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
  out.push("", `INP p75 samples (ms, N=${budget.n} per mode): ${budget.inpSamples}`, "");
  out.push(`Run: ${budget.run}. Commit \`${budget.commit.slice(0, 12)}\`, tree \`${budget.tree.slice(0, 12)}\`, ${budget.date.slice(0, 10)}, N=${budget.n}.`, "");
  out.push("**Scope.** `cwv:budget` measures the generic airlock worker path against the deferred control on the test page and the EDS testbed. It does not run Alloy or an Adobe flow. It is the generic budget, not the Adobe-path measurement below. The enqueued-last-beacon loss on unload (OQ10) is outside this budget, as in `rig/cwv-budget.mjs`. The check is advisory in CI.", "");
  out.push("## Adobe-path measurement", "");
  out.push("Spec 057 and `docs/releases/adobe-compatibility.md` section 4 ask for three arms on equivalent content: no martech, pinned stock `aem-martech` with Alloy 2.31.1, and the same journey through the airlock chamber. The chamber arm is a lab measurement, not a supported deployment: stock `aem-martech`'s own `onBeforeEventSend` is installed on the module-internal library bridge, which a production page cannot reach (the public wrapper still refuses stock `aem-martech`, ADR-0074 failure mode 4). `rig/adobe-path-budget.mjs` runs them offline in desktop Chromium on the recorded `s10-base` page, with the recorded edge answers plus a SYNTHETIC delay. Reproduce with `node rig/adobe-path-budget.mjs`.", "");
  out.push(`Measured source commit \`${adobe.commit.slice(0, 12)}\`, tree \`${adobe.tree.slice(0, 12)}\`, ${adobe.date.slice(0, 10)}, N=${adobe.n} per arm after one discarded warm-up, arms interleaved. Later documentation commits do not change the measured files: the record carries the git object id of every measured source path and the check fails if any differs from the tree it runs on. ${esc(adobe.delay_label)}: ${adobe.delay_ms} ms. ${esc(adobe.offer_label)}.`, "");
  out.push(`**Bands.** The TBT, CLS and INP bands are the ones from \`rig/cwv-budget.mjs\`, read from it by the checker and reused unchanged. They are **not approved for the Adobe path**: spec 057 is a draft and has approved no band. LCP, journey time, first edge request start and render time are reported with no threshold.`, "");
  out.push(`**INP is censored below ${adobe.inp_ceiling_ms} ms.** Event timing reports only interactions of at least ${adobe.inp_ceiling_ms} ms, so a missing entry means "shorter than ${adobe.inp_ceiling_ms} ms", not zero. Every sample proves a trusted click happened. The INP column shows the observed median or the ceiling as an upper bound, with how many samples were observed or censored.`, "");
  out.push("| Arm | TBT (ms) | INP upper bound (ms) | INP observed / censored | LCP (ms) | CLS | Journey (ms) | First edge start (ms) | Render (ms) |", "|---|---|---|---|---|---|---|---|---|");
  for (const arm of ["none", "stock", "chamber"]) { const m = adobe.median[arm]; out.push(`| ${arm} | ${m.tbt_ms} | ${m.inp_upper_ms === adobe.inp_ceiling_ms && m.inp_censored ? `<${m.inp_upper_ms}` : m.inp_upper_ms} | ${m.inp_observed} / ${m.inp_censored} | ${m.lcp_ms} | ${m.cls} | ${m.journey_ms ?? "n/a"} | ${m.first_edge_ms ?? "n/a"} | ${m.render_ms ?? "n/a"} |`); }
  out.push("", "Medians. Differences between arms:", "");
  out.push("| Pair | TBT | INP upper bound | LCP | CLS | Journey | First edge | Render | Within the reused bands |", "|---|---|---|---|---|---|---|---|---|");
  for (const [k, d] of Object.entries(adobe.deltas)) { const r = adobe.bandResult[k]; out.push(`| ${k} | ${d.tbt_ms} | ${d.inp_upper_ms} | ${d.lcp_ms} | ${d.cls} | ${d.journey_ms ?? "n/a"} | ${d.first_edge_ms ?? "n/a"} | ${d.render_ms ?? "n/a"} | ${r.tbt_ms && r.cls && r.inp_ms ? "yes" : "no"} |`); }
  out.push("", "**Lab limits.**", "");
  for (const l of adobe.limits) out.push(`- ${esc(l)}`);
  out.push("");
  return out.join("\n");
}

function main() {
  const [mode, arg] = process.argv.slice(2);
  if (mode === "--ingest-budget") {
    const parsed = parseBudgetOutput(readFileSync(arg, "utf8"));
    const git = (a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();
    const n = (parsed.inpSamples.match(/deferred=\[([^\]]*)\]/)?.[1] ?? "").split(",").filter(Boolean).length;
    const rec = { schema: "airlock.adobe-compat-budget", run: process.env.BUDGET_RUN ?? "", commit: git(["rev-parse", "HEAD"]), tree: git(["rev-parse", "HEAD^{tree}"]), date: new Date().toISOString(), n, ...parsed };
    const errs = validateBudget(rec);
    if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
    writeFileSync(join(ROOT, BUDGET_PATH), JSON.stringify(rec, null, 2) + "\n");
    console.log(`wrote ${BUDGET_PATH}`);
    return;
  }
  if (mode === "--ingest-adobe-path") {
    const rec = JSON.parse(readFileSync(arg, "utf8"));
    const errs = validateAdobePath(rec);
    if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
    writeFileSync(join(ROOT, ADOBE_PATH), JSON.stringify(rec, null, 2) + "\n");
    console.log(`wrote ${ADOBE_PATH}`);
    return;
  }
  const errors = validateRows();
  const rec = JSON.parse(read(BUDGET_PATH));
  const adobe = JSON.parse(read(ADOBE_PATH));
  errors.push(...validateBudget(rec), ...validateAdobePath(adobe));
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  const text = render(rec, adobe);
  if (mode === "--write") { writeFileSync(join(ROOT, REPORT_PATH), text); console.log(`wrote ${REPORT_PATH}`); return; }
  if (mode === "--check") {
    if (!existsSync(join(ROOT, REPORT_PATH)) || read(REPORT_PATH) !== text) { console.error(`${REPORT_PATH} is stale: run --write`); process.exit(1); }
    console.log("report is current");
    return;
  }
  console.error("usage: --check | --write | --ingest-budget <file> | --ingest-adobe-path <file>");
  process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
