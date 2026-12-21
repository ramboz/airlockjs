// 072-08 S6f f-2: the pure init-args builder. It takes scope NAMES (not handle promises), names no DOM global and does not import core,
// so the hub worker can load it (design v3 §3); bootAlloy imports this same copy.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deriveDecisionScopes, buildInitConfig, buildPageRaw } from "../adapters/eds/init-args.js";

const SRC = readFileSync(fileURLToPath(new URL("../adapters/eds/init-args.js", import.meta.url)), "utf8");
const code = SRC.split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n");
const DOM_GLOBALS = ["document", "window", "location", "localStorage", "sessionStorage", "navigator", "XMLHttpRequest", "Worker", "postMessage"];

describe("adapters/eds/init-args.js seam", () => {
  it("names no DOM global and does not import core (adapters/eds/index.js)", () => {
    for (const g of DOM_GLOBALS) expect(new RegExp(`(?<![\\w.])${g}\\b`).test(code), g).toBe(false);
    const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(imports.some((i) => /(^|\/)index\.js$/.test(i))).toBe(false);
    expect(imports.every((i) => i.startsWith("./chamber-config.js") || i.startsWith("../../core/") || i.startsWith("../../connectors/"))).toBe(true);
  });
});

describe("deriveDecisionScopes takes scope names", () => {
  it("lists placements first, then the reserved names, deduped in order", () => {
    expect(deriveDecisionScopes([{ scope: "a" }, { scope: "b" }], ["b", "c"])).toEqual(["a", "b", "c"]);
  });
  it("is empty with nothing configured, and ignores non-string scopes", () => {
    expect(deriveDecisionScopes(undefined, undefined)).toEqual([]);
    expect(deriveDecisionScopes([{ scope: 1 }, null, { scope: "" }], [null, "x"])).toEqual(["x"]);
  });
});

describe("buildInitConfig", () => {
  const base = { datastreamId: "d", orgId: "O@AdobeOrg", context: ["web"], decisionScopes: [] };
  it("carries only what is set, in the stock key order", () => {
    expect(Object.keys(buildInitConfig(base))).toEqual(["datastreamId", "orgId", "context"]);
    const full = buildInitConfig({ ...base, edgeDomainHost: "e.test", edgeBasePath: "ee", defaultConsent: "pending", thirdPartyCookiesEnabled: false, targetMigrationEnabled: true, personalizationStorageEnabled: true, clickCollectionEnabled: true, downloadLinkQualifier: "pdf", minimalXdm: true, decisionScopes: ["s"] });
    expect(Object.keys(full)).toEqual(["datastreamId", "orgId", "context", "edgeDomain", "edgeBasePath", "defaultConsent", "thirdPartyCookiesEnabled", "targetMigrationEnabled", "personalizationStorageEnabled", "clickCollectionEnabled", "downloadLinkQualifier", "minimalXdm", "decisionScopes"]);
    expect(full.edgeDomain).toBe("e.test");
    expect(full.thirdPartyCookiesEnabled).toBe(false);
  });
  it("is a structured clone (no aliasing of its inputs)", () => {
    const ctx = ["web"];
    const c = buildInitConfig({ ...base, context: ctx });
    expect(c.context).not.toBe(ctx);
  });
  it("drops a falsy minimalXdm and false target/personalization storage flags", () => {
    const c = buildInitConfig({ ...base, targetMigrationEnabled: false, personalizationStorageEnabled: false, minimalXdm: false });
    expect(Object.keys(c)).toEqual(["datastreamId", "orgId", "context"]);
  });
});

describe("buildPageRaw", () => {
  it("holds the page values as set", () => {
    expect(buildPageRaw({})).toEqual({});
    expect(buildPageRaw({ edgeDomain: 7, edgeBasePath: "ee", edgeConfigOverrides: { a: 1 } })).toEqual({ edgeDomain: "7", edgeBasePath: "ee", edgeConfigOverrides: { a: 1 } });
    expect(Object.keys(buildPageRaw({ edgeDomain: null }))).toEqual([]);
  });
});
