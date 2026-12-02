import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { BUNDLE_SHA, makeFake, realAirlockState } from "./helpers/fake-hosted-browser.js";

// Executes the REAL production `playwrightDriver` (through the real `runPair`/`runArm`) against a fake browser, fake
// network routes and a fake DevTools collector. No browser, page or vendor is ever contacted.
const REPO = resolve(import.meta.dirname, "..");
const HP = "probes/adobe-compatibility/hosted-pair";
const sh = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
const sha = (t) => createHash("sha256").update(t).digest("hex");
const AIRLOCK_URL = /^https:\/\/main--aem-eds-airlock-poc--adobe-rnd\.aem\.page\/\?airlock-pair=v1&arm=airlock&run=airlock064-[a-f0-9]{32}&state=S1&google-ads=off&meta-pixel=off$/;

let root, repo, mod, guard, base, airlockState;
beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "pair-driver-")));
  repo = join(root, "repo");
  mkdirSync(repo);
  for (const f of ["core", "connectors", "adapters", "test/fixtures/adobe-capture", "build.mjs", "package.json"]) {
    mkdirSync(dirname(join(repo, f)), { recursive: true });
    cpSync(join(REPO, f), join(repo, f), { recursive: true });
  }
  cpSync(join(REPO, HP), join(repo, HP), { recursive: true });
  execFileSync("git", ["init", "-q", repo]);
  sh(repo, "add", "-A");
  sh(repo, "-c", "core.hooksPath=/dev/null", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "fixture");
  mod = await import(pathToFileURL(join(repo, HP, "runner.mjs")).href);
  guard = await import(pathToFileURL(join(repo, HP, "guard.mjs")).href);
  base = mod.loadBaseline(repo);
  airlockState = await realAirlockState({ datastreamId: base.datastreamId, orgId: base.orgId });
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

