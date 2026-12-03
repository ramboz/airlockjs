// Spec 064-16 (B8): the Adobe release check (spec 064 section 4.9, kill criterion 5, ADR-0061 point 1, ADR-0039).
// Explicit, release-only invocation: `node rig/adobe-release-check.mjs --release <observations.json>`.
// It never reaches the network itself; the observations point at capture files from the owner's live run (hash-pinned, capture schema) and at retained corpus fixtures.
//
// Rules (no tolerance, no refresh policy; the drift tolerance and cadence stay an open decision):
//   - A fixture-backed row is a match only when the governed whole request/response comparison shows no drift; fixtureless live-only rows need a labelled owner attestation bound to a supporting capture. Anything else is drift, refused or unchecked.
//   - Each live-only row in scope is checked once: one observation per row, a duplicate is refused.
//   - A row with no observation is `unchecked`. Unchecked rows can never be a match or a pass.
//   - Downstream reporting rows (ADR-0039 point 6) are a nonblocking follow-up: reported (including drift), never failed.
//   - `gap` rows are outside v1.0 and not in scope.
//   - The verdict is `pass` only for the live-only scope. It is never a full-inventory claim.
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FAMILIES } from "./adobe-compat-rows.mjs";
import { compareToBaseline, summarize } from "../probes/adobe-compatibility/hosted-pair/compare.mjs";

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

// Two shipped, row-specific evidence paths. The caller never picks pointers or fields.
//
// 1. Fixture-backed rows (FIXTURE_ROWS): the retained request/response is compared whole against the live
//    one with the governed hosted-pair comparator (compareToBaseline); its masks and incomparable
//    identity/state classes are unchanged, so a changed payload or response is drift even at HTTP 200.
// 2. Fixtureless live-only rows (FACT_ROWS): the row's behavior is a vendor-side fact that no capture holds
//    (Launch bridge, Assurance session, Audience Manager effect, downstream report). The fact must be
//    supplied as an explicitly labelled OWNER ATTESTATION bound by sha256 to a supporting live capture whose
//    traffic passes the row's supporting check. The supporting traffic alone is never the fact: without the
//    attestation the row stays unchecked. Attestations are never presented as machine-derived proof.
export const FIXTURE_ROWS = Object.freeze({
  "C-03": { fixture: "test/fixtures/adobe-capture/s3-base.json", select: { method: "POST", pathSuffix: "/ee/v1/interact" } },
});

const has = (r, f) => r && r.status === 200 && !r.failure && r[f] !== undefined;
const interactOk = (reqs) => reqs.some((r) => r && r.method === "POST" && /\/interact$/.test(new URL(r.url).pathname) && r.status === 200 && !r.failure);
export const FACT_ROWS = Object.freeze({
  "A-11": { fact: "launch-extension-bridge-wired", supporting: (reqs) => interactOk(reqs) && reqs.some((r) => has(r, "url") && r.resource_type === "script"), need: "a successful script request and a successful interact POST" },
  "A-13": { fact: "assurance-session-received-events", supporting: (reqs) => interactOk(reqs) && reqs.some((r) => JSON.stringify([r.url, r.request_headers]).includes("adobeAepValidationToken")), need: "a successful interact POST and an outbound adobeAepValidationToken" },
  "DS-12": { fact: "audience-manager-url-destination-effect", supporting: (reqs) => interactOk(reqs), need: "a successful interact POST" },
  "DS-02": { fact: "downstream-report-observed", supporting: (reqs) => interactOk(reqs), need: "a successful interact POST" },
});

const readCapture = (path, label) => {
  const text = readFileSync(path, "utf8");
  const doc = JSON.parse(text);
  need(doc && doc.schema === SCHEMA && Array.isArray(doc.requests) && doc.capture && typeof doc.capture === "object", `${label}: not an ${SCHEMA} document with capture and requests`);
  return { text, doc };
};

