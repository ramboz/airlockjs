import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { checkAcceptance, diskCtx, gatedAt, MAP, REVIEW } from "./helpers/acceptance-map-check.js";

const root = path.resolve(import.meta.dirname, "..");
const exists = (p) => fs.existsSync(path.join(root, p));

describe("071-55 acceptance map", () => {
  it("R55-0: the map and the review artifact exist", () => {
    expect(exists(MAP), `${MAP} must exist`).toBe(true);
    expect(exists(REVIEW), `${REVIEW} must exist`).toBe(true);
  });

  const ready = exists(MAP) && exists(REVIEW);
  const result = ready ? checkAcceptance(diskCtx(root)) : null;
  const errs = (k) => (result ? result.err[k] : [`${MAP} or ${REVIEW} is absent`]);

  it("R55-1: every active register ID appears exactly once; the register tally is 353/49/304 (SR 206, E 66, S 32)", () => {
    expect(errs("R55-1")).toEqual([]);
  });
  it("R55-2: no retired or folded ID appears", () => {
    expect(errs("R55-2")).toEqual([]);
  });
  it("R55-3: every accepted row cites an existing test file and a plain, non-skipped test title", () => {
    expect(errs("R55-3")).toEqual([]);
  });
  it("R55-4: every cited slice is done and every review commit carries a covering Jig-Review", () => {
    expect(errs("R55-4")).toEqual([]);
  });
  it("R55-5: live-only and the 102-ID media/push/conversation/streaming set are de-scoped (ADR-0072), with derived-set sub-assertions", () => {
    expect(errs("R55-5")).toEqual([]);
  });
  it("R55-6: register header, status scorecard, spec row and map agree on the count and carry the caveat", () => {
    expect(errs("R55-6")).toEqual([]);
  });
  it("R55-7: row shape, capture-anchor provenance, closed category set, no differential-owned acceptance", () => {
    expect(errs("R55-7")).toEqual([]);
  });
  it("R55-8: every accepted ID has a non-draft PASS line and no unsuperseded FAIL in the per-ID review artifacts", () => {
    expect(errs("R55-8")).toEqual([]);
  });
});

describe("071-56 gatedAt", () => {
  const src = [
    "// mentions replay boots here first",
    "it('ungated sibling', () => { expect('replay boots here').toBe(1); });",
    "describe.runIf(process.env.X === '1')('gated', () => {",
    "  it('replay boots here', () => {});",
    "});",
    "",
  ].join("\n");
  it("finds the gated it() call even when the title appears earlier outside the block", () => {
    expect(gatedAt(src, "replay boots here")).toBe(true);
  });
  it("does not flag an ungated test", () => {
    expect(gatedAt(src, "ungated sibling")).toBe(false);
  });
});
