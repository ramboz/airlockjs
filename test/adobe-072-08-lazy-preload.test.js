import { describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildAirlock } from "../build.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("spec 072-08 S6e: lazy RUM and the hub-start preload", () => {
  it("the Alloy boot library never statically imports eds-rum.js", () => {
    const src = read("adapters/eds/index.js");
    expect(src).not.toMatch(/^\s*import[^;]*eds-rum\.js/m);
    expect(src).toMatch(/export\s*\{\s*bootHelixRum\s*\}/);
    expect(src).toMatch(/import\s*\{\s*bootHelixRum\s*\}\s*from\s*"\.\/helix-rum-stub\.js"/);
    expect(src).toMatch(/await import\("\.\/eds-rum\.js"\)/);
  });

  it("the demo preloads hub-start.js only when the hub is opted in, after the opt-in flag is set", () => {
    const html = read("demos/eds-target/index.html");
    const flag = html.indexOf("window.__airlockHubOptIn =");
    const preload = html.indexOf('hl.href = "/scripts/airlock/hub-start.js"');
    expect(flag).toBeGreaterThan(-1);
    expect(preload).toBeGreaterThan(flag);
    expect(html.slice(flag, preload)).toMatch(/if \(window\.__airlockHubOptIn\)/);
    expect(html).not.toMatch(/<link[^>]*hub-start\.js/);
  });

  it("the BUILT eds.js still exports a working bootHelixRum", async () => {
    const outdir = mkdtempSync(join(tmpdir(), "airlock-s6e-"));
    try {
      await buildAirlock({ outdir });
      const built = readFileSync(join(outdir, "eds.js"), "utf8");
      expect(built).toMatch(/export\s*\{[^}]*\bbootHelixRum\b[^}]*\}/);
      const mod = await import(join(outdir, "eds.js"));
      expect(typeof mod.bootHelixRum).toBe("function");
    } finally {
      rmSync(outdir, { recursive: true, force: true });
    }
  }, 60000);
});