// Exactly one complete, non-failed request; ambiguity, truncation or a null body is refused, never matched.
function selectRequest(doc, select, label) {
  const hits = doc.requests.filter((r) => r && r.method === select.method && new URL(r.url).pathname.endsWith(select.pathSuffix));
  need(hits.length === 1, `${label}: expected exactly one ${select.method} ${select.pathSuffix} request, found ${hits.length}`);
  const r = hits[0];
  need(!r.failure && typeof r.status === "number", `${label}: request failed or has no status`);
  need(!r.request_body_truncated && !r.response_body_truncated, `${label}: request or response body is truncated`);
  need(r.request_body != null && r.response_body != null && r.request_headers && r.response_headers, `${label}: request or response content is missing`);
  return r;
}

// Governed whole-wire comparison. Incomparable identity/state fields stay visible and are not treated as drift.
function wireDrift(fixtureReq, liveReq) {
  const cmp = compareToBaseline(fixtureReq, {
    url: liveReq.url, method: liveReq.method, headers: liveReq.request_headers, body: liveReq.request_body,
    status: liveReq.status, response_headers: liveReq.response_headers, response_body: liveReq.response_body,
  });
  const bad = (d) => d.different.length + d.malformed.length;
  const drift = cmp.request.method !== "identical" || cmp.response.status !== "identical"
    || bad(cmp.request.url) + bad(cmp.request.headers) + bad(cmp.request.body) + bad(cmp.response.headers) + bad(cmp.response.body) > 0;
  const { note: _note, ...counts } = summarize(cmp);
  const summary = { ...counts, note: drift ? "DRIFT detected; incomparable identity/state fields are unknown, not equal; not a parity claim" : "drift: none among comparable fields; incomparable identity/state fields are unknown, not equal; not a parity claim" };
  const parts = [summary.request.url, summary.request.headers, summary.request.body, summary.response.headers, summary.response.body];
  const unknown = parts.reduce((n, d) => n + d.incomparable, 0);
  return { drift, summary, unknown };
}

const corpusHashes = () => {
  const dir = join(ROOT, CORPUS);
  return new Set(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => createHash("sha256").update(readFileSync(join(dir, f))).digest("hex")));
};

/**
 * observations: array of { id, live: { file, sha256 }, attestation? }. The live file is a capture from the owner's live
 * run: hash-pinned, outside the retained corpus and not byte-identical to any fixture.
 * Fixture-backed rows also need the same capture state and a distinct recording. Fact rows take an attestation
 * { fact, value: boolean, source: "owner-attestation", attested_by, attested_at, artifact_sha256 } whose
 * artifact_sha256 must equal live.sha256; a missing attestation leaves the row unchecked.
 */
