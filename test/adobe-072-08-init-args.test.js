// 072-08 S6f f-2: the pure init-args builder. It takes scope NAMES (not handle promises), names no DOM global and does not import core,
// so the hub worker can load it (design v3 §3); bootAlloy imports this same copy.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { deriveDecisionScopes, buildInitConfig, buildPageRaw } from "../adapters/eds/init-args.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const INDEX = resolve(ROOT, "adapters/eds/index.js");
const DOM_GLOBALS = ["document", "window", "location", "localStorage", "sessionStorage", "navigator", "XMLHttpRequest", "Worker", "postMessage"];
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
// Every module specifier a source names: `from "x"`, bare `import "x"`, dynamic `import("x")`, in either quote style; a computed dynamic import is returned as null.
export const specifiersOf = (src) => {
  const code = stripComments(src);
  const out = [];
  for (const m of code.matchAll(/\b(?:import|export)\b[^;'"`()]*?\bfrom\s*(["'])([^"']+)\1/g)) out.push(m[2]);
  for (const m of code.matchAll(/\bimport\s*(["'])([^"']+)\1/g)) out.push(m[2]);
  for (const m of code.matchAll(/\bimport\s*\(\s*(?:(["'`])([^"'`]+)\1)?/g)) out.push(m[2] ?? null);
  return out;
};
const domAccess = (src) => {
  const code = stripComments(src);
  return DOM_GLOBALS.filter((g) => new RegExp(`(?<![\\w.])${g}\\b`).test(code) || new RegExp(`\\b(?:globalThis|self|window|top|parent|frames)\\s*(?:\\.|\\?\\.|\\[\\s*["'\`])\\s*${g}\\b`).test(code));
};
// The module's real import graph: every relative file reachable through any import form.
const graphOf = (entry) => {
  const seen = new Map();
  const walk = (file) => {
    if (seen.has(file)) return;
    const src = readFileSync(file, "utf8");
    seen.set(file, src);
    for (const spec of specifiersOf(src)) {
      if (spec === null) throw new Error(`${file}: computed dynamic import`);
      if (spec.startsWith(".")) walk(resolve(dirname(file), spec));
    }
  };
  walk(entry);
  return seen;
};
const ENTRY = resolve(ROOT, "adapters/eds/init-args.js");

describe("adapters/eds/init-args.js seam", () => {
  it("imports only ./chamber-config.js, and its whole import graph excludes core and every DOM global", () => {
    expect(specifiersOf(readFileSync(ENTRY, "utf8"))).toEqual(["./chamber-config.js"]);
    const graph = graphOf(ENTRY);
    expect(graph.has(INDEX)).toBe(false);
    for (const [file, src] of graph) expect(domAccess(src), file).toEqual([]);
  });

  it("the guard sees every import form and member-access DOM reads", () => {
    expect(specifiersOf('import "./index.js";')).toEqual(["./index.js"]);
    expect(specifiersOf("import './index.js'")).toEqual(["./index.js"]);
    expect(specifiersOf("import { a } from './index.js'")).toEqual(["./index.js"]);
    expect(specifiersOf("export { a } from './index.js'")).toEqual(["./index.js"]);
    expect(specifiersOf('const m = await import("./index.js")')).toEqual(["./index.js"]);
    expect(specifiersOf("import(x)")).toEqual([null]);
    expect(specifiersOf('// import "./index.js"\n/* import "./x.js" */')).toEqual([]);
    expect(domAccess("globalThis.document.cookie")).toEqual(["document"]);
    expect(domAccess("self.location")).toEqual(["location"]);
    expect(domAccess("typeof document")).toEqual(["document"]);
    expect(domAccess("// document\nconst a = 1")).toEqual([]);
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
