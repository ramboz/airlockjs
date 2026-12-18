// Spec 071-126: staging of the two REC-3 / REC-4 live runs (capture plan c57-capture-plan-ext.md). Pure checks, plus zero-outbound dry runs when
// the pinned bundle is named. No network, no .env.
import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  allowedUrl, admit, plannedPair, plannedStatus, sequenceFindings, missingEnvNames, makeRedactor, leakFindings, stop, hostCap,
  SCENARIOS, REQUIRED_ENV, STOP_HOSTS, sharedMarker, ownerRecords, preflightProblems, sendEventOptions, PHASES, recordVerdict,
} from "../probes/alloy-live-capture-126.mjs";

const SCRIPT = fileURLToPath(new URL("../probes/alloy-live-capture-126.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORG = "ABCDEF0123456789ABCDEF01@AdobeOrg";
const DS = "11111111-2222-4333-8444-555555555555";
const EDGE = "https://edge.adobedc.net/ee";
const sent = (url, started_ms, ended_ms, method = "POST") => ({ method, url: `${url}?x=1`, body: "{}", started_ms, ended_ms });
const rec3Good = [sent(`${EDGE}/v1/interact`, 10, 200), sent(`${EDGE}/or2/v1/interact`, 210, 400)];
const rec4Good = [sent(`${EDGE}/v1/interact`, 10, 200)];

beforeEach(() => { stop.reason = null; });

describe("071-126 live run staging (REC-3 and REC-4, offline)", () => {
  it("defines two scenarios: rec3 on 4426 (expected 2, cap 6) and rec4 on 4427 (expected 1, cap 4), single-org env names only", () => {
    expect(Object.keys(SCENARIOS)).toEqual(["rec3", "rec4"]);
    expect(SCENARIOS.rec3).toMatchObject({ port: 4426, expected: 2, cap: 6 });
    expect(SCENARIOS.rec4).toMatchObject({ port: 4427, expected: 1, cap: 4 });
    expect(REQUIRED_ENV).toEqual(["ALLOY_ORG_ID", "ALLOY_DATASTREAM_ID"]);
    expect(missingEnvNames({})).toEqual(REQUIRED_ENV);
    expect(missingEnvNames({ ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: " " })).toEqual(["ALLOY_DATASTREAM_ID"]);
  });

  it("deviation (i): no adobedc.demdex.net /ee/v1/ allowance, and every section 3.3 host is at cap 0", () => {
    expect(allowedUrl(`${EDGE}/v1/interact`, false, "rec3")).toBe(true);
    expect(allowedUrl("https://adobedc.demdex.net/ee/v1/interact", false, "rec3")).toBe(false);
    for (const host of ["dpm.demdex.net", "cm.everesttech.net", "adobedc.demdex.net", "foo.demdex.net", "pixel.everesttech.net", "www.everestjs.net",
      "lh.id5-sync.com", "cdn.id5-sync.com", "idx.rlcdn.com", "ats.rlcdn.com", "x.privacymanager.io", "audiencemanager.example.net", "example.com"]) {
      const url = `https://${host}/ibs:dpid=1`;
      expect(allowedUrl(url, false, "rec3"), host).toBe(false);
      expect(hostCap(url, "rec3"), host).toBe(0);
      expect(admit("GET", url, 0, false, "rec3"), host).toEqual({ allow: false, reason: "violation" });
      stop.reason = null;
    }
    expect(hostCap(`${EDGE}/v1/interact`, "rec3")).toBe(6);
    expect(hostCap(`${EDGE}/v1/interact`, "rec4")).toBe(4);
    expect(STOP_HOSTS.map((h) => h.family)).toEqual(expect.arrayContaining(["demdex", "everesttech", "everestjs", "id5-sync", "rlcdn", "privacymanager"]));
    expect(allowedUrl("https://edge.adobedc.net/other", false, "rec3")).toBe(false);
    expect(allowedUrl("http://edge.adobedc.net/ee/v1/interact", false, "rec3")).toBe(false);
    expect(allowedUrl(`${EDGE}/v1/interact`, true, "rec3")).toBe(false);
  });

  it("deviation (ii): loopback is restricted to the scenario's own page and asset; any other loopback path or port stops the run", () => {
    expect(admit("GET", "http://127.0.0.1:4426/", 0, false, "rec3")).toEqual({ allow: true });
    expect(admit("GET", "http://127.0.0.1:4426/?airlock126=1", 0, false, "rec3")).toEqual({ allow: true });
    expect(admit("GET", "http://127.0.0.1:4426/alloy.js", 0, false, "rec3")).toEqual({ allow: true });
    expect(admit("GET", "http://127.0.0.1:4427/", 0, false, "rec4")).toEqual({ allow: true });
    expect(allowedUrl("http://127.0.0.1:4426/", true, "rec3")).toBe(true);
    for (const url of ["http://127.0.0.1:4426/ee/v1/interact", "http://127.0.0.1:4426/favicon.ico", "http://localhost:4426/other", "http://127.0.0.1:9999/", "http://127.0.0.1:4427/"]) {
      stop.reason = null;
      expect(admit("GET", url, 0, false, "rec3"), url).toEqual({ allow: false, reason: "violation" });
      expect(stop.reason ?? "violation").toBe("violation");
    }
    expect(admit("POST", "http://127.0.0.1:4426/", 0, false, "rec3")).toEqual({ allow: false, reason: "violation" });
  });

  it("deviation (iii): no cluster-cookie seed and no cookie or storage seed of any kind", () => {
    const src = readFileSync(SCRIPT, "utf8");
    expect(src).not.toMatch(/addCookies/);
    expect(src).not.toMatch(/clusterCookie/);
    expect(src).not.toMatch(/addInitScript/);
    expect(src).toContain("no cookie or storage seed");
  });

  it("plans only the interact POSTs: rec3 is /ee/v1 then /ee/<cluster>/v1 (200), rec4 is one /ee/v1; any other method or endpoint is unplanned", () => {
    expect(plannedPair("POST", `${EDGE}/v1/interact`, 0, "rec3")).toBe(true);
    expect(plannedPair("POST", `${EDGE}/or2/v1/interact`, 1, "rec3")).toBe(true);
    expect(plannedPair("POST", `${EDGE}/v1/interact`, 1, "rec3")).toBe(false);
    expect(plannedPair("POST", `${EDGE}/or2/v1/interact`, 0, "rec3")).toBe(false);
    expect(plannedPair("POST", `${EDGE}/or2/v1/interact`, 2, "rec3")).toBe(false);
    expect(plannedPair("POST", `${EDGE}/v1/interact`, 0, "rec4")).toBe(true);
    expect(plannedPair("POST", `${EDGE}/v1/interact`, 1, "rec4")).toBe(false);
    expect(plannedPair("POST", `${EDGE}/or2/v1/interact`, 0, "rec4")).toBe(false);
    for (const scenario of ["rec3", "rec4"]) {
      expect(plannedPair("POST", `${EDGE}/v1/privacy/set-consent`, 0, scenario)).toBe(false);
      expect(plannedPair("POST", `${EDGE}/v1/identity/acquire`, 0, scenario)).toBe(false);
      expect(plannedPair("POST", `${EDGE}/v1/collect`, 0, scenario)).toBe(false);
      expect(plannedPair("GET", `${EDGE}/v1/interact`, 0, scenario)).toBe(false);
    }
    expect(plannedStatus(200)).toBe(true);
    for (const s of [204, 302, 400, 401, 403, 429, 503]) expect(plannedStatus(s)).toBe(false);
  });

  it("stops the run on a violation or an unplanned request, and refuses every request after the stop", () => {
    expect(admit("POST", `${EDGE}/v1/interact`, 0, false, "rec3")).toEqual({ allow: true });
    expect(admit("POST", `${EDGE}/or2/v1/interact`, 0, false, "rec3")).toEqual({ allow: false, reason: "unplanned-request" });
    stop.reason = "unplanned-status";
    expect(admit("POST", `${EDGE}/v1/interact`, 0, false, "rec3")).toEqual({ allow: false, reason: "stopped" });
    expect(admit("GET", "http://127.0.0.1:4426/alloy.js", 0, false, "rec3")).toEqual({ allow: true });
  });

  it("a stopped run is still spent: per-scenario markers are written before the first navigation and the run record is written on every path", () => {
    const src = readFileSync(SCRIPT, "utf8");
    const shared = src.indexOf('closeSync(openSync(markers.shared, "wx"))');
    const local = src.indexOf('closeSync(openSync(markers.local, "wx"))');
    expect(shared).toBeGreaterThan(0);
    expect(shared).toBeLessThan(src.indexOf("page.goto("));
    expect(local).toBeLessThan(src.indexOf("page.goto("));
    for (const reason of ["prompt", "unplanned-status", "cap"]) expect(src).toContain(`halt("${reason}")`);
    expect(src.indexOf("run-record.json")).toBeGreaterThan(src.indexOf("Object.assign(report, outcome"));
    expect(src).toMatch(/no_evidence/);
  });

  it("counts a run only on the exact planned Edge sequence: rec3 is two interact POSTs (the second to a cluster path after the first response), rec4 one", () => {
    expect(sequenceFindings(rec3Good, "rec3")).toEqual([]);
    expect(sequenceFindings(rec4Good, "rec4")).toEqual([]);
    expect(sequenceFindings([rec3Good[0]], "rec3")).toEqual(["interact-count-not-2"]);
    expect(sequenceFindings([...rec4Good, ...rec4Good], "rec4")).toContain("interact-count-not-1");
    expect(sequenceFindings([...rec3Good, sent(`${EDGE}/or2/v1/collect`, 410, 500)], "rec3")).toContain("edge-request-other-than-interact");
    expect(sequenceFindings([rec3Good[0], { ...rec3Good[1], started_ms: 100 }], "rec3")).toEqual(["second-interact-sent-before-first-response"]);
    expect(sequenceFindings([rec3Good[0], sent(`${EDGE}/v1/interact`, 210, 400)], "rec3")).toEqual(["second-interact-not-on-cluster-path"]);
    expect(sequenceFindings([sent(`${EDGE}/or2/v1/interact`, 10, 200)], "rec4")).toEqual(["first-interact-on-cluster-path"]);
  });

  it("has per-scenario markers and tombstones: distinct shared and worktree markers, committed rec-specific run records, no marker override for --run", () => {
    expect(sharedMarker("rec3")).not.toBe(sharedMarker("rec4"));
    expect(sharedMarker("rec3")).toMatch(/live-capture-126-rec3\.started$/);
    const src = readFileSync(SCRIPT, "utf8");
    expect(src).toContain("docs/delivery/live-capture-126");
    expect(src).toMatch(/`\$\{rec\}-run-record\\\.md`|-run-record\\\.md/);
    expect(src).toContain("rig/out/live-capture-126");
    const dir = mkdtempSync(join(tmpdir(), "airlock-126m-"));
    const env = { PATH: process.env.PATH, AIRLOCK_126_SHARED_DIR: dir };
    for (const rec of ["rec3", "rec4"]) {
      const out = spawnSync(process.execPath, [SCRIPT, "--preflight", "--scenario", rec], { env, encoding: "utf8" });
      expect(out.stdout).toContain("AIRLOCK_126_SHARED_DIR override is not allowed");
      const run = spawnSync(process.execPath, [SCRIPT, "--run", "--scenario", rec], { env, encoding: "utf8" });
      expect(run.status).toBe(2);
      expect(existsSync(sharedMarker(rec, dir))).toBe(false);
    }
  });

  it("preflight needs the owner's ready record for the scenario, the ID sync off record and the AAM status, refuses AIRLOCK_RETRY, and reports env names only", () => {
    const dir = mkdtempSync(join(tmpdir(), "airlock-126o-"));
    const none = preflightProblems("rec3", { env: {}, sharedDir: dir });
    expect(none.join("|")).toContain("owner ready record");
    expect(none.join("|")).toContain("ID sync off");
    expect(none.join("|")).toContain("AAM");
    for (const name of REQUIRED_ENV) expect(none.join("|")).toContain(name);
    const records = ownerRecords("rec3", dir);
    expect(records.ready).toMatch(/owner-ready-126-rec3/);
    writeFileSync(records.ready, "ready\n");
    writeFileSync(records.idSyncOff, "off\n");
    writeFileSync(records.aam, "AAM was absent\n");
    const ok = preflightProblems("rec3", { env: { ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", AIRLOCK_ALLOY_BUNDLE: "b", AIRLOCK_OFFLINE: "1" }, sharedDir: dir });
    expect(ok).toEqual([]);
    expect(preflightProblems("rec4", { env: { ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", AIRLOCK_ALLOY_BUNDLE: "b", AIRLOCK_OFFLINE: "1" }, sharedDir: dir }).join("|")).toContain("owner ready record");
    writeFileSync(records.aam, "AAM still present\n");
    expect(preflightProblems("rec3", { env: { ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", AIRLOCK_ALLOY_BUNDLE: "b", AIRLOCK_OFFLINE: "1" }, sharedDir: dir }).join("|")).toContain("AAM still present");
    writeFileSync(records.aam, "AAM removed\n");
    expect(preflightProblems("rec3", { env: { ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", AIRLOCK_ALLOY_BUNDLE: "b", AIRLOCK_OFFLINE: "1", AIRLOCK_RETRY: "1" }, sharedDir: dir }).join("|")).toContain("AIRLOCK_RETRY");
    writeFileSync(sharedMarker("rec3", dir), "");
    expect(preflightProblems("rec3", { env: { ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", AIRLOCK_ALLOY_BUNDLE: "b", AIRLOCK_OFFLINE: "1" }, sharedDir: dir }).join("|")).toContain("spent");
    const cli = spawnSync(process.execPath, [SCRIPT, "--preflight", "--scenario", "rec4"], { env: { PATH: process.env.PATH }, encoding: "utf8" });
    expect(cli.status).toBe(2);
    for (const name of REQUIRED_ENV) expect(cli.stdout).toContain(name);
  });

  it("needs --scenario rec3|rec4 and refuses anything else", () => {
    for (const a of [[], ["--scenario", "rec5"], ["--scenario"]]) {
      const out = spawnSync(process.execPath, [SCRIPT, "--dry-run", ...a], { env: { PATH: process.env.PATH }, encoding: "utf8" });
      expect(out.status).toBe(2);
    }
  });

  it("boots consent in with third-party cookies off and sends the planned calls: rec3 sends the same sendEvent twice, rec4 subscribes three ways first, then one sendEvent", () => {
    expect(PHASES.rec3.map((p) => p.name)).toEqual(["audiences"]);
    expect(PHASES.rec4.map((p) => p.name)).toEqual(["rules"]);
    const src = readFileSync(SCRIPT, "utf8");
    expect(src).toContain('defaultConsent: "in"');
    expect(src).toContain("thirdPartyCookiesEnabled: false");
    expect(src).not.toMatch(/advertising\s*:/);
    expect(sendEventOptions("rec3")).toEqual({ xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock-aud-test" } } } });
    expect(sendEventOptions("rec4")).toEqual({
      renderDecisions: false,
      xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock-other" } } },
      personalization: { defaultPersonalizationEnabled: true },
    });
    const rec3 = PHASES.rec3[0].fn.toString();
    expect(rec3.match(/sendEvent/g).length).toBeGreaterThanOrEqual(2);
    const rec4 = PHASES.rec4[0].fn.toString();
    expect(rec4.indexOf("subscribeRulesetItems")).toBeGreaterThan(0);
    expect(rec4.indexOf("subscribeRulesetItems")).toBeLessThan(rec4.indexOf('"sendEvent"'));
    expect(SCENARIOS.rec4.surface).toBe("web://127.0.0.1:4427/");
  });

  it("redacts every section 5 identifier type with a numbered placeholder and passes its own leak check on a synthetic fake document", () => {
    const U = (n) => `0000000${n}-aaaa-4bbb-8ccc-00000000000${n}`;
    const doc = {
      org: ORG, ds: DS,
      activationPull: { type: "activation:pull", payload: [{ segments: [{ id: U(1) }, { id: U(2) }, { id: U(1) }], alias: "customer-private-alias", kept: "airlock-c57" }] },
      activationPush: { type: "activation:push", payload: [{ segments: [{ id: "123456789" }], destination: { id: "9876543" }, region: "or2-secret-dcs" }] },
      decisions: [{ scopeDetails: { activity: { id: "act-1234567890abcdef" }, experience: { id: "treat-1234567890" }, correlationID: "corr-abcdef012345", characteristics: { campaignId: "camp-0000111122" } }, id: "prop-abcdef0123456789" }],
      ids: { id5: "ID5*abcdefghij", ramp: "ramp-envelope-xyz", surfer: "surfer-abcdef123", advIds: "adv-99887766" },
    };
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const red = makeRedactor(secrets);
    const out = red.object(doc);
    const text = JSON.stringify(out);
    expect(leakFindings(text, secrets)).toEqual([]);
    expect(out.activationPull.payload[0].segments.map((s) => s.id)).toEqual(["redacted-audience-01", "redacted-audience-02", "redacted-audience-01"]);
    expect(out.activationPull.payload[0].alias).toBe("redacted-alias");
    expect(out.activationPull.payload[0].kept).toBe("airlock-c57");
    expect(out.activationPush.payload[0].segments[0].id).toBe("redacted-aam-seg-01");
    expect(out.activationPush.payload[0].destination.id).toBe("redacted-aam-dest-01");
    expect(out.activationPush.payload[0].region).toBe("redacted-aam-region");
    expect(out.decisions[0].scopeDetails.activity.id).toBe("redacted-activity-01");
    expect(out.decisions[0].scopeDetails.experience.id).toBe("redacted-treatment-01");
    expect(out.decisions[0].scopeDetails.correlationID).toBe("redacted-correlation-01");
    expect(out.decisions[0].scopeDetails.characteristics.campaignId).toBe("redacted-campaign-01");
    expect(out.decisions[0].id).toBe("redacted-proposition-01");
    expect(out.ids).toEqual({ id5: "redacted-id5-01", ramp: "redacted-rampid-01", surfer: "redacted-surferid-01", advIds: "redacted-advertiser-01" });
    for (const real of [U(1), U(2), "123456789", "9876543", "customer-private-alias", "or2-secret-dcs", "act-1234567890abcdef", "ID5*abcdefghij", "ramp-envelope-xyz"]) expect(text).not.toContain(real);
    expect(red.object(doc)).toEqual(out);
    expect(leakFindings(JSON.stringify(doc), secrets).length).toBeGreaterThan(0);
  });

  it("leakFindings flags a UUID, a long numeric id in an activation spec, and id5/ramp/surfer/advIds keys with real values", () => {
    const secrets = { orgs: [ORG], datastreams: [DS] };
    expect(leakFindings('{"id":"0000000a-aaaa-4bbb-8ccc-00000000000a"}', secrets)).toContain("uuid");
    expect(leakFindings('{"type":"activation:push","payload":[{"id":"1234567"}]}', secrets)).toContain("activation-numeric-id");
    for (const k of ["id5", "ramp", "surfer", "advIds"]) expect(leakFindings(`{"${k}":"real-value-123"}`, secrets), k).toContain("third-party-id");
    expect(leakFindings('{"id5":"redacted-id5-01","segments":[{"id":"redacted-audience-01"}]}', secrets)).toEqual([]);
    expect(leakFindings('{"datastream":"00000000-0000-4000-8000-0000000000a1"}', secrets)).toEqual([]);
  });

  it("redacts a ruleset-item content string and keeps it parseable: condition keys, airlock-rules-test, ~type/~source and consequence structure survive, ids and HTML do not", () => {
    const rules = {
      version: 1,
      rules: [{
        condition: { type: "group", definition: { logic: "and", conditions: [
          { type: "matcher", definition: { key: "xdm.web.webPageDetails.name", matcher: "eq", values: [{ value: "airlock-rules-test" }] } },
          { type: "matcher", definition: { key: "~type", matcher: "eq", values: [{ value: "com.adobe.eventType.generic.track" }] } },
          { type: "matcher", definition: { key: "~source", matcher: "eq", values: [{ value: "com.adobe.eventSource.requestContent" }] } },
        ] } },
        consequences: [{ id: "cons-0123456789abcdef", type: "schema", detail: { id: "det-0123456789abcdef", schema: "https://ns.adobe.com/personalization/message/in-app", data: { content: "<div>Secret promo for Jane</div>", contentType: "text/html" }, characteristics: { campaignId: "camp-0000111122" } } }],
      }],
    };
    const doc = { handle: [{ type: "personalization:decisions", payload: [{ id: "prop-abcdef0123456789", scope: "web://127.0.0.1:4427/", scopeDetails: { activity: { id: "act-1234567890abcdef" } }, items: [{ id: "item-1", schema: "https://ns.adobe.com/personalization/ruleset-item", data: { content: JSON.stringify(rules) } }] }] }] };
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const out = makeRedactor(secrets).object(doc);
    const content = out.handle[0].payload[0].items[0].data.content;
    const parsed = JSON.parse(content);
    const conds = parsed.rules[0].condition.definition.conditions;
    expect(conds.map((c) => c.definition.key)).toEqual(["xdm.web.webPageDetails.name", "~type", "~source"]);
    expect(conds[0].definition.values).toEqual([{ value: "airlock-rules-test" }]);
    expect(conds[1].definition.values).toEqual([{ value: "com.adobe.eventType.generic.track" }]);
    expect(conds[2].definition.values).toEqual([{ value: "com.adobe.eventSource.requestContent" }]);
    const cons = parsed.rules[0].consequences[0];
    expect(cons.type).toBe("schema");
    expect(cons.detail.schema).toBe("https://ns.adobe.com/personalization/message/in-app");
    expect(cons.detail.data.content).toBe("redacted-content");
    expect(cons.id).toMatch(/^redacted-/);
    expect(cons.detail.characteristics.campaignId).toMatch(/^redacted-campaign-\d\d$/);
    expect(content).not.toContain("Secret promo");
    expect(JSON.stringify(out)).not.toContain("0123456789abcdef");
    expect(leakFindings(JSON.stringify(out), secrets)).toEqual([]);
    const planned = makeRedactor(secrets).object({ data: { content: JSON.stringify({ rules: [{ consequences: [{ detail: { data: { content: "airlock test" } } }] }] }) } });
    expect(JSON.parse(planned.data.content).rules[0].consequences[0].detail.data.content).toBe("airlock test");
  });

  it("redacts the eventToken (rule removal fails this): a bare characteristics value and one inside a body string", () => {
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const out = makeRedactor(secrets).object({ scopeDetails: { characteristics: { eventToken: "FAKE-EVENT-TOKEN-AbC123" } }, body: JSON.stringify({ characteristics: { eventToken: "ANOTHER-TOKEN-xyz789" } }) });
    expect(out.scopeDetails.characteristics.eventToken).toBe("redacted-event-token-01");
    expect(JSON.stringify(out)).not.toMatch(/FAKE-EVENT-TOKEN|ANOTHER-TOKEN/);
    expect(leakFindings(JSON.stringify({ characteristics: { eventToken: "FAKE-EVENT-TOKEN-AbC123" } }), secrets).length).toBeGreaterThan(0);
  });

  it("redacts inside the recorder's real shape: request_body and response_body are JSON strings, and the section 5 rules apply inside them", () => {
    const rules = { version: 1, rules: [{ condition: { type: "group", definition: { logic: "and", conditions: [
      { type: "matcher", definition: { key: "xdm.web.webPageDetails.name", matcher: "eq", values: [{ value: "airlock-rules-test" }] } },
      { type: "matcher", definition: { key: "~type", matcher: "eq", values: [{ value: "com.adobe.eventType.generic.track" }] } },
      { type: "matcher", definition: { key: "~source", matcher: "eq", values: [{ value: "com.adobe.eventSource.requestContent" }] } },
    ] } }, consequences: [{ id: "cons-0123456789abcdef", type: "schema", detail: { id: "det-0123456789abcdef", schema: "https://ns.adobe.com/personalization/message/in-app", data: { content: "<div>Secret promo</div>" } } }] }] };
    const rec4 = { requestId: "r", handle: [{ type: "personalization:decisions", payload: [{ id: "prop-abcdef0123456789", scope: "web://127.0.0.1:4427/",
      scopeDetails: { decisionProvider: "TGT", activity: { id: "act-1234567890abcdef" }, experience: { id: "treat-1234567890" }, characteristics: { eventToken: "FAKE-EVENT-TOKEN-AbC123" }, correlationID: "corr-abcdef012345" },
      items: [{ id: "item-1", schema: "https://ns.adobe.com/personalization/ruleset-item", data: { content: JSON.stringify(rules) } }] }] }] };
    const U1 = "aaaaaaaa-1111-4222-8333-444444444444";
    const rec3 = { requestId: "r", handle: [{ type: "activation:pull", payload: [{ segments: [{ id: U1 }], alias: "customer-private-alias" }] }] };
    const doc = { requests: [
      { url: `${EDGE}/v1/interact`, request_body: JSON.stringify({ events: [{ xdm: { eventType: "x" } }] }), request_body_bytes: 10, response_body: JSON.stringify(rec4), response_body_bytes: 1 },
      { url: `${EDGE}/or2/v1/interact`, request_body: "{}", response_body: JSON.stringify(rec3) },
    ] };
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const out = makeRedactor(secrets).object(doc);
    const text = JSON.stringify(out);
    for (const raw of ["act-1234567890abcdef", "treat-1234567890", "corr-abcdef012345", "prop-abcdef0123456789", "cons-0123456789abcdef", "FAKE-EVENT-TOKEN", "Secret promo", U1, "customer-private-alias"]) expect(text, raw).not.toContain(raw);
    const b4 = JSON.parse(out.requests[0].response_body);
    const sd = b4.handle[0].payload[0].scopeDetails;
    expect(b4.handle[0].payload[0].id).toBe("redacted-proposition-01");
    expect(sd.activity.id).toBe("redacted-activity-01");
    expect(sd.experience.id).toBe("redacted-treatment-01");
    expect(sd.correlationID).toBe("redacted-correlation-01");
    expect(sd.characteristics.eventToken).toBe("redacted-event-token-01");
    const parsed = JSON.parse(b4.handle[0].payload[0].items[0].data.content);
    expect(parsed.rules[0].condition.definition.conditions.map((c) => c.definition.key)).toEqual(["xdm.web.webPageDetails.name", "~type", "~source"]);
    expect(parsed.rules[0].condition.definition.conditions[0].definition.values).toEqual([{ value: "airlock-rules-test" }]);
    expect(parsed.rules[0].consequences[0].detail.data.content).toBe("redacted-content");
    const b3 = JSON.parse(out.requests[1].response_body);
    expect(b3.handle[0].payload[0].segments[0].id).toBe("redacted-audience-01");
    expect(b3.handle[0].payload[0].alias).toBe("redacted-alias");
    expect(leakFindings(text, secrets)).toEqual([]);
    const raw = JSON.stringify(doc);
    const findings = leakFindings(raw, secrets);
    expect(findings.length).toBeGreaterThan(0);
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: JSON.stringify(rec4) }] }), secrets)).toContain("event-token");
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: JSON.stringify({ handle: [{ type: "activation:push", payload: [{ segments: [{ id: "1234567" }] }] }] }) }] }), secrets)).toContain("activation-numeric-id");
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: JSON.stringify({ id5: "real-value-123" }) }] }), secrets)).toContain("third-party-id");
  });

  it("route-level: a request to a cap-0 host records a violation and stops the run, so a later Edge request is refused as stopped", () => {
    const violations = [];
    const verdict = admit("GET", "https://dpm.demdex.net/ibs:dpid=1", 0, false, "rec3");
    expect(verdict).toEqual({ allow: false, reason: "violation" });
    recordVerdict(verdict, "https://dpm.demdex.net/ibs:dpid=1", violations);
    expect(violations).toEqual([{ via: "violation", host: "dpm.demdex.net", family: "demdex" }]);
    expect(stop.reason).toBe("violation");
    expect(admit("POST", `${EDGE}/v1/interact`, 0, false, "rec3")).toEqual({ allow: false, reason: "stopped" });
    const again = [];
    recordVerdict({ allow: false, reason: "stopped" }, `${EDGE}/v1/interact`, again);
    expect(again).toEqual([]);
  });

  it("refuses a bundle that is not the pinned 2.31.1 digest, before any browser or network work", () => {
    const dir = mkdtempSync(join(tmpdir(), "airlock-126b-"));
    const fake = join(dir, "alloy.js");
    writeFileSync(fake, "not the pinned bundle");
    const out = spawnSync(process.execPath, [SCRIPT, "--dry-run", "--scenario", "rec3"], { env: { PATH: process.env.PATH, AIRLOCK_ALLOY_BUNDLE: fake, AIRLOCK_OFFLINE: "1" }, encoding: "utf8", cwd: ROOT });
    expect(out.status).toBe(2);
    expect(out.stderr).toContain("pinned");
  });

  it("preflight treats a worktree marker or a committed run record as a spent run, per scenario", () => {
    const dir = mkdtempSync(join(tmpdir(), "airlock-126t-"));
    const env = { ALLOY_ORG_ID: "x", ALLOY_DATASTREAM_ID: "y", AIRLOCK_ALLOY_BUNDLE: "b", AIRLOCK_OFFLINE: "1" };
    const records = ownerRecords("rec4", dir);
    writeFileSync(records.ready, "ready\n"); writeFileSync(records.idSyncOff, "off\n"); writeFileSync(records.aam, "AAM absent\n");
    const root = mkdtempSync(join(tmpdir(), "airlock-126r-"));
    const tomb = join(root, "docs/delivery/live-capture-126/rec4-run-record.md");
    const marker = join(root, "rig/out/live-capture-126/rec4/started.marker");
    expect(preflightProblems("rec4", { env, sharedDir: dir, root })).toEqual([]);
    mkdirSync(dirname(tomb), { recursive: true });
    writeFileSync(tomb, "x");
    expect(preflightProblems("rec4", { env, sharedDir: dir, root }).join("|")).toContain("committed rec4 run record");
    expect(preflightProblems("rec3", { env, sharedDir: dir, root }).join("|")).not.toContain("run record");
    unlinkSync(tomb);
    mkdirSync(dirname(marker), { recursive: true });
    writeFileSync(marker, "");
    expect(preflightProblems("rec4", { env, sharedDir: dir, root }).join("|")).toContain("marker present");
  });

  it("redacts the Edge identity cookie inside parsed bodies (state:store entry, meta.state.entries) and leakFindings sees it, also two levels deep", () => {
    const cookie = Buffer.concat([Buffer.from([0x0a, 0x26]), Buffer.from("59936924636924001673833039165438093945")]).toString("base64");
    const key = `kndctr_${ORG.replace("@", "_")}_identity`;
    const doc = { requests: [
      { request_body: JSON.stringify({ meta: { state: { entries: [{ key, value: cookie }] } } }), response_body: JSON.stringify({ handle: [{ type: "state:store", payload: [{ key, value: cookie, maxAge: 1 }] }] }) },
    ] };
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const out = makeRedactor(secrets).object(doc);
    const text = JSON.stringify(out);
    expect(text).not.toContain(cookie);
    expect(JSON.parse(out.requests[0].response_body).handle[0].payload[0].value).toBe("redacted-identity-cookie");
    expect(JSON.parse(out.requests[0].request_body).meta.state.entries[0].value).toBe("redacted-identity-cookie");
    expect(leakFindings(text, secrets)).toEqual([]);
    expect(leakFindings(JSON.stringify(doc), secrets)).toContain("identity-cookie");
    const nested = JSON.stringify({ requests: [{ response_body: JSON.stringify({ handle: [{ payload: [{ data: { content: JSON.stringify({ characteristics: { eventToken: "DEEP-TOKEN-1" } }) } }] }] }) }] });
    expect(leakFindings(nested, secrets)).toContain("event-token");
  });

  it("fails closed with unparsed-body when a body that looks like JSON does not parse or is truncated", () => {
    const secrets = { orgs: [ORG], datastreams: [DS] };
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: '{"handle":[{"id":"act-1' }] }), secrets)).toContain("unparsed-body");
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: "\ufeff{bad" }] }), secrets)).toContain("unparsed-body");
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: "{}", response_body_truncated: true }] }), secrets)).toContain("unparsed-body");
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: "{}", request_body: null, response_body_truncated: false }] }), secrets)).not.toContain("unparsed-body");
    expect(leakFindings(JSON.stringify({ requests: [{ response_body: "plain text" }] }), secrets)).not.toContain("unparsed-body");
  });

  it("keeps the base discipline: org, datastream, ECID, identity cookie and JWT are redacted", () => {
    const ecid = "59936924636924001673833039165438093945";
    const doc = { url: `${EDGE}/v1/interact?configId=${DS}`, cookie: `kndctr_${ORG.replace("@", "_")}_identity=CiY1OTkzNjkyNDYz`, body: `{"orgId":"${ORG}","id":"${ecid}"}` };
    const secrets = { orgs: [ORG], datastreams: [DS] };
    const text = JSON.stringify(makeRedactor(secrets).object(doc));
    expect(leakFindings(text, secrets)).toEqual([]);
    expect(text).not.toContain(ecid);
  });

  it("the publish guard commands in the probe docs print nothing on an unrelated staged set", () => {
    const names = "probes/alloy-live-capture-126.mjs\ndocs/delivery/live-capture-126/rec3-run-record.md\n";
    const guard = spawnSync("grep", ["-Ei", "(^|/)\\.servo(/|$)|(^|/)\\.env|/raw/"], { input: names, encoding: "utf8" });
    expect(guard.stdout).toBe("");
    const bad = spawnSync("grep", ["-Ei", "(^|/)\\.servo(/|$)|(^|/)\\.env|/raw/"], { input: "rig/out/live-capture-126/rec3/raw/x.json\n", encoding: "utf8" });
    expect(bad.stdout).not.toBe("");
  });

  const bundle = process.env.AIRLOCK_ALLOY_BUNDLE;
  for (const [rec, expected, edge] of [["rec3", 2, 2], ["rec4", 1, 1]]) {
    (bundle && existsSync(bundle) ? it : it.skip)(`--dry-run --scenario ${rec}: 0 outbound, 0 violations, ${expected} simulated, markers untouched`, () => {
      const markerBefore = existsSync(join(ROOT, `rig/out/live-capture-126/${rec}/started.marker`));
      const out = spawnSync(process.execPath, [SCRIPT, "--dry-run", "--scenario", rec], { env: { PATH: process.env.PATH, AIRLOCK_ALLOY_BUNDLE: bundle, AIRLOCK_OFFLINE: "1" }, encoding: "utf8", cwd: ROOT });
      const report = JSON.parse(out.stdout.trim().split("\n").pop());
      expect(report).toMatchObject({ mode: "dry", scenario: rec, ok: true, no_evidence: false, outbound_requests: 0, guard_violations: 0, simulated_responses: expected, edge_requests: edge, sequence_findings: [], stop_reason: null });
      expect(out.status).toBe(0);
      expect(existsSync(join(ROOT, `rig/out/live-capture-126/${rec}/started.marker`))).toBe(markerBefore);
      const stagedDir = join(ROOT, `rig/out/live-capture-126-dry/${rec}/staged`);
      const staged = readdirSync(stagedDir).map((f) => readFileSync(join(stagedDir, f), "utf8")).join("\n");
      expect(staged.length).toBeGreaterThan(0);
      for (const raw of ["act-1234567890abcdef", "treat-1234567890", "corr-abcdef012345", "prop-abcdef0123456789", "cons-0123456789abcdef", "dry-run-event-token", Buffer.concat([Buffer.from([0x0a, 0x26]), Buffer.from("12345678901234567890123456789012345678")]).toString("base64"), "11111111-2222-4333-8444-555555555555"]) expect(staged, raw).not.toContain(raw);
    }, 90000);
  }
});
