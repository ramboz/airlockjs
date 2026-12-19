// 072-08 S0: the seal-bypass mechanism. A bypass is a deliberate, recorded weakening of a seal. Every
// `sealBypass(` call site in the product code needs a row in the "Seal bypasses (SB-n)" registry table
// in docs/refinement-todo.md, and every row needs a call site, so a bypass cannot land unrecorded.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCT_DIRS } from "./helpers/offline-evidence.js";
import { resetSealBypassWarnings, sealBypass } from "../core/seal-bypass.js";

const ROOT = new URL("..", import.meta.url).pathname;
const DEFINITION = "core/seal-bypass.js";

function callSites() {
  const files = execFileSync("git", ["ls-files", ...PRODUCT_DIRS], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.(m?js|ts)$/.test(f) && f !== DEFINITION && !f.startsWith("rig/out/"));
  const sites = [];
  for (const file of files) {
    const src = readFileSync(`${ROOT}${file}`, "utf8");
    for (const m of src.matchAll(/\bsealBypass\(/g)) {
      const code = /code:\s*["'`]([^"'`]+)["'`]/.exec(src.slice(m.index, m.index + 600));
      sites.push({ file, code: code ? code[1] : null });
    }
  }
  return sites;
}

function registryRows() {
  const text = readFileSync(`${ROOT}docs/refinement-todo.md`, "utf8");
  const start = text.indexOf("## Seal bypasses (SB-n)");
  expect(start, "registry heading present").toBeGreaterThanOrEqual(0);
  const rest = text.slice(start + 3);
  const end = rest.search(/\n## /);
  const section = end === -1 ? rest : rest.slice(0, end);
  return section
    .split("\n")
    .filter((l) => /^\|\s*SB-\d+\s*\|/.test(l))
    .map((l) => {
      const cells = l.split("|").map((c) => c.trim());
      return { id: cells[1], code: cells[2].replace(/`/g, "") };
    });
}

describe("seal-bypass registry", () => {
  it("has no sealBypass call site today, and no registry row", () => {
    expect(callSites()).toEqual([]);
    expect(registryRows()).toEqual([]);
  });

  it("every call site has a registry row and every row has a call site", () => {
    const sites = callSites();
    expect(sites.filter((s) => s.code === null)).toEqual([]);
    const rowCodes = registryRows().map((r) => r.code).sort();
    const siteCodes = [...new Set(sites.map((s) => s.code))].sort();
    expect(siteCodes).toEqual(rowCodes);
  });
});

describe("sealBypass", () => {
  let warn;
  beforeEach(() => {
    resetSealBypassWarnings();
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  const spec = { code: "pump-trusts-hub", seal: "the egress pump sends without re-checking consent", location: "core/egress-pump.js", saferPath: "the pump's own seal re-check", followUp: "SB-1" };

  it("warns once with the safer-path text, and not again for the same code", () => {
    sealBypass(spec);
    expect(warn).toHaveBeenCalledTimes(1);
    const [prefix, record] = warn.mock.calls[0];
    expect(prefix).toBe("airlock:");
    expect(record).toMatchObject({ level: "warn", code: "seal-bypass", bypass: "pump-trusts-hub", followUp: "SB-1" });
    expect(record.message).toBe(
      'seal bypass "pump-trusts-hub" is active: the egress pump sends without re-checking consent. This path is deprecated; use the pump\'s own seal re-check. Tracked as SB-1.',
    );
    sealBypass(spec);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("warns separately for a different code", () => {
    sealBypass(spec);
    sealBypass({ ...spec, code: "raw-cookie-jar", followUp: "SB-2" });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("routes through an injected onDiagnostic instead of the console", () => {
    const seen = [];
    sealBypass({ ...spec, onDiagnostic: (r) => seen.push(r) });
    expect(seen).toHaveLength(1);
    expect(seen[0].bypass).toBe("pump-trusts-hub");
    expect(warn).not.toHaveBeenCalled();
  });
});
