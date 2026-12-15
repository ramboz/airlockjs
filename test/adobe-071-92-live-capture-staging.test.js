// Spec 071-92: staging of the one granted live capture run. Pure checks only: no browser, no network, no .env.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { missingEnvNames, makeRedactor, leakFindings, REQUIRED_ENV, SCENARIOS } from "../probes/alloy-live-capture-92.mjs";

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
    expect(missingEnvNames({})).toEqual(REQUIRED_ENV);
    expect(missingEnvNames({ ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", ALLOY_ORG_ID_2: "z", ALLOY_DATASTREAM_ID_2: "w" })).toEqual([]);
  });

  it("preflight fails fast with exit 2 and prints names only when env is absent", () => {
    const env = { PATH: process.env.PATH };
    const out = spawnSync(process.execPath, [SCRIPT, "--preflight"], { env, encoding: "utf8" });
    expect(out.status).toBe(2);
    for (const name of REQUIRED_ENV) expect(out.stdout).toContain(name);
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
});
