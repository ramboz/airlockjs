// 072-08 R73/R77: the cross-process lock that serializes demo builds in tests.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { acquire, lockPathFor, release } from "./helpers/build-lock.mjs";

const HELPER = resolve(import.meta.dirname, "helpers/locked-node.mjs");
const tmp = () => mkdtempSync(join(tmpdir(), "bl-test-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const deadPid = () => { const p = spawn("node", ["-e", "0"]); return new Promise((r) => p.on("close", () => r(p.pid))); };

describe("build lock", () => {
  it("is scoped per checkout, not machine-wide", () => {
    expect(lockPathFor("/a/worktree-1")).not.toBe(lockPathFor("/a/worktree-2"));
    expect(lockPathFor("/a/worktree-1")).toBe(lockPathFor("/a/worktree-1"));
  });

  it("reclaims a lock whose owner died, without a timed window", async () => {
    const lock = join(tmp(), "l");
    mkdirSync(lock);
    writeFileSync(join(lock, "pid"), String(await deadPid()));
    await acquire(lock, { pollMs: 10 });
    expect(readFileSync(join(lock, "pid"), "utf8")).toBe(String(process.pid));
    release(lock);
    expect(existsSync(lock)).toBe(false);
  });

  it("does not take a lock held by a live owner", async () => {
    const lock = join(tmp(), "l");
    mkdirSync(lock);
    writeFileSync(join(lock, "pid"), String(process.pid));
    const winner = await Promise.race([acquire(lock, { pollMs: 10 }).then(() => "took"), sleep(300).then(() => "waited")]);
    expect(winner).toBe("waited");
  });

  it("two waiters racing on a stale lock never both hold it", async () => {
    const lock = join(tmp(), "l");
    mkdirSync(lock);
    writeFileSync(join(lock, "pid"), String(await deadPid()));
    let holders = 0;
    let max = 0;
    const run = async () => {
      await acquire(lock, { pollMs: 5 });
      holders += 1; max = Math.max(max, holders);
      await sleep(30);
      holders -= 1;
      release(lock);
    };
    await Promise.all([run(), run(), run()]);
    expect(max).toBe(1);
  });

  it("releases when the wrapped command cannot even start", async () => {
    const dir = tmp();
    const code = await new Promise((r) => {
      const p = spawn("node", [HELPER, "--no-such-flag-xyz"], { env: { ...process.env, AIRLOCK_BUILD_LOCK_DIR: dir } });
      p.on("close", r);
    });
    expect(code).not.toBe(0);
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
    await new Promise((r) => p.on("close", r));
    expect(existsSync(lockPathFor(dir))).toBe(false);
    expect(() => process.kill(childPid, 0)).toThrow();
  });
});
