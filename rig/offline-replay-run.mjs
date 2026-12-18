// 071-56: execute the offline replays and record the evidence.
//   AIRLOCK_ALLOY_BUNDLE=<pinned bundle on disk> node rig/offline-replay-run.mjs
// Runs vitest headless under vitest.offline.config.js (every request guarded, nothing downloaded), then
// writes docs/delivery/offline-replay-evidence/{vitest-report.json,ledger/*.json,evidence.json}.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVIDENCE, EVIDENCE_DIR, buildTests, computeBindings, ledgerHashes, readLedgers, sha256, treeSha } from "../test/helpers/offline-evidence.js";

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
  "test/adobe-071-60-row-replays.test.js",
  "test/adobe-071-61-row-replays.test.js",
  "test/adobe-071-62-row-replays.test.js",
  "test/adobe-071-63-row-replays.test.js",
  "test/adobe-071-64-row-replays.test.js",
  "test/adobe-071-65-row-replays.test.js",
  "test/adobe-071-66-row-replays.test.js",
  "test/adobe-071-71-sink-request-batch-1.test.js",
  "test/adobe-071-72-sink-request-batch-2.test.js",
  "test/adobe-071-73-sink-response-batch.test.js",
  "test/adobe-071-74-sink-remainder.test.js",
  "test/adobe-071-83-chamber-hook.test.js",
  "test/adobe-071-84-link-filters.test.js",
  "test/adobe-071-85-debug.test.js",
  "test/adobe-071-86-default-consent.test.js",
  "test/adobe-071-87-edge-base-path.test.js",
  "test/adobe-071-100-edge-domain.test.js",
  "test/adobe-071-103-stale-consent-hash.test.js",
  "test/adobe-071-90-owner-decision-rows.test.js",
  "test/adobe-071-93-or2-replay.test.js",
  "test/adobe-071-95-pending-boot-replay.test.js",
  "test/adobe-071-125-two-consent-standards-replay.test.js",
  "test/adobe-071-109-network-failure.test.js",
  "test/adobe-071-97-config-overrides-requests.test.js",
  "test/adobe-071-119-get-identity-overrides.test.js",
  "test/adobe-071-120-get-identity-null-namespace.test.js",
  "test/adobe-071-98-id-migration.test.js",
  "test/adobe-071-110-subscribe-ruleset-items.test.js",
  "test/adobe-071-104-click-collection-storage.test.js",
  "test/adobe-071-99-debug-followups.test.js",
  "test/adobe-071-102-referrer.test.js",
  "test/adobe-071-101-per-call-fields.test.js",
  "test/adobe-071-111-click-failure-logged.test.js",
  "test/adobe-071-105-personalization-options.test.js",
  "test/adobe-072-03-action-replays.test.js",
  "test/adobe-071-118-stored-click-page-name.test.js",
  "test/adobe-071-114-apex-probe.test.js",
  "test/adobe-071-113-assurance-validation.test.js",
  "test/adobe-071-115-org-cookie-names.test.js",
  "test/adobe-071-116-prehiding-request.test.js",
  "test/adobe-071-117-target-migration-cookies.test.js",
  "test/adobe-071-121-identity-cookie-not-found.test.js",
  "test/adobe-071-122-corrupt-ecid-cookie.test.js",
  "test/adobe-071-123-id-sync-failure.test.js",
];

if (!process.env.AIRLOCK_ALLOY_BUNDLE) throw new Error("set AIRLOCK_ALLOY_BUNDLE to the pinned bundle on disk; the run never downloads");
const dirty = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
if (dirty) throw new Error(`the tested tree must be committed; dirty tracked files:\n${dirty}`);

const evDir = join(ROOT, EVIDENCE_DIR);
// Only the generated files are replaced: the hand-written run-record-*.md files in the same directory must survive a rerun.
rmSync(join(evDir, "ledger"), { recursive: true, force: true });
rmSync(join(evDir, "vitest-report.json"), { force: true });
mkdirSync(join(evDir, "ledger"), { recursive: true });
const report = join(evDir, "vitest-report.json");
const command = `AIRLOCK_REAL_CHROMIUM=1 npx vitest run ${REPLAY_FILES.join(" ")} --config vitest.offline.config.js --reporter=json --outputFile=${EVIDENCE_DIR}/vitest-report.json`;
const run = spawnSync("npx", ["vitest", "run", ...REPLAY_FILES, "--config", "vitest.offline.config.js", "--reporter=json", `--outputFile=${report}`], {
  cwd: ROOT,
  stdio: "inherit",
  env: { ...process.env, AIRLOCK_OFFLINE: "1", AIRLOCK_REAL_CHROMIUM: "1", AIRLOCK_OFFLINE_LEDGER_DIR: join(evDir, "ledger") },
});

const json = JSON.parse(readFileSync(report, "utf8"));
const tests = buildTests(ROOT, json, readLedgers(evDir));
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
  ledgerSha256: ledgerHashes(evDir),
  bindings: computeBindings(ROOT, files),
  totals: { passed: tests.filter((t) => t.status === "passed").length, failed: tests.filter((t) => t.status === "failed").length, skipped: tests.filter((t) => t.status !== "passed" && t.status !== "failed").length },
  tests,
};
writeFileSync(join(ROOT, EVIDENCE), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`evidence: ${JSON.stringify(evidence.totals)} tree ${evidence.tree}`);
