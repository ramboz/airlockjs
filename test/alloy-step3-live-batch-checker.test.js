// Offline tests of the slice 071-58 checker. Synthetic values only; no network, no real .env.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { addedLines, allowedTarget, idsMatch, rerunPaths, envKeyNames, FATAL_LINE, extractIdentityValues, makeRedactor, outcomeLine, rawIdentityValues, readTcString, scanAdded, secretValues } from "../probes/alloy-step3-live-batch.mjs";

const ORG = "ABCDEF1234567890@AdobeOrg";
const env = { ALLOY_ORG_ID: ORG, ALLOY_DATASTREAM_ID: "ds-synthetic-0001", OTHER: "nope" };
const SLICE = new URL("../docs/specs/071-alloy-full-parity-completion/slice-58-step3-live-batch.md", import.meta.url);
const TC = readTcString(readFileSync(SLICE, "utf8"));
const ECID = "1234567890".repeat(3) + "12345678";
const IP4 = ["203", "0", "113", "77"].join(".");
const IP4B = ["198", "51", "100", "4"].join(".");
const IP6 = ["2001", "db8", "0", "0", "0", "0", "0", "1"].join(":");
const IP6C = "2001:db8:" + ":1";
const KEYVAL = "SYNTH" + "ETICKEY123";
const diff = (file, ...lines) => [`+++ b/${file}`, ...lines.map((l) => `+${l}`)].join("\n");
const scan = (text, ctx = {}, file = "docs/x.md") =>
  scanAdded(addedLines(diff(file, text)), { secrets: secretValues(["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"], env), rawValues: [], ...ctx });

describe("checker (b): env values", () => {
  it("reads key names only and never other env keys", () => {
    expect(envKeyNames("# c\nALLOY_ORG_ID=x\nexport FOO = y\n")).toEqual(["ALLOY_ORG_ID", "FOO"]);
    expect(secretValues(["ALLOY_ORG_ID"], env)).not.toContain("nope");
  });
  it("catches the literal, the @-to-_ form and the part before @", () => {
    expect(scan(`id ${ORG}`).b).toBeGreaterThan(0);
    expect(scan("kndctr_ABCDEF1234567890_AdobeOrg_consent").b).toBeGreaterThan(0);
    expect(scan("prefix ABCDEF1234567890 suffix").b).toBeGreaterThan(0);
    expect(scan("ds-synthetic-0001").b).toBeGreaterThan(0);
  });
  it("skips a short pre-@ part and passes clean text", () => {
    const vals = secretValues([], { ALLOY_ORG_ID: "SHORT@AdobeOrg" });
    expect(vals).not.toContain("SHORT");
    expect(scan("nothing to see").b).toBe(0);
  });
});

describe("checker (c): raw capture values", () => {
  it("extracts identity classes and never the allowlisted names", () => {
    const jwt = "eyJhbGci.eyJzdWIi.c2lnbmF0dXJl";
    const text = [
      `ecid ${ECID}`,
      "cookie kndctr_X_AdobeOrg_identity=IDENTITYVALUE123",
      "kndctr_X_AdobeOrg_consent=general=in",
      `authorization: Bearer ${jwt}`,
      "url https://edge.adobedc.net/ee/v1/interact and adobedc.demdex.net and alloy-2.31.1.min.js",
      `ip ${IP4} and 127.0.0.1`,
      JSON.stringify({ consent: [{ value: TC }] }),
    ].join("\n");
    const got = extractIdentityValues(text);
    for (const v of [ECID, "IDENTITYVALUE123", jwt, IP4, TC]) expect(got).toContain(v);
    for (const v of ["edge.adobedc.net", "adobedc.demdex.net", "alloy-2.31.1.min.js", "general=in", "127.0.0.1"]) expect(got).not.toContain(v);
  });
  it("treats a missing or empty raw dir as nothing to extract", () => {
    expect(rawIdentityValues(join(tmpdir(), "no-such-dir-071-58"))).toEqual([]);
    expect(rawIdentityValues(mkdtempSync(join(tmpdir(), "raw-")))).toEqual([]);
  });
  it("finds extracted values in added lines", () => {
    const dir = mkdtempSync(join(tmpdir(), "raw-"));
    mkdirSync(join(dir, "item"));
    writeFileSync(join(dir, "item", "capture.json"), JSON.stringify({ headers: { "x-api-key": KEYVAL } }));
    const rawValues = rawIdentityValues(dir);
    expect(scan(`key ${KEYVAL}`, { rawValues }).c).toBe(1);
    expect(scan("clean", { rawValues }).c).toBe(0);
  });
});

