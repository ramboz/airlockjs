// Spec 071-131 (docs only). Grep pin for the OD-C57-6 planned gap (8 Advertising rows), the OD-C57-5 and OD-C57-3 denial notes, and the spec 073 stub.
// No row flips: every pinned row stays `open` with the category it had before this slice.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const map = read("docs/delivery/acceptance-map.md");
const row = (id) => map.split("\n").find((l) => l.startsWith(`| ${id} |`));

const PLANNED_GAP = ["SR-31.1", "SR-31.2", "SR-31.3", "E-33", "S-18", "S-19.1", "S-19.2", "S-22"];

describe("071-131 planned gap and denial notes", () => {
  it.each(PLANNED_GAP)("%s stays open and cites OD-C57-6 and spec 073", (id) => {
    const r = row(id);
    expect(r).toBeDefined();
    const cells = r.split("|").map((c) => c.trim());
    expect(cells[2]).toBe("open");
    expect(cells[3]).toBe("no-evidence");
    expect(r).toContain("OD-C57-6");
    expect(r).toContain("073");
  });

  it("SR-31.3 is marked as coordinator analysis, not one of the owner's 7 rows", () => {
    expect(row("SR-31.3")).toContain("coordinator analysis");
  });

  it("S-02 stays open and cites OD-C57-5 and ADR-0007", () => {
    const r = row("S-02");
    expect(r.split("|")[2].trim()).toBe("open");
    expect(r).toContain("OD-C57-5");
    expect(r).toContain("ADR-0007");
  });

  it("E-36.1 stays open and cites OD-C57-3", () => {
    const r = row("E-36.1");
    expect(r.split("|")[2].trim()).toBe("open");
    expect(r).toContain("OD-C57-3");
  });

  it("the gap register carries the notes", () => {
    const g = read("docs/delivery/gap-register.md");
    expect(g).toContain("OD-C57-6");
    expect(g).toContain("OD-C57-5");
    expect(g).toContain("OD-C57-3");
  });

  it("lightweight-decisions records OD-C57-3, -5 and -6", () => {
    const d = read("docs/decisions/lightweight-decisions.md");
    for (const od of ["OD-C57-3", "OD-C57-5", "OD-C57-6"]) expect(d).toContain(od);
  });

  it("spec 073 exists as a DRAFT stub listing all 8 rows", () => {
    const p = "docs/specs/073-alloy-advertising-identity-bridge/spec.md";
    expect(existsSync(new URL(`../${p}`, import.meta.url))).toBe(true);
    const s = read(p);
    expect(s).toMatch(/^status: DRAFT$/m);
    for (const id of PLANNED_GAP) expect(s).toContain(id);
  });
});
