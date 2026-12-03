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
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve, sep } from "node:path";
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
const CORPUS = "test/fixtures/adobe-capture";

// Row-specific evidence contracts. A row can only be checked when a contract names which retained fixture
// and which wire request carry its behavior; the caller never picks a pointer. Rows with no contract
// (today: A-11 Launch bridge, A-13 Assurance session, DS-12 destination pixels, DS-02 reporting) have no
// retained value for the live behavior, so they cannot be checked and stay unchecked.
//   { fixture, select: { method, pathSuffix }, fields: [request fields compared] }
export const ROW_EVIDENCE = Object.freeze({
  "C-03": { fixture: "test/fixtures/adobe-capture/s3-base.json", select: { method: "POST", pathSuffix: "/ee/v1/interact" }, fields: ["method", "status"] },
});

const readCapture = (path, label) => {
  const text = readFileSync(path, "utf8");
  const doc = JSON.parse(text);
  need(doc && doc.schema === SCHEMA && Array.isArray(doc.requests) && doc.capture && typeof doc.capture === "object", `${label}: not an ${SCHEMA} document with capture and requests`);
  return { text, doc };
};

// The contract's request values; a missing request or a null/undefined field is never evidence.
function behavior(doc, contract, label) {
  const req = doc.requests.find((r) => r && r.method === contract.select.method && new URL(r.url).pathname.endsWith(contract.select.pathSuffix));
  need(req, `${label}: no ${contract.select.method} request ending ${contract.select.pathSuffix}`);
  const out = {};
  for (const f of contract.fields) {
    need(req[f] !== null && req[f] !== undefined, `${label}: request field ${f} is null or missing; unknown is never a match`);
    out[f] = req[f];
  }
  return out;
}

const corpusHashes = () => {
  const dir = join(ROOT, CORPUS);
  return new Set(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => createHash("sha256").update(readFileSync(join(dir, f))).digest("hex")));
};

/**
 * observations: array of { id, live: { file, sha256 } }. The live file is a capture from the owner's live run.
 * It must be hash-pinned, outside the retained corpus, a different recording of the same state as the
 * row's fixture, and carry the row contract's request; a retained fixture can never be its own live evidence.
 */
export function evaluateReleaseCheck({ rows, observations = [], baseDir = ROOT, contracts = ROW_EVIDENCE }) {
  need(Array.isArray(observations), "observations must be an array");
  const byId = new Map(rows.map((r) => [r.id, r]));
  const items = liveOnlyItems(rows);
  const matched = [];
  const drift = [];
  const followUpDrift = new Set();
  const seen = new Set();
  let corpus;

  for (const o of observations) {
    need(o && typeof o === "object" && byId.has(o.id), `observation names an unknown row: ${o && o.id}`);
    const row = byId.get(o.id);
    need(row.status !== "gap", `observation names a gap row (outside v1.0): ${o.id}`);
    need(!seen.has(o.id), `row ${o.id} observed more than once (each row is checked once)`);
    const contract = contracts[o.id];
    need(contract, `row ${o.id} has no row-specific evidence contract; it cannot be checked and stays unchecked`);
    need(row.fixtures.includes(contract.fixture), `row ${o.id}: contract fixture ${contract.fixture} is not a retained fixture of the row`);
    need(o.live && typeof o.live.file === "string" && typeof o.live.sha256 === "string", `observation ${o.id} needs live.file and live.sha256`);
    seen.add(o.id);

    const livePath = resolve(baseDir, o.live.file);
    need(!livePath.startsWith(join(ROOT, CORPUS) + sep), `observation ${o.id}: live file is inside the retained corpus`);
    const live = readCapture(livePath, `${o.id} live`);
    const liveHash = createHash("sha256").update(live.text).digest("hex");
    need(liveHash === o.live.sha256, `observation ${o.id}: live sha256 does not match the file`);
    corpus ??= corpusHashes();
    need(!corpus.has(liveHash), `observation ${o.id}: live file is byte-identical to a retained fixture`);
    const fixture = readCapture(join(ROOT, contract.fixture), `${o.id} fixture`);
    need(live.doc.capture.state === fixture.doc.capture.state, `observation ${o.id}: live capture state ${live.doc.capture.state} is not the fixture's state ${fixture.doc.capture.state}`);
    need(live.doc.capture.recording_id && live.doc.capture.recording_id !== fixture.doc.capture.recording_id, `observation ${o.id}: live capture is not a distinct recording`);

    const same = isDeepStrictEqual(behavior(fixture.doc, contract, `${o.id} fixture`), behavior(live.doc, contract, `${o.id} live`));
    if (same) matched.push(o.id);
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
