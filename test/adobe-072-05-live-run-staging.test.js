// Spec 072-05: staging of the one live run of the EDS Target demo. Pure checks, plus one zero-outbound dry run when the pinned
// bundle is named and real Chromium is on. No network, no env file.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { liveHost, makeRedactor, leakFindings, coverage, targetLoadPath, missingEnvNames, edgeStatusOk, spentReasons, ATTEMPTS, REQUIRED_ENV, MAX_TARGET_LOADS, MAX_OPTEL_LOADS, MAX_EDGE_REQUESTS } from "../probes/eds-target-live-072.mjs";

const SCRIPT = fileURLToPath(new URL("../probes/eds-target-live-072.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ORG = "ABCDEF0123456789ABCDEF01@AdobeOrg";
const DS = "11111111-2222-4333-8444-555555555555";
const ECID = "12345678901234567890123456789012345678";

describe("072-05 live run staging", () => {
  it("needs only the org and datastream in the page, and caps the run", () => {
    expect(REQUIRED_ENV).toEqual(["AIRLOCK_DEMO_ORG_ID", "AIRLOCK_DEMO_DATASTREAM_ID"]);
    expect(missingEnvNames({ AIRLOCK_DEMO_ORG_ID: "x", AIRLOCK_DEMO_DATASTREAM_ID: " " })).toEqual(["AIRLOCK_DEMO_DATASTREAM_ID"]);
    expect([MAX_TARGET_LOADS, MAX_OPTEL_LOADS, MAX_EDGE_REQUESTS]).toEqual([8, 1, 48]);
  });

  it("lets the browser reach only the Edge under /ee/ and the OpTel collector, over https", () => {
    expect(liveHost("https://edge.adobedc.net/ee/v1/interact?configId=x")).toBe("edge");
    expect(liveHost("https://edge.adobedc.net/ee/or2/v1/privacy/set-consent")).toBe("edge");
    expect(liveHost("https://ot.aem.live/.rum/100")).toBe("optel");
    expect(liveHost("https://edge.adobedc.net/other")).toBeNull();
    expect(liveHost("http://edge.adobedc.net/ee/v1/interact")).toBeNull();
    expect(liveHost("https://adobedc.demdex.net/ee/v1/interact")).toBeNull();
    expect(liveHost("https://assets.adobedtm.com/x.js")).toBeNull();
  });

  it("alternates the XT audience cases and is done only with both hero arms and both audiences", () => {
    expect([0, 1, 2, 3].map(targetLoadPath)).toEqual(["/?audience=vip", "/", "/?audience=vip", "/"]);
    expect(coverage([{ audience: "vip", heroExperience: "0" }, { audience: "other", heroExperience: "0" }]).done).toBe(false);
    expect(coverage([{ audience: "vip", heroExperience: "0" }, { audience: "vip", heroExperience: "1" }]).done).toBe(false);
    expect(coverage([{ audience: "vip", heroExperience: "1" }, { audience: "other", heroExperience: "0" }]).done).toBe(true);
  });

  it("redacts the real ids, activity ids, proposition ids, event tokens, ECIDs and identity cookies, and the leak check agrees", () => {
    const secrets = [ORG, DS];
    const raw = JSON.stringify({
      url: `https://edge.adobedc.net/ee/v1/interact?configId=${DS}`,
      cookie: `kndctr_${ORG.replace("@", "_")}_identity=CiYxMjM0NTY3ODkw`,
      body: { meta: { state: { domain: "localhost" } }, xdm: { identityMap: { ECID: [{ id: ECID }] } }, orgId: ORG },
      payload: { id: "AT:FAKEPROPOSITIONID00", scopeDetails: { activity: { id: "1234567" }, experience: { id: "1" }, characteristics: { eventToken: "fake-event-token" } } },
    });
    expect(leakFindings(raw, { secrets, activityIds: ["1234567"] }).sort()).toEqual(["activity-id", "ecid-shape", "event-token", "identity-cookie", "org-shape", "proposition-id", "secret-value"].sort());
    const red = makeRedactor({ secrets, activityIds: ["1234567"] }).text(raw);
    expect(leakFindings(red, { secrets, activityIds: ["1234567"] })).toEqual([]);
    expect(red).toContain('"experience":{"id":"1"}');
    expect(red).toContain("REDACTEDA");
    expect(red).not.toContain("CiYxMjM0NTY3ODkw");
  });

  it("redacts a Playwright-shaped HAR: cookie arrays, Set-Cookie headers and the escaped Edge JSON in bodies", () => {
    const secrets = [ORG, DS];
    const orgU = ORG.replace("@", "_");
    const edgeBody = JSON.stringify({ handle: [
      { type: "state:store", payload: [{ key: `kndctr_${orgU}_identity`, value: "CiYxMjM0NTY3ODkwYWJjZGVm" }] },
      { type: "personalization:decisions", payload: [{ id: "AT:FAKEPROPOSITIONID00", scopeDetails: { activity: { id: "7654321" }, experience: { id: "0" }, characteristics: { eventToken: "fake-event-token" } } }] },
    ] });
    const har = { log: { entries: [{
      request: { url: `https://edge.adobedc.net/ee/v1/interact?configId=${DS}`, cookies: [{ name: `kndctr_${orgU}_identity`, value: "CiYxMjM0NTY3ODkwYWJjZGVm" }], headers: [{ name: "cookie", value: `kndctr_${orgU}_identity=CiYxMjM0NTY3ODkwYWJjZGVm` }] },
      response: { cookies: [{ name: `kndctr_${orgU}_cluster`, value: "or2" }], headers: [{ name: "set-cookie", value: "x=y" }], content: { mimeType: "application/json", text: edgeBody } },
    }] } };
    const opts = { secrets, activityIds: ["7654321"] };
    expect(leakFindings(JSON.stringify(har, null, 1), opts)).toEqual(expect.arrayContaining(["identity-cookie", "event-token", "adobe-cookie", "secret-value", "activity-id", "proposition-id"]));
    const red = JSON.stringify(makeRedactor(opts).object(har), null, 1);
    expect(leakFindings(red, opts)).toEqual([]);
    expect(red).not.toContain("CiYxMjM0NTY3ODkwYWJjZGVm");
    expect(red).not.toContain("fake-event-token");
    expect(red).toContain('\\"experience\\":{\\"id\\":\\"0\\"}');
  });

  it("serves the real ids only in memory and never reads the env file itself", () => {
    const src = readFileSync(SCRIPT, "utf8");
    expect(src).not.toMatch(/demo-072\.env["'`]\s*[,)]/);
    expect(src).toContain('rel === "/scripts/demo-config.js"');
    expect(src).toMatch(/writeFileSync\(SHARED_MARKER/);
  });

  it("accepts 204 only on Edge /v1/collect; set-consent and interact still need 200", () => {
    expect(edgeStatusOk("/ee/or2/v1/collect", 204)).toBe(true);
    expect(edgeStatusOk("/ee/v1/collect", 204)).toBe(true);
    expect(edgeStatusOk("/ee/or2/v1/collect", 200)).toBe(true);
    expect(edgeStatusOk("/ee/or2/v1/interact", 204)).toBe(false);
    expect(edgeStatusOk("/ee/v1/privacy/set-consent", 204)).toBe(false);
    expect(edgeStatusOk("/ee/or2/v1/collect", 207)).toBe(false);
    expect(edgeStatusOk("/ee/or2/v1/interact", 207)).toBe(false);
    expect(edgeStatusOk("/ee/or2/v1/interact", 200)).toBe(true);
  });

  it("grants two attempts with separate markers and no third", () => {
    const root = mkdtempSync(join(tmpdir(), "airlock-072-05-"));
    const shared = (n) => join(root, `shared-${n}`);
    expect(spentReasons(root, 1, shared(1))).toEqual([]);
    expect(spentReasons(root, 3, shared(3))).toEqual(["no attempt 3 granted"]);
    mkdirSync(join(root, ATTEMPTS[1].liveDir), { recursive: true });
    writeFileSync(join(root, ATTEMPTS[1].liveDir, "started.marker"), "x");
    expect(spentReasons(root, 1, shared(1))).toEqual(["worktree marker"]);
    expect(spentReasons(root, 2, shared(2))).toEqual([]);
    writeFileSync(shared(2), "x");
    expect(spentReasons(root, 2, shared(2))).toEqual(["shared marker"]);
    expect(new Set(Object.values(ATTEMPTS).map((a) => a.shared)).size).toBe(2);
  });

  it.runIf(process.env.AIRLOCK_ALLOY_BUNDLE && process.env.AIRLOCK_REAL_CHROMIUM)("dry run: zero outbound, both audience cases, clean redaction", () => {
    const r = spawnSync("node", [SCRIPT, "--dry-run"], { cwd: ROOT, encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, AIRLOCK_ALLOY_BUNDLE: process.env.AIRLOCK_ALLOY_BUNDLE } });
    expect(r.status, r.stderr).toBe(0);
    const out = JSON.parse(r.stdout.trim().split("\n").pop());
    expect(out).toMatchObject({ mode: "dry", stop: null, violations: 0, leaks: [] });
    expect(out.coverage.vip).toBeGreaterThan(0);
    expect(out.coverage.other).toBeGreaterThan(0);
    const summary = JSON.parse(readFileSync(join(ROOT, out.staged, "summary.json"), "utf8"));
    const vip = summary.loads.find((l) => l.audience === "vip" && l.kind === "target");
    expect(vip.dom.offerFilled).toBe(true);
    expect(vip.events.map((e) => e.eventType)).toContain("web.webinteraction.linkClicks");
    // The dry run answers /v1/collect with the real Edge's 204, so the run must not halt on it.
    expect(vip.requests.filter((q) => q.path.endsWith("/v1/collect")).map((q) => q.status)).toContain(204);
  }, 240000);
});
