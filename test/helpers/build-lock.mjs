// Cross-process lock for the demo build outputs (demos/eds-target/.min and scripts/).
// Parallel test files each rebuild them, and concurrent builds clobber one another.
//
// The lock is a file that already holds its owner's pid when it appears: the pid goes to a unique temp file and
// linkSync() publishes it atomically (EEXIST means held), so there is no empty or half-written state to misread.
// It is scoped to one checkout, so unrelated worktrees never wait on each other. A lock is stale only when its owner
// process is gone. Reclaiming runs under a second lock of the same kind, with a re-check inside it, so two waiters
// never both remove a lock (or remove one a third waiter has just taken).
// Known limit: if the wrapper is SIGKILLed its child may still be building while the lock already looks stale.
import { createHash, randomBytes } from "node:crypto";
import { linkSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const lockPathFor = (checkout) => join(tmpdir(), `airlock-eds-target-build-${createHash("sha256").update(checkout).digest("hex").slice(0, 12)}.lock`);

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
};

const tryLock = (path) => {
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString("hex")}`;
  writeFileSync(tmp, String(process.pid));
  try {
    linkSync(tmp, path);
    return true;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    return false;
  } finally {
    rmSync(tmp, { force: true });
  }
};

const ownerOf = (path) => {
  try { return Number(readFileSync(path, "utf8")); } catch { return null; }
};

const isStale = (path) => {
  // Only a readable pid of a dead process is stale; an unreadable or malformed file is never ours, so it is left alone.
  const pid = ownerOf(path);
  return Number.isInteger(pid) && pid > 0 && !alive(pid);
};

export const reclaim = (lock) => {
  const guard = `${lock}.reclaim`;
  if (!tryLock(guard)) {
    if (isStale(guard)) rmSync(guard, { force: true });
    return;
  }
  try { if (isStale(lock)) rmSync(lock, { force: true }); } finally { releaseIfOwned(guard); }
};

const releaseIfOwned = (path) => {
  if (ownerOf(path) === process.pid) rmSync(path, { force: true });
};

export const acquire = async (lock, { pollMs = 100 } = {}) => {
  for (;;) {
    if (tryLock(lock)) return;
    if (isStale(lock)) reclaim(lock);
    await sleep(pollMs);
  }
};

export const release = (lock) => releaseIfOwned(lock);
