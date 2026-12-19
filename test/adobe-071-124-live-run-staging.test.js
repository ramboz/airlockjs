// Spec 071-124: staging of the one granted S-04.4 live run (REC-2). Pure checks, plus one zero-outbound dry run when the pinned bundle
// is named. No network, no .env.
import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { allowedUrl, admit, plannedPair, plannedStatus, sequenceFindings, hashKeySuffixes, missingEnvNames, makeRedactor, leakFindings, stop, PHASES, REQUIRED_ENV, PAGE_PORT, MAX_REQUESTS, EXPECTED_REQUESTS, SCENARIO_ID } from "../probes/alloy-live-capture-124.mjs";
import { matchKey, endpointKind } from "./helpers/airlock-sink.js";

const SCRIPT = fileURLToPath(new URL("../probes/alloy-live-capture-124.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORG = "ABCDEF0123456789ABCDEF01@AdobeOrg";
const DS = "11111111-2222-4333-8444-555555555555";
const EDGE = "https://edge.adobedc.net/ee";
const C2 = JSON.stringify({ consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }] });
const C1 = JSON.stringify({ consent: [{ standard: "Adobe", version: "1.0", value: { general: "in" } }] });
const req = (url, body, started_ms, ended_ms, method = "POST") => ({ method, url: `${url}?x=1`, body, started_ms, ended_ms });
const good = [req(`${EDGE}/v1/privacy/set-consent`, C2, 10, 200), req(`${EDGE}/or2/v1/privacy/set-consent`, C1, 210, 400)];

beforeEach(() => { stop.reason = null; });