async function receipt() {
  const out = join(root, `out-${Math.random().toString(36).slice(2)}`);
  const r = {
    verdict: "pass", head: sh(repo, "rev-parse", "HEAD"), tree: sh(repo, "rev-parse", "HEAD^{tree}"), guard_sha256: guard.GUARD_SHA256,
    run_location_sha256: sha(out), assets_sha256: { bundle: BUNDLE_SHA }, target_sha256: guard.normalizeTarget(base.pageUrl),
  };
  const file = join(root, `receipt-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(file, JSON.stringify(r));
  return { file, out };
}

async function pair(tweak) {
  const f = makeFake({ base, airlockState, tweak });
  const r = await receipt();
  const result = await mod.runPair({ out: r.out, readiness: r.file, repo, driver: (a) => mod.playwrightDriver(a, f.deps) });
  const dir = r.out;
  const raw = (arm) => (existsSync(join(dir, `raw-${arm}.json`)) ? JSON.parse(readFileSync(join(dir, `raw-${arm}.json`), "utf8")) : null);
  return { f, result, raw, dir, out: r.out };
}
describe("real driver: the Airlock arm loads the pair URL (F1)", () => {
  it("navigates the stock arm to the baseline URL and the Airlock arm to the airlock-pair opt-in URL", async () => {
    const { f } = await pair();
    expect(f.gotos[0]).toBe(base.pageUrl);
    expect(f.gotos[1]).toMatch(AIRLOCK_URL);
    expect(new URL(f.gotos[1]).searchParams.get("run")).toBe(new URL(base.pageUrl).searchParams.get("run"));
  });
});

describe("real driver: governed boot consent is held, not aborted, by the pre-vendor gate (F2)", () => {
  it("lets the page-supplied boot consent reach the wire after the gate opens, and asserts configure settled", async () => {
    const { f, raw } = await pair();
    expect(f.aborted.filter((a) => a.rec === "set-consent")).toEqual([]);
    const a = raw("airlock");
    expect(a.wire.some((w) => /\/privacy\/set-consent/.test(w.url) && w.status === 200)).toBe(true);
    expect(a.problems.join()).not.toMatch(/pre-vendor|consent/i);
  });

  it("does not release the held consent before the gate verdict (nothing spent while undecided)", async () => {
    const { f, raw } = await pair((s) => { s.state.controls.configIntegrity.pinComplete = false; });
    const a = raw("airlock");
    expect(a.gate_problems.length).toBeGreaterThan(0);
    expect(f.wire.filter((w) => !w.failed)).toEqual([]);
    expect(a.spent).toMatchObject({ "set-consent": 0, interact: 0 });
  });

  it("rejects a run whose chamber never reported configure settled, even when `ready` is an empty array", async () => {
    const { raw } = await pair((s) => { s.afterRun = (st) => { st.summary.configureSettled = undefined; st.ready = []; }; });
    expect(raw("airlock").problems.join()).toMatch(/configure/i);
  });
});

describe("real driver: each arm has its own fresh profile (F3)", () => {
  it("launches stock and Airlock in distinct, empty profiles inside the private run tree", async () => {
    const { f, out } = await pair();
    expect(f.launches).toHaveLength(2);
    const [s, a] = f.launches.map((l) => l.profile);
    expect(s).not.toBe(a);
    for (const l of f.launches) { expect(l.preexisting).toEqual([]); expect(l.profile.startsWith(out + sep)).toBe(true); }
  });
});

describe("real driver: the settled controls are actually enforced (F4)", () => {
  const unsafe = {
    "extra egress purpose": (s) => { s.state.controls.egressPurposes = ["analytics_storage", "personalization", "marketing"]; },
    "overridden denylist": (s) => { s.state.controls.denylist = { ...s.state.controls.denylist, overridden: true }; },
    "emptied denylist": (s) => { s.state.controls.denylist = { ...s.state.controls.denylist, list: [] }; },
    "other tenant pin": (s) => { s.state.controls.configIntegrity.pinnedTenant = "other-datastream"; },
    "release disposition": (s) => { s.state.controls.configIntegrity.disposition = "release"; },
    "consent gate not wired": (s) => { s.state.controls.consentGateWired = false; },
    "consent not held": (s) => { s.state.controls.consentHold = false; },
    "consent at boot not the granted vector": (s) => { s.state.controls.consentAtBoot = { analytics_storage: "denied", personalization: "denied" }; },
  };
  for (const [name, tweak] of Object.entries(unsafe)) {
    it(`refuses before any vendor spend: ${name}`, async () => {
      const { f, raw } = await pair(tweak);
      expect(raw("airlock").gate_problems.length).toBeGreaterThan(0);
      expect(f.wire.filter((w) => !w.failed)).toEqual([]);
    });
  }

  it("fails a completed run whose state shows held / overridden / mismatched dispatch counters", async () => {
    for (const mutate of [(s) => { s.held = 1; }, (s) => { s.consentHeld = 1; }, (s) => { s.overridden = 1; }, (s) => { s.mainDispatch.count = 7; }]) {
      const { raw } = await pair((s) => { s.afterRun = (st) => mutate(st); });
      expect(raw("airlock").problems.length).toBeGreaterThan(0);
    }
  });
});

describe("real driver: failures keep every accumulated receipt (F7)", () => {
  it("a thrown step keeps the steps, wire (boot consent) and closes the context and collector", async () => {
    const { f, raw } = await pair((s) => { s.failPush = true; });
    const a = raw("airlock");
    expect(a.error).toBeTruthy();
    expect(a.steps.length).toBeGreaterThan(0);
    expect(a.wire.length).toBeGreaterThan(0);
    expect(a.problems.join()).not.toMatch(/driver returned nothing/);
    expect(f.closed).toBeGreaterThanOrEqual(2);
    expect(f.collectorClosed).toBeGreaterThanOrEqual(2);
  });

  it("a termination signal during an arm writes the final result, finishes the ledger and cleans up before exiting", async () => {
    let release;
    const hold = new Promise((r) => { release = r; });
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined);
    const f = makeFake({ base, airlockState, tweak: (s) => { s.holdGoto = hold; } });
    const r = await receipt();
    const run = mod.runPair({ out: r.out, readiness: r.file, repo, driver: (a) => mod.playwrightDriver(a, f.deps) });
    await new Promise((res) => setTimeout(res, 50));
    process.emit("SIGTERM", "SIGTERM");
    await new Promise((res) => setTimeout(res, 100));
    try {
      expect(existsSync(join(r.out, "result.json"))).toBe(true);
      expect(JSON.parse(readFileSync(join(r.out, "ledger.json"), "utf8")).arms.stock.state).toBe("FINISHED");
      expect(f.closed).toBeGreaterThanOrEqual(1);
    } finally { release(); await run.catch(() => {}); exit.mockRestore(); }
  });
});
