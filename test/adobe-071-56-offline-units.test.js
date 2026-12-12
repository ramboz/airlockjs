// 071-56: default-run (never skipped) unit tests for the pure parts of the offline guard and evidence.
import { describe, it, expect, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNoHookViolations, beginTest, endTest, recordViolation, isFixtureBody, fixtureAllowlist } from "./helpers/offline-guard.js";
import { GUARD_FILES, computeBindings, buildTests, ledgerHashes, sha256, verifyEvidenceFiles } from "./helpers/offline-evidence.js";
import { ensureAlloyBundle } from "../rig/adobe-b1-replay.mjs";

const url = "https://example.invalid/x";
const pair = (u, b) => `${u}\0${sha256(b)}`;
const a = { fixturePairs: new Set([pair("https://example.invalid/x", "recorded"), pair("https://example.invalid/x", ""), pair("https://example.invalid/full", "payload")]), statics: new Set() };

describe("fixture classification", () => {
  it("a recorded (URL, body) pair counts as fixture", () => expect(isFixtureBody("recorded", url, a)).toBe(true));
  it("an unrecorded body does not", () => expect(isFixtureBody("other", url, a)).toBe(false));
  it("a recorded body served from a different URL does not", () => expect(isFixtureBody("recorded", "https://elsewhere.invalid/y", a)).toBe(false));
  it("an empty body passes only where the recording at that URL was empty (catch-all 204 is not fixture)", () => {
    expect(isFixtureBody("", url, a)).toBe(true);
    expect(isFixtureBody("", "https://example.invalid/full", a)).toBe(false);
    expect(isFixtureBody("", "https://elsewhere.invalid/y", a)).toBe(false);
  });
  it("the real allowlist is built from the committed fixtures", () => expect(fixtureAllowlist().fixturePairs.size).toBeGreaterThan(0));
});

describe("AIRLOCK_OFFLINE refuses downloads", () => {
  const prev = process.env.AIRLOCK_OFFLINE;
  const prevFetch = globalThis.fetch;
  const prevBundle = process.env.AIRLOCK_ALLOY_BUNDLE;
  const restore = (k, v) => (v === undefined ? delete process.env[k] : (process.env[k] = v));
  afterEach(() => { restore("AIRLOCK_OFFLINE", prev); restore("AIRLOCK_ALLOY_BUNDLE", prevBundle); delete process.env.AIRLOCK_MARTECH_DIR; globalThis.fetch = prevFetch; });
  it("ensureAlloyBundle and ensureMartechAsset throw instead of fetching", async () => {
    process.env.AIRLOCK_OFFLINE = "1";
    let fetched = 0;
    globalThis.fetch = async () => { fetched++; throw new Error("network"); };
    const dir = mkdtempSync(join(tmpdir(), "offl-"));
    process.env.AIRLOCK_ALLOY_BUNDLE = join(dir, "absent.js");
    process.env.AIRLOCK_MARTECH_DIR = dir;
    await expect(ensureAlloyBundle()).rejects.toThrow(/AIRLOCK_OFFLINE/);
    const { ensureMartechAsset } = await import("../rig/adobe-b5-martech.mjs?offline-units");
    await expect(ensureMartechAsset("index.js")).rejects.toThrow(/AIRLOCK_OFFLINE/);
    expect(fetched).toBe(0);
  });
});

