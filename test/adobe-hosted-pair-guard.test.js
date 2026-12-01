import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SERVED_ASSET_PREFIX, armBudget, assertBaselineUnchanged, assertEquivalentArms, classifyRequest,
  finishArm, readLedger, recordAbort, spendRequest, spentFor, startArm,
} from "../probes/adobe-compatibility/hosted-pair/guard.mjs";
import { compareRequest, compareResponse, summarize } from "../probes/adobe-compatibility/hosted-pair/compare.mjs";

const ORIGIN = "https://page.example";
const DS = "11111111-2222-4333-8444-555555555555";
const base = { arm: "stock", pageOrigin: ORIGIN, datastreamId: DS, budget: armBudget("stock"), spent: { interact: 0, "set-consent": 0 } };
const vendor = (path, extra = {}) => ({ ...base, url: `https://adobedc.demdex.net${path}?configId=${DS}&requestId=r`, method: "POST", ...extra });

describe("hosted pair guard: what may leave the browser", () => {
  it("lets the hosted document and its own GETs pass untouched, and never serves a substitute page", () => {
    expect(classifyRequest({ ...base, url: `${ORIGIN}/`, method: "GET" })).toMatchObject({ action: "continue", kind: "page" });
    expect(classifyRequest({ ...base, url: `${ORIGIN}/`, method: "POST" }).action).toBe("abort");
    expect(classifyRequest({ ...base, arm: "airlock", url: `${ORIGIN}/index.html`, method: "GET", servedAssets: [`${SERVED_ASSET_PREFIX}adapter.js`] }).action).toBe("continue");
    expect(classifyRequest({ ...base, arm: "airlock", url: `${ORIGIN}${SERVED_ASSET_PREFIX}page.html`, method: "GET", servedAssets: [`${SERVED_ASSET_PREFIX}adapter.js`] }).action).toBe("abort");
  });

  it("serves only listed assets, only on the Airlock arm", () => {
    const asset = `${SERVED_ASSET_PREFIX}adapter.js`;
    expect(classifyRequest({ ...base, arm: "airlock", url: `${ORIGIN}${asset}`, method: "GET", servedAssets: [asset] })).toEqual({ action: "serve-asset", asset });
    expect(classifyRequest({ ...base, url: `${ORIGIN}${asset}`, method: "GET", servedAssets: [asset] }).reason).toBe("served-asset-on-stock-arm");
  });

  it("sends the one interact to the owned datastream and spends it", () => {
    expect(classifyRequest(vendor("/ee/v1/interact"))).toMatchObject({ action: "continue", kind: "interact", spend: true });
    expect(classifyRequest(vendor("/ee/or2/v1/interact"))).toMatchObject({ action: "continue", kind: "interact" });
  });

  it("aborts a wrong target, wrong endpoint, wrong method and foreign hosts", () => {
    expect(classifyRequest({ ...vendor("/ee/v1/interact"), url: `https://adobedc.demdex.net/ee/v1/interact?configId=${DS.replace("1", "2")}` }).reason).toBe("wrong-target-datastream");
    expect(classifyRequest({ ...vendor("/ee/v1/interact"), url: "https://adobedc.demdex.net/ee/v1/interact" }).reason).toBe("wrong-target-datastream");
    expect(classifyRequest(vendor("/ee/v1/other")).reason).toBe("vendor-unexpected-endpoint");
    expect(classifyRequest(vendor("/ee/v1/interact", { method: "GET" })).reason).toBe("vendor-not-post");
    expect(classifyRequest({ ...vendor("/ee/v1/interact"), url: `http://adobedc.demdex.net/ee/v1/interact?configId=${DS}` }).reason).toBe("vendor-not-https");
    expect(classifyRequest({ ...base, url: "https://dpm.demdex.net/id", method: "GET" }).reason).toBe("host-outside-allowlist");
    expect(classifyRequest({ ...base, url: "https://www.google-analytics.com/g/collect", method: "POST" }).reason).toBe("host-outside-allowlist");
  });

  it("refuses every send beyond the arm budget, including a retry", () => {
    expect(classifyRequest(vendor("/ee/v1/interact", { spent: { interact: 1, "set-consent": 0 } })).reason).toBe("budget-exhausted:interact");
  });

  it("budgets set-consent only for an Airlock arm that opted in to the governed grant", () => {
    expect(armBudget("stock", { governedConsentRequest: true })["set-consent"]).toBe(0);
    expect(armBudget("airlock")["set-consent"]).toBe(0);
    expect(armBudget("airlock", { governedConsentRequest: true })["set-consent"]).toBe(1);
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", { arm: "airlock", budget: armBudget("airlock") })).reason).toBe("budget-exhausted:set-consent");
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", { arm: "airlock", budget: armBudget("airlock", { governedConsentRequest: true }) }))).toMatchObject({ kind: "set-consent", spend: true });
  });
});

