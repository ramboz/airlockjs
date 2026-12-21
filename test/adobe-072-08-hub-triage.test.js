// 072-08 S6f f-3b: the committed hub-mode replay differs from flag-off only in classified, scoped ways.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkTriage, diffReports } from "../rig/hub-replay-diff.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const triage = read("rig/hub-replay-triage.json");
const diffs = () => diffReports(read("docs/delivery/offline-replay-evidence/vitest-report.json"), read("docs/delivery/offline-replay-evidence-hub/vitest-report.json"));

describe("hub-mode replay triage", () => {
  it("names every hub-vs-flag-off difference, and nothing that no longer differs", () => {
    const { unclassified, stale } = checkTriage(diffs(), triage);
    expect(unclassified).toEqual([]);
    expect(stale).toEqual([]);
  });

  it("scopes each entry to one test and one assertion; intended classes give a reason and gaps name a defined gap", () => {
    for (const e of triage.tests) {
      expect(e.file && e.test, "an entry names its file and test").toBeTruthy();
      if (e.hub === "failed") expect(e.assertion.length, `${e.test} needs its assertion`).toBeGreaterThan(10);
      if (e.bucket === "G") expect(triage.gaps[e.gap], `${e.test} names a defined gap`).toBeTruthy();
      else if (e.bucket !== "improved") expect(e.reason, `${e.test} states why`).toBeTruthy();
      expect(["I1", "I2", "I3", "H", "G", "improved"]).toContain(e.bucket);
    }
  });

  it("an unlisted difference, a changed assertion and a stale entry are all caught", () => {
    const d = diffs();
    expect(checkTriage(d.slice(1), triage).stale).toHaveLength(1);
    expect(checkTriage(d, { ...triage, tests: triage.tests.slice(1) }).unclassified).toHaveLength(1);
    const moved = d.map((x, i) => (i === 0 && x.hub === "failed" ? { ...x, message: "a different assertion" } : x));
    expect(checkTriage(moved, triage).unclassified.length).toBe(d[0].hub === "failed" ? 1 : 0);
  });

  it("a test failing in both modes for a different reason is a difference, and an id-only change is not", () => {
    const rep = (msg) => ({ testResults: [{ name: "/x/test/a.test.js", assertionResults: [{ fullName: "t", status: "failed", failureMessages: [msg] }] }] });
    expect(diffReports(rep("expected 1 to be 2"), rep("expected [] to have length 1"))).toHaveLength(1);
    expect(diffReports(rep("bad 123e4567-e89b-12d3-a456-426614174000"), rep("bad 223e4567-e89b-12d3-a456-426614174999"))).toHaveLength(0);
  });

  it("a volatile test is exempt only while both modes fail at the offline guard", () => {
    const mkd = (flagOffMessage, message, test = "t") => [{ file: "a.test.js", test, flagOff: "failed", hub: "failed", message, flagOffMessage }];
    const tri = { tests: [], volatile: [{ file: "a.test.js", test: "t" }] };
    const G = "Error: offline guard: 4 non-fixture request(s)";
    expect(checkTriage(mkd(G, G), tri).unclassified).toHaveLength(0);
    expect(checkTriage(mkd(G, "AssertionError: expected 1 to be 2"), tri).unclassified).toHaveLength(1);
    expect(checkTriage(mkd("AssertionError: x", G), tri).unclassified).toHaveLength(1);
    expect(checkTriage(mkd(G, G, "other"), tri).unclassified).toHaveLength(1);
  });
});
