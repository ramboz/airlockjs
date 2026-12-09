// Spec 070-03: SDK-free tests for the offline preflight runner. Stub inputs only: no pinned files,
// no network, no Chromium, no SDK. Product behaviour is never exercised here; this checks the
// harness contract of preflight-run-card.md sections 4-8 and 12.
import { describe, it, expect, afterAll } from "vitest";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { devNull, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALLOWED_REQUEST_HEADERS,
  BUILD_PLAN,
  BUILD_PLAN_DIGEST,
  DEFAULT_ORIGIN,
  EXPECTED_OFFER_TEXT,
  FIXTURE_SHA256,
  LIBRARY_ENTRY,
  LINK_EVENT,
  MARTECH_CONFIG,
  OWNED_SCOPE,
  PAGE_CONTRACT,
  PINS,
  SYNTHETIC_REQUEST_ID,
  WEB_SDK_CONFIG,
  assembleArm,
  buildEvidence,
  checkBundle,
  checkEnv,
  checkFixture,
  checkGit,
  checkHosts,
  checkLabels,
  classifyDisplay,
  commonHeaders,
  createMatrix,
  createStrictRouter,
  guardArmConfig,
  launchBrowser,
  loadPins,
  main,
  runArm,
  runPreChromeChecks,
  runSeries,
  sanitizeEvidence,
  validateAnswer,
  verifyContainment,
} from "../rig/adobe-demo-preflight.mjs";

const ORIGIN = "http://127.0.0.1:4173";
const SCOPE = "airlock.readiness.2e2319c8";
const EDGE = "https://edge.adobedc.net";
const sha = (s) => createHash("sha256").update(s).digest("hex");

const newMatrix = () => createMatrix({ approvedOrigin: ORIGIN, ownedScope: SCOPE, requestId: "req-1" });
const post = (path, body, over = {}) => ({
  method: "POST",
  url: `${EDGE}${path}`,
  headers: { origin: ORIGIN, "content-type": "text/plain" },
  postData: typeof body === "string" ? body : JSON.stringify(body),
  ...over,
});
const offerBody = (scopes) => ({ events: [{ xdm: { eventType: "web.webpagedetails.pageViews" }, query: { personalization: { decisionScopes: scopes } } }] });
const plainBody = { events: [{ xdm: { eventType: "web.webinteraction.linkClicks" } }] };
const INTERACT = "/ee/v1/interact?configId=x";

describe("070-03 response matrix (run card 12.4c)", () => {
  it("row 1: consent answers 200 JSON with one state:store handle and the exact common headers", () => {
    const r = newMatrix().classify(post("/ee/v1/privacy/set-consent?configId=x", { consent: [] }));
    expect(r.ok).toBe(true);
    expect(r.row).toBe(1);
    expect(r.response.status).toBe(200);
    expect(r.response.headers).toEqual({ ...commonHeaders(ORIGIN), "content-type": "application/json" });
    const body = JSON.parse(r.response.body);
    expect(body.handle).toHaveLength(1);
    expect(body.handle[0].type).toBe("state:store");
  });

  it.each([[[SCOPE]], [[SCOPE, "__view__"]], [["__view__", SCOPE]]])("row 2: offer scopes %j are admitted once", (scopes) => {
    const m = newMatrix();
    const r = m.classify(post(INTERACT, offerBody(scopes)));
    expect(r.ok).toBe(true);
    expect(r.row).toBe(2);
    expect(JSON.parse(r.response.body).handle[0].type).toBe("personalization:decisions");
    expect(m.observation()).toEqual({ offerQueries: 1, viewScopePresent: scopes.includes("__view__") });
  });

  it.each([
    ["missing scope", []],
    ["wrong scope", ["other.scope"]],
    ["view only", ["__view__"]],
    ["duplicate owned", [SCOPE, SCOPE]],
    ["duplicate view", [SCOPE, "__view__", "__view__"]],
    ["extra unknown", [SCOPE, "extra"]],
    ["non-string", [SCOPE, 1]],
    ["not an array", SCOPE],
  ])("row 2 negatives abort and never fall through to row 3: %s", (_n, scopes) => {
    const r = newMatrix().classify(post(INTERACT, offerBody(scopes)));
    expect(r.ok).toBe(false);
    expect(r.response).toBeUndefined();
  });

  it("aborts a second offer query in the same sample", () => {
    const m = newMatrix();
    expect(m.classify(post(INTERACT, offerBody([SCOPE]))).ok).toBe(true);
    expect(m.classify(post(INTERACT, offerBody([SCOPE]))).ok).toBe(false);
  });

  it("row 3: a parsed interact without any personalization query answers an empty handle", () => {
    const r = newMatrix().classify(post(INTERACT, plainBody));
    expect(r.row).toBe(3);
    expect(JSON.parse(r.response.body).handle).toEqual([]);
    expect(r.response.headers["content-type"]).toBe("application/json");
  });

  it("aborts an unparseable interact body", () => {
    expect(newMatrix().classify(post(INTERACT, "not json")).ok).toBe(false);
  });

  it("row 4: collect is an explicit matched 204 with the common headers and no content type", () => {
    const r = newMatrix().classify(post("/ee/v1/collect?configId=x", plainBody));
    expect(r.row).toBe(4);
    expect(r.response.status).toBe(204);
    expect(r.response.headers).toEqual(commonHeaders(ORIGIN));
    expect(r.response.body).toBe("");
  });

  it("row 5: OPTIONS is admitted only for listed POST paths with admissible method and headers", () => {
    const opt = (path, h) => ({ method: "OPTIONS", url: `${EDGE}${path}`, headers: { origin: ORIGIN, "access-control-request-method": "POST", ...h }, postData: null });
    const m = newMatrix();
    const ok = m.classify(opt(INTERACT, { "access-control-request-headers": "content-type" }));
    expect(ok.row).toBe(5);
    expect(ok.response.status).toBe(204);
    expect(ok.response.headers).toEqual(commonHeaders(ORIGIN));
    expect(m.classify(opt("/ee/v1/collect", {})).row).toBe(5);
    expect(m.classify(opt("/ee/v1/identity/acquire", {})).ok).toBe(false);
    expect(m.classify(opt("/anything", {})).ok).toBe(false);
    expect(m.classify(opt(INTERACT, { "access-control-request-headers": "x-custom" })).ok).toBe(false);
    expect(m.classify(opt(INTERACT, { "access-control-request-method": "GET" })).ok).toBe(false);
  });

  it("exact header policy: only the approved origin, credentials true, no wildcard, explicit lists", () => {
    const h = commonHeaders(ORIGIN);
    expect(h["access-control-allow-origin"]).toBe(ORIGIN);
    expect(h["access-control-allow-credentials"]).toBe("true");
    expect(h["access-control-allow-methods"]).toBe("POST, OPTIONS");
    expect(h["access-control-allow-headers"]).toBe(ALLOWED_REQUEST_HEADERS.join(", "));
    expect(Object.values(h).join(" ")).not.toContain("*");
    expect(h.vary).toBe("origin");
  });

  it("rejects a foreign, missing or wildcard origin on every row", () => {
    const m = newMatrix();
    for (const origin of ["http://evil.example", "*", undefined]) {
      const headers = { "content-type": "text/plain", ...(origin ? { origin } : {}) };
      expect(m.classify(post("/ee/v1/privacy/set-consent", {}, { headers })).ok).toBe(false);
      expect(m.classify(post(INTERACT, plainBody, { headers })).ok).toBe(false);
      expect(m.classify(post("/ee/v1/collect", {}, { headers })).ok).toBe(false);
    }
  });

  it("aborts GET, identity, unknown paths and any other host", () => {
    const m = newMatrix();
    expect(m.classify({ method: "GET", url: `${EDGE}/ee/v1/interact`, headers: { origin: ORIGIN }, postData: null }).ok).toBe(false);
    expect(m.classify(post("/ee/v1/identity/acquire", {})).ok).toBe(false);
    expect(m.classify(post("/ee/other", {})).ok).toBe(false);
    expect(m.classify(post(INTERACT, plainBody, { url: "https://other.example/ee/v1/interact" })).ok).toBe(false);
  });

  it("every 204 comes from an explicit row (4 or 5), never a default", () => {
    const m = newMatrix();
    const rows = [
      post("/ee/v1/privacy/set-consent", {}),
      post(INTERACT, plainBody),
      post("/ee/v1/collect", {}),
      { method: "OPTIONS", url: `${EDGE}/ee/v1/collect`, headers: { origin: ORIGIN, "access-control-request-method": "POST" }, postData: null },
    ];
    const got = rows.map((r) => m.classify(r)).filter((r) => r.response && r.response.status === 204);
    expect(got.map((r) => r.row).sort()).toEqual([4, 5]);
  });
});

