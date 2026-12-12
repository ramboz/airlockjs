// 071-56: content bindings for the offline-replay evidence. The runner records them when it executes the
// replays; the acceptance checker recomputes them and fails an accepted row whose evidence went stale.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export const EVIDENCE_DIR = "docs/delivery/offline-replay-evidence";
export const EVIDENCE = `${EVIDENCE_DIR}/evidence.json`;
export const GUARD_FILES = ["test/helpers/offline-guard.js", "test/helpers/offline-setup.js", "test/helpers/offline-evidence.js", "vitest.offline.config.js", "rig/adobe-b1-replay.mjs"];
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
