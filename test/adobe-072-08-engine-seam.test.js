// 072-08 S6a: the Alloy host engine is DOM-free so the hub worker can run it (ADR-0075).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC = readFileSync(fileURLToPath(new URL("../connectors/alloy/engine.js", import.meta.url)), "utf8");
const code = SRC.split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n");

const DOM_GLOBALS = ["document", "window", "location", "localStorage", "sessionStorage", "navigator", "XMLHttpRequest", "Worker", "postMessage"];
const qualified = (g) => new RegExp(`\\b(?:globalThis|self|window|top|parent|frames)\\s*(?:\\.|\\?\\.|\\[\\s*["'\`])\\s*${g}\\b`);

describe("connectors/alloy/engine.js seam (072-08 S6a)", () => {
  it("names no DOM global", () => {
    for (const g of DOM_GLOBALS) {
      expect(new RegExp(`(?<![\\w.])${g}\\b`).test(code), g).toBe(false);
      expect(qualified(g).test(code), `qualified ${g}`).toBe(false);
    }
  });

  it("catches a qualified DOM access (the guard itself)", () => {
    const bad = ["globalThis.document.cookie", "self.location", "globalThis?.navigator", 'globalThis["localStorage"]'];
    for (const src of bad) {
      expect(DOM_GLOBALS.some((g) => qualified(g).test(src)), src).toBe(true);
    }
  });

  it.each(["hub-handler.js", "remote-host.js"])("%s names no DOM global either", (f) => {
    const src = readFileSync(fileURLToPath(new URL(`../connectors/alloy/${f}`, import.meta.url)), "utf8");
    const c = src.split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n");
    for (const g of DOM_GLOBALS) {
      expect(new RegExp(`(?<![\\w.])${g}\\b`).test(c), `${f} ${g}`).toBe(false);
      expect(qualified(g).test(c), `${f} qualified ${g}`).toBe(false);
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
