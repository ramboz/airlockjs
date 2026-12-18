// Spec 072-06: the hosted-copy generator refuses unsafe targets and writes the IDs into one file only.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GEN = join(ROOT, "demos/eds-target/generate-hosted.mjs");
const FAKE_ORG = "ABCDEF0123456789ABCDEF01@AdobeOrg";
const FAKE_DS = "11111111-2222-3333-4444-555555555555";
const MOUNT = ["--mount", "https://drive.google.com/drive/folders/FAKEfolder_id-1"];
const run = (args) => spawnSync("node", [GEN, ...args], { encoding: "utf8", env: process.env });

describe("072-06 hosted generator", () => {
  const tmp = mkdtempSync(join(tmpdir(), "gen-072-06-"));
  const envFile = join(tmp, "demo.env");
  writeFileSync(envFile, `AIRLOCK_DEMO_ORG_ID=${FAKE_ORG}\nAIRLOCK_DEMO_DATASTREAM_ID=${FAKE_DS}\nAIRLOCK_TARGET_PROPERTY_TOKEN=tok-not-for-output\n`);

  it("refuses a target inside the repository", () => {
    const r = run([join(ROOT, "demos/eds-target/out"), "--env-file", envFile, ...MOUNT]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/outside the airlockjs repository/);
  });

  it("requires a Drive folder URL for the fstab mount", () => {
    const r = run([join(tmp, "nomount"), "--env-file", envFile]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/--mount/);
  });

  it("refuses to clear a non-empty directory it did not generate", () => {
    writeFileSync(join(tmp, "keep.txt"), "x");
    const r = run([tmp, "--env-file", envFile, ...MOUNT]);
    expect(r.status).toBe(1);
    expect(existsSync(join(tmp, "keep.txt"))).toBe(true);
  });

  it.skipIf(!process.env.AIRLOCK_ALLOY_BUNDLE)("leaves the target alone when an env value would leak", () => {
    const leaky = join(tmp, "leaky.env");
    writeFileSync(leaky, `AIRLOCK_DEMO_ORG_ID=${FAKE_ORG}\nAIRLOCK_DEMO_DATASTREAM_ID=${FAKE_DS}\nAIRLOCK_TARGET_PROPERTY_TOKEN=hosted\n`);
    const out = join(tmp, "leaky-out");
    const r = run([out, "--env-file", leaky, ...MOUNT]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/leaked/);
    expect(existsSync(out)).toBe(false);
  });

  it.skipIf(!process.env.AIRLOCK_ALLOY_BUNDLE)("writes the IDs only into demo-config.js and regenerates in place", () => {
    const out = join(tmp, "hosted");
    for (let i = 0; i < 2; i += 1) {
      const r = run([out, "--env-file", envFile, ...MOUNT]);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).not.toContain(FAKE_ORG);
      expect(r.stdout).not.toContain(FAKE_DS);
    }
    expect(readFileSync(join(out, "scripts/demo-config.js"), "utf8")).toContain(FAKE_ORG);
    expect(readFileSync(join(out, "index.html"), "utf8")).toMatch(/noindex/);
    expect(existsSync(join(out, "scripts/airlock/alloy.min.js"))).toBe(true);
    expect(existsSync(join(out, "fixtures"))).toBe(false);
    expect(readFileSync(join(out, "fstab.yaml"), "utf8")).toBe("mountpoints:\n  /: https://drive.google.com/drive/folders/FAKEfolder_id-1\n");
    expect(readFileSync(join(out, "scripts/demo-config.js"), "utf8")).not.toMatch(/Placeholder configuration/);
    const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
    const files = walk(out);
    expect(files.filter((f) => readFileSync(f, "utf8").includes("tok-not-for-output"))).toEqual([]);
    expect(files.filter((f) => readFileSync(f, "utf8").includes(FAKE_DS)).map((f) => f.slice(out.length + 1))).toEqual(["scripts/demo-config.js"]);
    expect(readFileSync(join(out, "index.html"), "utf8")).toMatch(/first-party identifier cookies/);
  });
});
