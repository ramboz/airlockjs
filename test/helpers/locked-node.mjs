// Runs `node <args>` while holding the build lock for this checkout (see build-lock.mjs).
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import process from "node:process";
import { acquire, lockPathFor, release } from "./build-lock.mjs";

const lock = lockPathFor(process.env.AIRLOCK_BUILD_LOCK_DIR ?? resolve(import.meta.dirname, "../.."));
await acquire(lock);
const child = spawn("node", process.argv.slice(2), { stdio: "inherit", env: process.env });
const done = (code) => { release(lock); process.exit(code); };
child.on("error", () => done(1));
child.on("close", (code, signal) => done(code ?? (signal ? 1 : 0)));
// Keep the lock until the child has really stopped, so a waiter never overlaps a still-running build.
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