describe("071-124 live run staging (S-04.4 only)", () => {
  it("is single-org, one scenario, port 4424, expected 2 requests and a hard cap of 6", () => {
    expect(REQUIRED_ENV).toEqual(["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"]);
    expect(missingEnvNames({})).toEqual(REQUIRED_ENV);
    expect(missingEnvNames({ ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: " " })).toEqual(["ALLOY_DATASTREAM_ID"]);
    expect(PAGE_PORT).toBe(4424);
    expect([EXPECTED_REQUESTS, MAX_REQUESTS]).toEqual([2, 6]);
    expect(SCENARIO_ID).toBe("124-two-consent-standards");
  });

  it("boots stock pending with third-party cookies off, then sets consent Adobe 2.0 and Adobe 1.0 in that order, and reads hash key names only", () => {
    expect(PHASES.map((p) => p.name)).toEqual(["two-consent-standards"]);
    const src = PHASES[0].fn.toString();
    expect(src).toContain('defaultConsent: "pending"');
    expect(src).toContain("thirdPartyCookiesEnabled: false");
    expect(src.indexOf("CONSENT_2")).toBeLessThan(src.indexOf("CONSENT_1"));
    const probe = readFileSync(SCRIPT, "utf8");
    expect(probe).toContain('{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }');
    expect(probe).toContain('{ standard: "Adobe", version: "1.0", value: { general: "in" } }');
    expect(hashKeySuffixes(["a_AdobeOrg.consentHashes.Adobe.2.0", "unrelated", "b.consentHashes.Adobe.1.0"])).toEqual(["Adobe.1.0", "Adobe.2.0"]);
  });

  it("allows only edge.adobedc.net under /ee/ over https (plus loopback) in a live run: no demdex, nothing at all in a dry run", () => {
    expect(allowedUrl(`${EDGE}/v1/privacy/set-consent`, false)).toBe(true);
    expect(allowedUrl("https://adobedc.demdex.net/ee/v1/privacy/set-consent", false)).toBe(false);
    expect(allowedUrl("https://dpm.demdex.net/ibs", false)).toBe(false);
    expect(allowedUrl("https://edge.adobedc.net/other", false)).toBe(false);
    expect(allowedUrl("http://edge.adobedc.net/ee/x", false)).toBe(false);
    expect(allowedUrl("https://example.com/", false)).toBe(false);
    expect(allowedUrl(`${EDGE}/v1/privacy/set-consent`, true)).toBe(false);
    expect(allowedUrl("http://127.0.0.1:4424/", true)).toBe(true);
  });

  it("plans only the two set-consent POSTs (with and without a cluster) and only 200", () => {
    expect(plannedPair("POST", `${EDGE}/v1/privacy/set-consent`, 0)).toBe(true);
    expect(plannedPair("POST", `${EDGE}/or2/v1/privacy/set-consent`, 1)).toBe(true);
    expect(plannedPair("POST", `${EDGE}/or2/v1/privacy/set-consent`, 2)).toBe(false);
    expect(plannedPair("POST", `${EDGE}/or2/v1/interact`, 0)).toBe(false);
    expect(plannedPair("POST", `${EDGE}/v1/identity/acquire`, 0)).toBe(false);
    expect(plannedPair("GET", `${EDGE}/v1/privacy/set-consent`, 0)).toBe(false);
    expect(plannedPair("POST", "https://adobedc.demdex.net/ee/v1/privacy/set-consent", 0)).toBe(false);
    expect(plannedStatus(200)).toBe(true);
    for (const s of [204, 302, 400, 401, 403, 429, 503]) expect(plannedStatus(s)).toBe(false);
  });

  it("stops the run on a violation or an unplanned request, and refuses every request after the stop", () => {
    expect(admit("POST", `${EDGE}/v1/privacy/set-consent`, 0, false)).toEqual({ allow: true });
    expect(admit("POST", "http://127.0.0.1:4424/alloy.js", 0, false)).toEqual({ allow: true });
    expect(admit("POST", "https://adobedc.demdex.net/ee/v1/privacy/set-consent", 0, false)).toEqual({ allow: false, reason: "violation" });
    expect(admit("POST", `${EDGE}/or2/v1/interact`, 0, false)).toEqual({ allow: false, reason: "unplanned-request" });
    stop.reason = "unplanned-status";
    expect(admit("POST", `${EDGE}/v1/privacy/set-consent`, 0, false)).toEqual({ allow: false, reason: "stopped" });
    expect(admit("POST", "http://127.0.0.1:4424/alloy.js", 0, false)).toEqual({ allow: true });
  });

  it("a stopped run is still spent: the markers are written before the first navigation and the run record is written on every path", () => {
    const src = readFileSync(SCRIPT, "utf8");
    expect(src.indexOf('closeSync(openSync(SHARED_MARKER, "wx"))')).toBeGreaterThan(0);
    expect(src.indexOf('closeSync(openSync(SHARED_MARKER, "wx"))')).toBeLessThan(src.indexOf("page.goto("));
    expect(src.indexOf('closeSync(openSync(join(outDir, MARKER), "wx"))')).toBeLessThan(src.indexOf("page.goto("));
    expect(src).toMatch(/halt\("prompt"\)/);
    expect(src).toMatch(/halt\("unplanned-status"\)/);
    expect(src).toMatch(/halt\("cap"\)/);
    // The record is written after the try/finally that holds every stop path, with the outcome (also an error) merged in.
    expect(src.indexOf("run-record.json")).toBeGreaterThan(src.indexOf("Object.assign(report, outcome"));
    expect(src).toMatch(/no_evidence/);
  });

  it("counts a run only when the Edge saw exactly the two set-consent POSTs, Adobe 2.0 then Adobe 1.0, and nothing else (review v3 #4)", () => {
    expect(sequenceFindings(good)).toEqual([]);
    expect(sequenceFindings([good[0]])).toEqual(["set-consent-count-not-2"]);
    expect(sequenceFindings([...good, req(`${EDGE}/or2/v1/identity/acquire`, "{}", 410, 500)])).toContain("edge-request-other-than-set-consent");
    expect(sequenceFindings([good[1], good[0]].map((r, i) => ({ ...r, started_ms: i * 300, ended_ms: i * 300 + 200 })))).toEqual(["set-consent-order-not-2.0-then-1.0"]);
    expect(sequenceFindings([good[0], { ...good[1], started_ms: 100 }])).toEqual(["second-set-consent-sent-before-first-response"]);
  });

  it("proves the cluster path on an existing recording: after a served state:store the next Edge request goes to /ee/<cluster>/, as a second set-consent would", () => {
    const fixture = JSON.parse(readFileSync(join(ROOT, "test/fixtures/adobe-capture/s6-in.json"), "utf8"));
    const first = fixture.requests.find((r) => /privacy\/set-consent$/.test(new URL(r.url).pathname));
    const handles = JSON.parse(first.response_body).handle;
    const cluster = handles.find((h) => h.type === "state:store").payload.find((p) => /_cluster$/.test(p.key)).value;
    expect(cluster).toBe("or2");
    const later = fixture.requests.find((r) => new URL(r.url).hostname === "edge.adobedc.net");
    expect(new URL(later.url).pathname.startsWith(`/ee/${cluster}/v1/`)).toBe(true);
    const url = `https://edge.adobedc.net/ee/${cluster}/v1/privacy/set-consent`;
    expect(plannedPair("POST", url, 1)).toBe(true);
    expect(endpointKind(url)).toBe("privacy/set-consent");
    expect(matchKey("POST", url, C1)).toBe("POST privacy/set-consent https://edge.adobedc.net/ee/or2/v1/privacy/set-consent consent:Adobe/1.0/in");
    expect(matchKey("POST", `${EDGE}/v1/privacy/set-consent`, C2)).toBe("POST privacy/set-consent https://edge.adobedc.net/ee/v1/privacy/set-consent consent:Adobe/2.0/undefined");
  });

  it("refuses the AIRLOCK_124_SHARED_MARKER override in live preflight and never writes the marker there", () => {
    const dir = mkdtempSync(join(tmpdir(), "airlock-124m-"));
    const marker = join(dir, "live-capture-124.started");
    const env = { PATH: process.env.PATH, AIRLOCK_124_SHARED_MARKER: marker };
    const out = spawnSync(process.execPath, [SCRIPT, "--preflight"], { env, encoding: "utf8" });
    expect(out.stdout).toContain("AIRLOCK_124_SHARED_MARKER override is not allowed");
    expect(existsSync(marker)).toBe(false);
    const run = spawnSync(process.execPath, [SCRIPT, "--run"], { env, encoding: "utf8" });
    expect(run.status).toBe(2);
    expect(existsSync(marker)).toBe(false);
    // --run spawns git, gitleaks and a Playwright import before it can refuse: ~0.7s unloaded, so it passes the 5s default only when idle.
    // 30s keeps >40x headroom under heavy load (load average ~27); the assertions are unchanged.
  }, 30000);

  it("checks the default shared one-run marker in live preflight", () => {
    const src = readFileSync(SCRIPT, "utf8");
    expect(src).toContain('existsSync(SHARED_MARKER)');
    expect(src).toContain("the shared one-run marker exists");
  });

  it("refuses --run when AIRLOCK_RETRY is set, and preflight fails fast with exit 2, names only, when env is absent", () => {
    const retry = spawnSync(process.execPath, [SCRIPT, "--preflight"], { env: { PATH: process.env.PATH, AIRLOCK_RETRY: "1" }, encoding: "utf8" });
    expect(retry.stdout).toContain("AIRLOCK_RETRY");
    const out = spawnSync(process.execPath, [SCRIPT, "--preflight"], { env: { PATH: process.env.PATH }, encoding: "utf8" });
    expect(out.status).toBe(2);
    for (const name of REQUIRED_ENV) expect(out.stdout).toContain(name);
  });

  it("redacts the org, datastream, ECIDs, identity cookies and consent-hash key names, and passes its own leak check", () => {
    const ecid = "59936924636924001673833039165438093945";
    const hashKey = `com.adobe.alloy.${ORG.replace("@", "_")}.consentHashes.Adobe.2.0`;
    const doc = { url: `${EDGE}/v1/privacy/set-consent?configId=${DS}`, cookie: `kndctr_${ORG.replace("@", "_")}_identity=CiY1OTkzNjkyNDYz`, body: `{"orgId":"${ORG}","id":"${ecid}"}`, local_storage: { [hashKey]: "abc" } };
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const text = JSON.stringify(makeRedactor(secrets).object(doc));
    expect(leakFindings(text, secrets)).toEqual([]);
    expect(text).not.toContain(ecid);
    expect(text).not.toContain(hashKey);
    expect(text).toContain("consentHashes.Adobe.2.0");
    expect(leakFindings(JSON.stringify(doc), secrets).length).toBeGreaterThan(0);
  });

  const bundle = process.env.AIRLOCK_ALLOY_BUNDLE;
  (bundle && existsSync(bundle) ? it : it.skip)("--dry-run: 0 outbound, 0 violations, exactly the two set-consent POSTs in order, hash keys for both standards, gitleaks clean", () => {
    const markerBefore = existsSync(join(ROOT, "rig/out/live-capture-124/started.marker"));
    const out = spawnSync(process.execPath, [SCRIPT, "--dry-run"], { env: { PATH: process.env.PATH, AIRLOCK_ALLOY_BUNDLE: bundle, AIRLOCK_OFFLINE: "1" }, encoding: "utf8", cwd: ROOT });
    const report = JSON.parse(out.stdout.trim().split("\n").pop());
    expect(report).toMatchObject({ mode: "dry", row: "S-04.4", ok: true, no_evidence: false, outbound_requests: 0, guard_violations: 0, simulated_responses: 2, edge_requests: 2, sequence_findings: [], stop_reason: null });
    expect(report.consent_hash_keys.map((k) => k.keys)).toEqual([["Adobe.2.0"], ["Adobe.1.0", "Adobe.2.0"]]);
    expect(out.status).toBe(0);
    expect(existsSync(join(ROOT, "rig/out/live-capture-124/started.marker"))).toBe(markerBefore);
  }, 90000);
});
