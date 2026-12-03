// Spec 064-16 (B8): the Adobe release check (spec 064 section 4.9, kill criterion 5, ADR-0061 point 1, ADR-0039).
// Explicit, release-only invocation: `node rig/adobe-release-check.mjs --release <observations.json>`.
// It never reaches the network itself; the observations are made by the owner's live run and handed in.
//
// Rules (no tolerance, no refresh policy; the drift tolerance and cadence stay an open decision):
//   - A fixture/live pair is a match only when the values are deeply equal. Anything else is drift.
//   - Each live-only row in scope is checked once: one observation per row, a duplicate is refused.
//   - A row with no observation is `unchecked`. Unchecked rows can never be a match or a pass.
//   - Downstream reporting rows (ADR-0039 point 6) are a nonblocking follow-up: reported, never failed.
//   - `gap` rows are outside v1.0 and not in scope.
//   - The verdict is `pass` only for the live-only scope. It is never a full-inventory claim.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { FAMILIES } from "./adobe-compat-rows.mjs";

export const EXIT = Object.freeze({ OK: 0, USAGE: 1, DRIFT: 2, INCOMPLETE: 3 });

const FOLLOW_UP_IDS = new Set(["DS-02"]);

/** Rows that need a live vendor resource and are inside v1.0: status `live-only`, or a `live-only ...` label on a non-gap row. */
export function liveOnlyItems(rows) {
  return rows
    .filter((r) => r.status !== "gap" && (r.status === "live-only" || (r.labels || []).some((l) => /^live-only/.test(l))))
    .map((r) => ({ id: r.id, name: r.name, followUp: FOLLOW_UP_IDS.has(r.id) }));
}

const need = (cond, msg) => { if (!cond) throw new Error(msg); };

export function evaluateReleaseCheck({ rows, observations = {} }) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const items = liveOnlyItems(rows);
  const scope = new Map(items.map((i) => [i.id, i]));
  const matched = [];
  const drift = [];
  const seen = new Set();

  for (const o of observations.liveOnly || []) {
    need(o && typeof o === "object" && scope.has(o.id), `live-only observation names a row outside the live-only scope: ${o && o.id}`);
    need(!seen.has(o.id), `live-only row ${o.id} observed more than once (each row is checked once)`);
    need("expected" in o && "observed" in o, `live-only observation ${o.id} needs both expected and observed`);
    seen.add(o.id);
    (isDeepStrictEqual(o.expected, o.observed) ? matched : drift).push(o.id);
  }
  const compared = new Set();
  for (const c of observations.comparisons || []) {
    need(c && typeof c === "object" && byId.has(c.id), `comparison names an unknown row: ${c && c.id}`);
    need(!compared.has(c.id), `row ${c.id} compared more than once`);
    need("fixture" in c && "live" in c, `comparison ${c.id} needs both fixture and live`);
    compared.add(c.id);
    (isDeepStrictEqual(c.fixture, c.live) ? matched : drift).push(c.id);
  }

  const followUps = items.filter((i) => i.followUp).map((i) => ({ id: i.id, name: i.name, reason: "downstream reporting, nonblocking follow-up (ADR-0039 point 6)" }));
  const unchecked = items.filter((i) => !i.followUp && !seen.has(i.id)).map((i) => ({ id: i.id, name: i.name }));
  const verdict = drift.length ? "fail" : unchecked.length ? "incomplete" : "pass";
  return {
    verdict,
    drift: drift.map((id) => ({ id })),
    unchecked,
    matched,
    followUps,
    scope: "live-only rows inside v1.0 plus any supplied fixture/live comparisons",
    fullInventory: false,
  };
}

export function render(r) {
  const ids = (a) => (a.length ? a.map((x) => x.id || x).join(", ") : "none");
  return [
    `release check: ${r.verdict}`,
    `matched: ${ids(r.matched)}`,
    `drift: ${ids(r.drift)}`,
    `unchecked: ${ids(r.unchecked)}`,
    `follow-ups (nonblocking, not checked): ${ids(r.followUps)}`,
    "scope: live-only rows only; not a full-inventory release result.",
  ].join("\n");
}

function main(argv) {
  const args = argv.slice(2);
  const release = args.includes("--release");
  const file = args.find((a) => !a.startsWith("--"));
  if (!release || !file) {
    console.error("usage: adobe-release-check.mjs --release <observations.json> (explicit release-only invocation)");
    return EXIT.USAGE;
  }
  let result;
  try {
    const observations = JSON.parse(readFileSync(file, "utf8"));
    result = evaluateReleaseCheck({ rows: FAMILIES.flatMap((f) => f.rows), observations });
  } catch (e) {
    console.error(`release check refused: ${e.message}`);
    return EXIT.USAGE;
  }
  console.log(render(result));
  return result.verdict === "fail" ? EXIT.DRIFT : result.verdict === "incomplete" ? EXIT.INCOMPLETE : EXIT.OK;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv);
