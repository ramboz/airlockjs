// Spec 071-95: staging of the one granted SR-12.5 live run. Pure checks only: no browser, no network, no .env.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { allowedUrl, missingEnvNames, matchedSetupFindings, makeRedactor, leakFindings, PHASES, REQUIRED_ENV, PAGE_PORT } from "../probes/alloy-live-capture-95.mjs";

const SCRIPT = fileURLToPath(new URL("../probes/alloy-live-capture-95.mjs", import.meta.url));
const ORG = "ABCDEF0123456789ABCDEF01@AdobeOrg";
const DS = "11111111-2222-4333-8444-555555555555";
const EDGE = "https://edge.adobedc.net/ee/or2/v1";
const req = (path, started_ms, ended_ms) => ({ url: `${EDGE}/${path}`, started_ms, ended_ms });

describe("071-95 live run staging (SR-12.5 only)", () => {
  it("is single-org: only the two primary names are required, and only names are reported", () => {
    expect(REQUIRED_ENV).toEqual(["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"]);
    expect(missingEnvNames({})).toEqual(REQUIRED_ENV);
    expect(missingEnvNames({ ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: " " })).toEqual(["ALLOY_DATASTREAM_ID"]);
    expect(PAGE_PORT).toBe(4395);
  });

  it("boots the recorded phase pending, awaits setConsent A then starts a different-hash setConsent B un-awaited, and warms identity in a separate default-in page load", () => {
    expect(PHASES.map((p) => p.name)).toEqual(["warm-identity", "consent-in-flight"]);
    const src = PHASES.map((p) => p.fn.toString()).join("\n");
    expect(src).toContain('defaultConsent: "in"');
    expect(src).toContain('defaultConsent: "pending"');
    expect(src).toMatch(/await step\("setConsent:A-in"[\s\S]*const consent = call\(page, "setConsent", CONSENT_IN_B\)[\s\S]*const inFlight = call\(page, "sendEvent"[\s\S]*await step\("setConsent:B-in-flight", consent\)/);
  });

  it("allows only the two Adobe hosts' ee paths and loopback in a live run, and nothing but loopback in a dry run", () => {
    expect(allowedUrl(`${EDGE}/interact`, false)).toBe(true);
    expect(allowedUrl("https://adobedc.demdex.net/ee/v1/interact", false)).toBe(true);
    expect(allowedUrl("https://example.com/", false)).toBe(false);
    expect(allowedUrl("http://edge.adobedc.net/ee/x", false)).toBe(false);
    expect(allowedUrl(`${EDGE}/interact`, true)).toBe(false);
    expect(allowedUrl("http://127.0.0.1:4395/", true)).toBe(true);
  });

  const A = req("privacy/set-consent?x=1", 10, 60);
  const good = [A, req("privacy/set-consent?x=2", 70, 700), req("interact?x=1", 705, 900)];
  it("accepts a recording only when the interact waited for the response of the second (in-flight) set-consent", () => {
    expect(matchedSetupFindings(good)).toEqual([]);
    expect(matchedSetupFindings([A, req("privacy/set-consent?x=2", 70, 700), req("interact?x=1", 100, 900)])).toEqual(["interact-left-before-second-consent-response"]);
    expect(matchedSetupFindings([A, req("interact?x=1", 65, 100), req("privacy/set-consent?x=2", 70, 700)])).toContain("interact-sent-before-second-set-consent");
    expect(matchedSetupFindings([A, req("privacy/set-consent?x=2", 30, 700), req("interact?x=1", 705, 900)])).toEqual(["second-set-consent-sent-before-first-response"]);
  });

  it("rejects a recording with an identity acquire in the phase or a wrong request count (the confound or an unusable run)", () => {
    expect(matchedSetupFindings([req("identity/acquire", 1, 5), ...good])).toEqual(["identity-acquire-in-phase"]);
    expect(matchedSetupFindings([A, req("interact?x=1", 305, 500)])).toEqual(["set-consent-count-not-2"]);
    expect(matchedSetupFindings([])).toEqual(["set-consent-count-not-2", "interact-count-not-1"]);
  });

  it("refuses --run when the shared one-run marker outside the worktree exists, without writing it in preflight", () => {
    const dir = mkdtempSync(join(tmpdir(), "airlock-95m-"));
    const marker = join(dir, "live-capture-95.started");
    const env = { PATH: process.env.PATH, AIRLOCK_95_SHARED_MARKER: marker };
    spawnSync(process.execPath, [SCRIPT, "--preflight"], { env, encoding: "utf8" });
    expect(existsSync(marker)).toBe(false);
    writeFileSync(marker, "");
    const out = spawnSync(process.execPath, [SCRIPT, "--preflight"], { env, encoding: "utf8" });
    expect(out.stdout).toContain("shared one-run marker");
  });

  it("preflight fails fast with exit 2, names only, when env is absent", () => {
    const out = spawnSync(process.execPath, [SCRIPT, "--preflight"], { env: { PATH: process.env.PATH }, encoding: "utf8" });
    expect(out.status).toBe(2);
    for (const name of REQUIRED_ENV) expect(out.stdout).toContain(name);
  });

  it("redacts the org, datastream, ECIDs and identity cookies and passes its own leak check", () => {
    const ecid = "59936924636924001673833039165438093945";
    const doc = { url: `${EDGE}/interact?configId=${DS}`, cookie: `kndctr_${ORG.replace("@", "_")}_identity=CiY1OTkzNjkyNDYz`, body: `{"orgId":"${ORG}","id":"${ecid}"}` };
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const text = JSON.stringify(makeRedactor(secrets).object(doc));
    expect(leakFindings(text, secrets)).toEqual([]);
    expect(text).not.toContain(ecid);
    expect(leakFindings(JSON.stringify(doc), secrets).length).toBeGreaterThan(0);
  });
});
