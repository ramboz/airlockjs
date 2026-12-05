import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, chmodSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Executes the REAL runner against a throwaway git checkout of the working tree (never the repository itself), with a
// preload that makes any browser import fail, so "no traffic before the gate" is witnessed rather than assumed.
const REPO = resolve(import.meta.dirname, "..");
const HP = "probes/adobe-compatibility/hosted-pair";
const sh = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
const sha = (t) => createHash("sha256").update(t).digest("hex");

let root, repo, trap;
const fresh = (name) => join(root, name);

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "pair-exec-")));
  repo = join(root, "repo");
  mkdirSync(repo);
  const files = ["core", "connectors", "adapters", "test/fixtures/adobe-capture", "build.mjs", "package.json"];
  for (const f of files) { mkdirSync(join(repo, f, ".."), { recursive: true }); cpSync(join(REPO, f), join(repo, f), { recursive: true }); }
  cpSync(join(REPO, HP), join(repo, HP), { recursive: true });
  execFileSync("git", ["init", "-q", repo]);
  sh(repo, "add", "-A");
  sh(repo, "-c", "core.hooksPath=/dev/null", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "fixture");
  trap = join(root, "trap.mjs");
  writeFileSync(trap, "import { register } from 'node:module';\nregister('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (/^(playwright|playwright-core)(\\\\/|$)/.test(s)) throw new Error('BROWSER_TOUCHED'); return n(s, c); }`));\n");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (args, cwd = repo) => spawnSync(process.execPath, ["--import", trap, join(cwd, HP, "runner.mjs"), ...args], { cwd, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } });

describe("real runner: source custody before any traffic (B7/B8)", () => {
  it("refuses a dirty tree with exit 5, creates no run location and touches no browser", () => {
    writeFileSync(join(repo, "stray.txt"), "x");
    try {
      const out = fresh("dirty-out");
      const r = run(["--live", "--readiness", join(root, "none.json"), "--out", out]);
      expect(r.status).toBe(5);
      expect(r.stderr).toMatch(/dirty-tree/);
      expect(r.stderr).not.toMatch(/BROWSER_TOUCHED/);
      expect(existsSync(out)).toBe(false);
    } finally { rmSync(join(repo, "stray.txt")); }
  });

  it("refuses describe too when the tree is dirty (no side effect before preflight)", () => {
    writeFileSync(join(repo, "stray.txt"), "x");
    try { expect(run(["--describe"]).status).toBe(5); } finally { rmSync(join(repo, "stray.txt")); }
  });

  it("refuses a clean tree without a readiness receipt (exit 2) and without creating a run location", () => {
    const out = fresh("noreceipt-out");
    const r = run(["--live", "--readiness", join(root, "none.json"), "--out", out, "--journey", "native"]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("refused:");
    expect(existsSync(out)).toBe(false);
  });

  it("requires an explicit --journey for --live (no silent proxy default)", () => {
    const out = fresh("nojourney-out");
    const r = run(["--live", "--readiness", join(root, "none.json"), "--out", out]);
    expect(r.status).toBe(1);
    expect(existsSync(out)).toBe(false);
  });

  it("refuses unknown usage and the retired allow flag", () => {
    expect(run(["--allow-vendor"]).status).toBe(1);
  });

  it("refuses an unknown --journey before any side effect", () => {
    const out = fresh("badjourney-out");
    const r = run(["--live", "--readiness", join(root, "none.json"), "--out", out, "--journey", "bogus"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("--journey must be one of proxy|native");
    expect(existsSync(out)).toBe(false);
  });

  it("refuses an unknown --journey for --describe", () => {
    const r = run(["--describe", "--journey", "bogus"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("--journey must be one of proxy|native");
  });
});

async function load() { return import(pathToFileURL(join(repo, HP, "runner.mjs")).href); }
const guardOf = async () => import(pathToFileURL(join(repo, HP, "guard.mjs")).href);

async function receipt(over = {}) {
  const g = await guardOf();
  const { loadBaseline } = await load();
  const base = loadBaseline(repo);
  const out = fresh(`out-${Math.random().toString(36).slice(2)}`);
  const bundle = sha("bundle");
  const r = {
    verdict: "pass", head: sh(repo, "rev-parse", "HEAD"), tree: sh(repo, "rev-parse", "HEAD^{tree}"), guard_sha256: g.GUARD_SHA256,
    run_location_sha256: sha(out), assets_sha256: { bundle }, target_sha256: g.normalizeTarget(base.pageUrl), journey: "proxy", ...over,
  };
  const file = fresh(`receipt-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(file, JSON.stringify(r));
  return { file, out, bundle };
}

describe("real runner: head and tree custody are bound to the receipt", () => {
  it("refuses a native receipt run as proxy (and a proxy receipt run as native), spending nothing", async () => {
    const { runPair } = await load();
    for (const [rj, runJ] of [["native", "proxy"], ["proxy", "native"]]) {
      const r = await receipt({ journey: rj });
      let called = 0;
      await expect(runPair({ out: r.out, readiness: r.file, repo, bundleSha: r.bundle, journey: runJ, driver: async () => { called++; } })).rejects.toThrow(/readiness/);
      expect(called).toBe(0);
      expect(existsSync(r.out)).toBe(false);
    }
  });

  it("refuses a receipt for another head and for another tree, spending nothing", async () => {
    const { runPair } = await load();
    for (const over of [{ head: "0".repeat(40) }, { tree: "0".repeat(40) }]) {
      const r = await receipt(over);
      let called = 0;
      await expect(runPair({ out: r.out, readiness: r.file, repo, bundleSha: r.bundle, driver: async () => { called++; } })).rejects.toThrow(/readiness/);
      expect(called).toBe(0);
      expect(existsSync(r.out)).toBe(false);
    }
  });
});

describe("real runner: failures are never success-shaped and always leave a final record (B7)", () => {
  const ledgerOf = (out) => JSON.parse(readFileSync(join(out, "ledger.json"), "utf8"));
  const resultOf = (out) => JSON.parse(readFileSync(join(out, "result.json"), "utf8"));

  it("a driver that throws ends the arm in the ledger, writes a result, stops, and is not complete", async () => {
    const { runPair } = await load();
    const r = await receipt();
    const res = await runPair({ out: r.out, readiness: r.file, repo, driver: async () => { throw new Error("launch failed"); } });
    expect(res.outcome).toBe("incomplete");
    expect(res.live_evidence).toBe(false);
    expect(ledgerOf(r.out).arms.stock).toMatchObject({ state: "FINISHED", outcome: "ERROR:E_BROWSER" });
    expect(ledgerOf(r.out).arms.airlock).toBeUndefined();
    expect(resultOf(r.out).failures.join()).toMatch(/E_BROWSER/);
  });

  it("an empty driver result (lost evidence) is incomplete, not success", async () => {
    const { runPair } = await load();
    const r = await receipt();
    const res = await runPair({ out: r.out, readiness: r.file, repo, driver: async () => ({ steps: [], settled: false, evidence: {}, snapshot: { wire: [], sockets: [], scriptSha: {}, errors: [] } }) });
    expect(res.outcome).toBe("incomplete");
    expect(res.unsettled).toBe(true);
    expect(res.failures.join()).toMatch(/unsettled|scenario-incomplete/);
  });

  it("a failed pre-vendor gate keeps vendor traffic closed, spends nothing and stops before the other arm", async () => {
    const { runPair } = await load();
    const r = await receipt();
    const seen = [];
    const res = await runPair({
      out: r.out, readiness: r.file, repo,
      driver: async ({ arm, gate }) => { seen.push(arm); const problems = gate.verify({ eds: {}, config: null, alloyShas: [] }); return { steps: [], settled: false, gateProblems: problems, evidence: {} }; },
    });
    expect(seen).toEqual(["stock"]);
    expect(res.outcome).toBe("incomplete");
    expect(ledgerOf(r.out).arms.stock.spent).toEqual({ interact: 0, "set-consent": 0 });
    expect(res.failures.length).toBeGreaterThan(0);
  });

  it("a rejected SDK step and an HTTP error fail the arm", async () => {
    const { runPair } = await load();
    const r = await receipt();
    const wire = [{ target: "page", method: "POST", url: "https://edge.adobedc.net/ee/v1/interact?configId=x", body: "{}", status: 500, failed: false, initiatorScripts: [] }];
    const res = await runPair({ out: r.out, readiness: r.file, repo, driver: async () => ({ steps: [{ name: "configure", status: "rejected" }], settled: true, evidence: {}, snapshot: { wire, sockets: [], scriptSha: {}, errors: [] } }) });
    expect(res.outcome).toBe("incomplete");
    expect(res.failures.join()).toMatch(/sdk-step-failed|http-error/);
  });

  it("matched consent through the real runPair: a stock arm with consent then interact is COMPLETED; without consent it is INCOMPLETE", async () => {
    const { runPair, loadBaseline } = await load();
    const base = loadBaseline(repo);
    const w = (kind, body) => ({ target: "page", method: "POST", url: `https://adobedc.demdex.net/ee/v1/${kind}?configId=x`, body, status: 200, failed: false, initiatorScripts: [] });
    const ok = (extra) => async ({ arm }) => {
      if (arm !== "stock") throw new Error("stop after stock");
      const evidence = { eds: {}, config: null, alloyShas: [] };
      return { steps: ["configure", "getLibraryInfo", "setConsent", "sendEvent"].map((name) => ({ name, status: "fulfilled" })), settled: true, evidence, snapshot: { wire: extra, sockets: [], scriptSha: {}, errors: [] } };
    };
    const raw = (out) => JSON.parse(readFileSync(join(out, "raw-stock.json"), "utf8"));
    const green = await receipt();
    await runPair({ out: green.out, readiness: green.file, repo, driver: ok([w("privacy/set-consent", base.frozenConsent.request_body), w("interact", "{}")]) });
    // The consent leg is judged here; the full journey (query/render/display) is covered by adobe-hosted-pair-journey.test.js.
    expect(raw(green.out).problems.join()).not.toMatch(/set-consent/);
    const red = await receipt();
    await runPair({ out: red.out, readiness: red.file, repo, driver: ok([w("interact", "{}")]) });
    expect(raw(red.out).problems.join()).toMatch(/exactly one set-consent/);
  });

  describe("H1/own-offer: the stock arm accepts unrelated propositions but stops on a missing, wrong or ambiguous owned offer", () => {
    const run = async (propsOf, { displayIds, rendered = true } = {}) => {
      const { runPair, loadBaseline } = await load();
      const g = await guardOf();
      const base = loadBaseline(repo);
      const D = g.GUARD_DEFINITION, N = D.journey_native;
      const w = (kind, body, responseBody) => ({ target: "page", method: "POST", url: `https://adobedc.demdex.net/ee/v1/${kind}?configId=x`, body, responseBody, status: 200, failed: false, initiatorScripts: [] });
      const HTML = '<span data-airlock-readiness="true">Airlock inactive access-check offer</span>';
      const hash = (await import("node:crypto")).createHash("sha256").update(HTML).digest("hex");
      const mk = (id, act, exp, item, content, sel = D.journey_slot) => ({ id, scope: N.scope, scopeDetails: { activity: { id: act }, experience: { id: exp }, correlationID: `${act}:${exp}:0` }, items: [{ id: item, schema: N.schema, data: { type: N.action, selector: sel, content } }] });
      const own = mk("own", N.activity, N.experience, N.item, HTML), other = (id) => ({ id, scope: N.scope, scopeDetails: { activity: { id: "999" }, experience: { id: "0" } }, items: [{ schema: "https://ns.adobe.com/personalization/default-content-item", data: { content: "x" } }] });
      const payload = propsOf({ own, other, mk, HTML, N });
      const query = w("interact", JSON.stringify({ events: [{ query: { personalization: { decisionScopes: [N.scope] } } }] }), JSON.stringify({ handle: [{ type: "personalization:decisions", payload }] }));
      const display = w("interact", JSON.stringify({ events: [{ xdm: { eventType: "decisioning.propositionDisplay", _experience: { decisioning: { propositions: (displayIds ?? ["o1", "own", "o2"]).map((id) => ({ id, scope: N.scope })) } } } }] }));
      const seen = [];
      const r = await receipt({ journey: "native" });
      const res = await runPair({
        out: r.out, readiness: r.file, repo, journey: "native",
        driver: async ({ arm }) => {
          seen.push(arm);
          const evidence = { eds: {}, config: null, alloyShas: [], rendered: rendered ? [{ scope: N.scope, hash, ok: true }] : [] };
          return { steps: ["configure", "getLibraryInfo", "setConsent", "query", "render", "display"].map((name) => ({ name, status: "fulfilled" })), settled: true, gateProblems: [], evidence, snapshot: { wire: [w("privacy/set-consent", base.frozenConsent.request_body), query, display], sockets: [], scriptSha: {}, errors: [] } };
        },
      });
      return { seen, res, r };
    };
    const stops = async (props, opts, re) => {
      const { seen, res, r } = await run(props, opts);
      expect(seen).toEqual(["stock"]);
      expect(ledgerOf(r.out).arms.airlock).toBeUndefined();
      expect(res.outcome).toBe("incomplete");
      expect(res.failures.join("\n")).toMatch(re);
    };
    it("three propositions with the owned one first and three display references: no stock journey problem", async () => {
      const { res } = await run(({ own, other }) => [own, other("o1"), other("o2")], { displayIds: ["own", "o1", "o2"] });
      expect(res.failures.join("\n")).not.toMatch(/unrelated-proposition|offer-mismatch|display-mismatch|render-missing/);
    });
    it("a missing owned offer stops the run", () => stops(({ other }) => [other("o1"), other("o2"), other("o3")], {}, /^stock: .*unrelated-proposition/m));
    it("a wrong owner (activity) stops the run", () => stops(({ mk, HTML, N }) => [mk("own", "1", N.experience, N.item, HTML)], {}, /^stock: .*unrelated-proposition/m));
    it("an ambiguous (duplicate) owned offer stops the run", () => stops(({ own }) => [own, { ...own, id: "dup" }], {}, /^stock: .*unrelated-proposition/m));
    it("an owned offer with a mismatched selector stops the run", () => stops(({ mk, HTML, N }) => [mk("own", N.activity, N.experience, N.item, HTML, "#other")], {}, /^stock: .*unrelated-proposition/m));
    it("a display with no owned reference, or two, stops the run", async () => {
      await stops(({ own, other }) => [own, other("o1")], { displayIds: ["o1"] }, /^stock: .*display-mismatch/m);
      await stops(({ own, other }) => [own, other("o1")], { displayIds: ["own", "own"] }, /^stock: .*display-mismatch/m);
    });
  });

  it("the run location is used once: a second run into it is refused and the ledger is never reset", async () => {
    const { runPair } = await load();
    const r = await receipt();
    await runPair({ out: r.out, readiness: r.file, repo, driver: async () => { throw new Error("launch failed"); } });
    const before = readFileSync(join(r.out, "ledger.json"), "utf8");
    await expect(runPair({ out: r.out, readiness: r.file, repo, driver: async () => ({}) })).rejects.toThrow();
    expect(readFileSync(join(r.out, "ledger.json"), "utf8")).toBe(before);
  });

  it("the run tree is private: 0700 directories, 0600 files, no symlinks", async () => {
    const { runPair } = await load();
    const g = await guardOf();
    const r = await receipt();
    await runPair({ out: r.out, readiness: r.file, repo, driver: async () => { throw new Error("launch failed"); } });
    expect(() => g.assertPrivateTree(r.out)).not.toThrow();
  });
});

describe("real runner: browser teardown and the activation window (E_CUSTODY / early launch)", () => {
  const resultOf = (out) => JSON.parse(readFileSync(join(out, "result.json"), "utf8"));
  // The driver fails the arm leaving a browser artifact (a Singleton symlink) in the profile.
  const leaky = () => async ({ profile }) => {
    mkdirSync(profile, { recursive: true, mode: 0o700 });
    symlinkSync("/nonexistent-target", join(profile, "SingletonLock"));
    throw new Error("page.waitForFunction: Timeout 40000ms exceeded.");
  };

  it("a persistent non-private entry is still a custody failure, recorded in the result with a sealed detail", async () => {
    const { runPair } = await load();
    const r = await receipt();
    const res = await runPair({ out: r.out, readiness: r.file, repo, driver: leaky() });
    expect(res.outcome).toBe("incomplete");
    expect(res.failures.join()).toMatch(/runner: E_CUSTODY/);
    expect(resultOf(r.out).failures.join()).toMatch(/E_CUSTODY/);
    expect(readdirSync(r.out)).toContain("sealed-custody.txt");
    expect(JSON.stringify(res)).not.toMatch(/SingletonLock/);
  });

  it("refuses to launch before the activation window, without consuming the receipt or creating a run location", async () => {
    const { runPair } = await load();
    const r = await receipt();
    let called = 0;
    const window = { start: "2026-12-03T15:10:00Z", end: "2026-12-03T17:00:00Z" };
    await expect(runPair({ out: r.out, readiness: r.file, repo, window, clock: () => Date.parse("2026-12-03T15:07:24Z"), driver: async () => { called++; } })).rejects.toThrow(/activation window/);
    expect(called).toBe(0);
    expect(existsSync(`${r.file}.consumed`)).toBe(false);
    expect(existsSync(r.out)).toBe(false);
  });

  it("refuses to launch after the window closes, and launches inside it", async () => {
    const { runPair } = await load();
    const window = { start: "2026-12-03T15:10:00Z", end: "2026-12-03T17:00:00Z" };
    const late = await receipt();
    await expect(runPair({ out: late.out, readiness: late.file, repo, window, clock: () => Date.parse("2026-12-03T17:00:01Z"), driver: async () => {} })).rejects.toThrow(/activation window/);
    expect(existsSync(`${late.file}.consumed`)).toBe(false);
    const ok = await receipt();
    let called = 0;
    await runPair({ out: ok.out, readiness: ok.file, repo, window, clock: () => Date.parse("2026-12-03T15:30:00Z"), driver: async () => { called++; throw new Error("launch failed"); } });
    expect(called).toBe(1);
  });

  it("the CLI refuses an empty, malformed or half window before the receipt is consumed (never fails open)", async () => {
    for (const win of [["--window-start", "", "--window-end", ""], ["--window-start", "garbage", "--window-end", "2026-12-03T17:00:00Z"], ["--window-start", "2026-12-03T15:10:00Z"]]) {
      const r = await receipt();
      const res = run(["--live", "--readiness", r.file, "--out", r.out, "--journey", "proxy", ...win]);
      expect(res.status).toBe(win.length === 2 ? 1 : 2);
      expect(res.stderr).toMatch(win.length === 2 ? /go together/ : /E_WINDOW/);
      expect(res.stderr).not.toMatch(/BROWSER_TOUCHED/);
      expect(existsSync(`${r.file}.consumed`)).toBe(false);
      expect(existsSync(r.out)).toBe(false);
    }
  });

  // Chrome (observed offline, cached Chromium, about:blank) leaves ChromeFeatureState, Last Version, Variations,
  // DevToolsActivePort and Default/* at 0644 after a clean close; the arm must not lose its custody to that.
  it("browser-written 0644 profile files and 0755 directories are tightened to owner-only, never accepted as-is", async () => {
    const { runPair } = await load();
    const outside = fresh(`outside-${Math.random().toString(36).slice(2)}`);
    writeFileSync(outside, "x"); chmodSync(outside, 0o644);
    const r = await receipt();
    const res = await runPair({
      out: r.out, readiness: r.file, repo,
      driver: async ({ profile }) => {
        mkdirSync(join(profile, "Default"), { recursive: true });
        chmodSync(join(profile, "Default"), 0o755);
        for (const f of ["Last Version", "Variations", "Default/README"]) { writeFileSync(join(profile, f), "x"); chmodSync(join(profile, f), 0o644); }
        symlinkSync(outside, join(profile, "SingletonSocket"));
        rmSync(join(profile, "SingletonSocket"));
        throw new Error("page.waitForFunction: Timeout 40000ms exceeded.");
      },
    });
    expect(res.failures.join()).not.toMatch(/E_CUSTODY/);
    expect(statSync(join(r.out, "profile-stock", "Last Version")).mode & 0o777).toBe(0o600);
    expect(statSync(join(r.out, "profile-stock", "Default")).mode & 0o777).toBe(0o700);
    expect(statSync(outside).mode & 0o777).toBe(0o644);
  });

  it("tightening never follows a symlink out of the run tree, so a leftover link stays a custody failure", async () => {
    const { runPair } = await load();
    const outside = fresh(`outside-${Math.random().toString(36).slice(2)}`);
    writeFileSync(outside, "x"); chmodSync(outside, 0o644);
    const r = await receipt();
    const res = await runPair({
      out: r.out, readiness: r.file, repo,
      driver: async ({ profile }) => { mkdirSync(profile, { recursive: true }); symlinkSync(outside, join(profile, "SingletonSocket")); throw new Error("launch failed"); },
    });
    expect(res.failures.join()).toMatch(/runner: E_CUSTODY/);
    expect(statSync(outside).mode & 0o777).toBe(0o644);
  });
});