describe("070-03 harness answer validation", () => {
  const good = () => newMatrix().classify(post(INTERACT, plainBody)).response;
  it("accepts a well-formed answer", () => expect(validateAnswer(good(), ORIGIN).ok).toBe(true));
  it("flags a missing header set, wrong origin, bad JSON or wrong type as harness-invalid", () => {
    expect(validateAnswer({ status: 200, headers: {}, body: "{}" }, ORIGIN).ok).toBe(false);
    expect(validateAnswer({ ...good(), headers: { ...good().headers, "access-control-allow-origin": "*" } }, ORIGIN).ok).toBe(false);
    expect(validateAnswer({ ...good(), body: "{oops" }, ORIGIN).ok).toBe(false);
    expect(validateAnswer({ ...good(), headers: { ...good().headers, "content-type": "text/plain" } }, ORIGIN).ok).toBe(false);
    expect(validateAnswer(undefined, ORIGIN).ok).toBe(false);
  });
});

describe("070-03 strict router", () => {
  const served = { "/": { status: 200, headers: { "content-type": "text/html" }, body: "<html></html>" }, "/martech/index.js": { status: 200, headers: { "content-type": "text/javascript" }, body: "//" } };
  const mk = () => createStrictRouter({ approvedOrigin: ORIGIN, matrix: newMatrix(), serve: served });
  const page = (path, method = "GET") => ({ method, url: `${ORIGIN}${path}`, headers: {}, postData: null });

  it("fulfills served page assets and matrix rows, recording every request before answering", () => {
    const r = mk();
    expect(r.route(page("/")).action).toBe("fulfill");
    expect(r.route(post(INTERACT, plainBody)).action).toBe("fulfill");
    expect(r.records.map((x) => x.order)).toEqual([1, 2]);
    expect(r.records[1]).toMatchObject({ host: "edge.adobedc.net", disposition: "fulfill", row: 3 });
    expect(r.invalid).toBeUndefined();
  });

  it("aborts unserved paths, off-allowlist hosts, numeric IPs and websockets with no fallback answer", () => {
    for (const u of [`${ORIGIN}/nope`, "https://example.com/x", "http://93.184.216.34/x", "wss://edge.adobedc.net/x"]) {
      const r = mk();
      const d = r.route({ method: "GET", url: u, headers: {}, postData: null });
      expect(d).toEqual({ action: "abort", reason: expect.any(String) });
      expect(r.records).toHaveLength(1);
      expect(r.records[0].disposition).toBe("abort");
      expect(r.invalid.kind).toBe("egress");
    }
  });

  it("an unclassified vendor request aborts and records no answer or capture", () => {
    const r = mk();
    expect(r.route(post("/ee/v1/identity/acquire", {})).action).toBe("abort");
    expect(r.records[0]).not.toHaveProperty("response");
    expect(r.invalid.kind).toBe("egress");
  });

  it("a malformed harness response is harness-invalid, aborts, and is not a product negative", () => {
    const bad = { classify: () => ({ ok: true, row: 3, response: { status: 200, headers: {}, body: "{}" } }), observation: () => ({}) };
    const r = createStrictRouter({ approvedOrigin: ORIGIN, matrix: bad, serve: served });
    expect(r.route(post(INTERACT, plainBody)).action).toBe("abort");
    expect(r.invalid.kind).toBe("harness");
  });

  it("records only event types and a body digest, never the raw body", () => {
    const r = mk();
    r.route(post(INTERACT, plainBody));
    expect(r.records[0].eventTypes).toEqual(["web.webinteraction.linkClicks"]);
    expect(r.records[0].bodySha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(r.records)).not.toContain("linkClicks\"}");
  });
});

describe("070-03 pins and pre-Chrome checks", () => {
  const files = { "/p/index.js": "A", "/p/acdl.js": "B", "/p/alloy.js": "C" };
  const expected = { index: sha("A"), acdl: sha("B"), alloy: sha("C") };
  const paths = { index: "/p/index.js", acdl: "/p/acdl.js", alloy: "/p/alloy.js" };
  const readFile = (p) => {
    if (!(p in files)) throw new Error("ENOENT");
    return Buffer.from(files[p]);
  };

  it("accepts three explicit paths whose hashes match", () => expect(loadPins({ paths, readFile, expected }).ok).toBe(true));
  it("stops on unset, missing or mismatching inputs", () => {
    expect(loadPins({ paths: { ...paths, acdl: undefined }, readFile, expected }).ok).toBe(false);
    expect(loadPins({ paths: { ...paths, alloy: "/p/none" }, readFile, expected }).ok).toBe(false);
    expect(loadPins({ paths, readFile: () => Buffer.from("tampered"), expected }).ok).toBe(false);
  });
  it("the frozen pins equal the existing rig pins", async () => {
    const b5 = await import("../rig/adobe-b5-martech.mjs");
    const b1 = await import("../rig/adobe-b1-replay.mjs");
    expect(PINS.index).toBe(b5.MARTECH_ASSETS["index.js"].sha256);
    expect(PINS.acdl).toBe(b5.MARTECH_ASSETS["acdl.min.js"].sha256);
    expect(PINS.alloy).toBe(b1.ALLOY_SHA256);
  });

  const names = ["egress", "git", "pins", "fixture", "bundle", "env", "labels", "hosts"];
  const probes = (fail) => {
    const calls = [];
    const p = {};
    for (const n of names) p[n] = () => (calls.push(n), n === fail ? { ok: false, detail: "x" } : { ok: true });
    return { p, calls };
  };
  it("runs all eight checks in order when they pass", () => {
    const { p, calls } = probes();
    expect(runPreChromeChecks(p).ok).toBe(true);
    expect(calls).toEqual(names);
  });
  it.each(names)("stops at first failure %s without calling later probes", (n) => {
    const { p, calls } = probes(n);
    const r = runPreChromeChecks(p);
    expect(r.ok).toBe(false);
    expect(r.failed).toBe(n);
    expect(calls).toEqual(names.slice(0, names.indexOf(n) + 1));
  });
  it("a missing probe fails closed", () => {
    const { p } = probes();
    delete p.egress;
    expect(runPreChromeChecks(p)).toMatchObject({ ok: false, failed: "egress" });
  });
});

