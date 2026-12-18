// Hygiene guard: the real Adobe org ID must never be committed. Fixtures and tests carry one
// fake, format-preserving placeholder; live scripts read the real ID from the environment.
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PLACEHOLDER_ID = "DEADBEEFDEADBEEFDEADBEEF";
// Obviously synthetic IDs used by unit tests and docs to model "another org" or config shape.
const SYNTHETIC_IDS = new Set([
  PLACEHOLDER_ID,
  "00000000000000000000000A",
  "0000000000000000000000AA",
  "000000000000000000000000",
  "ABCDEF0123456789ABCDEF01",
  "FEDCBA9876543210FEDCBA98",
  "AAAAAAAAAAAAAAAAAAAAAAAA",
  "BBBBBBBBBBBBBBBBBBBBBBBB",
]);
const ORG_SHAPE = /(?<![0-9A-Za-z])([0-9A-F]{24})(@|_|%40|%2540)AdobeOrg/gi;

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 })
  .split("\0")
  .filter(Boolean);
const texts = tracked.flatMap((f) => {
  try {
    return [[f, readFileSync(f, "latin1")]];
  } catch {
    return [];
  }
});

describe("org ID leak guard", () => {
  it("every org-shaped value in tracked files is the placeholder", () => {
    const leaks = [];
    for (const [f, s] of texts) {
      if (f === "test/org-id-leak-guard.test.js") continue;
      for (const m of s.matchAll(ORG_SHAPE)) if (!SYNTHETIC_IDS.has(m[1].toUpperCase())) leaks.push(f);
    }
    expect([...new Set(leaks)]).toEqual([]);
  });

  it.runIf(Boolean(process.env.AIRLOCK_DEMO_ORG_ID))("the live org ID (from env) appears in no tracked file", () => {
    const id = process.env.AIRLOCK_DEMO_ORG_ID.split("@")[0].toLowerCase();
    const hits = texts.filter(([, s]) => s.toLowerCase().includes(id)).map(([f]) => f);
    expect(hits).toEqual([]);
  });
});
