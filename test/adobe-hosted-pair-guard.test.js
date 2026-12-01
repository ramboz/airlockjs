import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  GUARD_DEFINITION, GUARD_SHA256, SERVED_ASSET_PREFIX, armBudget, assertBaselineUnchanged, assertDecisions, assertEffectiveConfig,
  assertEquivalentArms, assertHostedEds, buildDecisions, assertNoNativeDispatch, checkReadiness, classifyRequest, collectEdsEvidence, consumeAuthorization,
  errCode, normalizeTarget, pageViewEvent,
  finishArm, findCorrelatedFetch, initLedger, preparePrivateRun, readLedger, recordAbort, spendRequest, spentFor, startArm,
} from "../probes/adobe-compatibility/hosted-pair/guard.mjs";
import { compareRequest, compareResponse, compareToBaseline, summarize } from "../probes/adobe-compatibility/hosted-pair/compare.mjs";

const REPO = resolve(import.meta.dirname, "..");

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

  it("freezes the request-KIND guard: one stock interact; one governed set-consent plus one interact; nothing else", () => {
    expect(armBudget("stock")).toEqual({ interact: 1, "set-consent": 0 });
    expect(armBudget("airlock")).toEqual({ interact: 1, "set-consent": 1 });
    expect(GUARD_DEFINITION.retries).toBe(0);
    expect(GUARD_DEFINITION.attribution).toMatch(/agent interpretation.*not a fresh owner human_response/);
    expect(GUARD_SHA256).toMatch(/^[0-9a-f]{64}$/);
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent"))).toMatchObject({ action: "abort", reason: "budget-exhausted:set-consent" });
    const air = { arm: "airlock", budget: armBudget("airlock") };
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", air))).toMatchObject({ kind: "set-consent", spend: true });
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", { ...air, spent: { interact: 0, "set-consent": 1 } })).reason).toBe("budget-exhausted:set-consent");
    expect(classifyRequest(vendor("/ee/v1/interact", { ...air, spent: { interact: 1, "set-consent": 1 } })).reason).toBe("budget-exhausted:interact");
  });
});

