// 071-56: content bindings for the offline-replay evidence. The runner records them when it executes the
// replays; the acceptance checker recomputes them and fails an accepted row whose evidence went stale.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export const EVIDENCE_DIR = "docs/delivery/offline-replay-evidence";
export const EVIDENCE = `${EVIDENCE_DIR}/evidence.json`;
export const GUARD_FILES = ["test/helpers/offline-guard.js", "test/helpers/offline-setup.js", "test/helpers/offline-evidence.js", "vitest.offline.config.js", "rig/adobe-b1-replay.mjs"];
export const PRODUCT_DIRS = ["adapters", "core", "connectors", "drivers", "contracts", "rig"];
// Report metadata, not loaded by any offline replay (exact paths, no globs).
export const PRODUCT_EXCLUDE = ["rig/adobe-compat-rows.mjs"];
export const FIXTURES_DIR = "test/fixtures/adobe-capture";

export const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const fileHash = (root, f) => sha256(readFileSync(join(root, f)));

function walk(root, dir) {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((d) => {
    const p = `${dir}/${d.name}`;
    return d.isDirectory() ? walk(root, p) : [p];
  }).sort();
}

const combine = (root, files) => sha256(files.map((f) => `${f}:${fileHash(root, f)}`).join("\n"));

export const treeSha = (root) => execFileSync("git", ["rev-parse", "HEAD^{tree}"], { cwd: root, encoding: "utf8" }).trim();

/** Hashes of everything an offline replay result depends on besides the test files themselves. */
export function computeBindings(root, testFiles) {
  const product = execFileSync("git", ["ls-files", ...PRODUCT_DIRS], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean).filter((f) => !f.startsWith("rig/out/") && !PRODUCT_EXCLUDE.includes(f)).sort();
  return {
    testFiles: Object.fromEntries(testFiles.map((f) => [f, fileHash(root, f)])),
    fixturesSha256: combine(root, walk(root, FIXTURES_DIR)),
    guardSha256: combine(root, GUARD_FILES),
    productSha256: combine(root, product),
  };
}

const rel = (root, p) => p.replace(root, "").replace(/^\//, "");

/** Ledgers keyed by test-file basename, with vitest's " > " separators folded to the JSON report's fullName spacing. */
export function readLedgers(evDir) {
  const dir = join(evDir, "ledger");
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => [f.replace(/\.json$/, ""), Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(dir, f), "utf8")).tests).map(([k, v]) => [k.replaceAll(" > ", " "), v]))]));
}

/** sha256 of every ledger file, bound into evidence.json. */
export function ledgerHashes(evDir) {
  const dir = join(evDir, "ledger");
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => [f, sha256(readFileSync(join(dir, f)))]));
}

/** The evidence tests[] derived only from the vitest JSON report and the guard ledgers. */
export function buildTests(root, report, ledgers) {
  return report.testResults.flatMap((f) => f.assertionResults.map((a) => {
    const led = ledgers[rel(root, f.name).split("/").pop()]?.[a.fullName];
    return { file: rel(root, f.name), fullName: a.fullName, title: a.title, status: a.status, nonFixtureRequests: led?.total ?? null, syntheticFulfils: led?.fulfils?.synthetic ?? null };
  }));
}

/** Tamper check: the report hash, the ledger hashes, and tests[] rebuilt from them must match evidence.json. */
export function verifyEvidenceFiles(root, ev) {
  const evDir = join(root, EVIDENCE_DIR);
  const errs = [];
  const reportPath = join(evDir, "vitest-report.json");
  if (!existsSync(reportPath)) return ["evidence: vitest-report.json is missing"];
  const raw = readFileSync(reportPath);
  if (sha256(raw) !== ev.reportSha256) errs.push("evidence tampered: vitest-report.json hash != reportSha256");
  if (!ev.ledgerSha256) errs.push("evidence lacks ledgerSha256");
  else {
    const now = existsSync(join(evDir, "ledger")) ? ledgerHashes(evDir) : {};
    if (JSON.stringify(now) !== JSON.stringify(ev.ledgerSha256)) errs.push("evidence tampered: ledger files differ from ledgerSha256");
  }
  const rebuilt = buildTests(root, JSON.parse(raw), readLedgers(evDir));
  if (JSON.stringify(rebuilt) !== JSON.stringify(ev.tests)) errs.push("evidence tampered: tests[] does not equal the list rebuilt from the report and ledgers");
  return errs;
}