describe("070-03 arm config guard", () => {
  const lib = { airlock: { bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" } };
  it("allows the approved product entry and a stock config without it", () => {
    expect(guardArmConfig("library", lib).ok).toBe(true);
    expect(guardArmConfig("stock", {}).ok).toBe(true);
  });
  it("rejects handles, preboot, extra keys, placements, or a stock arm with airlock", () => {
    expect(guardArmConfig("library", { airlock: { ...lib.airlock, handle: {} } }).ok).toBe(false);
    expect(guardArmConfig("library", { airlock: { ...lib.airlock, AIRLOCK_BOOT: 1 } }).ok).toBe(false);
    expect(guardArmConfig("library", { ...lib, AIRLOCK_BOOT: {} }).ok).toBe(false);
    expect(guardArmConfig("library", { ...lib, placements: [] }).ok).toBe(false);
    expect(guardArmConfig("library", {}).ok).toBe(false);
    expect(guardArmConfig("stock", lib).ok).toBe(false);
  });
});

describe("070-03 strict series", () => {
  const ok = (arm, placement = arm === "stock" ? "separate" : "bundled") => ({ valid: true, placement });
  it("runs exactly 5 stock then 5 library loads, each once", async () => {
    const calls = [];
    const r = await runSeries({ runLoad: async (arm, i) => (calls.push(`${arm}${i}`), ok(arm)) });
    expect(calls).toEqual([0, 1, 2, 3, 4].map((i) => `stock${i}`).concat([0, 1, 2, 3, 4].map((i) => `library${i}`)));
    expect(r.completed).toBe(true);
    expect(r.packaging).toBe("separate-vs-bundled");
  });
  it("stops immediately at the first harness-invalid sample with no retry", async () => {
    const calls = [];
    const r = await runSeries({ runLoad: async (arm, i) => (calls.push(`${arm}${i}`), i === 2 ? { valid: false, reason: "harness" } : ok(arm)) });
    expect(calls).toEqual(["stock0", "stock1", "stock2"]);
    expect(r.completed).toBe(false);
    expect(r.stopReason).toMatch(/invalid/);
  });
  it("keeps product failures in the denominator and does not replace them", async () => {
    const calls = [];
    const r = await runSeries({ runLoad: async (arm, i) => (calls.push(1), i === 1 ? { valid: true, productFailure: true, placement: "separate" } : ok(arm)) });
    expect(calls).toHaveLength(10);
    expect(r.productFailures).toBe(2);
    expect(r.samples).toHaveLength(10);
  });
  it("stops when placements disagree inside an arm", async () => {
    const r = await runSeries({ runLoad: async (arm, i) => ok(arm, i === 3 ? "bundled" : "separate") });
    expect(r.completed).toBe(false);
    expect(r.stopReason).toMatch(/in-arm/);
  });
  it("allows equal placements, and holds on any other cross-arm pairing", async () => {
    expect((await runSeries({ runLoad: async (arm) => ok(arm, "separate") })).completed).toBe(true);
    const held = await runSeries({ runLoad: async (arm) => ok(arm, arm === "stock" ? "bundled" : "separate") });
    expect(held.completed).toBe(false);
    expect(held.stopReason).toMatch(/hold/);
  });
  it("classifies display placement from the recorded event types", () => {
    expect(classifyDisplay([{ eventTypes: ["web.webpagedetails.pageViews"], bundledDecisioning: true }])).toBe("bundled");
    expect(classifyDisplay([{ eventTypes: ["web.webpagedetails.pageViews"] }, { eventTypes: ["decisioning.propositionDisplay"] }])).toBe("separate");
    expect(classifyDisplay([{ eventTypes: ["web.webpagedetails.pageViews"] }])).toBe("none");
  });
});

describe("070-03 sanitized evidence", () => {
  it("drops timing keys and redacts private paths and secrets, also on failure", () => {
    const e = sanitizeEvidence({ durationMs: 5, lcp: 1, ok: false, path: "/Users/someone/private/x", note: "see /home/bob/y", token: "abc", nested: { startTime: 1, keep: "v" } });
    const s = JSON.stringify(e);
    expect(s).not.toMatch(/someone|bob|abc|durationMs|startTime|lcp/);
    expect(e.nested.keep).toBe("v");
    expect(e.ok).toBe(false);
  });
  it("builds a record on failure with pins by role and hash and geometry not modelled", () => {
    const rec = buildEvidence({ revision: "abc", stopReason: "x", samples: [], pins: { index: "h" }, toolchain: { node: "v" } });
    expect(rec.geometry).toBe("not modelled");
    expect(rec.stopReason).toBe("x");
    expect(rec.pins).toEqual({ index: "h" });
    expect(JSON.stringify(rec)).not.toMatch(/\/Users\//);
  });
});

describe("070-03 browser gate", () => {
  const probe = { name: "ctl", version: "1", provisioner: "owner", scope: "process-tree", defaultDenyExternal: true, ipv4Denied: true, ipv6Denied: true, udpDenied: true, blankPageExit: 0, active: true };
  const admission = { control: "ctl", runnerRevision: "r1", toolchain: "locked", loads: "5+5", retries: 0 };
  it("never launches without a token, with a fake token or a boolean flag", async () => {
    const launcher = { launch: () => { throw new Error("launched"); } };
    await expect(launchBrowser(undefined, { launcher })).rejects.toThrow(/containment/);
    await expect(launchBrowser({ verified: true }, { launcher })).rejects.toThrow(/containment/);
    await expect(launchBrowser(true, { launcher })).rejects.toThrow(/containment/);
  });
  it("rejects a probe or admission that is partial, not independent, or mismatched", () => {
    expect(verifyContainment({ probe: { ...probe, ipv6Denied: false }, admission, runnerRevision: "r1" }).ok).toBe(false);
    expect(verifyContainment({ probe: { ...probe, scope: "process" }, admission, runnerRevision: "r1" }).ok).toBe(false);
    expect(verifyContainment({ probe: { ...probe, blankPageExit: 21 }, admission, runnerRevision: "r1" }).ok).toBe(false);
    expect(verifyContainment({ probe, admission: { ...admission, control: "other" }, runnerRevision: "r1" }).ok).toBe(false);
    expect(verifyContainment({ probe, admission: { ...admission, retries: 1 }, runnerRevision: "r1" }).ok).toBe(false);
    expect(verifyContainment({ probe, admission, runnerRevision: "r2" }).ok).toBe(false);
    expect(verifyContainment({ probe: undefined, admission, runnerRevision: "r1" }).ok).toBe(false);
  });
  it("launches only through the injected launcher after a valid probe and admission", async () => {
    const v = verifyContainment({ probe, admission, runnerRevision: "r1" });
    expect(v.ok).toBe(true);
    const browser = {};
    expect(await launchBrowser(v.token, { launcher: { launch: async () => browser } })).toBe(browser);
  });
  it("the default invocation is blocked, exits non-zero data, and launches nothing", async () => {
    const r = await main({ env: {}, launcher: { launch: () => { throw new Error("launched"); } } });
    expect(r.status).toBe("blocked");
    expect(r.evidence.stopReason).toMatch(/containment/);
    expect(r.exitCode).not.toBe(0);
  });
});

describe("070-03 runArm against a stub browser", () => {
  it("routes every request through the strict router and aborts the unexpected", async () => {
    const handlers = [];
    const page = { goto: async () => {}, click: async () => {}, evaluate: async () => ({ offerText: "airlock-offer" }), waitForFunction: async () => {} };
    const context = { route: async (_p, h) => handlers.push(h), newPage: async () => page, close: async () => {} };
    const browser = { newContext: async (o) => ((browser.opts = o), context) };
    const router = createStrictRouter({ approvedOrigin: ORIGIN, matrix: newMatrix(), serve: { "/": { status: 200, headers: { "content-type": "text/html" }, body: "<html></html>" } } });
    const sample = await runArm({ browser, arm: "stock", router, pageUrl: `${ORIGIN}/` });
    expect(browser.opts.serviceWorkers).toBe("block");
    expect(handlers).toHaveLength(1);
    expect(sample.valid).toBe(true);
    const out = [];
    const fake = (u) => ({ request: () => ({ method: () => "GET", url: () => u, headers: () => ({}), postData: () => null }), fulfill: (x) => out.push(["fulfill", x]), abort: () => out.push(["abort"]) });
    await handlers[0](fake("https://example.com/x"));
    await handlers[0](fake(`${ORIGIN}/`));
    expect(out.map((o) => o[0])).toEqual(["abort", "fulfill"]);
  });
});

describe("070-03 runner source", () => {
  const src = readFileSync(new URL("../rig/adobe-demo-preflight.mjs", import.meta.url), "utf8");
  it("has no top-level SDK or browser import and no network or acquisition call", () => {
    const forbidden = [["fet", "ch\\("], ["ensure", "MartechAsset"], ["ensure", "AlloyBundle"], ["^import .*", "playwright"], ["^import .*", "adobe-b"], ["XMLHttp", "Request"], ["node:", "https?"], ["node:", "net\\b"], ["child_", "process"]];
    for (const [a, b] of forbidden) expect(src).not.toMatch(new RegExp(a + b, "m"));
  });
  it("carries no private absolute path", () => expect(src).not.toMatch(/\/Users\/|\.copilot/));
  it("has no raw browser-library reference or default launcher at all", () => expect(src).not.toMatch(/playwright|puppeteer|chromium\.launch/i));
});

describe("070-03 executable pre-Chrome checks on malformed input", () => {
  const REV = "a".repeat(40);
  const manifest = { input_state: { url: "https://example.test/", viewport: { width: 1280, height: 720 }, locale: "en-US" } };
  it("git: full revision equal to the runner revision and a clean tree", () => {
    expect(checkGit({ revision: REV, porcelain: "", runnerRevision: REV }).ok).toBe(true);
    expect(checkGit({ revision: REV, porcelain: " M x\n", runnerRevision: REV }).ok).toBe(false);
    expect(checkGit({ revision: "abc123", porcelain: "", runnerRevision: "abc123" }).ok).toBe(false);
    expect(checkGit({ revision: REV, porcelain: "", runnerRevision: "b".repeat(40) }).ok).toBe(false);
    expect(checkGit({ revision: REV, runnerRevision: REV }).ok).toBe(false);
    expect(checkGit().ok).toBe(false);
  });
  it("fixture: exact digest, and a shape with url, positive viewport and locale", () => {
    const ok = checkFixture({ sha256: FIXTURE_SHA256, manifest });
    expect(ok.ok).toBe(true);
    expect(ok.contextOptions).toEqual({ viewport: { width: 1280, height: 720 }, screen: { width: 1280, height: 720 }, locale: "en-US" });
    expect(checkFixture({ sha256: "0", manifest }).ok).toBe(false);
    expect(checkFixture({ sha256: FIXTURE_SHA256, manifest: { input_state: { ...manifest.input_state, locale: "" } } }).ok).toBe(false);
    expect(checkFixture({ sha256: FIXTURE_SHA256, manifest: { input_state: { ...manifest.input_state, viewport: { width: 0, height: 720 } } } }).ok).toBe(false);
    expect(checkFixture({ sha256: FIXTURE_SHA256, manifest: {} }).ok).toBe(false);
    expect(checkFixture().ok).toBe(false);
  });
  it("env: no proxy or download redirection, and the environment must be reported", () => {
    expect(checkEnv({ PATH: "/bin" }).ok).toBe(true);
    expect(checkEnv({ HTTPS_proxy: "http://p" }).ok).toBe(false);
    expect(checkEnv({ npm_config_proxy: "http://p" }).ok).toBe(false);
    expect(checkEnv({ PLAYWRIGHT_DOWNLOAD_HOST: "h" }).ok).toBe(false);
    expect(checkEnv({ HTTP_PROXY: "" }).ok).toBe(true);
    expect(checkEnv(undefined).ok).toBe(false);
  });
  it("labels: the matrix answers carry the synthetic label and issue no identity", () => {
    expect(checkLabels().ok).toBe(true);
    expect(checkLabels({ requestId: "req-1" }).ok).toBe(false);
    const bad = { id: "plain", scope: OWNED_SCOPE, scopeDetails: { activity: { id: "a" }, characteristics: { eventToken: "t" } }, items: [] };
    expect(checkLabels({ offer: bad }).ok).toBe(false);
  });
  it("hosts: only the loopback origin is approved and every other host shape aborts", () => {
    const r = checkHosts({ approvedOrigin: "http://127.0.0.1:4173" });
    expect(r).toMatchObject({ ok: true, hosts: ["127.0.0.1:4173", "edge.adobedc.net"] });
    expect(checkHosts({ approvedOrigin: "https://example.com" }).ok).toBe(false);
    expect(checkHosts({ approvedOrigin: "http://localhost:4173" }).ok).toBe(false);
    expect(checkHosts({ approvedOrigin: "nonsense" }).ok).toBe(false);
  });
  it("bundle: the frozen plan, the admitted revision and the locked digests and toolchain", () => {
    const built = { planDigest: BUILD_PLAN_DIGEST, revision: REV, toolchain: { esbuild: "1" }, library: "L", worker: "W" };
    const lock = { planDigest: BUILD_PLAN_DIGEST, library: sha("L"), worker: sha("W"), toolchain: { esbuild: "1" } };
    const ok = checkBundle({ built, lock, runnerRevision: REV });
    expect(ok.ok).toBe(true);
    expect(ok.artifacts).toEqual({ planDigest: BUILD_PLAN_DIGEST, library: sha("L"), worker: sha("W") });
    expect(checkBundle({ built: { ...built, planDigest: "x" }, lock, runnerRevision: REV }).ok).toBe(false);
    expect(checkBundle({ built, lock: { ...lock, planDigest: "x" }, runnerRevision: REV }).ok).toBe(false);
    expect(checkBundle({ built: { ...built, revision: "b".repeat(40) }, lock, runnerRevision: REV }).ok).toBe(false);
    expect(checkBundle({ built: { ...built, library: "other" }, lock, runnerRevision: REV }).ok).toBe(false);
    expect(checkBundle({ built: { ...built, toolchain: { esbuild: "2" } }, lock, runnerRevision: REV }).ok).toBe(false);
    expect(checkBundle({ built: { ...built, worker: "" }, lock, runnerRevision: REV }).ok).toBe(false);
    expect(checkBundle({ runnerRevision: REV }).ok).toBe(false);
  });
  it("the build plan is the frozen esbuild recipe with fixed entries", () => {
    expect(BUILD_PLAN.library).toMatchObject({ entry: "adapters/eds/martech.js", format: "esm" });
    expect(BUILD_PLAN.worker).toMatchObject({ entry: "rig/b1-chamber-entry.js", format: "iife", servedAs: LIBRARY_ENTRY.workerUrl });
    expect(BUILD_PLAN_DIGEST).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("070-03 arm assembly and main-level stub integration", () => {
  const O = DEFAULT_ORIGIN;
  const REV = "c".repeat(40);
  const bytes = { index: Buffer.from("// stock index"), acdl: Buffer.from("// acdl"), alloy: Buffer.from("// alloy") };
  const expectedPins = { index: sha(bytes.index), acdl: sha(bytes.acdl), alloy: sha(bytes.alloy) };
  const build = { library: "// built library", worker: "// built worker" };
  const toolchain = { node: "v-test", esbuild: "0.0-test" };
  const buildLock = { planDigest: BUILD_PLAN_DIGEST, library: sha(build.library), worker: sha(build.worker), toolchain };
  const builder = async (plan) => ({ planDigest: plan === BUILD_PLAN ? BUILD_PLAN_DIGEST : "other", revision: REV, toolchain, ...build });
  const paths = { index: "/i", acdl: "/a", alloy: "/l" };
  const readFile = (p) => ({ "/i": bytes.index, "/a": bytes.acdl, "/l": bytes.alloy })[p];
  const probe = { name: "ctl", version: "1", provisioner: "owner", scope: "process-tree", defaultDenyExternal: true, ipv4Denied: true, ipv6Denied: true, udpDenied: true, blankPageExit: 0, active: true };
  const admission = { control: "ctl", runnerRevision: REV, toolchain: "locked", loads: "5+5", retries: 0 };
  const manifest = { input_state: { url: "https://example.test/", viewport: { width: 1280, height: 720 }, locale: "en-US" } };
  const inputs = { git: { revision: REV, porcelain: "" }, fixture: { sha256: FIXTURE_SHA256, manifest }, env: { PATH: "/bin" } };

  // A fake confined launcher. Each context plays the reviewed journey's requests through the route handler.
  const fakeLauncher = ({ fault } = {}) => {
    const log = { launches: 0, contexts: 0, closed: 0, browserClosed: 0, pages: [], assets: [], opts: [], evaluates: [] };
    const browser = {
      newContext: async (opts) => {
        log.contexts += 1;
        log.opts.push(opts);
        const n = log.contexts;
        const library = n > 5;
        const hits = (kind) => fault && (fault.load === n || fault.all || fault.arm === (library ? "library" : "stock")) && fault.kind === kind;
        const handlers = [];
        const send = async (method, url, { headers = {}, body = null } = {}) => {
          const out = {};
          const route = { request: () => ({ method: () => method, url: () => url, headers: () => headers, postData: () => body }), fulfill: async (r) => (out.res = r), abort: async () => (out.aborted = true) };
          await handlers[0](route);
          return out;
        };
        const edge = (path, json) => send("POST", `https://edge.adobedc.net${path}`, { headers: { origin: O, "content-type": "text/plain" }, body: JSON.stringify(json) });
        let calls = 0;
        let offerText = "default content";
        const page = {
          goto: async (url) => {
            if (hits("goto")) throw new Error("net::ERR_FAILED at /Users/someone/x");
            const r = await send("GET", url);
            log.pages.push(r.res && r.res.body);
          },
          evaluate: async (fn, params) => {
            calls += 1;
            log.evaluates.push([n, calls, params]);
            if (calls === 1) {
              log.params = params;
              const paths2 = library ? ["/martech/index.js", "/martech/acdl.min.js", LIBRARY_ENTRY.bundleUrl, LIBRARY_ENTRY.workerUrl] : ["/martech/index.js", "/martech/acdl.min.js", "/martech/alloy.min.js"];
              for (const p of paths2) log.assets.push([n, p, (await send("GET", `${O}${p}`)).res.body]);
              if (hits("egress")) await send("GET", "https://example.com/beacon");
              await edge("/ee/v1/privacy/set-consent", { consent: [] });
              const offer = await edge("/ee/v1/interact", { events: [{ xdm: { eventType: "decisioning.propositionFetch" }, query: { personalization: { decisionScopes: [OWNED_SCOPE] } } }] });
              const noDisplay = hits("nodisplay");
              const pv = { xdm: { eventType: "web.webpagedetails.pageViews", ...(library && !noDisplay ? { _experience: { decisioning: { propositions: [] } } } : {}) } };
              await edge("/ee/v1/interact", { events: [pv] });
              if (!library && !noDisplay) await edge("/ee/v1/interact", { events: [{ xdm: { eventType: "decisioning.propositionDisplay" } }] });
              if (offer.res && !hits("default")) offerText = `  ${EXPECTED_OFFER_TEXT}\n `;
              return { started: true };
            }
            if (hits("late")) await new Promise((r) => setTimeout(r, 15));
            return { offerText, bodyVisibility: "" };
          },
          click: async () => {
            await edge("/ee/v1/interact", { events: [{ xdm: { eventType: "web.webinteraction.linkClicks" } }] });
            if (hits("late")) setTimeout(() => send("GET", "https://late.example.net/x"), 5);
          },
        };
        return { route: async (_p, h) => handlers.push(h), newPage: async () => page, close: async () => (log.closed += 1), opts };
      },
      close: async () => (log.browserClosed += 1),
    };
    return { log, launch: async () => ((log.launches += 1), browser) };
  };
  const run = (launcher, over = {}) => main({ probe, admission, runnerRevision: REV, inputs, paths, launcher, deps: { readFile, expectedPins, builder, buildLock, ...(over.deps || {}) }, ...over.top });

  it("assembles stock from pin bytes and library from the exact product entry, with no handle or preboot", () => {
    const s = assembleArm({ arm: "stock", pinBytes: bytes, build });
    const l = assembleArm({ arm: "library", pinBytes: bytes, build });
    expect(s.ok && l.ok).toBe(true);
    expect(s.serve["/martech/index.js"].body).toBe("// stock index");
    expect(s.serve["/martech/alloy.min.js"].body).toBe("// alloy");
    expect(s.html).toContain("window.__armConfig={}");
    expect(l.armConfig).toEqual({ airlock: LIBRARY_ENTRY });
    expect(l.serve["/martech/index.js"].body).toBe("// built library");
    expect(l.serve[LIBRARY_ENTRY.workerUrl].body).toBe("// built worker");
    expect(l.serve[LIBRARY_ENTRY.bundleUrl].body).toBe("// alloy");
    expect(l.html).toContain(JSON.stringify({ airlock: LIBRARY_ENTRY }));
    expect(l.html).not.toMatch(/AIRLOCK_BOOT|handle|placements/);
    expect(Object.keys(l.serve).sort()).toEqual(["/", "/hero.svg", "/martech/acdl.min.js", "/martech/index.js", LIBRARY_ENTRY.bundleUrl, LIBRARY_ENTRY.workerUrl].sort());
  });
  it("the page has a hero, three blocks, a reserved-height #offer and a page-owned link that pushes the frozen XDM", () => {
    const { html, serve } = assembleArm({ arm: "stock", pinBytes: bytes, build });
    expect(html).toContain('<img id="hero" src="/hero.svg"');
    expect((html.match(/class="block"/g) || []).length).toBe(3);
    expect(html).toContain(`id="offer" style="min-height:${PAGE_CONTRACT.offerMinHeightPx}px"`);
    expect(html).toContain('<a id="act"');
    expect(html).toContain(`pushEventToDataLayer(${JSON.stringify(LINK_EVENT)}`);
    expect(html).toContain('"name":"airlock-stock-link"');
    expect(serve["/hero.svg"].headers["content-type"]).toBe("image/svg+xml");
    expect(PAGE_CONTRACT.status).toMatch(/not measured/);
  });
  it("the frozen configs carry the 069-05 flags and never the product-entry or placement keys", () => {
    expect(WEB_SDK_CONFIG).toMatchObject({ defaultConsent: "pending", clickCollectionEnabled: false, thirdPartyCookiesEnabled: false, autoCollectPropositionInteractions: { AJO: "never", TGT: "never" } });
    expect(MARTECH_CONFIG).toMatchObject({ analytics: true, personalization: true, performanceOptimized: true, trackPageView: true, dataLayer: true, launchUrls: [] });
    expect(Object.keys({ ...WEB_SDK_CONFIG, ...MARTECH_CONFIG })).not.toContain("airlock");
  });
  it("refuses to assemble with missing pin bytes or missing build outputs", () => {
    expect(assembleArm({ arm: "stock", pinBytes: { ...bytes, acdl: undefined }, build }).ok).toBe(false);
    expect(assembleArm({ arm: "library", pinBytes: bytes, build: { library: "x" } }).ok).toBe(false);
    expect(assembleArm({ arm: "other", pinBytes: bytes, build }).ok).toBe(false);
  });

  it("main completes the stubbed 5+5 end to end with generated assembly, strict requests and a sanitized record", async () => {
    const l = fakeLauncher();
    const r = await run(l);
    expect(r.status).toBe("completed");
    expect(r.exitCode).toBe(0);
    expect(l.log.launches).toBe(1);
    expect(l.log.contexts).toBe(10);
    expect(l.log.closed).toBe(10);
    expect(l.log.browserClosed).toBe(1);
    expect(l.log.opts.every((o) => o.viewport.width === 1280 && o.screen.height === 720 && o.locale === "en-US" && o.serviceWorkers === "block")).toBe(true);
    expect(l.log.evaluates.every(([, , p]) => p.webSDKConfig === WEB_SDK_CONFIG && p.martechConfig === MARTECH_CONFIG && p.linkEvent === LINK_EVENT)).toBe(true);
    expect(l.log.assets.filter(([n, p]) => n <= 5 && p === "/martech/index.js").every(([, , b]) => b === "// stock index")).toBe(true);
    expect(l.log.assets.filter(([n, p]) => n > 5 && p === "/martech/index.js").every(([, , b]) => b === "// built library")).toBe(true);
    expect(l.log.pages.slice(5).every((h) => h.includes(JSON.stringify({ airlock: LIBRARY_ENTRY })))).toBe(true);
    const ev = r.evidence;
    expect(ev.revision).toBe(REV);
    expect(ev.toolchain).toEqual(toolchain);
    expect(ev.pins).toEqual(expectedPins);
    expect(ev.artifacts).toEqual({ planDigest: BUILD_PLAN_DIGEST, library: sha(build.library), worker: sha(build.worker) });
    expect(ev.fixtureSha256).toBe(FIXTURE_SHA256);
    expect(ev.pageContract.status).toMatch(/not measured/);
    expect(ev.geometry).toBe("not modelled");
    expect(ev.synthetic).toMatchObject({ requestId: SYNTHETIC_REQUEST_ID, identity: "none issued", offerScope: OWNED_SCOPE });
    expect(ev.synthetic.consent).toMatch(/synthetic/);
    expect(ev.packaging).toBe("separate-vs-bundled");
    expect(ev.samples.map((s) => `${s.arm}${s.index}`)).toEqual([0, 1, 2, 3, 4].map((i) => `stock${i}`).concat([0, 1, 2, 3, 4].map((i) => `library${i}`)));
    for (const s of ev.samples) {
      expect(s.valid).toBe(true);
      expect(s.offer).toBe("expected");
      expect(s.offerText).toBe(EXPECTED_OFFER_TEXT);
      expect(s.productFailure).toBe(false);
      expect(s.observation).toEqual({ offerQueries: 1, viewScopePresent: false });
      expect(s.requests.every((q) => q.disposition === "fulfill")).toBe(true);
      expect(s.requests.every((q) => q.host === "127.0.0.1:4173" || q.host === "edge.adobedc.net")).toBe(true);
      expect(s.requests.filter((q) => q.host === "edge.adobedc.net").map((q) => q.row)).toEqual(s.arm === "stock" ? [1, 2, 3, 3, 3] : [1, 2, 3, 3]);
      expect(s.requests.filter((q) => q.host === "edge.adobedc.net").every((q) => q.answeredStatus === 200)).toBe(true);
      expect(s.requests.map((q) => q.order)).toEqual(s.requests.map((_q, i) => i + 1));
      expect(s.requests.some((q) => (q.eventTypes || []).includes(LINK_EVENT))).toBe(true);
    }
    expect(JSON.stringify(ev)).not.toMatch(/\/Users\/|"postData"|"body"/);
  });

  it("an off-allowlist request mid-series stops at the first invalid sample with one sanitized failure record", async () => {
    const l = fakeLauncher({ fault: { load: 3, kind: "egress" } });
    const r = await run(l);
    expect(r.status).toBe("stopped");
    expect(r.exitCode).toBe(1);
    expect(l.log.contexts).toBe(3);
    expect(l.log.closed).toBe(3);
    expect(r.evidence.stopReason).toMatch(/invalid sample at stock2: egress/);
    expect(r.evidence.samples).toHaveLength(3);
    expect(r.evidence.samples[2].requests.some((q) => q.host === "example.com" && q.disposition === "abort")).toBe(true);
  });
  it("a late invalid host queued after the click, inside the settle window, invalidates the sample", async () => {
    const l = fakeLauncher({ fault: { load: 2, kind: "late" } });
    const r = await run(l);
    expect(r.status).toBe("stopped");
    expect(l.log.contexts).toBe(2);
    expect(r.evidence.stopReason).toMatch(/invalid sample at stock1: egress/);
    expect(r.evidence.samples[1].requests.some((q) => q.host === "late.example.net" && q.disposition === "abort")).toBe(true);
  });
  it("a navigation fault is harness-invalid, stops, and redacts private paths", async () => {
    const l = fakeLauncher({ fault: { load: 1, kind: "goto" } });
    const r = await run(l);
    expect(r.status).toBe("stopped");
    expect(l.log.contexts).toBe(1);
    expect(r.evidence.stopReason).toMatch(/harness/);
    expect(JSON.stringify(r.evidence)).not.toMatch(/someone/);
  });
  it("a product failure (default offer text) stays valid and in the denominator; nothing is replaced", async () => {
    const l = fakeLauncher({ fault: { load: 2, kind: "default" } });
    const r = await run(l);
    expect(r.status).toBe("completed");
    expect(l.log.contexts).toBe(10);
    expect(r.evidence.samples[1]).toMatchObject({ valid: true, offer: "default", offerText: "default content", productFailure: true });
  });
  it("a missing display in one arm is a product failure and a hold, with every sample retained", async () => {
    const r = await run(fakeLauncher({ fault: { arm: "stock", kind: "nodisplay" } }));
    expect(r.status).toBe("stopped");
    expect(r.evidence.stopReason).toMatch(/hold/);
    expect(r.evidence.samples).toHaveLength(10);
    expect(r.evidence.samples.slice(0, 5).every((s) => s.placement === "none" && s.productFailure === true)).toBe(true);
  });
  it("both arms reporting no display never complete successfully and keep the product-failure evidence", async () => {
    const r = await run(fakeLauncher({ fault: { all: true, kind: "nodisplay" } }));
    expect(r.status).toBe("stopped");
    expect(r.exitCode).not.toBe(0);
    expect(r.evidence.stopReason).toMatch(/hold: no display report/);
    expect(r.evidence.samples).toHaveLength(10);
    expect(r.evidence.samples.every((s) => s.valid && s.productFailure)).toBe(true);
  });

  it("blocks before any launch on a failed pre-Chrome check, naming the check", async () => {
    const l = fakeLauncher();
    const cases = [
      [{ top: { inputs: { ...inputs, git: { revision: REV, porcelain: " M x" } } } }, /check git/],
      [{ top: { inputs: { ...inputs, fixture: { sha256: "0", manifest } } } }, /check fixture/],
      [{ top: { inputs: { ...inputs, env: { HTTPS_PROXY: "http://p" } } } }, /check env/],
      [{ deps: { approvedOrigin: "https://example.com" } }, /check hosts/],
      [{ deps: { builder: undefined } }, /check bundle: build outputs/],
      [{ deps: { builder: async () => { throw new Error("boom"); } } }, /check bundle: builder failed/],
      [{ deps: { builder: async (plan) => ({ ...(await builder(plan)), revision: "d".repeat(40) }) } }, /check bundle: built revision/],
      [{ deps: { builder: async (plan) => ({ ...(await builder(plan)), library: "tampered" }) } }, /check bundle: build output differs/],
      [{ deps: { buildLock: { ...buildLock, worker: "0" } } }, /check bundle: build output differs/],
      [{ deps: { expectedPins: { ...expectedPins, acdl: "0" } } }, /check pins: acdl/],
    ];
    for (const [over, re] of cases) {
      const r = await run(l, over);
      expect(r.status).toBe("blocked");
      expect(r.evidence.stopReason).toMatch(re);
    }
    expect((await run(undefined)).status).toBe("blocked");
    expect(l.log.launches).toBe(0);
  });
  it("has no default launcher: launchBrowser with a valid token but no launcher throws", async () => {
    const v = verifyContainment({ probe, admission, runnerRevision: REV });
    await expect(launchBrowser(v.token, {})).rejects.toThrow(/launcher/);
  });
});

// Spec 070-04: the standalone checkout and fixture check. Every real case runs the CLI as a child
// process inside a temporary Git repository that holds copies of the tool files; the live checkout
// is never used. No SDK, no Chromium, no network.
describe("070-04 preflight input check", () => {
  const FIXTURE = "test/fixtures/adobe-capture/s10-base.json";
  const here = (rel) => new URL(`../${rel}`, import.meta.url);
  const CLI_URL = here("rig/adobe-demo-preflight-check.mjs");
  const RUNNER = "rig/adobe-demo-preflight.mjs";
  const tmps = [];
  afterAll(() => tmps.forEach((d) => rmSync(d, { recursive: true, force: true })));
  const mk = () => {
    const d = realpathSync(mkdtempSync(join(tmpdir(), "adobe-input-check-")));
    tmps.push(d);
    return d;
  };
  const setupEnv = { PATH: process.env.PATH, HOME: devNull, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test" };
  const git = (dir, args, env = setupEnv) => execFileSync("git", args, { cwd: dir, env, encoding: "utf8" });
  const REAL_FIXTURE = readFileSync(here(FIXTURE));

  /** A committed repository with copies of both tool files and the fixture (real, changed or absent). */
  const makeRepo = ({ fixture = "real", commit = true, gitignore } = {}) => {
    const dir = mk();
    git(dir, ["init", "-q", "--template=", "-b", "main"]);
    mkdirSync(join(dir, ".git/info"), { recursive: true });
    mkdirSync(join(dir, "rig"));
    copyFileSync(here(RUNNER), join(dir, RUNNER));
    if (existsSync(CLI_URL)) copyFileSync(CLI_URL, join(dir, "rig/adobe-demo-preflight-check.mjs"));
    if (fixture !== "none") {
      mkdirSync(join(dir, "test/fixtures/adobe-capture"), { recursive: true });
      writeFileSync(join(dir, FIXTURE), fixture === "real" ? REAL_FIXTURE : Buffer.concat([REAL_FIXTURE, Buffer.from(" ")]));
    }
    writeFileSync(join(dir, "notes.txt"), "tracked\n");
    if (gitignore) writeFileSync(join(dir, ".gitignore"), gitignore);
    if (!commit) return { dir, head: null };
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "fixture"]);
    return { dir, head: git(dir, ["rev-parse", "HEAD"]).trim() };
  };
  const run = ({ dir, args, cwd = dir, env = {} }) => {
    const r = spawnSync(process.execPath, [join(dir, "rig/adobe-demo-preflight-check.mjs"), ...args], { cwd, env: { PATH: process.env.PATH, ...env }, encoding: "utf8", timeout: 30000 });
    const lines = r.stdout.split("\n").filter(Boolean);
    return { status: r.status, stdout: r.stdout, lines, receipt: lines.length === 1 ? JSON.parse(lines[0]) : null };
  };
  const check = (repo, over = {}) => run({ dir: repo.dir, args: ["--expect-commit", repo.head], ...over });
  const refused = (r, reason, extraKeys = []) => {
    expect(r.status).toBe(1);
    expect(r.lines).toHaveLength(1);
    expect(r.receipt.ok).toBe(false);
    expect(r.receipt.reason).toBe(reason);
    expect(r.receipt.launchAuthority).toBe(false);
    expect(Object.keys(r.receipt).sort()).toEqual(["check", "launchAuthority", "ok", "reason", ...extraKeys].sort());
  };
  const T = 30000;

  describe("source", () => {
    it("exists and imports only the allowed modules, with no dynamic import or runner main", () => {
      expect(existsSync(CLI_URL)).toBe(true);
      const src = readFileSync(CLI_URL, "utf8");
      const specs = [...src.matchAll(/^import[^;]*?from\s+"([^"]+)"/gms)].map((m) => m[1]).sort();
      expect(specs).toEqual(["./adobe-demo-preflight.mjs", "node:child_process", "node:crypto", "node:fs", "node:path", "node:url"].sort());
      expect(src.match(/^import\b/gm)).toHaveLength(specs.length);
      expect(src).not.toMatch(/\bimport\s*\(|\brequire\b|createRequire|node:module|process\.(?:binding|dlopen)|\bmodule\.(?:register|require)/);
      expect(src).not.toMatch(/\bmain\b/);
      for (const bad of ["fet" + "ch(", "node:" + "http", "node:" + "net", "play" + "wright", "puppe" + "teer", "chromium", "esbuild", "/Users/", ".copilot"]) expect(src).not.toContain(bad);
      expect(src).toMatch(/execFileSync\("git"/);
      expect(src).toContain('"--no-replace-objects"');
      expect(src).toMatch(/GIT_ALLOW_PROTOCOL:\s*""/);
      expect(src).not.toMatch(/\bexec\(|\bexecSync\(|shell:\s*true/);
    });
    it("leaves the runner source guard intact and the runner without child_process", () => {
      expect(readFileSync(here(RUNNER), "utf8")).not.toMatch(/child_process/);
    });
  });

  describe("passing", () => {
    it("a clean commit with the frozen fixture passes with the full receipt, even with hostile inherited Git variables", () => {
      const repo = makeRepo();
      const hostile = { GIT_DIR: join(repo.dir, "nope"), GIT_WORK_TREE: join(repo.dir, "nope"), GIT_INDEX_FILE: join(repo.dir, "nope-index"), GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.worktree", GIT_CONFIG_VALUE_0: join(repo.dir, "nope") };
      const r = check(repo, { env: hostile });
      expect(r.status).toBe(0);
      expect(r.lines).toHaveLength(1);
      expect(r.receipt).toEqual({ check: "preflight-input", ok: true, commit: repo.head, fixtureSha256: FIXTURE_SHA256, contextOptions: expect.objectContaining({ viewport: { width: expect.any(Number), height: expect.any(Number) }, screen: { width: expect.any(Number), height: expect.any(Number) }, locale: expect.any(String) }), launchAuthority: false });
      expect(r.stdout).not.toContain(repo.dir);
    }, T);
    it("a file ignored by the checkout's .gitignore or .git/info/exclude still passes", () => {
      const repo = makeRepo({ gitignore: "ignored.txt\n" });
      writeFileSync(join(repo.dir, "ignored.txt"), "x");
      writeFileSync(join(repo.dir, ".git/info/exclude"), "excluded.txt\n");
      writeFileSync(join(repo.dir, "excluded.txt"), "x");
      expect(git(repo.dir, ["status", "--porcelain"])).toBe("");
      expect(check(repo).receipt.ok).toBe(true);
    }, T);
  });

  describe("refusals, one reason each", () => {
    it("bad-argument: every malformed invocation gets the one JSON receipt and runs nothing else", () => {
      const repo = makeRepo();
      const h = repo.head;
      const cases = [[], ["--expect-commit"], ["--expect-commit", h.slice(0, 12)], ["--expect-commit", h.toUpperCase()], ["--expect-commit", "g".repeat(40)], ["--expect-commit", h, "--expect-commit", h], ["--expect-commit", h, "extra"], ["--expect-commit", h, "--other"], ["--other"], [h]];
      for (const args of cases) refused(run({ dir: repo.dir, args }), "bad-argument");
    }, T);
    it("wrong-root: a nested working directory is refused", () => {
      const repo = makeRepo();
      refused(check(repo, { cwd: join(repo.dir, "rig") }), "wrong-root");
    }, T);
    it("wrong-root: a CLI copy whose directory is not the Git top level is refused", () => {
      const outer = makeRepo();
      mkdirSync(join(outer.dir, "inner/rig"), { recursive: true });
      copyFileSync(join(outer.dir, RUNNER), join(outer.dir, "inner/rig/adobe-demo-preflight.mjs"));
      copyFileSync(join(outer.dir, "rig/adobe-demo-preflight-check.mjs"), join(outer.dir, "inner/rig/adobe-demo-preflight-check.mjs"));
      refused(run({ dir: join(outer.dir, "inner"), args: ["--expect-commit", outer.head], cwd: join(outer.dir, "inner") }), "wrong-root");
    }, T);
    it("wrong-root: a directory that is not a repository is refused", () => {
      const dir = mk();
      mkdirSync(join(dir, "rig"));
      copyFileSync(here(RUNNER), join(dir, RUNNER));
      copyFileSync(CLI_URL, join(dir, "rig/adobe-demo-preflight-check.mjs"));
      refused(run({ dir, args: ["--expect-commit", "a".repeat(40)] }), "wrong-root");
    }, T);
    it("commit-mismatch: a different full commit id, with no later field in the receipt", () => {
      const repo = makeRepo();
      refused(run({ dir: repo.dir, args: ["--expect-commit", "b".repeat(40)] }), "commit-mismatch");
    }, T);
    it("tree-dirty: a tracked change", () => {
      const repo = makeRepo();
      writeFileSync(join(repo.dir, "notes.txt"), "changed\n");
      refused(check(repo), "tree-dirty", ["commit"]);
    }, T);
    it("tree-dirty: a modified on-disk fixture stops before any hash", () => {
      const repo = makeRepo();
      writeFileSync(join(repo.dir, FIXTURE), Buffer.concat([REAL_FIXTURE, Buffer.from(" ")]));
      refused(check(repo), "tree-dirty", ["commit"]);
    }, T);
    it("tree-dirty: an untracked file", () => {
      const repo = makeRepo();
      writeFileSync(join(repo.dir, "stray.txt"), "x");
      refused(check(repo), "tree-dirty", ["commit"]);
    }, T);
    it("tree-dirty: a file hidden only by the operator's global ignore file", () => {
      const repo = makeRepo();
      const home = mk();
      writeFileSync(join(home, "ignore"), "hidden.txt\n");
      writeFileSync(join(home, "gitconfig"), `[core]\n\texcludesFile = ${join(home, "ignore")}\n`);
      const operatorEnv = { HOME: home, GIT_CONFIG_GLOBAL: join(home, "gitconfig") };
      writeFileSync(join(repo.dir, "hidden.txt"), "x");
      expect(git(repo.dir, ["status", "--porcelain"], { ...setupEnv, ...operatorEnv })).toBe("");
      refused(check(repo, { env: operatorEnv }), "tree-dirty", ["commit"]);
    }, T);
    it("fixture-missing: the commit has no blob at the fixture path", () => {
      const repo = makeRepo({ fixture: "none" });
      refused(check(repo), "fixture-missing", ["commit"]);
    }, T);
    it("fixture-missing: the object at the fixture path is not a blob", () => {
      const dir = mk();
      git(dir, ["init", "-q", "--template=", "-b", "main"]);
      mkdirSync(join(dir, ".git/info"), { recursive: true });
      mkdirSync(join(dir, "rig"));
      copyFileSync(here(RUNNER), join(dir, RUNNER));
      copyFileSync(CLI_URL, join(dir, "rig/adobe-demo-preflight-check.mjs"));
      mkdirSync(join(dir, FIXTURE), { recursive: true });
      writeFileSync(join(dir, FIXTURE, "inside.json"), "{}");
      git(dir, ["add", "-A"]);
      git(dir, ["commit", "-q", "-m", "tree"]);
      refused(run({ dir, args: ["--expect-commit", git(dir, ["rev-parse", "HEAD"]).trim()] }), "fixture-missing", ["commit"]);
    }, T);
    it("disk-differs: an edit hidden from status by assume-unchanged is still caught", () => {
      const repo = makeRepo();
      git(repo.dir, ["update-index", "--assume-unchanged", FIXTURE]);
      const marker = "DISK-MARKER-7f3a";
      writeFileSync(join(repo.dir, FIXTURE), Buffer.concat([REAL_FIXTURE, Buffer.from(marker)]));
      expect(git(repo.dir, ["status", "--porcelain"])).toBe("");
      const r = check(repo);
      refused(r, "disk-differs", ["commit"]);
      expect(r.stdout).not.toContain(marker);
    }, T);
    it("hash-differs: a clean commit whose committed fixture bytes differ from the frozen file", () => {
      const repo = makeRepo({ fixture: "changed" });
      refused(check(repo), "hash-differs", ["commit"]);
    }, T);
    it("a local replacement ref cannot substitute the fixture bytes of the exact named commit", () => {
      const repo = makeRepo({ fixture: "changed" });
      const wrong = git(repo.dir, ["rev-parse", `HEAD:${FIXTURE}`]).trim();
      writeFileSync(join(repo.dir, FIXTURE), REAL_FIXTURE);
      const real = git(repo.dir, ["hash-object", "-w", join(repo.dir, FIXTURE)]).trim();
      git(repo.dir, ["replace", wrong, real]);
      git(repo.dir, ["update-index", "--assume-unchanged", FIXTURE]);
      expect(git(repo.dir, ["status", "--porcelain"])).toBe("");
      expect(git(repo.dir, ["cat-file", "blob", `HEAD:${FIXTURE}`])).toBe(REAL_FIXTURE.toString("utf8"));
      refused(check(repo), "disk-differs", ["commit"]);
    }, T);
    it("git-error: an unborn HEAD after a valid root", () => {
      const repo = makeRepo({ commit: false });
      refused(run({ dir: repo.dir, args: ["--expect-commit", "a".repeat(40)] }), "git-error");
    }, T);
  });

  describe("receipt safety", () => {
    it("no failure output carries a path, Git output or fixture content", () => {
      const repo = makeRepo();
      writeFileSync(join(repo.dir, "stray.txt"), "SECRET-MARKER");
      for (const r of [check(repo), run({ dir: repo.dir, args: ["--expect-commit", "b".repeat(40)] }), run({ dir: repo.dir, args: [] })]) {
        expect(r.stdout).not.toContain(repo.dir);
        expect(r.stdout).not.toContain("stray.txt");
        expect(r.stdout).not.toContain("SECRET-MARKER");
        expect(r.stdout).not.toMatch(/"url"|\/Users\//);
      }
    }, T);
  });

  describe("not authority", () => {
    it("main ignores a passing receipt or flag and still blocks without its own checks", async () => {
      const receipt = { check: "preflight-input", ok: true, launchAuthority: true };
      const r = await main({ env: {}, receipt, inputCheck: receipt, launchAuthority: true, launcher: { launch: () => { throw new Error("launched"); } } });
      expect(r.status).toBe("blocked");
      expect(r.exitCode).toBe(2);
    });
    it("the runner with no arguments still exits 2 with blocked evidence", () => {
      const r = spawnSync(process.execPath, [fileUrlPath(here(RUNNER))], { encoding: "utf8", env: { PATH: process.env.PATH } });
      expect(r.status).toBe(2);
      expect(JSON.parse(r.stdout)).toHaveProperty("stopReason");
    }, T);
  });
});

const fileUrlPath = (u) => fileURLToPath(u);
