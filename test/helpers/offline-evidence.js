// 071-56: content bindings for the offline-replay evidence. The runner records them when it executes the
// replays; the acceptance checker recomputes them and fails an accepted row whose evidence went stale.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { isAbsolute, join } from "node:path";

// f-3 (D2): the hub-ON run (AIRLOCK_REPLAY_HUB=1) records its own baseline next to the flag-off one, which stays the default bar.
export const EVIDENCE_DIR = process.env.AIRLOCK_REPLAY_HUB === "1" ? "docs/delivery/offline-replay-evidence-hub" : "docs/delivery/offline-replay-evidence";
export const EVIDENCE = `${EVIDENCE_DIR}/evidence.json`;
export const GUARD_FILES = ["test/helpers/offline-guard.js", "test/helpers/offline-setup.js", "test/helpers/offline-evidence.js", "vitest.offline.config.js", "rig/adobe-b1-replay.mjs", "test/helpers/airlock-sink.js"];
export const PRODUCT_DIRS = ["adapters", "core", "connectors", "drivers", "contracts", "rig"];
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
  const product = execFileSync("git", ["ls-files", ...PRODUCT_DIRS], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean).filter((f) => !f.startsWith("rig/out/")).sort();
  return {
    testFiles: Object.fromEntries(testFiles.map((f) => [f, fileHash(root, f)])),
    fixturesSha256: combine(root, walk(root, FIXTURES_DIR)),
    guardSha256: combine(root, GUARD_FILES),
    productSha256: combine(root, product),
  };
}

// Reports record absolute paths from the checkout that ran them; resolve to the git-tracked repo-relative file under this root.
// Outside a git repo (synthetic roots) existence on disk stands in for tracking.
function trackedPaths(root) {
  try {
    return new Set(execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean));
  } catch {
    return null;
  }
}

const makeRel = (root) => {
  const tracked = trackedPaths(root);
  const known = (s) => (tracked ? tracked.has(s) : existsSync(join(root, s)));
  return (p) => {
    if (!isAbsolute(p)) return p;
    const parts = p.split("/");
    const underRoot = p.startsWith(`${root}/`) ? p.slice(root.length + 1) : null;
    if (underRoot !== null && known(underRoot)) return underRoot;
    for (let i = 1; i < parts.length; i++) {
      const s = parts.slice(i).join("/");
      if (known(s)) return s;
    }
    return underRoot ?? p.replace(/^\//, "");
  };
};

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
  const rel = makeRel(root);
  return report.testResults.flatMap((f) => f.assertionResults.map((a) => {
    const led = ledgers[rel(f.name).split("/").pop()]?.[a.fullName];
    return { file: rel(f.name), fullName: a.fullName, title: a.title, status: a.status, nonFixtureRequests: led?.total ?? null, syntheticFulfils: led?.fulfils?.synthetic ?? null };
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