describe("hosted pair guard: persisted ledger", () => {
  const withDir = (fn) => { const d = mkdtempSync(join(tmpdir(), "ledger-")); try { return fn(join(d, "ledger.json")); } finally { rmSync(d, { recursive: true, force: true }); } };

  it("persists the spend privately and refuses a second start or an over-spend", () => withDir((p) => {
    initLedger(p);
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

  it("refuses a missing ledger (a deleted ledger is never a fresh budget) and a second init", () => withDir((p) => {
    expect(() => startArm(p, "stock")).toThrow(/missing/);
    initLedger(p);
    expect(() => initLedger(p)).toThrow(/already initialised/);
  }));

  it("refuses a spend before the arm started and keeps abort reasons", () => withDir((p) => {
    initLedger(p);
    expect(() => spendRequest(p, "airlock", "interact", armBudget("airlock"))).toThrow(/not started/);
    recordAbort(p, "airlock", "wrong-target-datastream");
    expect(readLedger(p).aborts[0]).toMatchObject({ arm: "airlock", reason: "wrong-target-datastream" });
  }));
});

describe("hosted pair guard: arm equivalence, effective config and baseline", () => {
  const input = { url: "https://page.example/?x", viewport: { width: 1280, height: 800 }, locale: "en-US", timezone: "America/New_York", headed: true, referrer: null };
  const baseline = { datastreamId: DS, orgId: "o", defaultConsent: "in", clickCollectionEnabled: false, context: ["web", "device", "environment", "placeContext"], thirdPartyCookiesEnabled: true, edgeDomain: "edge.adobedc.net", edgeBasePath: "ee", idMigrationEnabled: true };
  const airInit = { config: { datastreamId: DS, orgId: "o", context: baseline.context, clickCollectionEnabled: false }, consent: { analytics_storage: "granted" } };

  it("accepts the equivalent input and effective config", () => {
    expect(assertEquivalentArms({ input }, { input })).toEqual([]);
    expect(assertEffectiveConfig({ baseline, stock: baseline, airlock: airInit })).toEqual([]);
  });

  it("catches input differences", () => {
    const bad = (patch) => assertEquivalentArms({ input }, { input: { ...input, ...patch } }).join();
    expect(bad({ headed: false })).toMatch(/not headed/);
    expect(bad({ pageReplaced: true })).toMatch(/substituted/);
    expect(bad({ url: "http://local/shell" })).toMatch(/input.url differs/);
  });

  it("rejects stock defaultConsent=out against an empty Airlock consent vector (B3 counterexample)", () => {
    const p = assertEffectiveConfig({ baseline, stock: { ...baseline, defaultConsent: "out" }, airlock: { ...airInit, consent: {} } }).join("; ");
    expect(p).toMatch(/stock effective defaultConsent differs/);
    expect(p).toMatch(/does not grant analytics/);
  });

  it("rejects effective config drift on either arm, a missing vector, a lowered hold and arbitrary SDK keys", () => {
    const air = (c, extra = {}) => assertEffectiveConfig({ baseline, airlock: { ...airInit, config: { ...airInit.config, ...c }, ...extra } }).join("; ");
    expect(air({ clickCollectionEnabled: true })).toMatch(/clickCollectionEnabled differs/);
    expect(air({ datastreamId: "other" })).toMatch(/datastreamId differs/);
    expect(air({ context: ["web"] })).toMatch(/context differs/);
    expect(air({ onBeforeEventSend: "x" })).toMatch(/unexpected airlock config key onBeforeEventSend/);
    expect(air({}, { consent: undefined })).toMatch(/no governed consent vector/);
    expect(air({}, { consentHold: false })).toMatch(/hold is off/);
    expect(assertEffectiveConfig({ baseline, stock: { ...baseline, clickCollectionEnabled: true } }).join()).toMatch(/stock effective clickCollectionEnabled differs/);
    expect(assertEffectiveConfig({ baseline: null })).toEqual(["no frozen baseline configs"]);
  });

  it("requires a COMPLETED hosted EDS bootstrap, not just markers", () => {
    const eds = { scripts: ["/scripts/aem.js"], hasMain: true, hasHlx: true, bodyAppear: true, readyState: "complete", sections: { total: 2, loaded: 2, loading: 0 }, blocks: { total: 3, loaded: 3, loading: 0 } };
    expect(assertHostedEds(eds)).toEqual([]);
    expect(assertHostedEds({ ...eds, scripts: ["/other.js"] }).join()).toMatch(/bootstrap script/);
    expect(assertHostedEds({ ...eds, hasMain: false }).join()).toMatch(/main/);
    expect(assertHostedEds({ ...eds, hasHlx: false, bodyAppear: false }).join()).toMatch(/runtime marker/);
    expect(assertHostedEds({ ...eds, bodyAppear: false }).join()).toMatch(/body not revealed/);
    expect(assertHostedEds({ ...eds, readyState: "loading" }).join()).toMatch(/document not loaded/);
    expect(assertHostedEds({ ...eds, sections: { total: 0, loaded: 0, loading: 0 } }).join()).toMatch(/no decorated section/);
    expect(assertHostedEds({ ...eds, sections: { total: 2, loaded: 1, loading: 1 } }).join()).toMatch(/section is not loaded/);
    expect(assertHostedEds({ ...eds, blocks: { total: 3, loaded: 2, loading: 1 } }).join()).toMatch(/block is not loaded/);
    expect(assertHostedEds(null)).toEqual(["no hosted-page evidence"]);
  });

  it("collects the bootstrap state from a document without sending anything", () => {
    const el = (attrs) => ({ getAttribute: (k) => attrs[k] ?? null });
    const doc = {
      scripts: [{ src: "https://p.example/scripts/aem.js" }], readyState: "complete", body: { classList: { contains: (c) => c === "appear" } },
      querySelector: (q) => (q === "main" ? {} : null),
      querySelectorAll: (q) => (q === "main .section" ? [el({ "data-section-status": "loaded" })] : [el({ "data-block-status": "loaded" }), el({ "data-block-status": "loading" })]),
    };
    const e = collectEdsEvidence({ document: doc, location: { href: "https://p.example/" }, hlx: {} });
    expect(e).toMatchObject({ hasMain: true, hasHlx: true, bodyAppear: true, sections: { total: 1, loaded: 1 }, blocks: { total: 2, loaded: 1, loading: 1 } });
    expect(assertHostedEds(e).join()).toMatch(/block is not loaded/);
  });

  it("flags page-native stock dispatch and any vendor request the chamber did not ask for", () => {
    expect(assertNoNativeDispatch(["configure", "getLibraryInfo"])).toEqual([]);
    expect(assertNoNativeDispatch(["sendEvent"])).toHaveLength(1);
    const fetches = [{ id: 1, url: "https://adobedc.demdex.net/ee/v1/interact?configId=x", body: "{}" }];
    expect(findCorrelatedFetch(fetches, new Set(), fetches[0].url, "{}")).toBe(0);
    expect(findCorrelatedFetch(fetches, new Set(), fetches[0].url, "{\"other\":1}")).toBe(-1);
    expect(findCorrelatedFetch(fetches, new Set([0]), fetches[0].url, "{}")).toBe(-1);
  });

  it("requires positive correlated allowlist, seal and consent decisions; an empty diagnostics list proves nothing", () => {
    const url = (k) => `https://adobedc.demdex.net/ee/or2/v1/${k}?configId=${DS}`;
    const consentBody = JSON.stringify({ consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }] });
    const reqs = [{ url: url("privacy/set-consent"), body: consentBody, status: 200 }, { url: url("interact"), body: "b", status: 200 }];
    const chamber = { fetches: [{ id: 1, url: reqs[0].url, body: consentBody }, { id: 2, url: reqs[1].url, body: "b" }], replies: [{ id: 1, status: 200 }, { id: 2, status: 200 }], diag: [], result: { summary: { egressConfined: true } } };
    const budget = armBudget("airlock");
    const ok = { vendorRequests: reqs, chamber, budget, init: airInit };
    expect(assertDecisions(ok)).toEqual([]);
    expect(buildDecisions(ok).decisions).toMatchObject([{ kind: "set-consent", allowlist: true, seal: true, consent_grants: true }, { kind: "interact", allowlist: true, seal: true }]);
    expect(assertDecisions({ ...ok, vendorRequests: [reqs[1]] }).join()).toMatch(/expected 2 vendor requests/);
    expect(assertDecisions({ ...ok, chamber: { ...chamber, replies: [{ id: 1, status: 200 }] } }).join()).toMatch(/without a host reply/);
    expect(assertDecisions({ ...ok, chamber: { ...chamber, diag: [{ kind: "consent", disposition: "held" }] } }).join()).toMatch(/consent diagnostic held/);
    expect(assertDecisions({ ...ok, init: { consent: {} } }).join()).toMatch(/no granted governed consent/);
    expect(assertDecisions({ ...ok, chamber: { ...chamber, fetches: [] } }).join()).toMatch(/without a chamber fetch/);
    expect(assertDecisions({ ...ok, chamber: { ...chamber, result: null } }).join()).toMatch(/egress confinement/);
    expect(assertDecisions({ ...ok, chamber: { ...chamber, result: { summary: { egressConfined: false } } } }).join()).toMatch(/egress confinement/);
    expect(assertDecisions({ ...ok, vendorRequests: [{ ...reqs[0], body: "{}" }, reqs[1]], chamber: { ...chamber, fetches: [{ id: 1, url: reqs[0].url, body: "{}" }, chamber.fetches[1]] } }).join()).toMatch(/does not grant collection/);
    expect(assertDecisions({ ...ok, vendorRequests: [reqs[1], reqs[0]], chamber: { ...chamber, fetches: [chamber.fetches[1], chamber.fetches[0]], replies: [{ id: 2, status: 200 }, { id: 1, status: 200 }] } }).join()).toMatch(/not the first/);
    expect(assertDecisions({ ...ok, vendorRequests: [reqs[0], { ...reqs[1], status: 500 }] }).join()).toMatch(/differs from the observed response/);
    expect(assertDecisions({ ...ok, vendorRequests: [reqs[0], { ...reqs[1], url: "https://adobedc.demdex.net/ee/v1/other" }] }).join()).toMatch(/not a known edge endpoint/);
  });

  it("builds the page_view with the supported top-level xdm (no double nesting)", () => {
    expect(pageViewEvent({ a: 1 })).toEqual({ event: "page_view", xdm: { a: 1 } });
  });

  it("flags a changed baseline and any write into the frozen corpus", () => {
    expect(assertBaselineUnchanged({ expectedSha: "a", actualSha: "b" })).toContain("baseline hash mismatch");
    expect(assertBaselineUnchanged({ expectedSha: "a", actualSha: "a", writes: ["test/fixtures/adobe-capture/s1-base.json"] }).length).toBe(1);
    expect(assertBaselineUnchanged({ expectedSha: "a", actualSha: "a", writes: ["/tmp/out/raw.json"] })).toEqual([]);
  });
});

describe("hosted pair guard: private immutable run location and authorization", () => {
  const sandbox = () => realpathSync(mkdtempSync(join(tmpdir(), "run-")));
  const wrap = (fn) => { const d = sandbox(); try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); } };

  it("creates a fresh 0700 location outside the repository and refuses reuse", () => wrap((d) => {
    const out = join(d, "run1");
    expect(preparePrivateRun(out, { repo: REPO })).toBe(out);
    expect(statSync(out).mode & 0o777).toBe(0o700);
    writeFileSync(join(out, "ledger.json"), "{}");
    expect(() => preparePrivateRun(out, { repo: REPO })).toThrow(/not empty/);
  }));

  it("refuses a loose, non-directory, symlinked or in-repo location, including a baseline destination", () => wrap((d) => {
    const loose = join(d, "loose"); mkdirSync(loose, { mode: 0o755 }); chmodSync(loose, 0o755);
    expect(() => preparePrivateRun(loose, { repo: REPO })).toThrow(/private/);
    const real = join(d, "real"); mkdirSync(real, { mode: 0o700 });
    symlinkSync(real, join(d, "link"));
    expect(() => preparePrivateRun(join(d, "link", "sub"), { repo: REPO })).toThrow(/symlink/);
    expect(() => preparePrivateRun(join(d, "link"), { repo: REPO })).toThrow(/symlink/);
    expect(() => preparePrivateRun(join(REPO, "test/fixtures/adobe-capture"), { repo: REPO })).toThrow(/inside the repository/);
    expect(() => preparePrivateRun(join(REPO, "new-run"), { repo: REPO })).toThrow(/inside the repository/);
    expect(existsSync(join(REPO, "new-run"))).toBe(false);
    expect(() => preparePrivateRun("relative/run", { repo: REPO })).toThrow(/absolute/);
  }));

  it("binds the readiness receipt to head, tree, guard, executable assets, approved target and the one run location, and consumes it once", () => wrap((d) => {
    const out = join(d, "run");
    const sha = (t) => createHash("sha256").update(t).digest("hex");
    const assets = { "/a.js": "1", alloy: "2" };
    const tgt = normalizeTarget("https://page.example/p?x=1&run=abc");
    const r = { verdict: "pass", head: "h", tree: "t", guard_sha256: GUARD_SHA256, run_location_sha256: sha(out), assets_sha256: assets, target_sha256: tgt };
    const ctx = { head: "h", tree: "t", guardSha: GUARD_SHA256, out, assets, target: tgt };
    expect(checkReadiness(r, ctx)).toEqual([]);
    expect(checkReadiness({ ...r, verdict: "needs-changes" }, ctx).join()).toMatch(/not pass/);
    expect(checkReadiness(r, { ...ctx, head: "x" }).join()).toMatch(/another head/);
    expect(checkReadiness(r, { ...ctx, tree: "x" }).join()).toMatch(/another source tree/);
    expect(checkReadiness({ ...r, guard_sha256: "old" }, ctx).join()).toMatch(/another guard/);
    expect(checkReadiness(r, { ...ctx, out: join(d, "other") }).join()).toMatch(/another run location/);
    expect(checkReadiness(r, { ...ctx, assets: { ...assets, "/a.js": "changed" } }).join()).toMatch(/executable assets/);
    expect(checkReadiness({ ...r, assets_sha256: undefined }, { ...ctx, assets: undefined }).join()).toMatch(/executable assets/);
    expect(checkReadiness(r, { ...ctx, target: normalizeTarget("https://page.example/p?x=2") }).join()).toMatch(/another approved page target/);
    expect(normalizeTarget("https://page.example/p?run=1&x=1")).toBe(normalizeTarget("https://page.example/p?x=1&run=2"));
    expect(normalizeTarget("https://other.example/p?x=1")).not.toBe(tgt);
    const file = join(d, "receipt.json"); writeFileSync(file, JSON.stringify(r));
    consumeAuthorization(file);
    expect(() => consumeAuthorization(file)).toThrow();
  }));
});