describe("evidence tamper detection", () => {
  const mk = () => {
    const root = mkdtempSync(join(tmpdir(), "ev-"));
    const ev = join(root, "docs/delivery/offline-replay-evidence");
    mkdirSync(join(ev, "ledger"), { recursive: true });
    const report = { testResults: [{ name: join(root, "test/a.test.js"), assertionResults: [{ fullName: "t one", title: "one", status: "passed" }] }] };
    const raw = JSON.stringify(report);
    writeFileSync(join(ev, "vitest-report.json"), raw);
    writeFileSync(join(ev, "ledger/a.test.js.json"), JSON.stringify({ tests: { t_one: {}, "t one": { total: 0, fulfils: { synthetic: 0 } } } }));
    const evidence = { reportSha256: createHash("sha256").update(raw).digest("hex"), ledgerSha256: ledgerHashes(ev), tests: buildTests(root, report, { "a.test.js": { "t one": { total: 0, fulfils: { synthetic: 0 } } } }) };
    return { root, ev, evidence };
  };
  it("untouched evidence verifies", () => { const m = mk(); expect(verifyEvidenceFiles(m.root, m.evidence)).toEqual([]); });
  it("paths recorded under another checkout root resolve to the same repo-relative files", () => {
    const root = mkdtempSync(join(tmpdir(), "ev-"));
    mkdirSync(join(root, "test"), { recursive: true });
    writeFileSync(join(root, "test/a.test.js"), "");
    const report = { testResults: [{ name: "/some/other/checkout/.worktrees/x/test/a.test.js", assertionResults: [{ fullName: "t one", title: "one", status: "passed" }] }] };
    const led = { "a.test.js": { "t one": { total: 0, fulfils: { synthetic: 0 } } } };
    expect(buildTests(root, report, led)).toEqual(buildTests(root, { testResults: [{ ...report.testResults[0], name: join(root, "test/a.test.js") }] }, led));
    expect(buildTests(root, report, led)[0].file).toBe("test/a.test.js");
  });
  it("a recorded path under root/.worktrees/<other> resolves to the tracked repo-relative file", () => {
    const root = mkdtempSync(join(tmpdir(), "ev-"));
    mkdirSync(join(root, "test"), { recursive: true });
    writeFileSync(join(root, "test/a.test.js"), "");
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["add", "test/a.test.js"], { cwd: root });
    const report = { testResults: [{ name: join(root, ".worktrees/other/test/a.test.js"), assertionResults: [{ fullName: "t one", title: "one", status: "passed" }] }] };
    expect(buildTests(root, report, {})[0].file).toBe("test/a.test.js");
  });
  it("a tampered report hash, ledger or status is reported", () => {
    let m = mk();
    writeFileSync(join(m.ev, "vitest-report.json"), JSON.stringify({ testResults: [] }));
    expect(verifyEvidenceFiles(m.root, m.evidence).join()).toMatch(/reportSha256/);
    m = mk();
    writeFileSync(join(m.ev, "ledger/a.test.js.json"), JSON.stringify({ tests: {} }));
    expect(verifyEvidenceFiles(m.root, m.evidence).join()).toMatch(/ledger/);
    m = mk();
    m.evidence.tests[0].status = "failed";
    expect(verifyEvidenceFiles(m.root, m.evidence).join()).toMatch(/rebuilt/);
    m = mk();
    delete m.evidence.ledgerSha256;
    expect(verifyEvidenceFiles(m.root, m.evidence).join()).toMatch(/ledgerSha256/);
  });
});

describe("hook-time violations", () => {
  it("a violation recorded between tests fails the file", () => {
    beginTest("/x/hook-case.test.js", "a test");
    endTest();
    expect(() => assertNoHookViolations("/x/hook-case.test.js")).not.toThrow();
    recordViolation("request", "GET https://example.invalid/late");
    expect(() => assertNoHookViolations("/x/hook-case.test.js")).toThrow(/hook-time violation/);
  });
});

describe("product binding", () => {
  const mk = () => {
    const dir = mkdtempSync(join(tmpdir(), "bind-"));
    const put = (f, c) => { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), c); };
    for (const f of GUARD_FILES) put(f, "g");
    put("test/fixtures/adobe-capture/a.json", "{}");
    put("rig/adobe-compat-rows.mjs", "rows v1");
    put("rig/other.mjs", "other v1");
    put("core/x.js", "x");
    put("test/t.test.js", "t");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["add", "-A"], { cwd: dir });
    return { dir, put };
  };
  it("071-57: a change to rig/adobe-compat-rows.mjs changes productSha256", () => {
    const { dir, put } = mk();
    const before = computeBindings(dir, ["test/t.test.js"]).productSha256;
    put("rig/adobe-compat-rows.mjs", "rows v2");
    expect(computeBindings(dir, ["test/t.test.js"]).productSha256).not.toBe(before);
    put("rig/other.mjs", "other v2");
    expect(computeBindings(dir, ["test/t.test.js"]).productSha256).not.toBe(before);
  });
});