describe("hosted pair guard: persisted ledger", () => {
  const withDir = (fn) => { const d = mkdtempSync(join(tmpdir(), "ledger-")); try { return fn(join(d, "ledger.json")); } finally { rmSync(d, { recursive: true, force: true }); } };

  it("persists the spend privately and refuses a second start or an over-spend", () => withDir((p) => {
    startArm(p, "stock");
    expect(() => startArm(p, "stock")).toThrow(/already STARTED/);
    spendRequest(p, "stock", "interact", armBudget("stock"));
    expect(spentFor(p, "stock").interact).toBe(1);
    expect(() => spendRequest(p, "stock", "interact", armBudget("stock"))).toThrow(/budget exhausted/);
    expect(statSync(p).mode & 0o777).toBe(0o600);
    finishArm(p, "stock", "COMPLETED");
    expect(() => startArm(p, "stock")).toThrow(/already FINISHED/);
    expect(JSON.parse(readFileSync(p, "utf8")).arms.stock.spent.interact).toBe(1);
  }));

  it("refuses a spend before the arm started and keeps abort reasons", () => withDir((p) => {
    expect(() => spendRequest(p, "airlock", "interact", armBudget("airlock"))).toThrow(/not started/);
    recordAbort(p, "airlock", "wrong-target-datastream");
    expect(readLedger(p).aborts[0]).toMatchObject({ arm: "airlock", reason: "wrong-target-datastream" });
  }));
});

describe("hosted pair guard: arm equivalence and baseline", () => {
  const input = { url: "https://page.example/?x", viewport: { width: 1280, height: 800 }, locale: "en-US", timezone: "America/New_York", headed: true, referrer: null };
  const stock = { input, config: { datastreamId: DS, orgId: "o", clickCollectionEnabled: false } };
  const airlock = { input, config: { datastreamId: DS, orgId: "o", clickCollectionEnabled: false, consent: { analytics_storage: "granted" } } };

  it("accepts the equivalent pair", () => expect(assertEquivalentArms(stock, airlock)).toEqual([]));

  it("catches the prior method defects", () => {
    const bad = (a, patch) => assertEquivalentArms(stock, { ...a, ...patch });
    expect(bad(airlock, { config: { ...airlock.config, clickCollectionEnabled: true } })).toContain("config.clickCollectionEnabled differs");
    expect(bad(airlock, { config: { ...airlock.config, consentHold: false } }).join()).toMatch(/hold is off/);
    expect(bad(airlock, { config: { datastreamId: DS, orgId: "o", clickCollectionEnabled: false } }).join()).toMatch(/no governed consent/);
    expect(bad(airlock, { input: { ...input, headed: false } }).join()).toMatch(/not headed/);
    expect(bad(airlock, { input: { ...input, pageReplaced: true } }).join()).toMatch(/substituted/);
    expect(bad(airlock, { input: { ...input, url: "http://local/shell" } }).join()).toMatch(/input.url differs/);
    expect(bad(airlock, { config: { ...airlock.config, arbitrary: 1 } }).join()).toMatch(/unexpected airlock config key arbitrary/);
  });

  it("flags a changed baseline and any write into the frozen corpus", () => {
    expect(assertBaselineUnchanged({ expectedSha: "a", actualSha: "b" })).toContain("baseline hash mismatch");
    expect(assertBaselineUnchanged({ expectedSha: "a", actualSha: "a", writes: ["test/fixtures/adobe-capture/s1-base.json"] }).length).toBe(1);
    expect(assertBaselineUnchanged({ expectedSha: "a", actualSha: "a", writes: ["/tmp/out/raw.json"] })).toEqual([]);
  });
});