describe("runner-shaped capture (bodies stored as JSON strings)", () => {
  const identity = "SYNTHID" + "ENTITY0001";
  const cluster = "SYNTHCLUS" + "TER0002";
  const capture = {
    result: {},
    captured: [{
      method: "POST", url: "http://x/ee/v1/privacy/set-consent", status: 200,
      requestBody: JSON.stringify({ consent: [{ standard: "IAB TCF", value: TC }] }),
      responseBody: JSON.stringify({ handle: [{ type: "state:store", payload: [
        { key: "kndctr_ORG_AdobeOrg_identity", value: identity },
        { key: "kndctr_ORG_AdobeOrg_cluster", value: cluster },
        { key: "kndctr_ORG_AdobeOrg_consent", value: "general=in" },
      ] }] }),
    }],
  };
  const text = JSON.stringify(capture, null, 2);
  it("extracts identity, cluster and the echoed TC string, but not the consent verdict", () => {
    const got = extractIdentityValues(text);
    expect(got).toContain(identity);
    expect(got).toContain(cluster);
    expect(got).toContain(TC);
    expect(got).not.toContain("general=in");
  });
  it("redacts all three", () => {
    const out = makeRedactor({ secrets: [], rawValues: extractIdentityValues(text), tcString: TC })(text);
    for (const v of [identity, cluster, TC]) expect(out).not.toContain(v);
  });
});

describe("checker (d): patterns", () => {
  it("flags ECIDs and non-loopback IPs, allows loopback", () => {
    expect(scan(ECID).d).toBe(1);
    expect(scan(IP4B).d).toBe(1);
    expect(scan(IP6).d).toBe(1);
    expect(scan(IP6C).d).toBeGreaterThan(0);
    expect(scan("127.0.0.1 and ::1").d).toBe(0);
  });
});

describe("TCF literal and diff reading", () => {
  const tc = TC;
  it("fails only for evidence files", () => {
    expect(scan(tc, { tcString: tc }, "docs/specs/071-alloy-full-parity-completion/evidence-58/item-4-evidence.json").tc).toBe(1);
    expect(scan(tc, { tcString: tc }, "probes/alloy-step3-live-batch.mjs").tc).toBe(0);
  });
  it("reads the string from the slice line", () => {
    expect(readTcString(`- **Item 4 (TCF).** x { standard: "IAB TCF", version: "2.0", value: "${tc}", gdprApplies: true }`)).toBe(tc);
    expect(readTcString("nothing")).toBeNull();
  });
  it("counts added lines only", () => {
    const d = ["+++ b/a.md", `-${ORG}`, ` ${ORG}`, "+ok"].join("\n");
    expect(addedLines(d)).toEqual([{ file: "a.md", text: "ok" }]);
  });
});

describe("request allow-list", () => {
  it("allows only the Edge paths and loopback", () => {
    expect(allowedTarget("edge.adobedc.net", "/ee/v1/interact")).toBe(true);
    expect(allowedTarget("edge.adobedc.net", "/other")).toBe(false);
    expect(allowedTarget("adobedc.demdex.net", "/ee/v1/x")).toBe(true);
    expect(allowedTarget("adobedc.demdex.net", "/ee/x")).toBe(false);
    expect(allowedTarget("127.0.0.1", "/alloy-2.31.1.min.js")).toBe(true);
    expect(allowedTarget("cdn.example.com", "/ee/")).toBe(false);
  });
});