export function evaluateReleaseCheck({ rows, observations = [], baseDir = ROOT }) {
  need(Array.isArray(observations), "observations must be an array");
  const byId = new Map(rows.map((r) => [r.id, r]));
  const items = liveOnlyItems(rows);
  const matched = [];
  const drift = [];
  const followUpDrift = new Set();
  const seen = new Set();
  const awaiting = new Map();
  const evidence = [];
  let corpus;

  for (const o of observations) {
    need(o && typeof o === "object" && byId.has(o.id), `observation names an unknown row: ${o && o.id}`);
    const row = byId.get(o.id);
    need(row.status !== "gap", `observation names a gap row (outside v1.0): ${o.id}`);
    need(!seen.has(o.id), `row ${o.id} observed more than once (each row is checked once)`);
    const fixtureRow = FIXTURE_ROWS[o.id];
    const factRow = FACT_ROWS[o.id];
    need(fixtureRow || factRow, `row ${o.id} has no shipped evidence path; it cannot be checked and stays unchecked`);
    need(o.live && typeof o.live.file === "string" && typeof o.live.sha256 === "string", `observation ${o.id} needs live.file and live.sha256`);
    seen.add(o.id);

    const livePath = resolve(baseDir, o.live.file);
    need(!livePath.startsWith(join(ROOT, CORPUS) + sep), `observation ${o.id}: live file is inside the retained corpus`);
    const live = readCapture(livePath, `${o.id} live`);
    const liveHash = createHash("sha256").update(live.text).digest("hex");
    need(liveHash === o.live.sha256, `observation ${o.id}: live sha256 does not match the file`);
    corpus ??= corpusHashes();
    need(!corpus.has(liveHash), `observation ${o.id}: live file is byte-identical to a retained fixture`);
    need(live.doc.capture.recording_id, `observation ${o.id}: live capture has no recording id`);

    let ok;
    if (fixtureRow) {
      need(row.fixtures.includes(fixtureRow.fixture), `row ${o.id}: fixture ${fixtureRow.fixture} is not a retained fixture of the row`);
      const fixture = readCapture(join(ROOT, fixtureRow.fixture), `${o.id} fixture`);
      need(live.doc.capture.state === fixture.doc.capture.state, `observation ${o.id}: live capture state ${live.doc.capture.state} is not the fixture's state ${fixture.doc.capture.state}`);
      need(live.doc.capture.recording_id !== fixture.doc.capture.recording_id, `observation ${o.id}: live capture is not a distinct recording`);
      const w = wireDrift(selectRequest(fixture.doc, fixtureRow.select, `${o.id} fixture`), selectRequest(live.doc, fixtureRow.select, `${o.id} live`));
      ok = !w.drift;
      evidence.push({
        id: o.id, basis: "machine-compared",
        drift: w.drift,
        statement: `${w.drift ? "DRIFT detected among comparable fields (see comparison)" : "no drift among comparable fields"}${w.unknown ? `; ${w.unknown} incomparable identity/state field(s) are unknown, not equal` : ""}`,
        unknown: w.unknown, comparison: w.summary,
      });
    } else {
      need(factRow.supporting(live.doc.requests), `observation ${o.id}: supporting capture lacks ${factRow.need}`);
      const a = o.attestation;
      if (a === undefined) { awaiting.set(o.id, `supporting traffic valid; the ${factRow.fact} fact has no attestation`); continue; }
      need(a && typeof a === "object" && a.source === "owner-attestation" && a.fact === factRow.fact && typeof a.value === "boolean"
        && typeof a.attested_by === "string" && a.attested_by && typeof a.attested_at === "string" && !Number.isNaN(Date.parse(a.attested_at)),
      `observation ${o.id}: attestation must be an owner-attestation of fact ${factRow.fact} with a boolean value, attested_by and attested_at`);
      need(a.artifact_sha256 === liveHash, `observation ${o.id}: attestation is not bound to the supporting capture sha256`);
      ok = a.value;
      evidence.push({
        id: o.id, basis: "owner-attested", fact: a.fact, value: a.value, attested_by: a.attested_by, attested_at: a.attested_at,
        artifact_sha256: a.artifact_sha256,
        statement: `owner attestation, not machine-compared; the supporting capture is proxy-only and does not prove ${factRow.fact}`,
      });
    }
    if (ok) matched.push(o.id);
    else if (FOLLOW_UP_IDS.has(o.id)) followUpDrift.add(o.id);
    else drift.push(o.id);
  }

  const followUps = items.filter((i) => i.followUp).map((i) => ({
    id: i.id, name: i.name, drift: followUpDrift.has(i.id), reason: "downstream reporting, nonblocking follow-up (ADR-0039 point 6)",
  }));
  const unchecked = items.filter((i) => !i.followUp && (!seen.has(i.id) || awaiting.has(i.id))).map((i) => ({ id: i.id, name: i.name, ...(awaiting.has(i.id) && { reason: awaiting.get(i.id) }) }));
  const verdict = drift.length ? "fail" : unchecked.length ? "incomplete" : "pass";
  return {
    verdict,
    drift: drift.map((id) => ({ id })),
    unchecked,
    matched,
    evidence,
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
    ...r.evidence.map((e) => (e.basis === "machine-compared"
      ? `evidence ${e.id}: machine-compared; ${e.statement}`
      : `evidence ${e.id}: owner-attested (${e.attested_by}, ${e.attested_at}, capture sha256 ${e.artifact_sha256}); fact ${e.fact}=${e.value}; ${e.statement}`)),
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
