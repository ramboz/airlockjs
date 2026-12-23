// Cross-process lock for the demo build outputs (demos/eds-target/.min and scripts/).
// Parallel test files each rebuild them, and concurrent builds clobber one another.
// The lock is a directory holding its owner's pid; it is scoped to one checkout, so unrelated worktrees never wait on each other.
// A lock is stale only when its owner process is gone. Reclaiming happens under a second short-lived mutex so that two
// waiters can never both remove the lock (and so never remove a lock a third waiter has just taken).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UNOWNED_GRACE_MS = 10000;

export const lockPathFor = (checkout) => join(tmpdir(), `airlock-eds-target-build-${createHash("sha256").update(checkout).digest("hex").slice(0, 12)}.lock`);

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
};

const stale = (lock) => {
  let pid;
  try { pid = Number(readFileSync(join(lock, "pid"), "utf8")); } catch {
    // The owner has made the directory but not yet written its pid.
    try { return Date.now() - statSync(lock).mtimeMs > UNOWNED_GRACE_MS; } catch { return false; }
  }
  return !Number.isInteger(pid) || pid <= 0 || !alive(pid);
};

const reclaim = (lock) => {
  const guard = `${lock}.reclaim`;
  try { mkdirSync(guard); } catch (e) {
    if (e.code !== "EEXIST") throw e;
    try { if (Date.now() - statSync(guard).mtimeMs > UNOWNED_GRACE_MS) rmSync(guard, { recursive: true, force: true }); } catch { /* gone */ }
    return;
  }
  try { if (stale(lock)) rmSync(lock, { recursive: true, force: true }); } finally { rmSync(guard, { recursive: true, force: true }); }
};

export const acquire = async (lock, { pollMs = 100 } = {}) => {
  for (;;) {
    try {
      mkdirSync(lock);
      writeFileSync(join(lock, "pid"), String(process.pid));
      return;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    if (stale(lock)) reclaim(lock);
    else await sleep(pollMs);
  }
};

export const release = (lock) => rmSync(lock, { recursive: true, force: true });
