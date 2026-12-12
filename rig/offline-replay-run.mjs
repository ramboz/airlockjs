// 071-56: execute the offline replays and record the evidence.
//   AIRLOCK_ALLOY_BUNDLE=<pinned bundle on disk> node rig/offline-replay-run.mjs
// Runs vitest headless under vitest.offline.config.js (every request guarded, nothing downloaded), then
// writes docs/delivery/offline-replay-evidence/{vitest-report.json,ledger/*.json,evidence.json}.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVIDENCE, EVIDENCE_DIR, computeBindings, sha256, treeSha } from "../test/helpers/offline-evidence.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const REPLAY_FILES = [
  "test/adobe-064-34-consent-refusal-chromium.test.js",
  "test/adobe-069-01-handle-results-chromium.test.js",
  "test/adobe-069-02-datalayer-chromium.test.js",
  "test/adobe-b1-replay.test.js",
  "test/adobe-b2-egress.test.js",
  "test/adobe-b3-commands.test.js",
  "test/adobe-b4-personalization.test.js",
  "test/adobe-b5-martech.test.js",
  "test/adobe-b6-surface.test.js",
  "test/adobe-h1-host-command.test.js",
  "test/adobe-storage-grant.test.js",
  "test/adobe-071-56-offline-guard.test.js",
];

if (!process.env.AIRLOCK_ALLOY_BUNDLE) throw new Error("set AIRLOCK_ALLOY_BUNDLE to the pinned bundle on disk; the run never downloads");
const dirty = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
if (dirty) throw new Error(`the tested tree must be committed; dirty tracked files:\n${dirty}`);

const evDir = join(ROOT, EVIDENCE_DIR);
rmSync(evDir, { recursive: true, force: true });
mkdirSync(join(evDir, "ledger"), { recursive: true });
const report = join(evDir, "vitest-report.json");
const command = `AIRLOCK_REAL_CHROMIUM=1 npx vitest run ${REPLAY_FILES.join(" ")} --config vitest.offline.config.js --reporter=json --outputFile=${EVIDENCE_DIR}/vitest-report.json`;
const run = spawnSync("npx", ["vitest", "run", ...REPLAY_FILES, "--config", "vitest.offline.config.js", "--reporter=json", `--outputFile=${report}`], {
  cwd: ROOT,
  stdio: "inherit",
  env: { ...process.env, AIRLOCK_REAL_CHROMIUM: "1", AIRLOCK_OFFLINE_LEDGER_DIR: join(evDir, "ledger") },
});

const json = JSON.parse(readFileSync(report, "utf8"));
const rel = (p) => p.replace(`${ROOT}`, "").replace(/^\//, "");
const ledgers = Object.fromEntries(readdirSync(join(evDir, "ledger")).map((f) => [f.replace(/\.json$/, ""), Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(evDir, "ledger", f), "utf8")).tests).map(([k, v]) => [k.replaceAll(" > ", " "), v]))]));
const tests = json.testResults.flatMap((f) => f.assertionResults.map((a) => ({
  file: rel(f.name),
  fullName: a.fullName,
  title: a.title,
  status: a.status,
  nonFixtureRequests: (ledgers[rel(f.name).split("/").pop()]?.[a.fullName]?.total) ?? null,
  syntheticFulfils: (ledgers[rel(f.name).split("/").pop()]?.[a.fullName]?.fulfils?.synthetic) ?? null,
})));
const files = [...new Set(tests.map((t) => t.file))].sort();
const evidence = {
  schema: "airlock.offline-replay-evidence.v1",
  decision: { record: "docs/decisions/owner-decision-offline-chromium.md", sha256: "0f2de15b9f4822c3627ecdbd90f993ad97b39de5a59294e3d83b185f9350888f" },
  head: spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim(),
  tree: treeSha(ROOT),
  command,
  vitestExit: run.status,
  reportSha256: sha256(readFileSync(report)),
  alloyBundleSha256: sha256(readFileSync(process.env.AIRLOCK_ALLOY_BUNDLE)),
  bindings: computeBindings(ROOT, files),
  totals: { passed: tests.filter((t) => t.status === "passed").length, failed: tests.filter((t) => t.status === "failed").length, skipped: tests.filter((t) => t.status !== "passed" && t.status !== "failed").length },
  tests,
};
writeFileSync(join(ROOT, EVIDENCE), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`evidence: ${JSON.stringify(evidence.totals)} tree ${evidence.tree}`);
