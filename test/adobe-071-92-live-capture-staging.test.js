// Spec 071-92: staging of the one granted live capture run. Pure checks only: no browser, no network, no .env.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { analyzeRequests, settle, stepMismatches, gitleaksProblems, PAGE_PORT, missingEnvNames, secondOrgMode, NO_SECOND_ORG_EVIDENCE, makeRedactor, leakFindings, REQUIRED_ENV, SCENARIOS } from "../probes/alloy-live-capture-92.mjs";

const SCRIPT = fileURLToPath(new URL("../probes/alloy-live-capture-92.mjs", import.meta.url));
const ORG_A = "ABCDEF0123456789ABCDEF01@AdobeOrg";
const ORG_B = "FEDCBA9876543210FEDCBA98@AdobeOrg";
const DS_A = "11111111-2222-4333-8444-555555555555";
const DS_B = "66666666-7777-4888-8999-000000000000";
const secrets = { orgs: [ORG_A, ORG_B], datastreams: [DS_A, DS_B] };

describe("071-92 live capture staging", () => {
  it("covers every row the grant names in at least one scenario", () => {
    const rows = new Set(SCENARIOS.flatMap((s) => s.rows));
    for (const row of ["SR-12.5", "SR-12.6", "SR-27.2", "SR-25.4", "SR-03.3", "SR-03.4", "S-13", "SR-41.5", "E-19.4"]) {
      expect(rows.has(row), row).toBe(true);
    }
  });

  it("reports only the names of absent env vars, never values", () => {
    expect(missingEnvNames({})).toEqual(["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"]);
    expect(missingEnvNames({ ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", ALLOY_ORG_ID_2: "z", ALLOY_DATASTREAM_ID_2: "w" })).toEqual([]);
  });

  it("runs single-org when both _2 keys are absent, and fails a half-present pair", () => {
    const base = { ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y" };
    expect(secondOrgMode(base)).toBe("absent");
    expect(missingEnvNames(base)).toEqual([]);
    expect(secondOrgMode({ ...base, ALLOY_ORG_ID_2: "z", ALLOY_DATASTREAM_ID_2: "w" })).toBe("present");
    expect(secondOrgMode({ ...base, ALLOY_ORG_ID_2: "z" })).toBe("partial");
    expect(missingEnvNames({ ...base, ALLOY_ORG_ID_2: "z" })).toEqual(["ALLOY_DATASTREAM_ID_2"]);
    expect(missingEnvNames({ ...base, ALLOY_DATASTREAM_ID_2: "w", ALLOY_ORG_ID_2: " " })).toEqual(["ALLOY_ORG_ID_2"]);
    expect(NO_SECOND_ORG_EVIDENCE).toBe("no-evidence: second-org credentials not provided");
  });

  it("preflight fails fast with exit 2 and prints names only when env is absent", () => {
    const env = { PATH: process.env.PATH };
    const out = spawnSync(process.execPath, [SCRIPT, "--preflight"], { env, encoding: "utf8" });
    expect(out.status).toBe(2);
    for (const name of ["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"]) expect(out.stdout).toContain(name);
  });

  it("preflight notices single-org mode but only fails on the other missing pieces", () => {
    const env = { PATH: process.env.PATH, ALLOY_ORG_ID: "AAAAAAAAAAAAAAAAAAAAAAAA@AdobeOrg", ALLOY_DATASTREAM_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", AIRLOCK_ALLOY_BUNDLE: "/x", AIRLOCK_OFFLINE: "1" };
    const out = JSON.parse(spawnSync(process.execPath, [SCRIPT, "--preflight"], { env, encoding: "utf8" }).stdout);
    // The committed run record (tombstone) legitimately fails a preflight, so only the env problems are asserted.
    expect(out.problems.filter((p) => !/already started|committed run record/.test(p))).toEqual([]);
    expect(out.second_org).toBe("absent");
    expect(out.notice).toContain(NO_SECOND_ORG_EVIDENCE);
    const half = JSON.parse(spawnSync(process.execPath, [SCRIPT, "--preflight"], { env: { ...env, ALLOY_ORG_ID_2: "z" }, encoding: "utf8" }).stdout);
    expect(half.ok).toBe(false);
    expect(half.problems.some((p) => p.includes("ALLOY_DATASTREAM_ID_2"))).toBe(true);
  });

  it("redacts orgs, datastreams, ECIDs and identity cookies and passes its own leak check", () => {
    const ecid = "59936924636924001673833039165438093945";
    const doc = {
      url: `https://edge.adobedc.net/ee/or2/v1/interact?configId=${DS_B}`,
      cookies: [{ name: `kndctr_${ORG_B.replace("@", "_")}_identity`, value: "CiY1OTkzNjkyNDYzNjkyNDAwMTY3Mzgz" }],
      body: JSON.stringify({ orgId: ORG_A, ecid, state: { key: `kndctr_${ORG_A.replace("@", "_")}_identity`, value: "CiYabcdefghijkl" } }),
    };
    const red = makeRedactor(secrets).object(doc);
    const text = JSON.stringify(red);
    expect(leakFindings(text, secrets)).toEqual([]);
    expect(text).toContain("REDACTEDORGA@AdobeOrg");
    expect(text).toContain("REDACTEDORGB_AdobeOrg_identity");
    expect(leakFindings(JSON.stringify(doc), secrets).length).toBeGreaterThan(0);
  });

  it("flags repeated Adobe requests, retry statuses and the demdex-to-edge fallback", () => {
    const req = (url, extra = {}) => ({ method: "POST", url, request_body: "b", status: 200, response_headers: {}, ...extra });
    const a = analyzeRequests([
      req("http://127.0.0.1:4392/alloy.js", { method: "GET" }),
      req("https://adobedc.demdex.net/ee/v1/privacy/set-consent", { status: null, failure: "net" }),
      req("https://edge.adobedc.net/ee/v1/privacy/set-consent"),
      req("https://edge.adobedc.net/ee/or2/v1/interact", { status: 503, response_headers: { "retry-after": "2" } }),
      req("https://edge.adobedc.net/ee/or2/v1/interact"),
    ]);
    expect(a.demdex_to_edge_fallback).toBe(true);
    expect(a.retry_statuses).toEqual([{ path: "/ee/or2/v1/interact", status: 503, retry_after: "2" }]);
    expect(a.repeated_requests).toHaveLength(1);
    expect(a.owner_must_acknowledge).toBe(true);
    expect(analyzeRequests([req("https://edge.adobedc.net/ee/or2/v1/interact")]).owner_must_acknowledge).toBe(false);
  });

  it("serves the page on a fixed port and keeps SR-12.5 free of the pending default", () => {
    expect(PAGE_PORT).toBe(4392);
    const sr125 = SCENARIOS.find((s) => s.id === "92-or2-consent").phases[1].fn.toString();
    expect(sr125).not.toContain("pending");
  });

  it("turns a rejecting step promise into a recorded outcome instead of an unhandled rejection", async () => {
    const unhandled = [];
    const onUnhandled = (e) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    const inFlight = settle(Promise.reject(new Error("page crashed")));
    await new Promise((r) => setTimeout(r, 20));
    process.off("unhandledRejection", onUnhandled);
    expect(unhandled).toEqual([]);
    expect(await inFlight).toEqual({ ok: false, error: { name: "StepRejected", message: "page crashed" } });
  });

  it("marks a scenario not ok when a step outcome differs from its expectation", () => {
    const resolved = { step: "a", ok: true };
    const rejected = { step: "b", ok: false, error: { name: "Error" }, expect: "reject" };
    expect(stepMismatches([{ ...resolved, expect: "resolve" }, rejected])).toEqual([]);
    expect(stepMismatches([{ step: "c", ok: false, error: { name: "Error" }, expect: "resolve" }])).toEqual(["c"]);
    expect(stepMismatches([{ step: "d", ok: true, expect: "reject" }])).toEqual(["d"]);
    expect(stepMismatches([{ step: "e", ok: false, error: { name: "StepRejected" }, expect: "reject" }])).toEqual(["e"]);
    expect(stepMismatches([{ step: "f", ok: false, error: { name: "StepTimeout" }, expect: "settle" }])).toEqual(["f"]);
    expect(stepMismatches([{ step: "g", ok: false, error: { name: "Error" }, expect: "settle" }])).toEqual([]);
  });

  it("requires appendIdentityToUrl to resolve with the input URL unchanged", () => {
    const url = "https://destination.example/landing";
    const base = { step: "appendIdentityToUrl", expect: "resolve", expect_url: url };
    expect(stepMismatches([{ ...base, ok: true, result: { url } }])).toEqual([]);
    expect(stepMismatches([{ ...base, ok: true, result: { url: `${url}?adobe_mc=x` } }])).toEqual(["appendIdentityToUrl"]);
    expect(stepMismatches([{ ...base, ok: false, error: { name: "Error" } }])).toEqual(["appendIdentityToUrl"]);
    const src = SCENARIOS.find((s) => s.id === "92-identity-failure").phases[0].fn.toString();
    expect(src).toContain("expect_url");
  });

  it("declares the E-19.4 acquire failure as an expected rejection", () => {
    const src = SCENARIOS.find((s) => s.id === "92-identity-failure").phases[1].fn.toString();
    expect(src).toContain('"reject"');
  });

  it("refuses before the marker when gitleaks is not installed", () => {
    expect(gitleaksProblems(() => { const e = new Error("x"); e.code = "ENOENT"; throw e; })).toHaveLength(1);
    expect(gitleaksProblems(() => "8.0")).toEqual([]);
  });
});
