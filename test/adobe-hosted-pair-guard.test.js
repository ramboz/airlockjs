import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bootAlloy } from "../adapters/eds/index.js";
import { createAlloyConnector } from "../connectors/alloy/connector.js";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  EXPECTED_CONTROLS, GUARD_DEFINITION, GUARD_SHA256, GRANTED_VECTOR, STOCK_ALLOY_SHA256, armBudget, assertAncestors, assertBaselineUnchanged, assertEffectiveConfig,
  assertEquivalentArms, assertGovernance, assertHostedEds, assertNoNativeDispatch, assertPrivateTree, assertRunOutcome, assertStockRun, checkReadiness,
  classifyRequest, collectEdsEvidence, consumeAuthorization, errCode, gitPreflight, ledgerPath, normalizeTarget, pageViewEvent,
  finishArm, initLedger, preparePrivateRun, readLedger, recordAbort, spendRequest, spentFor, startArm, tightenPrivateTree,
} from "../probes/adobe-compatibility/hosted-pair/guard.mjs";
import { compareRequest, compareResponse, compareToBaseline, summarize } from "../probes/adobe-compatibility/hosted-pair/compare.mjs";

const REPO = resolve(import.meta.dirname, "..");

const ORIGIN = "https://page.example";
const DS = "11111111-2222-4333-8444-555555555555";
const RID = "629869c5-50e9-4ca1-9498-0e1ecfda5ba6-f63cdfeabcec4170";
const SAME_ID = "90788002028931837542708237246032680644";
const base = { arm: "stock", pageOrigin: ORIGIN, datastreamId: DS, budget: armBudget("stock"), spent: { interact: 0, "set-consent": 0 } };
const vendor = (path, extra = {}) => ({ ...base, url: `https://adobedc.demdex.net${path}?configId=${DS}&requestId=r`, method: "POST", ...extra });

describe("hosted pair guard: what may leave the browser", () => {
  it("lets the hosted document and its own GETs pass untouched, and never serves a substitute page or asset", () => {
    expect(classifyRequest({ ...base, url: `${ORIGIN}/`, method: "GET" })).toMatchObject({ action: "continue", kind: "page" });
    expect(classifyRequest({ ...base, url: `${ORIGIN}/`, method: "POST" }).action).toBe("abort");
    expect(classifyRequest({ ...base, url: `${ORIGIN}/__airlock-pair/adapter.js`, method: "GET" }).action).toBe("continue");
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
    expect(classifyRequest(vendor("/ee/v1/interact", { spent: { interact: 2, "set-consent": 0 } })).reason).toBe("budget-exhausted:interact");
  });

  it("freezes the request-KIND guard: matched consent: each arm one set-consent plus two interacts (query + display); nothing else", () => {
    expect(armBudget("stock")).toEqual({ interact: 2, "set-consent": 1 });
    expect(armBudget("airlock")).toEqual({ interact: 2, "set-consent": 1 });
    expect(GUARD_DEFINITION.retries).toBe(0);
    expect(GUARD_DEFINITION.attribution).toMatch(/agent interpretation.*not a fresh owner human_response/);
    expect(GUARD_SHA256).toMatch(/^[0-9a-f]{64}$/);
    const stk = { arm: "stock", budget: armBudget("stock") };
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", stk))).toMatchObject({ kind: "set-consent", spend: true });
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", { ...stk, spent: { interact: 0, "set-consent": 1 } })).reason).toBe("budget-exhausted:set-consent");
    const air = { arm: "airlock", budget: armBudget("airlock") };
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", air))).toMatchObject({ kind: "set-consent", spend: true });
    expect(classifyRequest(vendor("/ee/v1/privacy/set-consent", { ...air, spent: { interact: 0, "set-consent": 1 } })).reason).toBe("budget-exhausted:set-consent");
    expect(classifyRequest(vendor("/ee/v1/interact", { ...air, spent: { interact: 2, "set-consent": 1 } })).reason).toBe("budget-exhausted:interact");
  });
});