describe("hosted pair compare: narrow masks, nothing hidden", () => {
  const body = (over = {}) => JSON.stringify({
    events: [{ xdm: { timestamp: "t1", placeContext: { localTime: "l1" }, device: { screenWidth: 1280 }, ...over } }],
    meta: { queueTimeMillis: 4, state: { domain: "d" } },
  });
  const req = (b, headers = { "content-length": "10", "user-agent": "ua" }, requestId = "r1") =>
    ({ url: `https://adobedc.demdex.net/ee/v1/interact?configId=${DS}&requestId=${requestId}`, method: "POST", headers, body: b });

  it("masks only the justified volatile fields", () => {
    const c = compareRequest(req(body()), { ...req(body().replace('"t1"', '"t2"').replace('"l1"', '"l2"').replace(":4", ":9"), { "content-length": "11", "user-agent": "ua" }, "r2") });
    expect(c.body.different).toEqual([]);
    expect(c.body.masked.map((m) => m.path).sort()).toEqual([".events[0].xdm.placeContext.localTime", ".events[0].xdm.timestamp", ".meta.queueTimeMillis"]);
    expect(c.url.masked.map((m) => m.path)).toEqual(["requestId"]);
    expect(c.headers.masked.map((m) => m.path)).toEqual(["content-length"]);
    expect(c.headers.different).toEqual([]);
  });

  it("reports real differences instead of hiding them", () => {
    const c = compareRequest(req(body()), req(body({ device: { screenWidth: 800 } })));
    expect(c.body.different.map((d) => d.path)).toEqual([".events[0].xdm.device.screenWidth"]);
    const h = compareRequest(req(body()), req(body(), { "user-agent": "other", "content-length": "10" }));
    expect(h.headers.different.map((d) => d.path)).toEqual(["user-agent"]);
    const cfg = compareRequest(req(body()), { ...req(body()), url: `https://adobedc.demdex.net/ee/v1/interact?configId=other&requestId=r1` });
    expect(cfg.url.different.map((d) => d.path)).toEqual(["configId"]);
  });

  it("keeps identity and state values visible as incomparable, and prints no values", () => {
    const resp = (id) => ({ status: 200, body: JSON.stringify({ requestId: "q", handle: [{ type: "identity:result", payload: [{ id, namespace: { code: "ECID" } }] }] }) });
    const c = compareResponse(resp("111"), resp("222"));
    expect(c.body.incomparable.map((i) => i.path)).toContain(".handle[0].payload[0].id");
    expect(c.body.different).toEqual([]);
    const out = JSON.stringify(summarize({ request: compareRequest(req(body()), req(body())), response: c }));
    expect(out).not.toMatch(/111|222/);
    expect(out).toMatch(/not a parity claim/);
  });

  it("a different handle set is a difference", () => {
    const a = { status: 200, body: JSON.stringify({ handle: [{ type: "state:store" }] }) };
    const b = { status: 200, body: JSON.stringify({ handle: [{ type: "locationHint:result" }] }) };
    expect(compareResponse(a, b).body.different.length).toBeGreaterThan(0);
  });
});
