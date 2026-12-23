// Spec 072-06: the hosted-copy generator refuses unsafe targets and writes the IDs into one file only.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GEN = join(ROOT, "demos/eds-target/generate-hosted.mjs");
const FAKE_ORG = "ABCDEF0123456789ABCDEF01@AdobeOrg";
const FAKE_DS = "11111111-2222-3333-4444-555555555555";
const LOCKED = join(ROOT, "test/helpers/locked-node.mjs");
const run = (args) => spawnSync("node", [LOCKED, GEN, ...args], { encoding: "utf8", env: process.env });

describe("072-06 hosted generator", () => {
  const tmp = mkdtempSync(join(tmpdir(), "gen-072-06-"));
  const envFile = join(tmp, "demo.env");
  writeFileSync(envFile, `AIRLOCK_DEMO_ORG_ID=${FAKE_ORG}\nAIRLOCK_DEMO_DATASTREAM_ID=${FAKE_DS}\nAIRLOCK_TARGET_PROPERTY_TOKEN=tok-not-for-output\n`);

  it("refuses a target inside the repository", () => {
    const r = run([join(ROOT, "demos/eds-target/out"), "--env-file", envFile]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/outside the airlockjs repository/);
  });

  it("refuses to clear a non-empty directory it did not generate", () => {
    writeFileSync(join(tmp, "keep.txt"), "x");
    const r = run([tmp, "--env-file", envFile]);
    expect(r.status).toBe(1);
    expect(existsSync(join(tmp, "keep.txt"))).toBe(true);
  });

  it.skipIf(!process.env.AIRLOCK_ALLOY_BUNDLE)("leaves the target alone when an env value would leak", () => {
    const leaky = join(tmp, "leaky.env");
    writeFileSync(leaky, `AIRLOCK_DEMO_ORG_ID=${FAKE_ORG}\nAIRLOCK_DEMO_DATASTREAM_ID=${FAKE_DS}\nAIRLOCK_TARGET_PROPERTY_TOKEN=hosted\n`);
    const out = join(tmp, "leaky-out");
    const r = run([out, "--env-file", leaky]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/leaked/);
    expect(existsSync(out)).toBe(false);
  }, 120000);

  // 072-08 R66: parallel test files and perf runs all run build.mjs, which rewrites the shared .min tree.
  it.skipIf(!process.env.AIRLOCK_ALLOY_BUNDLE)("concurrent demo builds through the lock helper all succeed", async () => {
    const build = () => new Promise((res) => {
      const p = spawn("node", [LOCKED, join(ROOT, "demos/eds-target/build.mjs")], { env: process.env, stdio: ["ignore", "ignore", "pipe"] });
      let err = "";
      p.stderr.on("data", (d) => { err += d; });
      p.on("close", (code) => res({ code, err }));
    });
    const results = await Promise.all([build(), build(), build()]);
    expect(results.map((r) => r.code), results.map((r) => r.err).join("\n")).toEqual([0, 0, 0]);
  }, 120000);

  it.skipIf(!process.env.AIRLOCK_ALLOY_BUNDLE)("writes the IDs only into demo-config.js and regenerates in place", () => {
    const out = join(tmp, "hosted");
    for (let i = 0; i < 2; i += 1) {
      const r = run([out, "--env-file", envFile]);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).not.toContain(FAKE_ORG);
      expect(r.stdout).not.toContain(FAKE_DS);
    }
    expect(readFileSync(join(out, "scripts/demo-config.js"), "utf8")).toContain(FAKE_ORG);
    expect(readFileSync(join(out, "index.html"), "utf8")).toMatch(/noindex/);
    expect(existsSync(join(out, "scripts/airlock/alloy.min.js"))).toBe(true);
    expect(existsSync(join(out, "fixtures"))).toBe(false);
    // 072-08 R36: the offline perf harness's tag bundle (it names the vendor hosts) never ships.
    expect(existsSync(join(out, "scripts/airlock/airlock-tags.js"))).toBe(false);
    expect(existsSync(join(out, "fstab.yaml"))).toBe(false);
    expect(readFileSync(join(out, "scripts/demo-config.js"), "utf8")).not.toMatch(/Placeholder configuration/);
    const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
    const files = walk(out);
    expect(files.filter((f) => readFileSync(f, "utf8").includes("tok-not-for-output"))).toEqual([]);
    expect(files.filter((f) => readFileSync(f, "utf8").includes(FAKE_DS)).map((f) => f.slice(out.length + 1))).toEqual(["scripts/demo-config.js"]);
    expect(readFileSync(join(out, "index.html"), "utf8")).toMatch(/first-party identifier cookies/);
    // 072-07: the direct-Alloy baseline page and its stock plugin ship with the same hosted edits.
    const direct = readFileSync(join(out, "direct.html"), "utf8");
    expect(direct).toMatch(/noindex/);
    expect(direct).toMatch(/first-party identifier cookies/);
    expect(direct).toContain('href="https://main--airlock-eds-demo--adobe-rnd.aem.page/direct.html"');
    for (const f of ["index.js", "acdl.min.js", "alloy.min.js"]) expect(existsSync(join(out, "plugins/martech/src", f))).toBe(true);
    expect(readFileSync(join(out, "plugins/martech/src/alloy.min.js"))).toEqual(readFileSync(join(out, "scripts/airlock/alloy.min.js")));
    expect(readFileSync(join(out, "NOTICE.md"), "utf8")).toMatch(/aem-martech at commit\s+1aa3dee/);
  }, 120000);

  it.skipIf(!process.env.AIRLOCK_ALLOY_BUNDLE)("--tree min ships the minified pages with the prestart snippet and a plain demo-config.js", () => {
    const out = join(tmp, "hosted-min");
    expect(run([out, "--env-file", envFile, "--tree", "min"]).status).toBe(0);
    const plain = readFileSync(join(tmp, "hosted/scripts/demo-config.js"), "utf8");
    expect(readFileSync(join(out, "scripts/demo-config.js"), "utf8")).toBe(plain);
    expect(readFileSync(join(out, "index.html"), "utf8")).toContain("__airlockPrestart");
    expect(statSync(join(out, "scripts/airlock/martech.js")).size).toBeLessThan(statSync(join(tmp, "hosted/scripts/airlock/martech.js")).size);
    expect(existsSync(join(out, "scripts/airlock/airlock-tags.js"))).toBe(false);
    expect(run([join(tmp, "x"), "--env-file", envFile, "--tree", "bogus"]).status).toBe(1);
  }, 120000);
});
