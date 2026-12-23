// Spec 072-08 f-4f: the hand-built Launch container the four-arm comparison runs is a realistic size and shape, and has no literal spin patterns.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dataElements } from "../demos/eds-target/fixtures/launch/src/data-elements.js";
import { buildContainer, TIERS } from "../demos/eds-target/fixtures/launch/src/tiers.js";
import { createRuntime } from "../demos/eds-target/fixtures/launch/src/runtime.js";
import { rules } from "../demos/eds-target/fixtures/launch/src/rules.js";

const SPIN = /while\s*\(\s*(?:true|1)\s*\)|performance\.now\(\)\s*[-<]\s*\w+\s*<|for\s*\(\s*;\s*;\s*\)/;
const SRC = new URL("../demos/eds-target/fixtures/launch/src/", import.meta.url);

describe("072-08 f-4f: Launch fixture container", () => {
  it("has the documented rule and data element counts, with unique names", () => {
    expect(rules).toHaveLength(30);
    expect(dataElements).toHaveLength(27);
    expect(new Set(rules.map((r) => r.name)).size).toBe(rules.length);
    expect(new Set(dataElements.map((d) => d.name)).size).toBe(dataElements.length);
  });
  it("every rule names an event and at least one action", () => {
    for (const r of rules) {
      expect(typeof r.event.type).toBe("string");
      expect(r.actions.length).toBeGreaterThan(0);
    }
  });
  it("contains no literal spin patterns (while(true), for(;;), clock-polling loops); this is a pattern check, not a proof of no busy work", () => {
    for (const f of ["runtime.js", "data-elements.js", "extensions.js", "rules.js", "filler.js", "tiers.js"]) expect(readFileSync(new URL(f, SRC), "utf8")).not.toMatch(SPIN);
    // The vendor stand-in generator and cores too (the generated ballast is built from gen.mjs, so scanning its source covers every emitted module).
    const VG = new URL("../demos/eds-target/fixtures/", import.meta.url);
    for (const f of ["vendor-gen/gen.mjs", "vendor-gen/build-vendors.mjs", ...readdirSync(new URL("vendor-src/", VG)).map((n) => `vendor-src/${n}`)]) expect(readFileSync(new URL(f, VG), "utf8")).not.toMatch(SPIN);
  });
  it("builds the S, M and L tiers to their documented counts, with unique names", () => {
    for (const [name, spec] of Object.entries(TIERS)) {
      const c = buildContainer(name);
      expect(c.rules).toHaveLength(spec.rules);
      expect(c.dataElements).toHaveLength(spec.dataElements);
      expect(new Set(c.rules.map((r) => r.name)).size).toBe(c.rules.length);
      expect(new Set(c.dataElements.map((d) => d.name)).size).toBe(c.dataElements.length);
    }
    expect([TIERS.S.rules, TIERS.M.rules, TIERS.L.rules]).toEqual([30, 80, 200]);
    expect([TIERS.S.dataElements, TIERS.M.dataElements, TIERS.L.dataElements]).toEqual([27, 70, 150]);
  });
  it("a timer event runs only the rules for that delay (the 10 s timer must not run the 30 s rule)", () => {
    globalThis.window = globalThis.window || {};
    const fired = [];
    const rt = createRuntime({ dataElements: [], extensions: {}, rules: [
      { name: "10s", event: { type: "timer", ms: 10000 }, actions: [() => fired.push(10000)] },
      { name: "30s", event: { type: "timer", ms: 30000 }, actions: [() => fired.push(30000)] },
    ] });
    rt.dispatch("timer", { ms: 10000 });
    expect(fired).toEqual([10000]);
    rt.dispatch("timer", { ms: 30000 });
    expect(fired).toEqual([10000, 30000]);
  });
});
