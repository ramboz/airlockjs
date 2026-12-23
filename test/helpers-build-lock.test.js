// 072-08 R73/R77: the cross-process lock that serializes demo builds in tests.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { acquire, lockPathFor, reclaim, release } from "./helpers/build-lock.mjs";

const HERE = import.meta.dirname;
const HELPER = resolve(HERE, "helpers/locked-node.mjs");
const LOCK_MOD = resolve(HERE, "helpers/build-lock.mjs");
const tmp = () => mkdtempSync(join(tmpdir(), "bl-test-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const deadPid = () => { const p = spawn("node", ["-e", "0"]); return new Promise((r) => p.on("close", () => r(p.pid))); };
const closed = (p) => new Promise((r) => p.on("close", (code) => r(code)));

describe("build lock", () => {
  it("is scoped per checkout, not machine-wide", () => {
    expect(lockPathFor("/a/worktree-1")).not.toBe(lockPathFor("/a/worktree-2"));
    expect(lockPathFor("/a/worktree-1")).toBe(lockPathFor("/a/worktree-1"));
  });

  it("never exposes an empty owner file: a live lock is not stolen", async () => {
    const lock = join(tmp(), "l");
    writeFileSync(lock, ""); // what the old create-then-fill scheme showed a waiter mid-write
    const winner = await Promise.race([acquire(lock, { pollMs: 10 }).then(() => "took"), sleep(300).then(() => "waited")]);
    expect(winner).toBe("waited");
  });

  it("publishes the pid atomically with the lock", async () => {
    const lock = join(tmp(), "l");
    await acquire(lock, { pollMs: 10 });
    expect(readFileSync(lock, "utf8")).toBe(String(process.pid));
    release(lock);
    expect(existsSync(lock)).toBe(false);
  });

  it("release leaves a lock another process owns", async () => {
    const lock = join(tmp(), "l");
    writeFileSync(lock, String(process.ppid));
    release(lock);
    expect(existsSync(lock)).toBe(true);
  });

  it("reclaims a lock whose owner died, with no timed window", async () => {
    const lock = join(tmp(), "l");
    writeFileSync(lock, String(await deadPid()));
    await acquire(lock, { pollMs: 10 });
    expect(readFileSync(lock, "utf8")).toBe(String(process.pid));
    release(lock);
  });

  it("does not take a lock held by a live owner", async () => {
    const lock = join(tmp(), "l");
    writeFileSync(lock, String(process.ppid));
    const waiter = acquire(lock, { pollMs: 10 });
    const winner = await Promise.race([waiter.then(() => "took"), sleep(300).then(() => "waited")]);
    expect(winner).toBe("waited");
    writeFileSync(lock, String(await deadPid())); // let the pending waiter finish so it does not poll forever
    await waiter;
    release(lock);
  });

  it("reclaim re-checks under its guard and keeps a lock that a live owner now holds", () => {
    const lock = join(tmp(), "l");
    writeFileSync(lock, String(process.ppid));
    reclaim(lock);
    expect(readFileSync(lock, "utf8")).toBe(String(process.ppid));
    expect(existsSync(`${lock}.reclaim`)).toBe(false);
  });

  it("an orphaned reclaim guard neither blocks nor starves the event loop", async () => {
    const lock = join(tmp(), "l");
    const dead = String(await deadPid());
    writeFileSync(lock, dead);
    writeFileSync(`${lock}.reclaim`, dead);
    let ticks = 0;
    const timer = setInterval(() => { ticks += 1; }, 20);
    const t0 = Date.now();
    await acquire(lock, { pollMs: 10 });
    clearInterval(timer);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(ticks).toBeGreaterThan(0);
    release(lock);
  });

  it("separate processes racing on a stale lock never overlap", async () => {
    const dir = tmp();
    const lock = join(dir, "l");
    const log = join(dir, "log");
    writeFileSync(lock, String(await deadPid()));
    writeFileSync(log, "");
    const script = `
      import { appendFileSync } from "node:fs";
      import { acquire, release } from ${JSON.stringify(LOCK_MOD)};
      await acquire(${JSON.stringify(lock)}, { pollMs: 5 });
      appendFileSync(${JSON.stringify(log)}, "in\\n");
      await new Promise((r) => setTimeout(r, 60));
      appendFileSync(${JSON.stringify(log)}, "out\\n");
      release(${JSON.stringify(lock)});`;
    const procs = Array.from({ length: 5 }, () => spawn("node", ["--input-type=module", "-e", script], { stdio: "ignore" }));
    await Promise.all(procs.map(closed));
    const lines = readFileSync(log, "utf8").trim().split("\n");
    expect(lines).toEqual(Array.from({ length: 5 }, () => ["in", "out"]).flat());
  });

  it("releases and fails when the wrapped command cannot be spawned", async () => {
    const dir = tmp();
    // The wrapper runs under an absolute node, but its child is looked up on PATH, which is empty here.
    const p = spawn(process.execPath, [HELPER, "-e", "0"], { env: { ...process.env, PATH: "/nonexistent", AIRLOCK_BUILD_LOCK_DIR: dir } });
    expect(await closed(p)).toBe(1);
    expect(existsSync(lockPathFor(dir))).toBe(false);
  });

  it("on SIGTERM stops the child first and only then frees the lock", async () => {
    const dir = tmp();
    const marker = join(dir, "child-pid");
    const p = spawn("node", [HELPER, "-e", `require("fs").writeFileSync(${JSON.stringify(marker)}, String(process.pid)); setTimeout(() => {}, 60000)`], { env: { ...process.env, AIRLOCK_BUILD_LOCK_DIR: dir } });
    for (let i = 0; i < 100 && !existsSync(marker); i += 1) await sleep(50);
    expect(existsSync(lockPathFor(dir))).toBe(true);
    const childPid = Number(readFileSync(marker, "utf8"));
    p.kill("SIGTERM");
    await closed(p);
    expect(existsSync(lockPathFor(dir))).toBe(false);
    expect(() => process.kill(childPid, 0)).toThrow();
  });
});
