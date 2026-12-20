// 072-08 S6a: the Alloy host engine is DOM-free so the hub worker can run it (ADR-0075).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC = readFileSync(fileURLToPath(new URL("../connectors/alloy/engine.js", import.meta.url)), "utf8");
const code = SRC.split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n");

describe("connectors/alloy/engine.js seam (072-08 S6a)", () => {
  it("names no DOM global", () => {
    for (const g of ["document", "window", "location", "localStorage", "sessionStorage", "navigator", "XMLHttpRequest", "Worker", "postMessage"]) {
      expect(new RegExp(`(?<![\\w.])${g}\\b`).test(code), g).toBe(false);
    }
  });

  it("imports only the DOM-free consent module", () => {
    expect([...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1])).toEqual(["../../core/consent.js"]);
  });

  it("loads and builds in a bare node context with injected deps", async () => {
    const { createAlloyEngine } = await import("../connectors/alloy/engine.js");
    const engine = createAlloyEngine({
      consentRef: {}, consentInputWired: false, getHost: () => ({}), warnDiagnostic() {}, clicks: { clear() {} },
      pickContained: () => undefined, shapeAlloyConsent: () => ({ consent: {} }), viewCache: { store() {} },
      isViewProposition: () => false, redirectWatches: new Set(), maxHeld: 1, purposes: "p", runEntry: async () => {},
      onDisplayRan() {}, acceptPageName() {},
    });
    expect(typeof engine.egress.dispatch).toBe("function");
  });
});