describe("hosted pair compare: narrow masks, nothing hidden", () => {
  const body = (over = {}) => JSON.stringify({
    events: [{ xdm: { timestamp: "2026-10-01T10:00:00.000Z", placeContext: { localTime: "2026-10-01T10:00:00.000+02:00" }, device: { screenWidth: 1280 }, ...over } }],
    meta: { queueTimeMillis: 4, state: { domain: "d" } },
  });
  const req = (b, headers = { "content-length": "10", "user-agent": "ua" }, requestId = "r1") =>
    ({ url: `https://adobedc.demdex.net/ee/v1/interact?configId=${DS}&requestId=${requestId}`, method: "POST", headers, body: b });

  it("masks only the justified volatile fields", () => {
    const c = compareRequest(req(body()), { ...req(body().replace("10:00:00.000Z", "10:00:05.000Z").replace("10:00:00.000+02:00", "10:00:05.000+02:00").replace(":4", ":9"), { "content-length": "11", "user-agent": "ua" }, "r2") });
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

describe("hosted pair compare: presence and shape before masks, baseline drift, headers", () => {
  const mk = (body) => ({ url: `https://adobedc.demdex.net/ee/v1/interact?configId=${DS}&requestId=r`, method: "POST", headers: { a: "1" }, body: JSON.stringify(body) });
  const full = { events: [{ xdm: { timestamp: "2026-10-01T10:00:00.000Z", device: { w: 1 } } }], meta: { state: { entries: [{ key: "k", value: "v" }] } } };

  it("reports a one-sided masked field as a difference (missing timestamp)", () => {
    const noTs = { ...full, events: [{ xdm: { device: { w: 1 } } }] };
    expect(compareRequest(mk(full), mk(noTs)).body.different.map((d) => d.path)).toEqual([".events[0].xdm.timestamp"]);
    expect(compareRequest(mk(noTs), mk(full)).body.different.map((d) => d.path)).toEqual([".events[0].xdm.timestamp"]);
  });

  it("reports a one-sided state key or value, a changed shape under a mask, and a missing incomparable identity field", () => {
    const noState = { ...full, meta: {} };
    expect(compareRequest(mk(full), mk(noState)).body.different.map((d) => d.path).sort()).toEqual([".meta", ".meta.state", ".meta.state.entries", ".meta.state.entries[0]", ".meta.state.entries[0].key", ".meta.state.entries[0].value"]);
    const shape = { ...full, events: [{ xdm: { timestamp: "not-a-time", device: { w: 1 } } }] };
    expect(compareRequest(mk(full), mk(shape)).body.different.map((d) => d.path)).toEqual([".events[0].xdm.timestamp"]);
    const idResp = (payload) => ({ status: 200, body: JSON.stringify({ handle: [{ payload }] }) });
    const c = compareResponse(idResp([{ id: "1" }]), idResp([{}]));
    expect(c.body.different.map((d) => d.path)).toContain(".handle[0].payload[0].id");
  });

  it("keeps empty containers structurally distinct from strings and never masks a malformed value", () => {
    const ts = (v) => mk({ events: [{ xdm: { timestamp: v } }] });
    expect(compareRequest(ts("2026-10-01T10:00:00Z"), ts({})).body.different.map((d) => d.path)).toContain(".events[0].xdm.timestamp");
    expect(compareRequest(ts("2026-10-01T10:00:00Z"), ts([])).body.masked).toEqual([]);
    expect(compareRequest(ts("2026-10-01T10:00:00Z"), ts("garbage")).body.different[0].why).toMatch(/malformed/);
    const a = compareRequest(mk({ a: {} }), mk({ a: "{}" }));
    expect(a.body.different.map((d) => d.path)).toEqual([".a"]);
    expect(compareRequest(mk({ a: [] }), mk({ a: "[]" })).body.different.map((d) => d.path)).toEqual([".a"]);
    expect(compareRequest(mk({ a: {} }), mk({ a: {} })).body.different).toEqual([]);
    expect(compareRequest(mk({ a: {} }), mk({ a: [] })).body.different.map((d) => d.path)).toEqual([".a"]);
    const h = (d) => compareResponse({ status: 200, headers: { date: "Thu, 01 Oct 2026 10:00:00 GMT" }, body: "{}" }, { status: 200, headers: { date: d }, body: "{}" });
    expect(h("nonsense").headers.different.map((x) => x.path)).toEqual(["date"]);
  });

  it("prints only public failure codes", () => {
    expect(errCode(new Error("page.goto: net::ERR_NAME_NOT_RESOLVED at https://secret.example/?c=1"))).toBe("E_NAVIGATION");
    expect(errCode(new Error("timeout: dispatch+response"))).toBe("E_TIMEOUT");
    expect(errCode(new Error("something at /Users/x/profile"))).toBe("E_UNCLASSIFIED");
    expect(errCode(new Error("x"))).not.toMatch(/\/|\./);
  });

  it("compares response headers, masking only justified volatility and keeping one-sided headers visible", () => {
    const r = (h) => ({ status: 200, headers: h, body: "{}" });
    const c = compareResponse(r({ date: "Thu, 01 Oct 2026 10:00:00 GMT", "x-request-id": "1", "content-type": "j", "x-konductor": "a" }), r({ date: "Thu, 01 Oct 2026 10:00:03 GMT", "x-request-id": "2", "content-type": "j", "x-konductor": "b" }));
    expect(c.headers.different).toEqual([]);
    expect(c.headers.masked.map((m) => m.path).sort()).toEqual(["date", "x-request-id"]);
    expect(c.headers.incomparable.map((m) => m.path)).toEqual(["x-konductor"]);
    expect(compareResponse(r({ "content-type": "j", "cache-control": "x" }), r({ "content-type": "j" })).headers.different.map((d) => d.path)).toEqual(["cache-control"]);
  });

  it("compares a live exchange with the frozen recorded one", () => {
    const recorded = { url: mk(full).url, method: "POST", request_headers: { a: "1" }, request_body: mk(full).body, status: 200, response_headers: { "content-type": "j" }, response_body: "{}" };
    const live = { ...mk(full), status: 200, response_headers: { "content-type": "j" }, response_body: "{}" };
    const same = compareToBaseline(recorded, live);
    expect(same.request.body.different).toEqual([]);
    expect(same.response.headers.different).toEqual([]);
    const drift = compareToBaseline(recorded, { ...live, status: 500, response_headers: { "content-type": "x" } });
    expect(drift.response.status).toEqual({ left: 200, right: 500 });
    expect(drift.response.headers.different.map((d) => d.path)).toEqual(["content-type"]);
  });
});

describe("hosted pair: the page_view the Airlock arm pushes reaches Alloy as the frozen S1 xdm (B3 production path)", () => {
  const S1_XDM = { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } } };
  class FakeWorker {
    constructor() { this.handlers = []; this.messages = []; FakeWorker.last = this; }
    addEventListener(t, fn) { if (t === "message") this.handlers.push(fn); }
    removeEventListener() {}
    terminate() {}
    emit(msg) { for (const h of this.handlers.slice()) h({ data: msg }); }
    postMessage(m) {
      this.messages.push(m);
      if (m.type === "init") setTimeout(() => { this.emit({ type: "phase", name: "install" }); this.emit({ type: "phase", name: "configured" }); }, 0);
    }
  }
  beforeEach(() => { vi.stubGlobal("Worker", FakeWorker); vi.stubGlobal("window", {}); });
  afterEach(() => vi.unstubAllGlobals());

  const finalXdm = async (pushed) => {
    const handle = await bootAlloy({ type: "alloy", bundleUrl: "https://airlock.example/alloy.js", datastreamId: DS, orgId: "ORG@AdobeOrg", clickCollectionEnabled: false, consent: { analytics_storage: "granted", personalization: "granted" } });
    handle.push(pushed);
    await new Promise((r) => setTimeout(r, 30));
    const posted = FakeWorker.last.messages.find((m) => m.type === "event");
    const calls = [];
    const connector = createAlloyConnector({ datastreamId: DS, orgId: "ORG@AdobeOrg", alloy: (command, options) => { calls.push({ command, options }); return Promise.resolve(); } });
    await connector.init({});
    await connector.handle({ seq: 1, ts: 1, payload: {}, snapshot: {}, ...posted.event });
    return calls.find((c) => c.command === "sendEvent").options.xdm;
  };

  it("the runner's push yields the frozen S1 xdm in the final sendEvent", async () => {
    expect(await finalXdm(pageViewEvent(S1_XDM))).toEqual(S1_XDM);
  });

  it("the earlier nested shape would have fallen back to the minimal xdm (regression witness)", async () => {
    const xdm = await finalXdm({ event: "page_view", page_location: "https://p.example/", params: { xdm: S1_XDM } });
    expect(xdm).not.toEqual(S1_XDM);
  });
});
