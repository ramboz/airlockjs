// Pure summary and validation of the Adobe-path measurement samples (spec 064-15 AC2).
// Shared by rig/adobe-path-budget.mjs (producer) and rig/adobe-compat-report.mjs (validator), so the
// medians, deltas and band results are recomputed from the raw samples, never taken from a flag.
import { execFileSync } from "node:child_process";

export const ARMS = ["none", "stock", "chamber"];
export const PAIRS = [["stock", "none"], ["chamber", "none"], ["chamber", "stock"]];
/** The event-timing entry threshold: an interaction shorter than this is never reported, so INP is censored below it. */
export const INP_CEILING_MS = 16;
export const MIN_EDGE_CALLS = 4;
export const MEDIAN_KEYS = ["tbt_ms", "lcp_ms", "cls", "journey_ms", "first_edge_ms", "render_ms", "inp_upper_ms"];
/** Files and trees whose identity the measurement depends on (the retained pinned code is hash-verified at fetch time). */
export const SOURCE_PATHS = [
  "rig/adobe-path-budget.mjs", "rig/adobe-path-summary.mjs", "rig/adobe-b1-replay.mjs", "rig/adobe-b5-martech.mjs", "rig/b1-chamber-entry.js",
  "rig/lh-core.mjs", "rig/alloy-queue-shim.mjs", "rig/cwv-budget.mjs", "adapters", "connectors", "core", "drivers",
];

export const median = (xs) => {
  const s = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (x) => (x === null ? null : Math.round(x * 1000) / 1000);
const upper = (s) => (s.inp_state === "observed" ? s.inp_ms : INP_CEILING_MS);

/** Git object ids (blob or tree) of the measurement-relevant paths at a ref; docs-only commits leave them unchanged. */
export function sourceIdentity(root, ref = "HEAD") {
  const ids = execFileSync("git", ["rev-parse", ...SOURCE_PATHS.map((p) => `${ref}:${p}`)], { cwd: root, encoding: "utf8" }).trim().split("\n");
  return Object.fromEntries(SOURCE_PATHS.map((p, i) => [p, ids[i]]));
}

export function summarise(samples, g) {
  const med = {};
  for (const arm of ARMS) {
    const s = samples[arm];
    med[arm] = Object.fromEntries(MEDIAN_KEYS.map((k) => [k, round(median(s.map((x) => (k === "inp_upper_ms" ? upper(x) : x[k]))))]));
    med[arm].inp_observed = s.filter((x) => x.inp_state === "observed").length;
    med[arm].inp_censored = s.filter((x) => x.inp_state === "censored").length;
  }
  const deltas = {};
  const bandResult = {};
  for (const [a, b] of PAIRS) {
    const k = `${a}-${b}`;
    deltas[k] = Object.fromEntries(MEDIAN_KEYS.map((m) => [m, med[a][m] === null || med[b][m] === null ? null : round(med[a][m] - med[b][m])]));
    const noCensor = med[a].inp_censored === 0 && med[b].inp_censored === 0;
    const bothWithin = med[a].inp_upper_ms <= g.inp && med[b].inp_upper_ms <= g.inp;
    bandResult[k] = { tbt_ms: deltas[k].tbt_ms <= g.tbt, cls: Math.abs(deltas[k].cls) <= g.cls, inp_ms: bothWithin || (noCensor && Math.abs(deltas[k].inp_upper_ms) <= g.inp) };
  }
  return { median: med, deltas, bandResult };
}

const fin = (x) => typeof x === "number" && Number.isFinite(x);
/** Recursive comparison with a rounding tolerance (values are rounded to 3 decimals). */
const same = (a, b) => (fin(a) && fin(b) ? Math.abs(a - b) < 0.0011 : a && b && typeof a === "object" && typeof b === "object"
  ? Object.keys({ ...a, ...b }).every((k) => same(a[k], b[k])) : a === b);

export function validateSamples(rec, g) {
  const e = [];
  for (const arm of ARMS) {
    const s = rec.samples?.[arm];
    if (!Array.isArray(s) || s.length !== rec.n) { e.push(`adobe-path: arm ${arm} has ${s?.length ?? 0} samples, expected ${rec.n}`); continue; }
    s.forEach((x, i) => {
      const at = `adobe-path: ${arm}#${i}`;
      if (!(x.trusted_clicks >= 1)) e.push(`${at}: no trusted click was observed, so the interaction is not proven`);
      if (x.inp_state === "observed") { if (!(fin(x.inp_ms) && x.inp_ms >= INP_CEILING_MS)) e.push(`${at}: observed INP is not a finite value >= ${INP_CEILING_MS} ms`); }
      else if (x.inp_state === "censored") { if (x.inp_ms !== null) e.push(`${at}: censored INP must carry no value`); }
      else e.push(`${at}: INP state is ${x.inp_state}, expected observed or censored`);
      for (const k of ["tbt_ms", "cls"]) if (!(fin(x[k]) && x[k] >= 0)) e.push(`${at}: ${k} is not a finite value`);
      if (!(fin(x.lcp_ms) && x.lcp_ms > 0)) e.push(`${at}: lcp_ms was not observed`);
      if (arm === "none") {
        if (x.edge_calls !== 0) e.push(`${at}: the no-martech arm made ${x.edge_calls} edge calls`);
        return;
      }
      if (x.complete !== true || x.error) e.push(`${at}: journey incomplete (${x.error ?? "not marked complete"})`);
      if (!(Number.isInteger(x.edge_calls) && x.edge_calls >= MIN_EDGE_CALLS)) e.push(`${at}: ${x.edge_calls} serialized edge calls, expected at least ${MIN_EDGE_CALLS}`);
      if (!(fin(x.journey_ms) && x.journey_ms > 0)) e.push(`${at}: journey_ms invalid`);
      if (!(fin(x.first_edge_ms) && x.first_edge_ms > 0)) e.push(`${at}: first_edge_ms invalid`);
      if (!(fin(x.render_ms) && x.render_ms >= 0) || x.rendered !== true) e.push(`${at}: the SYNTHETIC offer was not rendered into the page`);
    });
  }
  if (e.length) return e;
  const re = summarise(rec.samples, g);
  for (const k of ["median", "deltas", "bandResult"]) if (!same(re[k], rec[k])) e.push(`adobe-path: reported ${k} does not match the raw samples`);
  return e;
}
