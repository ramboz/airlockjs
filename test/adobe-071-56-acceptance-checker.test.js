import { describe, it, expect, vi } from "vitest";
import path from "node:path";
import { checkAcceptance, diskCtx, ledgerErrors, testBody } from "./helpers/acceptance-map-check.js";

vi.setConfig({ testTimeout: 180000 });
const root = path.resolve(import.meta.dirname, "..");
const base = () => diskCtx(root);
const run = (patch) => checkAcceptance({ ...base(), ...patch });
const all = (r) => Object.values(r.err).flat();

describe("071-56 offline-replay acceptance checker", () => {
  it("the committed map and evidence pass", () => {
    expect(all(run({}))).toEqual([]);
  });
  const NAME = "SR-14.1 getLibraryInfo reports the pinned build version";
  const FILE = "test/adobe-b3-commands.test.js";
  const ANCHOR = 'libraryInfo.version).toBe("2.31.1")';
  // Re-point an unaccepted row (SR-04.2) at the SR-14.1 test in memory to exercise the acceptance rules.
  const acceptedRow = `| SR-04.2 | accepted | - | 071-56 | ${FILE} | ${NAME} | - | test/fixtures/adobe-capture/s3-base.json; assert: ${ANCHOR} |`;
  const goodEntry = { file: FILE, title: NAME, fullName: NAME, status: "passed", nonFixtureRequests: 0, syntheticFulfils: 0 };
  const acceptedCtx = (patch = {}) => {
    const b = base();
    const row = b.map.split("\n").find((l) => l.startsWith("| SR-04.2 |"));
    return { ...b, map: b.map.replace(row, acceptedRow), evidence: { ...b.evidence, tests: [goodEntry] }, ...patch };
  };
  const adjacent = (text) => text.replace(ANCHOR, `// SR-04.2\n    ${ANCHOR}`);
  const withComment = (patch = {}) => { const b = base(); return acceptedCtx({ readFile: (f) => (f === FILE ? adjacent(b.readFile(f)) : b.readFile(f)), ...patch }); };

  it("the anchor ban rejects the PENDING-RERECORD placeholder but accepts the real pinned s6-pending-in capture", () => {
    const notFixture = (fx) => all(run({ map: acceptedCtx().map.replace("test/fixtures/adobe-capture/s3-base.json", fx) })).filter((e) => e.includes("not a committed capture fixture"));
    expect(notFixture("test/fixtures/adobe-capture/s6-pending-in.json")).toEqual([]);
    expect(notFixture("test/fixtures/adobe-capture/s4-PENDING-RERECORD.md")).toHaveLength(1);
  });

  it("the committed map accepts exactly the 117 row-bound replays (5 from 072-03, 1 from 071-123, 1 from 071-122, 1 from 071-121, 1 from 071-120, 1 from 071-117, 1 from 071-116, 1 from 071-115, 2 from 071-113, 1 from 071-114, 1 from 071-119, 1 from 071-118, 1 from 071-105, 8 from 071-104, 2 b3 from 071-56, 9 from 071-60, 8 from 071-61, 7 from 071-62, 3 from 071-64, 9 from 071-63, 1 from 071-65, 4 from 071-66, 5 from 071-71, 3 from 071-72, 1 from 071-74, 3 from 071-85, 2 from 071-86, 3 from 071-90, 1 from 071-93, 1 from 071-94, 6 from 071-83, 1 from 071-95, 7 from 071-84, 2 from 071-87, 1 from 071-100, 1 from 071-97, 2 from 071-98, 3 from 071-110, 2 from 071-99, 1 from 071-103, 1 from 071-102, 2 from 071-101)", () => {
    const ids = base().map.split("\n").filter((l) => /\| accepted \|/.test(l)).map((l) => l.split("|")[1].trim());
    expect([...ids].sort()).toEqual(["E-04.1", "E-04.2", "E-04.3", "E-04.4", "E-04.6", "E-04.7", "E-04.8", "E-10", "E-14", "E-15", "E-16", "E-17.1", "E-17.2", "E-18", "E-19.1", "E-19.2", "E-19.3", "E-19.4", "E-20", "E-36.2", "E-39", "E-41", "S-01", "S-03", "S-04.1", "S-04.3", "S-04.5", "S-05", "S-06", "S-07", "S-09", "S-12.4", "SR-01", "SR-02.1", "SR-02.2", "SR-03.1", "SR-03.2", "SR-04.1", "SR-04.2", "SR-04.3", "SR-04.4", "SR-04.5", "SR-05.1", "SR-05.3", "SR-05.4", "SR-05.5", "SR-06", "SR-07", "SR-09.2", "SR-09.4", "SR-09.6", "SR-10.1", "SR-10.2", "SR-10.3", "SR-11.1", "SR-11.2", "SR-11.3", "SR-12.1", "SR-12.2", "SR-12.3", "SR-12.4", "SR-12.5", "SR-13", "SR-14.1", "SR-14.2", "SR-14.3", "SR-14.4", "SR-21.1", "SR-21.2", "SR-21.3", "SR-21.4", "SR-22.1", "SR-22.2", "SR-22.3", "SR-23.1", "SR-23.2", "SR-23.3", "SR-23.4", "SR-25.1", "SR-25.2", "SR-25.3", "SR-25.4", "SR-25.5", "SR-25.6", "SR-26.1", "SR-26.2", "SR-26.3", "SR-26.4", "SR-26.5", "SR-26.6", "SR-26.7", "SR-26.8", "SR-27.1", "SR-27.2", "SR-28.1", "SR-28.2", "SR-28.3", "SR-28.4", "SR-29.1", "SR-29.2", "SR-30.1", "SR-30.2", "SR-30.3", "SR-30.4", "SR-30.5", "SR-30.6", "SR-30.7", "SR-30.8", "SR-35.1", "SR-35.2", "SR-35.3", "SR-36", "SR-37", "SR-41.1", "SR-41.2", "SR-41.4", "SR-41.6"]);
  });
  it("071-57: a bogus anchor on a row stamped 071-57 is rejected by the anchor-provenance check", () => {
    const bad = acceptedRow.replace("071-56", "071-57").replace(ANCHOR, "not.in.the.body");
    const row = base().map.split("\n").find((l) => l.startsWith("| SR-04.2 |"));
    const ctx = withComment({ map: base().map.replace(row, bad) });
    expect(checkAcceptance(ctx).err["R56-6"].join()).toMatch(/not inside the it\(\) body/);
  });
  it("a gated row with no evidence entry is rejected (R55-3 amended)", () => {
    expect(checkAcceptance(withComment({ evidence: { tests: [] } })).err["R55-3"].join()).toMatch(/no passed, executed/);
  });
  it("a gated row whose evidence entry failed, skipped or saw non-fixture traffic is rejected", () => {
    for (const bad of [{ status: "failed" }, { status: "skipped" }, { nonFixtureRequests: 1 }, { syntheticFulfils: 1 }]) {
      expect(checkAcceptance(withComment({ evidence: { tests: [{ ...goodEntry, ...bad }] } })).err["R55-3"]).not.toEqual([]);
    }
  }, 300000);
  it("an anchor not bound to the row ID is rejected (R56-6), and bound by an adjacent comment passes", () => {
    const before = checkAcceptance(acceptedCtx());
    expect(before.err["R56-6"].join()).toMatch(/SR-04.2 is not cited within two lines/);
    expect(checkAcceptance(withComment()).err["R56-6"]).toEqual([]);
  });
  it("an accepted row whose test title contains SYNTHETIC is rejected", () => {
    const map = acceptedCtx().map.replace(NAME, `${NAME} (SYNTHETIC)`);
    expect(checkAcceptance(withComment({ map })).err["R55-3"].join()).toMatch(/SYNTHETIC/);
  });
  it("a stale evidence binding fails the run", () => {
    expect(checkAcceptance(withComment({ evidenceErrors: ["evidence stale: productSha256 changed"] })).err["R56-2"]).toContain("evidence stale: productSha256 changed");
  });
  it("a wrong decision hash fails", () => {
    expect(run({ decisionSha: "0".repeat(64) }).err["R56-1"].join()).toMatch(/sha256/);
  });
  it("a former-unanchored row left unanchored fails, and a missing one fails", () => {
    const map = base().map;
    const row = map.split("\n").find((l) => l.startsWith("| SR-05.17 |"));
    const bad = row.replace("| differential |", "| unanchored |");
    expect(run({ map: map.replace(row, bad) }).err["R56-1"].join()).toMatch(/SR-05.17: still unanchored/);
  });
  it("an assertion anchor outside the it() body fails", () => {
    const map = acceptedCtx().map.replace(`assert: ${ANCHOR}`, "assert: applyResponse runs worker-native");
    expect(checkAcceptance(acceptedCtx({ map })).err["R56-6"].join()).toMatch(/not inside the it\(\) body/);
  });
  describe("071-112 differential-owned rows (OD-3 = b)", () => {
    const ID = "S-15.1"; // a differential-owned row, still open
    const diffRow = acceptedRow.replace("| SR-04.2 |", `| ${ID} |`);
    const diffCtx = (patch = {}) => {
      const b = base();
      const row = b.map.split("\n").find((l) => l.startsWith(`| ${ID} |`));
      const comment = (text) => text.replace(ANCHOR, `// ${ID}\n    ${ANCHOR}`);
      return { ...b, map: b.map.replace(row, diffRow), evidence: { ...b.evidence, tests: [goodEntry] }, readFile: (f) => (f === FILE ? comment(b.readFile(f)) : b.readFile(f)), ...patch };
    };
    const r557 = (patch) => checkAcceptance(diffCtx(patch)).err["R55-7"].filter((e) => e.includes(ID));
    it("rejects a differential-owned row cited as accepted without replay evidence", () => {
      expect(r557({ evidence: { ...base().evidence, tests: [] } }).join()).toMatch(/differential item PERS-01.*no passed executed evidence/);
      expect(r557({ evidence: { ...base().evidence, tests: [{ ...goodEntry, syntheticFulfils: 1 }] } }).join()).toMatch(/no passed executed/);
      expect(r557({ evidence: { ...base().evidence, tests: [{ ...goodEntry, nonFixtureRequests: 1 }] } }).join()).toMatch(/no passed executed/);
      expect(r557({ evidence: { ...base().evidence, alloyBundleSha256: "0".repeat(64), tests: [goodEntry] } }).join()).toMatch(/pinned stock bundle/);
      expect(r557({ map: diffCtx().map.replace(diffRow, diffRow.replace("s3-base.json", "s4-PENDING-RERECORD.md")) }).join()).toMatch(/not a committed capture fixture/);
      expect(r557({ map: diffCtx().map.replace(diffRow, diffRow.replace("| 071-56 |", "| 071-55 |")) }).join()).toMatch(/not an offline-replay evidence slice/);
    });
    it("accepts a differential-owned row whose evidence meets the 071-56 replay conditions", () => {
      expect(r557({})).toEqual([]);
      expect(checkAcceptance(diffCtx()).err["R55-7"].filter((e) => /differential/.test(e) && e.includes(ID))).toEqual([]);
    });
    it("an open differential-owned row adds no R55-7 error, and the committed count stays at the accepted total (117)", () => {
      const row = base().map.split("\n").find((l) => l.startsWith(`| ${ID} |`));
      expect(row).toMatch(/\| open \|/);
      expect(checkAcceptance(base()).err["R55-7"].filter((e) => e.includes(ID))).toEqual([]);
      expect(base().map.split("\n").filter((l) => /\| accepted \|/.test(l))).toHaveLength(117);
    });
  });
  it("testBody returns only the named test", () => {
    const text = 'describe("x", () => {\n  it("a", () => {\n    foo();\n  });\n  it("b", () => {\n    bar();\n  });\n});\n';
    expect(testBody(text, "a")).toContain("foo()");
    expect(testBody(text, "a")).not.toContain("bar()");
  });
  describe("ledger rule", () => {
    const clean = { total: 0, fulfils: { synthetic: 0 } };
    const dirtyV = { total: 1, fulfils: { synthetic: 0 } };
    it("passes when the accepted test and the hook are clean, even if another test is dirty", () => {
      expect(ledgerErrors({ "suite the accepted": clean, "<hook>": clean, "suite other": dirtyV }, ["the accepted"], "f.js")).toEqual([]);
      expect(ledgerErrors({ "suite the accepted": clean }, ["the accepted"], "f.js")).toEqual([]);
    });
    it("fails when the accepted title saw non-fixture or synthetic traffic", () => {
      expect(ledgerErrors({ "suite the accepted": dirtyV }, ["the accepted"], "f.js")).toHaveLength(1);
      expect(ledgerErrors({ "suite the accepted": { total: 0, fulfils: { synthetic: 1 } } }, ["the accepted"], "f.js")).toHaveLength(1);
    });
    it("fails on a dirty <hook> entry", () => {
      expect(ledgerErrors({ "suite the accepted": clean, "<hook>": dirtyV }, ["the accepted"], "f.js").join()).toMatch(/<hook>/);
    });
  });

  describe("R55-8 explicit supersession of an earlier FAIL", () => {
    const R64 = "docs/delivery/acceptance-review-071-64.md";
    const files = (edit) => base().reviewFiles.map((f) => (f.name === R64 ? { ...f, text: edit(f.text) } : f));
    const final = (t) => t;
    const draftify = (t) => t.replace("(071-64)", "(071-64) — DRAFT");
    const r558 = (reviewFiles, id) => run({ reviewFiles }).err["R55-8"].filter((m) => m.startsWith(`${id} `));
    it("a later non-draft PASS that names the earlier review supersedes its FAIL", () => {
      expect(r558(files(final), "SR-14.2")).toEqual([]);
      expect(r558(files(final), "S-01")).toEqual([]);
      expect(r558(files(final), "SR-04.5")).toEqual([]);
    });
    it("a later non-draft PASS that does not name the earlier review does not supersede it", () => {
      const unnamed = files((t) => final(t).replace(/supersedes acceptance-review-071-60/g, "see the earlier review"));
      expect(r558(unnamed, "SR-14.2").join()).toMatch(/unsuperseded FAIL in acceptance-review-071-60/);
    });
    const stamp = (m) => m.replace(/PENDING-REVIEW-COMMIT/g, "0123456789abcdef0123456789abcdef01234567");
    const rowsR558 = (patch, id) => run(patch).err["R55-8"].filter((m) => m.startsWith(`${id} `));
    it("a DRAFT review's named PASS counts for a PENDING-REVIEW-COMMIT row", () => {
      expect(rowsR558({ reviewFiles: files(draftify), map: base().map.replace(/6334d48b6ef8ddf75c495db1403ddd4784643b9f/g, "PENDING-REVIEW-COMMIT") }, "SR-14.2")).toEqual([]);
    });
    it("a SHA-stamped row backed only by a DRAFT review is rejected", () => {
      expect(rowsR558({ reviewFiles: files(draftify), map: stamp(base().map) }, "SR-14.2").join()).toMatch(/no non-draft PASS/);
    });
    it("a DRAFT named PASS does not supersede a FAIL for a SHA-stamped row even beside another non-draft PASS", () => {
      const other = { name: "docs/delivery/acceptance-review-071-66.md", text: "# Per-ID acceptance review (071-66)\n\nReview date: 2026-12-12\n\n| SR-14.2 | PASS | a | b |\n" };
      expect(rowsR558({ reviewFiles: [...files(draftify), other], map: stamp(base().map) }, "SR-14.2").join()).toMatch(/unsuperseded FAIL in acceptance-review-071-60/);
    });
    it("a FAIL in an earlier-listed file still rejects the row", () => {
      const early = { name: "docs/delivery/acceptance-review-071-59.md", text: "# Per-ID acceptance review (071-59)\n\nReview date: 2026-12-12\n\n| SR-14.2 | FAIL | \"x\" | y |\n" };
      expect(r558([early, ...files(final)], "SR-14.2").join()).toMatch(/unsuperseded FAIL in acceptance-review-071-59/);
    });
    const rf = (n, d, v, extra = "") => ({ name: `docs/delivery/acceptance-review-071-${n}.md`, text: `# Per-ID acceptance review (071-${n})\n\n${d ? `Review date: ${d}\n\n` : ""}| SR-14.2 | ${v} | a | b ${extra}|\n` });
    it("an equal-date PASS from a lower slice does not supersede a higher-slice FAIL", () => {
      expect(r558([rf(66, "2026-12-12", "FAIL"), rf(65, "2026-12-12", "PASS", "supersedes acceptance-review-071-66 ")], "SR-14.2").join()).toMatch(/unsuperseded FAIL in acceptance-review-071-66/);
    });
    it("an equal-date PASS from a higher slice supersedes the FAIL", () => {
      expect(r558([rf(65, "2026-12-12", "FAIL"), rf(66, "2026-12-12", "PASS", "supersedes acceptance-review-071-65 ")], "SR-14.2")).toEqual([]);
    });
    it("an earlier-dated PASS does not supersede", () => {
      expect(r558([rf(65, "2026-12-12", "FAIL"), rf(66, "2026-12-11", "PASS", "supersedes acceptance-review-071-65 ")], "SR-14.2").join()).toMatch(/unsuperseded FAIL/);
    });
    it("a missing Review date on either side leaves the FAIL", () => {
      expect(r558([rf(65, null, "FAIL"), rf(66, "2026-12-12", "PASS", "supersedes acceptance-review-071-65 ")], "SR-14.2").join()).toMatch(/unsuperseded FAIL/);
      expect(r558([rf(65, "2026-12-12", "FAIL"), rf(66, null, "PASS", "supersedes acceptance-review-071-65 ")], "SR-14.2").join()).toMatch(/unsuperseded FAIL/);
    });
    it("a stem that merely starts with the FAIL's stem does not match", () => {
      expect(r558([rf(61, "2026-12-11", "FAIL"), rf(66, "2026-12-12", "PASS", "supersedes acceptance-review-071-610 ")], "SR-14.2").join()).toMatch(/unsuperseded FAIL/);
    });
    it("a DRAFT marker below the 10-line header does not make a review draft", () => {
      const t = "# Review (071-66)\n\nReview date: 2026-12-12\n\n" + "filler\n".repeat(6) + "DRAFT\n\n| SR-14.2 | PASS | a | b |\n";
      expect(rowsR558({ reviewFiles: [{ name: "docs/delivery/acceptance-review-071-66.md", text: t }], map: stamp(base().map) }, "SR-14.2")).toEqual([]);
    });
    it("a Review date below the 10-line header counts as missing", () => {
      const late = { name: "docs/delivery/acceptance-review-071-66.md", text: "# Review (071-66)\n\n" + "filler\n".repeat(8) + "Review date: 2026-12-12\n\n| SR-14.2 | PASS | a | supersedes acceptance-review-071-65 |\n" };
      expect(r558([rf(65, "2026-12-11", "FAIL"), late], "SR-14.2").join()).toMatch(/unsuperseded FAIL/);
    });
    it("a lowercase draft marker in the header is detected", () => {
      const d = { ...rf(66, "2026-12-12", "PASS"), text: "# Review (071-66)\n\n> draft pending\n\nReview date: 2026-12-12\n\n| SR-14.2 | PASS | a | b |\n" };
      expect(rowsR558({ reviewFiles: [d], map: stamp(base().map) }, "SR-14.2").join()).toMatch(/no non-draft PASS/);
    });
    it("a FAIL then PASS in the same file is still a FAIL", () => {
      const same = { name: "docs/delivery/acceptance-review-071-65.md", text: "# Per-ID acceptance review (071-65)\n\nReview date: 2026-12-12\n\n| SR-14.2 | FAIL | a | b |\n| SR-14.2 | PASS | a | supersedes acceptance-review-071-65 |\n" };
      expect(r558([same], "SR-14.2").join()).toMatch(/unsuperseded FAIL in acceptance-review-071-65/);
    });
  });
});
