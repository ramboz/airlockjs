// Spec 070-04: checkout and fixture input check for the offline preflight runner.
//   node rig/adobe-demo-preflight-check.mjs --expect-commit <40-hex>
// SDK-free and check-only: it runs fixed Git calls, hashes the committed fixture, and prints one
// safe JSON receipt. The receipt is never launch authority; it grants and proves nothing else.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURE_SHA256, checkFixture, checkGit } from "./adobe-demo-preflight.mjs";

const FIXTURE_PATH = "test/fixtures/adobe-capture/s10-base.json";
const NULL_DEVICE = "/dev/null";
// --no-replace-objects: the named commit's own objects are used even when local replacement refs exist.
const GIT_ARGS = ["--no-replace-objects", "-c", "core.fsmonitor=false", "-c", `core.hooksPath=${NULL_DEVICE}`, "-c", `core.excludesFile=${NULL_DEVICE}`];
// An allowlist built from scratch: nothing else from the parent environment reaches Git.
const gitEnv = () => ({ PATH: process.env.PATH || "", HOME: NULL_DEVICE, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: NULL_DEVICE, GIT_OPTIONAL_LOCKS: "0", GIT_ALLOW_PROTOCOL: "" });

class Stop extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

const git = (args, { input, binary = false } = {}) =>
  execFileSync("git", [...GIT_ARGS, ...args], { env: gitEnv(), input, encoding: binary ? "buffer" : "utf8", stdio: ["pipe", "pipe", "ignore"], timeout: 20000, maxBuffer: 64 * 1024 * 1024 });

/** Runs one Git step; any failure becomes the given reason. Output is returned, never reported. */
const step = (reason, args, opts) => {
  try {
    return git(args, opts);
  } catch {
    throw new Stop(reason);
  }
};

const parseArgs = (argv) => {
  if (argv.length !== 2 || argv[0] !== "--expect-commit" || !/^[0-9a-f]{40}$/.test(argv[1])) throw new Stop("bad-argument");
  return argv[1];
};

const inspect = (expected) => {
  const progress = {};
  try {
    const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
    let cwdReal;
    try {
      cwdReal = realpathSync(process.cwd());
    } catch {
      throw new Stop("wrong-root");
    }
    if (cwdReal !== root) throw new Stop("wrong-root");
    let top;
    try {
      top = realpathSync(step("wrong-root", ["rev-parse", "--show-toplevel"]).trim());
    } catch (e) {
      throw e instanceof Stop ? e : new Stop("wrong-root");
    }
    if (top !== root) throw new Stop("wrong-root");

    const head = step("git-error", ["rev-parse", "--verify", "HEAD"]).trim();
    if (!/^[0-9a-f]{40}$/.test(head)) throw new Stop("git-error");
    if (head !== expected) throw new Stop("commit-mismatch");
    progress.commit = head;

    const porcelain = step("git-error", ["status", "--porcelain=v1", "--untracked-files=all"]);
    if (!checkGit({ revision: head, porcelain, runnerRevision: head }).ok) throw new Stop("tree-dirty");

    const kind = step("git-error", ["cat-file", "--batch-check=%(objecttype)"], { input: `${head}:${FIXTURE_PATH}\n` }).trim();
    if (kind !== "blob") {
      if (kind === "" || (!kind.endsWith(" missing") && !["tree", "commit", "tag"].includes(kind))) throw new Stop("git-error");
      throw new Stop("fixture-missing");
    }
    const committed = step("git-error", ["cat-file", "blob", `${head}:${FIXTURE_PATH}`], { binary: true });

    let disk;
    try {
      disk = readFileSync(join(root, FIXTURE_PATH));
    } catch {
      throw new Stop("disk-differs");
    }
    if (!committed.equals(disk)) throw new Stop("disk-differs");

    const digest = createHash("sha256").update(committed).digest("hex");
    if (digest !== FIXTURE_SHA256) throw new Stop("hash-differs");
    progress.fixtureSha256 = digest;

    let manifest;
    try {
      manifest = JSON.parse(committed.toString("utf8")).manifest;
    } catch {
      throw new Stop("shape-invalid");
    }
    const fixture = checkFixture({ sha256: digest, manifest });
    if (!fixture.ok) throw new Stop("shape-invalid");
    const { viewport, screen, locale } = fixture.contextOptions;
    progress.contextOptions = { viewport: { width: viewport.width, height: viewport.height }, screen: { width: screen.width, height: screen.height }, locale };
    return { ok: true, ...progress };
  } catch (e) {
    return { ok: false, reason: e instanceof Stop ? e.reason : "git-error", ...progress };
  }
};

/** Fixed projection: only these fields can ever reach stdout. */
const receipt = (r) => {
  const out = { check: "preflight-input", ok: r.ok };
  if (r.commit) out.commit = r.commit;
  if (r.fixtureSha256) out.fixtureSha256 = r.fixtureSha256;
  if (r.contextOptions) out.contextOptions = r.contextOptions;
  out.launchAuthority = false;
  if (!r.ok) out.reason = r.reason;
  return out;
};

let result;
try {
  result = inspect(parseArgs(process.argv.slice(2)));
} catch (e) {
  result = { ok: false, reason: e instanceof Stop ? e.reason : "git-error" };
}
process.stdout.write(`${JSON.stringify(receipt(result))}\n`);
process.exitCode = result.ok ? 0 : 1;