describe("--verify-diff end to end", () => {
  const run = (input, e) => spawnSync("node", ["probes/alloy-step3-live-batch.mjs", "--verify-diff"], { input, encoding: "utf8", env: { ...process.env, ...e } });
  it("passes a clean diff and fails a hit without printing the value", () => {
    const e = { ALLOY_ORG_ID: ORG, ALLOY_DATASTREAM_ID: "ds-synthetic-0001" };
    const ok = run(diff("a.md", "clean"), e);
    expect(ok.status).toBe(0);
    const bad = run(diff("a.md", `leak ${ORG}`), e);
    expect(bad.status).toBe(1);
    expect(bad.stdout + bad.stderr).not.toContain("ABCDEF1234567890");
  });
});

describe("stdout never carries a failure cause", () => {
  it("prints the outcome only, even when the cause embeds env or identity values", () => {
    const cause = `infrastructure: Edge said ${ORG} ${env.ALLOY_DATASTREAM_ID} ${ECID} ${IP4}`;
    const line = outcomeLine(4, { outcome: "fail", cause });
    expect(line).toBe("item 4 fail (cause in the redacted run record)");
    for (const v of [ORG, env.ALLOY_DATASTREAM_ID, ECID, IP4]) expect(line).not.toContain(v);
    expect(outcomeLine(1, { outcome: "pass" })).toBe("item 1 pass");
  });
  it("the cause is redacted in the record path", () => {
    const redact = makeRedactor({ secrets: secretValues([], env), rawValues: [], tcString: TC });
    const out = redact(`Edge said ${ORG} ${env.ALLOY_DATASTREAM_ID} ${ECID} ${IP4} ${TC}`);
    for (const v of [ORG, env.ALLOY_DATASTREAM_ID, ECID, IP4, TC]) expect(out).not.toContain(v);
  });
  it("the fatal line is fixed text", () => {
    expect(FATAL_LINE).not.toMatch(/\$\{/);
  });
});

describe("item 2 equality is by proposition ID (slice 071-59)", () => {
  const props = [{ id: "a", scope: "__view__", renderAttempted: false }, { id: "b", scope: "s", renderAttempted: false }];
  it("matches decisions that lack renderAttempted, in any order", () => {
    expect(idsMatch(props, [{ id: "b", scope: "s" }, { id: "a", scope: "__view__" }])).toBe(true);
  });
  it("accepts one ID repeated under two scopes", () => {
    const two = [{ id: "a", scope: "__view__" }, { id: "a", scope: "web://p" }, { id: "b" }];
    expect(idsMatch(two, [{ id: "b" }, { id: "a", scope: "web://p" }, { id: "a", scope: "__view__" }])).toBe(true);
    expect(idsMatch(two, [{ id: "a" }, { id: "b" }, { id: "b" }])).toBe(false);
  });
  it("rejects a different count, set, duplicate or missing id, and non-arrays", () => {
    expect(idsMatch(props, [{ id: "a" }])).toBe(false);
    expect(idsMatch(props, [{ id: "a" }, { id: "c" }])).toBe(false);
    expect(idsMatch(props, [{ id: "a" }, { id: "a" }])).toBe(false);
    expect(idsMatch(props, [{ id: "a" }, { id: "" }])).toBe(false);
    expect(idsMatch(props, [{ id: "a" }, {}])).toBe(false);
    expect(idsMatch(null, [])).toBe(null);
  });
});

describe("rerun paths", () => {
  it("default to slice 58 and switch to slice 59 only for item 2", () => {
    expect(rerunPaths([]).raw).toBe("rig/out/071-58");
    expect(rerunPaths(["--item", "2", "--rerun", "59"])).toMatchObject({ raw: "rig/out/071-59", evidence: "docs/specs/071-alloy-full-parity-completion/evidence-59" });
    expect(() => rerunPaths(["--item", "3", "--rerun", "59"])).toThrow();
  });
});
