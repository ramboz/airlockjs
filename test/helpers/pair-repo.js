import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BUNDLE_SHA, makeFake, realAirlockState } from "./fake-hosted-browser.js";

const REPO = resolve(import.meta.dirname, "../..");
const HP = "probes/adobe-compatibility/hosted-pair";
const sh = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
const sha = (t) => createHash("sha256").update(t).digest("hex");

// A clean, committed copy of the production harness so the REAL runPair/playwrightDriver pass their source custody check.
export async function setupPairRepo() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pair-driver-")));
  const repo = join(root, "repo");
  mkdirSync(repo);
  for (const f of ["core", "connectors", "adapters", "test/fixtures/adobe-capture", "build.mjs", "package.json"]) {
    mkdirSync(dirname(join(repo, f)), { recursive: true });
    cpSync(join(REPO, f), join(repo, f), { recursive: true });
  }
  cpSync(join(REPO, HP), join(repo, HP), { recursive: true });
  execFileSync("git", ["init", "-q", repo]);
  sh(repo, "add", "-A");
  sh(repo, "-c", "core.hooksPath=/dev/null", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "fixture");
  const mod = await import(pathToFileURL(join(repo, HP, "runner.mjs")).href);
  const guard = await import(pathToFileURL(join(repo, HP, "guard.mjs")).href);
  const base = mod.loadBaseline(repo);
  const airlockState = await realAirlockState({ datastreamId: base.datastreamId, orgId: base.orgId });

  async function receipt(journey = "proxy") {
    const out = join(root, `out-${Math.random().toString(36).slice(2)}`);
    const r = {
      verdict: "pass", head: sh(repo, "rev-parse", "HEAD"), tree: sh(repo, "rev-parse", "HEAD^{tree}"), guard_sha256: guard.GUARD_SHA256,
      run_location_sha256: sha(out), assets_sha256: { bundle: BUNDLE_SHA }, target_sha256: guard.normalizeTarget(base.pageUrl), journey,
    };
    const file = join(root, `receipt-${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(file, JSON.stringify(r));
    return { file, out };
  }

  async function pair(tweak, journey = "proxy") {
    const f = makeFake({ base, airlockState, tweak });
    const r = await receipt(journey);
    const result = await mod.runPair({ out: r.out, readiness: r.file, repo, journey, driver: (a) => mod.playwrightDriver(a, f.deps) });
    const raw = (arm) => (existsSync(join(r.out, `raw-${arm}.json`)) ? JSON.parse(readFileSync(join(r.out, `raw-${arm}.json`), "utf8")) : null);
    return { f, result, raw, dir: r.out, out: r.out };
  }

  return { root, repo, mod, guard, base, airlockState, receipt, pair, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
