// Runs `node <args>` while holding an exclusive cross-process lock on the demo build outputs.
// Parallel test files each rebuild demos/eds-target (.min and scripts/), and concurrent builds clobber one another.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers";

const lock = join(tmpdir(), "airlock-eds-target-build.lock");
const STALE_MS = 300000;

for (;;) {
  try { mkdirSync(lock); break; } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let age;
    try { age = Date.now() - statSync(lock).mtimeMs; } catch { continue; }
    if (age > STALE_MS) { rmSync(lock, { recursive: true, force: true }); continue; }
    await new Promise((r) => setTimeout(r, 100));
  }
}
const release = () => rmSync(lock, { recursive: true, force: true });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { release(); process.exit(1); });
const child = spawn("node", process.argv.slice(2), { stdio: "inherit", env: process.env });
child.on("close", (code) => { release(); process.exit(code ?? 1); });