describe("hosted pair guard: persisted ledger", () => {
  const withDir = (fn) => { const d = mkdtempSync(join(tmpdir(), "ledger-")); try { return fn(join(d, "ledger.json")); } finally { rmSync(d, { recursive: true, force: true }); } };

  it("persists the spend privately and refuses a second start or an over-spend", () => withDir((p) => {
    initLedger(p);
    startArm(p, "stock");
    expect(() => startArm(p, "stock")).toThrow(/already STARTED/);
    spendRequest(p, "stock", "interact", armBudget("stock"));
    spendRequest(p, "stock", "interact", armBudget("stock"));
    expect(spentFor(p, "stock").interact).toBe(2);
    expect(() => spendRequest(p, "stock", "interact", armBudget("stock"))).toThrow(/budget exhausted/);
    expect(statSync(p).mode & 0o777).toBe(0o600);
    finishArm(p, "stock", "COMPLETED");
    expect(() => startArm(p, "stock")).toThrow(/already FINISHED/);
    expect(JSON.parse(readFileSync(p, "utf8")).arms.stock.spent.interact).toBe(2);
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
  const airState = {
    sdkConfig: { datastreamId: DS, orgId: "o", context: baseline.context, clickCollectionEnabled: false },
    controls: { egressPurposes: [...EXPECTED_CONTROLS.egressPurposes], denylist: { list: [...EXPECTED_CONTROLS.denylist], overridden: false, reason: null }, endpointCeiling: [...EXPECTED_CONTROLS.endpointCeiling], configIntegrity: { pinnedHosts: [...EXPECTED_CONTROLS.pinnedHosts], disposition: "hold", pinComplete: true, pinnedTenant: DS }, consentGateWired: true, consentHold: true, flushOnGrant: true, consentAtBoot: { ...GRANTED_VECTOR } },
  };

  it("accepts the equivalent input and the passive effective config", () => {
    expect(assertEquivalentArms({ input }, { input })).toEqual([]);
    expect(assertEffectiveConfig({ baseline, state: airState })).toEqual([]);
  });

  it("requires the native effective scope to be exactly __view__ and the proxy scope the custom one", () => {
    const withScope = (d) => ({ ...airState, sdkConfig: { ...airState.sdkConfig, decisionScopes: [d] } });
    const C = GUARD_DEFINITION.journey_scope;
    expect(assertEffectiveConfig({ baseline, state: withScope("__view__"), native: true })).toEqual([]);
    expect(assertEffectiveConfig({ baseline, state: withScope(C), native: true }).join()).toMatch(/decisionScopes/);
    expect(assertEffectiveConfig({ baseline, state: withScope(C) })).toEqual([]);
    expect(assertEffectiveConfig({ baseline, state: withScope("__view__") }).join()).toMatch(/decisionScopes/);
  });

  it("catches input differences", () => {
    const bad = (patch) => assertEquivalentArms({ input }, { input: { ...input, ...patch } }).join();
    expect(bad({ headed: false })).toMatch(/not headed/);
    expect(bad({ pageReplaced: true })).toMatch(/substituted/);
    expect(bad({ url: "http://local/shell" })).toMatch(/input.url differs/);
  });

  it("A1: rejects a consent bypass, a wrong boot vector, and a defaultConsent that is not absent", () => {
    const st = (c = {}, sdk = {}) => ({ controls: { ...airState.controls, ...c }, sdkConfig: { ...airState.sdkConfig, ...sdk } });
    const run = (s2) => assertEffectiveConfig({ baseline, state: s2 }).join("; ");
    expect(run(st({ consentHold: false }))).toMatch(/consent-bypass/);
    expect(run(st({ consentGateWired: false }))).toMatch(/consent-bypass/);
    expect(run(st({ consentAtBoot: {} }))).toMatch(/consent-bypass/);
    expect(run(st({ consentAtBoot: null }))).toMatch(/consent-bypass/);
    expect(run(st({ consentAtBoot: { analytics_storage: "denied", personalization: "granted" } }))).toMatch(/consent-bypass/);
    expect(run(st({}, { defaultConsent: "in" }))).toMatch(/config-divergence.*defaultConsent/);
    expect(run(st({}, { defaultConsent: "pending" }))).toMatch(/defaultConsent/);
  });

  it("A2/A3: rejects effective config drift, unknown SDK keys, missing snapshots and unwired controls", () => {
    const st = (c = {}, sdk = {}) => ({ controls: { ...airState.controls, ...c }, sdkConfig: { ...airState.sdkConfig, ...sdk } });
    const run = (s2) => assertEffectiveConfig({ baseline, state: s2 }).join("; ");
    expect(run(st({}, { clickCollectionEnabled: true }))).toMatch(/clickCollectionEnabled/);
    expect(run(st({}, { datastreamId: "other" }))).toMatch(/datastreamId/);
    expect(run(st({}, { context: ["web"] }))).toMatch(/context/);
    expect(run(st({}, { onBeforeEventSend: "x" }))).toMatch(/unexpected effective config key onBeforeEventSend/);
    expect(run(st({}, { thirdPartyCookiesEnabled: false }))).toMatch(/thirdPartyCookiesEnabled differs/);
    expect(run(st({ endpointCeiling: null }))).toMatch(/controls-unwired/);
    expect(run(st({ configIntegrity: null }))).toMatch(/controls-unwired/);
    expect(assertEffectiveConfig({ baseline, state: {} }).join()).toMatch(/controls-unwired/);
    expect(assertEffectiveConfig({ baseline, state: { controls: airState.controls } }).join()).toMatch(/no effective sdk config/);
    expect(assertEffectiveConfig({ baseline: null, state: airState })).toEqual(["config-divergence: no stock effective configs to compare"]);
    const exp = { endpointCeiling: airState.controls.endpointCeiling, pinnedHosts: airState.controls.configIntegrity.pinnedHosts, disposition: "hold", egressPurposes: airState.controls.egressPurposes };
    expect(assertEffectiveConfig({ baseline, state: airState, expected: exp })).toEqual([]);
    expect(assertEffectiveConfig({ baseline, state: airState, expected: { ...exp, pinnedHosts: ["x"] } }).join()).toMatch(/pinned hosts/);
    expect(assertEffectiveConfig({ baseline, state: airState, expected: { ...exp, disposition: "warn" } }).join()).toMatch(/disposition/);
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

  it("flags page-native stock dispatch commands", () => {
    expect(assertNoNativeDispatch(["configure", "getLibraryInfo"])).toEqual([]);
    expect(assertNoNativeDispatch(["sendEvent"])).toHaveLength(1);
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
    const r = { verdict: "pass", head: "h", tree: "t", guard_sha256: GUARD_SHA256, run_location_sha256: sha(out), assets_sha256: assets, target_sha256: tgt, journey: "native" };
    const ctx = { head: "h", tree: "t", guardSha: GUARD_SHA256, out, assets, target: tgt, journey: "native" };
    expect(checkReadiness(r, ctx)).toEqual([]);
    expect(checkReadiness({ ...r, verdict: "needs-changes" }, ctx).join()).toMatch(/not pass/);
    expect(checkReadiness(r, { ...ctx, head: "x" }).join()).toMatch(/another head/);
    expect(checkReadiness(r, { ...ctx, tree: "x" }).join()).toMatch(/another source tree/);
    expect(checkReadiness({ ...r, guard_sha256: "old" }, ctx).join()).toMatch(/another guard/);
    expect(checkReadiness(r, { ...ctx, out: join(d, "other") }).join()).toMatch(/another run location/);
    expect(checkReadiness(r, { ...ctx, assets: { ...assets, "/a.js": "changed" } }).join()).toMatch(/executable assets/);
    expect(checkReadiness({ ...r, assets_sha256: undefined }, { ...ctx, assets: undefined }).join()).toMatch(/executable assets/);
    expect(checkReadiness(r, { ...ctx, journey: "proxy" }).join()).toMatch(/another journey mode/);
    expect(checkReadiness(r, { ...ctx, journey: undefined }).join()).toMatch(/another journey mode/);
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
    const resp = (id) => ({ status: 200, body: JSON.stringify({ requestId: RID, handle: [{ type: "identity:result", payload: [{ id, namespace: { code: "ECID" } }] }] }) });
    const c = compareResponse(resp("11111111111111111111"), resp("22222222222222222222"));
    expect(c.body.incomparable.map((i) => i.path)).toContain(".handle[0].payload[0].id");
    expect(c.body.different).toEqual([]);
    const out = JSON.stringify(summarize({ request: compareRequest(req(body()), req(body())), response: c }));
    expect(out).not.toMatch(/11111111111111111111|22222222222222222222/);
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

describe("hosted pair guard: passive Airlock-boundary governance (A-series)", () => {
  const BUNDLE = "b".repeat(64);
  const SCRIPT = "https://page.example/scripts/airlock.js";
  const url = (k) => `https://adobedc.demdex.net/ee/or2/v1/${k}?configId=${DS}`;
  const consentBody = JSON.stringify({ consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }] });
  const frozen = consentBody;
  const mkWire = (extra = {}) => [
    { target: "page", method: "POST", url: url("privacy/set-consent"), body: consentBody, status: 200, initiatorScripts: [SCRIPT], ...extra },
    { target: "page", method: "POST", url: url("interact"), body: "{\"e\":1}", status: 200, initiatorScripts: [SCRIPT] },
    { target: "page", method: "POST", url: url("interact"), body: "{\"e\":2}", status: 200, initiatorScripts: [SCRIPT] },
  ];
  const mkState = () => ({ held: 0, consentHeld: 0, overridden: 0, ceilingHeld: 0, cookieScopeHeld: 0, cookieConsentHeld: 0, storageScopeHeld: 0, storageConsentHeld: 0, mainDispatch: { count: 3, requests: [{ url: url("privacy/set-consent"), method: "POST", body: consentBody }, { url: url("interact"), method: "POST", body: "{\"e\":1}" }, { url: url("interact"), method: "POST", body: "{\"e\":2}" }] } });
  const ok = () => ({ state: mkState(), wire: mkWire(), sockets: [], budget: armBudget("airlock"), bundleSha: BUNDLE, scriptSha: { [SCRIPT]: BUNDLE }, alloyShas: [STOCK_ALLOY_SHA256], mainScripts: ["/scripts/aem.js"], frozenConsent: frozen });
  const run = (patch) => assertGovernance({ ...ok(), ...patch }).join("; ");

  it("A4: accepts exactly the trusted, correlated, in-budget governed sequence", () => {
    expect(assertGovernance(ok())).toEqual([]);
  });

  it("A5: a worker-originated vendor request is chamber-direct egress; an uncorrelated or unsent one fails", () => {
    expect(run({ wire: mkWire({ target: "worker" }) })).toMatch(/chamber-direct-egress/);
    expect(run({ wire: mkWire({ body: "{\"other\":1}" }) })).toMatch(/uncorrelated-wire/);
    expect(run({ wire: [mkWire()[0]] })).toMatch(/dispatch-not-on-wire/);
    expect(run({ wire: mkWire({ initiatorScripts: ["https://page.example/scripts/other.js"] }) })).toMatch(/uncorrelated-egress/);
    expect(run({ scriptSha: { [SCRIPT]: "c".repeat(64) } })).toMatch(/uncorrelated-egress/);
    expect(run({ sockets: ["wss://x.example/"] })).toMatch(/socket-opened/);
  });

  it("A6: the stock alloy on the Airlock main thread, or an unpinned chamber alloy, fails", () => {
    expect(run({ mainScripts: ["/tools/airlock-stock/vendor/aem-martech/alloy.min.js"] })).toMatch(/stock-alloy-on-main-thread/);
    expect(run({ alloyShas: ["d".repeat(64)] })).toMatch(/asset-pin/);
  });

  it("A7: budget cap equals the scenario minimum and set-consent comes first", () => {
    const three = [...mkWire(), { ...mkWire()[1], body: "{\"e\":3}" }];
    const st = mkState(); st.mainDispatch.count = 4; st.mainDispatch.requests.push({ ...st.mainDispatch.requests[1], body: "{\"e\":3}" });
    expect(run({ wire: three, state: st })).toMatch(/over-budget/);
    expect(run({ wire: [mkWire()[1]], state: { mainDispatch: { requests: [mkState().mainDispatch.requests[1]] } } })).toMatch(/scenario-incomplete/);
    const rev = [mkWire()[1], mkWire()[0], mkWire()[2]];
    const rs = mkState(); rs.mainDispatch.requests = [rs.mainDispatch.requests[1], rs.mainDispatch.requests[0], rs.mainDispatch.requests[2]];
    expect(run({ wire: rev, state: rs })).toMatch(/not ahead of the interact/);
    expect(run({ wire: [], state: { mainDispatch: { requests: [] } } })).toMatch(/scenario-incomplete/);
  });

  it("A8: the set-consent body must equal the frozen governed request; a collect n body is a difference", () => {
    const denied = JSON.stringify({ consent: [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }] });
    const st = mkState(); st.mainDispatch.requests[0].body = denied;
    expect(run({ wire: mkWire({ body: denied }), state: st })).toMatch(/consent-divergence/);
  });

  it("A9: an unexpected vendor endpoint is refused", () => {
    const w = mkWire(); w[1].url = "https://adobedc.demdex.net/ee/v1/other?configId=x";
    const st = mkState(); st.mainDispatch.requests[1].url = w[1].url;
    expect(run({ wire: w, state: st })).toMatch(/vendor-unexpected-endpoint/);
  });

  it("A10: the stock arm needs one page consent then two page interacts and the page's own six steps", () => {
    const c = { target: "page", method: "POST", url: url("privacy/set-consent"), body: "{}", status: 200 };
    const w = [c, { ...c, url: url("interact") }, { ...c, url: url("interact") }];
    const steps = ["configure", "getLibraryInfo", "setConsent", "query", "render", "display"].map((name) => ({ name, status: "fulfilled" }));
    expect(assertStockRun({ wire: w, steps })).toEqual([]);
    expect(assertStockRun({ wire: [w[1], w[2]], steps }).join()).toMatch(/exactly one set-consent/);
    expect(assertStockRun({ wire: [w[0], w[1]], steps }).join()).toMatch(/exactly two interacts/);
    expect(assertStockRun({ wire: [w[1], w[0], w[2]], steps }).join()).toMatch(/not ahead of the interact/);
    expect(assertStockRun({ wire: [...w, w[1]], steps }).join()).toMatch(/exactly two interacts/);
    expect(assertStockRun({ wire: [w[0], w[1], { ...w[2], url: url("other") }], steps }).join()).toMatch(/over-budget/);
    expect(assertStockRun({ wire: [c, w[1], { ...w[2], target: "worker" }], steps }).join()).toMatch(/chamber-direct-egress/);
    expect(assertStockRun({ wire: w, steps: steps.slice(0, 5) }).join()).toMatch(/steps are not/);
    expect(assertStockRun({ wire: [{ ...c, body: JSON.stringify({ consent: [] }) }, w[1], w[2]], steps, frozenConsent: JSON.stringify({ consent: [{ standard: "Adobe" }] }) }).join()).toMatch(/consent-divergence/);
  });
});

describe("hosted pair guard: run outcome is never success-shaped (B-series)", () => {
  const steps = (st = "fulfilled") => ["configure", "getLibraryInfo", "sendEvent"].map((name) => ({ name, status: st }));
  const state = { fatal: null, summary: { configureSettled: "fulfilled", consentDriven: "fulfilled", sendEventSettled: "fulfilled" } };
  const wire = [{ url: "https://adobedc.demdex.net/ee/or2/v1/interact?configId=x", status: 200, failed: false }];
  const run = (patch) => assertRunOutcome({ arm: "airlock", steps: steps(), state, wire, settled: true, ...patch }).join("; ");

  it("accepts a fully settled, fulfilled run", () => expect(run({})).toBe(""));
  it("B1: rejected or unsettled SDK steps fail", () => {
    expect(run({ steps: steps("rejected") })).toMatch(/sdk-step-failed/);
    expect(run({ settled: false })).toMatch(/unsettled/);
    expect(run({ steps: [{ name: "sendEvent" }] })).toMatch(/unsettled/);
  });
  it("B2: fatal, lost state or a failed consent drive fail even alongside fulfilled", () => {
    expect(run({ state: { ...state, fatal: { type: "fatal" } } })).toMatch(/fatal/);
    expect(run({ state: null })).toMatch(/evidence-lost/);
    expect(run({ state: { ...state, summary: null } })).toMatch(/evidence-lost/);
    expect(run({ state: { ...state, summary: { ...state.summary, consentDriven: "rejected: x" } } })).toMatch(/consent-failed/);
    expect(run({ state: { ...state, summary: { ...state.summary, sendEventSettled: "rejected: x" } } })).toMatch(/sdk-step-failed/);
  });
  it("B3: HTTP >= 400, failed or response-less vendor requests fail", () => {
    expect(run({ wire: [{ ...wire[0], status: 500 }] })).toMatch(/http-error/);
    expect(run({ wire: [{ ...wire[0], status: 400 }] })).toMatch(/http-error/);
    expect(run({ wire: [{ ...wire[0], failed: true }] })).toMatch(/wire-failed/);
    expect(run({ wire: [{ ...wire[0], status: 0 }] })).toMatch(/wire-failed/);
    expect(run({ wire: [{ ...wire[0], status: undefined }] })).toMatch(/wire-failed/);
  });
  it("B4: the stock arm is judged on steps and wire only", () => {
    expect(assertRunOutcome({ arm: "stock", steps: steps(), wire, settled: true })).toEqual([]);
  });
});

describe("hosted pair guard: source and private custody before traffic", () => {
  it("preflight reports a dirty tree, another head, another tree, and a git failure", () => {
    const mk = (h, t, d) => (args) => (args[0] === "rev-parse" ? (args[1] === "HEAD" ? h : t) : d);
    expect(gitPreflight("x", { head: "h", tree: "t", run: mk("h\n", "t\n", "") })).toEqual([]);
    expect(gitPreflight("x", { head: "h", tree: "t", run: mk("h", "t", " M a.js\n") }).join()).toMatch(/dirty-tree/);
    expect(gitPreflight("x", { head: "h", tree: "t", run: mk("h", "t", "?? new.js\n") }).join()).toMatch(/dirty-tree/);
    expect(gitPreflight("x", { head: "h", tree: "t", run: mk("z", "t", "") }).join()).toMatch(/head-mismatch/);
    expect(gitPreflight("x", { head: "h", tree: "t", run: mk("h", "z", "") }).join()).toMatch(/tree-mismatch/);
    expect(gitPreflight("x", { run: () => { throw new Error("boom"); } }).join()).toMatch(/git-failed/);
  });

  const wrap = (fn) => { const d = realpathSync(mkdtempSync(join(tmpdir(), "cust-"))); try { return fn(d); } finally { try { chmodSync(d, 0o700); } catch { /* removed */ } rmSync(d, { recursive: true, force: true }); } };
  it("B8: refuses an ancestor that is a symlink, owned by another user or writable by others", () => wrap((d) => {
    const st = (over) => ({ isSymbolicLink: () => false, isDirectory: () => true, uid: process.getuid(), mode: 0o40755, ...over });
    expect(() => assertAncestors(join(d, "x"))).not.toThrow();
    expect(() => assertAncestors("/a/b", { lstat: () => st({ isSymbolicLink: () => true }) })).toThrow(/symlink/);
    expect(() => assertAncestors("/a/b", { uid: 501, lstat: () => st({ uid: 777 }) })).toThrow(/another user/);
    expect(() => assertAncestors("/a/b", { uid: 501, lstat: () => st({ uid: 501, mode: 0o40775 }) })).toThrow(/writable by other/);
    expect(() => assertAncestors("/a/b", { uid: 501, lstat: () => st({ uid: 0, mode: 0o41777 }) })).not.toThrow();
    expect(() => assertAncestors("/a/b", { uid: 501, lstat: () => st({ uid: 0, mode: 0o40777 }) })).toThrow(/writable by other/);
    const loose = join(d, "loose"); mkdirSync(loose, { mode: 0o700 }); chmodSync(loose, 0o770);
    expect(() => preparePrivateRun(join(loose, "run"), { repo: REPO })).toThrow(/writable by other/);
  }));

  it("B8: the run tree must be 0700/0600, symlink-free, contain the profile, and bind one ledger path", () => wrap((d) => {
    const root = join(d, "run"); mkdirSync(root, { mode: 0o700 });
    mkdirSync(join(root, "profile"), { mode: 0o700 });
    writeFileSync(ledgerPath(root), "{}", { mode: 0o600 });
    expect(() => assertPrivateTree(root)).not.toThrow();
    expect(ledgerPath(root)).toBe(join(root, "ledger.json"));
    chmodSync(ledgerPath(root), 0o644);
    expect(() => assertPrivateTree(root)).toThrow(/0600/);
    chmodSync(ledgerPath(root), 0o600);
    symlinkSync("/etc", join(root, "profile", "link"));
    expect(() => assertPrivateTree(root)).toThrow(/symlink/);
    rmSync(join(root, "profile", "link"));
    expect(() => assertPrivateTree(root, { profile: join(tmpdir(), "elsewhere") })).toThrow(/profile/);
    chmodSync(join(root, "profile"), 0o755);
    expect(() => assertPrivateTree(root)).toThrow(/0700/);
  }));
});

describe("hosted pair compare: strict ordering, identity and headers (E-series)", () => {
  const mk = (body, headers = {}) => ({ url: `https://adobedc.demdex.net/ee/v1/interact?configId=${DS}&requestId=r`, method: "POST", headers, body: JSON.stringify(body) });
  const resp = (payload, headers = {}) => ({ status: 200, headers, body: JSON.stringify({ requestId: RID, handle: [{ type: "identity:result", payload }] }) });

  it("E1: a malformed masked value is malformed even when both sides are equal", () => {
    const ts = (v) => mk({ events: [{ xdm: { timestamp: v } }] });
    const c = compareRequest(ts("garbage"), ts("garbage"));
    expect(c.body.malformed.map((m) => m.path)).toEqual([".events[0].xdm.timestamp"]);
    expect(c.body.different.map((m) => m.path)).toEqual([".events[0].xdm.timestamp"]);
    expect(c.body.identical).toBe(0);
  });

  it("E2: identity and state fields are incomparable even when equal, never identical", () => {
    const c = compareResponse(resp([{ id: SAME_ID }]), resp([{ id: SAME_ID }]));
    expect(c.body.incomparable.map((i) => i.path)).toContain(".handle[0].payload[0].id");
    expect(c.body.different).toEqual([]);
  });

  it("E3: unknown cookie keys are compared exactly, not treated as incomparable", () => {
    const r = (v) => resp([{ cookies: [{ key: "k", value: "v", extra: v }] }]);
    expect(compareResponse(r("a"), r("b")).body.different.map((d) => d.path)).toEqual([".handle[0].payload[0].cookies[0].extra"]);
    expect(compareResponse(r("a"), r("a")).body.different).toEqual([]);
  });

  it("E4: presence is checked before any mask or incomparable rule", () => {
    expect(compareResponse(resp([{ id: SAME_ID }]), resp([{}])).body.different.map((d) => d.path)).toContain(".handle[0].payload[0].id");
    expect(compareResponse({ status: 200, headers: { date: "Thu, 01 Oct 2026 10:00:00 GMT" }, body: "{}" }, { status: 200, headers: {}, body: "{}" }).headers.different.map((d) => d.path)).toEqual(["date"]);
  });

  it("E5: a baseline comparison carries headers, and drift in either direction is visible", () => {
    const rec = { url: mk({}).url, method: "POST", request_headers: { "content-type": "text/plain" }, request_body: "{}", status: 200, response_headers: { "content-type": "j" }, response_body: "{}" };
    const live = { url: rec.url, method: "POST", headers: { "content-type": "text/plain" }, body: "{}", status: 200, response_headers: { "content-type": "j" }, response_body: "{}" };
    const same = compareToBaseline(rec, live);
    expect(same.request.headers.different).toEqual([]);
    const drift = compareToBaseline(rec, { ...live, headers: { "content-type": "other" } });
    expect(drift.request.headers.different.map((d) => d.path)).toEqual(["content-type"]);
    const drift2 = compareToBaseline(rec, { ...live, response_headers: {} });
    expect(drift2.response.headers.different.map((d) => d.path)).toEqual(["content-type"]);
  });

  it("E6: the summary never says no drift and prints no values", () => {
    const out = JSON.stringify(summarize({ request: compareRequest(mk({ a: "secretvalue" }), mk({ a: "secretvalue" })), response: compareResponse(resp([{ id: "1" }]), resp([{ id: "1" }])) }));
    expect(out).toMatch(/none among comparable/);
    expect(out).not.toMatch(/secretvalue|no drift/);
  });
});

describe("hosted pair harness: static contract (R-STAT)", () => {
  const read = (f) => readFileSync(join(REPO, "probes/adobe-compatibility/hosted-pair", f), "utf8");
  it("never fulfils, infers per-request gates, or waits on reply counts", () => {
    for (const f of ["runner.mjs", "guard.mjs", "compare.mjs"]) {
      const t = read(f);
      expect(t, f).not.toMatch(/\.fulfill\(|route\.fulfill/);
      expect(t, f).not.toMatch(/egressConfined|fetchPreserved|\bconfined\b/);
      expect(t, f).not.toMatch(/replies\.length/);
      expect(t, f).not.toMatch(/consentHold:\s*false/);
      expect(t, f).not.toMatch(/allow-set-consent/);
    }
  });
});

// Offline, actual Chromium on about:blank (no page, no network): the profile it leaves behind is judged by the strict check
// only after the post-exit tightening. Gated like the other real-browser tests.
describe.runIf(process.env.AIRLOCK_REAL_CHROMIUM === "1")("hosted pair custody: a real Chromium profile after exit", () => {
  it("is tightened to owner-only and then passes the strict private-tree check", async () => {
    const { chromium } = await import("playwright");
    const root = realpathSync(mkdtempSync(join(tmpdir(), "airlock-custody-")));
    chmodSync(root, 0o700);
    try {
      const ctx = await chromium.launchPersistentContext(join(root, "profile"), { headless: true });
      await (ctx.pages()[0] ?? (await ctx.newPage())).goto("about:blank");
      await ctx.close();
      tightenPrivateTree(root);
      expect(() => assertPrivateTree(root, { profile: join(root, "profile") })).not.toThrow();
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 60000);
});
