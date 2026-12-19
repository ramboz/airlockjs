// Spec 072-08 lean loader: the build check that bounds the critical-path (first-paint-blocking) main-thread JS.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CRITICAL_ENTRIES, HARD_LIMIT_BYTES, TARGET_BYTES, assertCriticalPath, inlineHeadScripts, measureCriticalPath } from "../rig/critical-path-budget.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const scriptsJs = readFileSync(join(ROOT, "demos/eds-target/scripts/scripts.js"), "utf8");

describe("072-08 lean loader (critical-path main-thread JS)", () => {
  it("AC1: stays within the 20 KiB gzip hard limit", async () => {
    const report = await measureCriticalPath();
    expect(report.hardLimit).toBe(20 * 1024);
    expect(report.total).toBeGreaterThan(0);
    expect(() => assertCriticalPath(report)).not.toThrow();
    expect(report.total).toBeLessThanOrEqual(HARD_LIMIT_BYTES);
  });

  it("AC2: records whether the 8 KiB target is met without failing the build on it", async () => {
    const report = await measureCriticalPath();
    expect(report.target).toBe(TARGET_BYTES);
    expect(report.targetMet).toBe(report.total <= 8 * 1024);
  });

  it("AC1: the check fails when a module is over the limit", () => {
    const over = { withinLimit: false, total: HARD_LIMIT_BYTES + 1, hardLimit: HARD_LIMIT_BYTES, modules: [{ name: "x.js", gzip: 1 }], inlineGzip: 0 };
    expect(() => assertCriticalPath(over)).toThrow(/hard limit/);
  });

  it("AC3: measures exactly the airlock modules the eager phase awaits before the reveal", () => {
    const start = scriptsJs.indexOf("async function loadMartechEager");
    const eager = scriptsJs.slice(start, scriptsJs.indexOf("\n}\n", start));
    const awaited = [...eager.matchAll(/import\(`[^`]*\/scripts\/airlock\/([\w-]+)\.js`\)/g)].map((m) => m[1]).sort();
    expect(awaited).toEqual(Object.keys(CRITICAL_ENTRIES).sort());
  });

  it("AC3: counts the inline head scripts of index.html", () => {
    const scripts = inlineHeadScripts(readFileSync(join(ROOT, "demos/eds-target/index.html"), "utf8"));
    expect(scripts.some((s) => s.includes("__airlockPrestart"))).toBe(true);
    expect(scripts.some((s) => s.includes("__demoRumVariant"))).toBe(true);
  });

  it("N2: the reveal does not await the library's init, and the lazy phase does", () => {
    const eager = scriptsJs.slice(scriptsJs.indexOf("async function loadEager"), scriptsJs.indexOf("async function loadLazy"));
    expect(eager).not.toMatch(/await[^\n]*(initMartech|martechEager|updateUserConsent|\.ready)/);
    expect(eager.indexOf("loadMartechEager")).toBeLessThan(eager.indexOf("body.classList.add('appear')"));
    const lazy = scriptsJs.slice(scriptsJs.indexOf("async function loadLazy"), scriptsJs.indexOf("function loadDelayed"));
    expect(lazy.indexOf("await martech.ready")).toBeGreaterThan(-1);
    expect(lazy.indexOf("await martech.ready")).toBeLessThan(lazy.indexOf("martechLazy"));
  });

  it("N4: the delayed call cannot raise an unhandled rejection", () => {
    expect(scriptsJs).toMatch(/martechDelayed\(\)\)\.catch/);
  });
});
