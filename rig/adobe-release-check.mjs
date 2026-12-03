// Spec 064-16 (B8): the Adobe release check (spec 064 section 4.9, kill criterion 5, ADR-0061 point 1, ADR-0039).
// Explicit, release-only invocation: `node rig/adobe-release-check.mjs --release <observations.json>`.
// It never reaches the network itself; the observations point at capture files from the owner's live run (hash-pinned, capture schema) and at retained corpus fixtures.
//
// Rules (no tolerance, no refresh policy; the drift tolerance and cadence stay an open decision):
//   - A fixture/live pair is a match only when both values resolve (non-null) and are deeply equal. Anything else is drift or refused.
//   - Each live-only row in scope is checked once: one observation per row, a duplicate is refused.
//   - A row with no observation is `unchecked`. Unchecked rows can never be a match or a pass.
//   - Downstream reporting rows (ADR-0039 point 6) are a nonblocking follow-up: reported (including drift), never failed.
//   - `gap` rows are outside v1.0 and not in scope.
//   - The verdict is `pass` only for the live-only scope. It is never a full-inventory claim.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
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
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCHEMA = "airlock.adobe-capture";

// A value is evidence only if it resolves in a capture document and is neither null nor undefined:
// an unknown value on both sides must never compare equal.
function pointerValue(doc, pointer, label) {
  need(typeof pointer === "string" && (pointer === "" || pointer.startsWith("/")), `${label}: pointer must be a JSON pointer`);
  let cur = doc;
  for (const raw of pointer === "" ? [] : pointer.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    need(cur !== null && typeof cur === "object" && Object.hasOwn(cur, key), `${label}: pointer ${pointer} does not resolve`);
    cur = cur[key];
  }
  need(cur !== null && cur !== undefined, `${label}: value at ${pointer} is null or missing; unknown is never a match`);
  return cur;
}

function loadCapture(file, label, baseDir, sha256) {
  need(typeof file === "string" && file, `${label}: file is required`);
  const text = readFileSync(resolve(baseDir, file), "utf8");
  if (sha256 !== undefined) {
    need(createHash("sha256").update(text).digest("hex") === sha256, `${label}: sha256 does not match the file`);
  }
  const doc = JSON.parse(text);
  need(doc && doc.schema === SCHEMA, `${label}: not an ${SCHEMA} capture document`);
  return doc;
}

/**
 * observations: array of { id, fixture: { file, pointer }, live: { file, sha256, pointer } }.
 * `fixture.file` must be one of the row's retained corpus fixtures; `live.file` is a capture written by the
 * owner's live run (hash-pinned, same capture schema). Both values are read here, never supplied inline.
 */
export function evaluateReleaseCheck({ rows, observations = [], baseDir = ROOT }) {
  need(Array.isArray(observations), "observations must be an array");
  const byId = new Map(rows.map((r) => [r.id, r]));
  const items = liveOnlyItems(rows);
  const matched = [];
  const drift = [];
  const followUpDrift = new Set();
  const seen = new Set();

  for (const o of observations) {
    need(o && typeof o === "object" && byId.has(o.id), `observation names an unknown row: ${o && o.id}`);
    const row = byId.get(o.id);
    need(row.status !== "gap", `observation names a gap row (outside v1.0): ${o.id}`);
    need(!seen.has(o.id), `row ${o.id} observed more than once (each row is checked once)`);
    need(o.fixture && o.live, `observation ${o.id} needs both fixture and live references`);
    need(row.fixtures.includes(o.fixture.file), `observation ${o.id}: ${o.fixture.file} is not a retained fixture of this row`);
    need(typeof o.live.sha256 === "string", `observation ${o.id}: live.sha256 is required`);
    seen.add(o.id);
    const expected = pointerValue(loadCapture(o.fixture.file, `${o.id} fixture`, ROOT), o.fixture.pointer, `${o.id} fixture`);
    const observed = pointerValue(loadCapture(o.live.file, `${o.id} live`, baseDir, o.live.sha256), o.live.pointer, `${o.id} live`);
    if (isDeepStrictEqual(expected, observed)) matched.push(o.id);
    else if (FOLLOW_UP_IDS.has(o.id)) followUpDrift.add(o.id);
    else drift.push(o.id);
  }

  const followUps = items.filter((i) => i.followUp).map((i) => ({
    id: i.id, name: i.name, drift: followUpDrift.has(i.id), reason: "downstream reporting, nonblocking follow-up (ADR-0039 point 6)",
  }));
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
    `follow-ups (nonblocking): ${r.followUps.map((f) => `${f.id}${f.drift ? " (drift reported, not failing)" : ""}`).join(", ") || "none"}`,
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
    result = evaluateReleaseCheck({ rows: FAMILIES.flatMap((f) => f.rows), observations, baseDir: dirname(resolve(file)) });
  } catch (e) {
    console.error(`release check refused: ${e.message}`);
    return EXIT.USAGE;
  }
  console.log(render(result));
  return result.verdict === "fail" ? EXIT.DRIFT : result.verdict === "incomplete" ? EXIT.INCOMPLETE : EXIT.OK;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv);
