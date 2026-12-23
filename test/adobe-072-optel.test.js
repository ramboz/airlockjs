// Spec 072-04: the demo's OpTel variant switch. Default: airlock bootHelixRum (stock sampleRUM egress neutralized);
// `?rum=stock`: stock sampleRUM. Static checks run everywhere; the checkpoint assertions need real Chromium
// (AIRLOCK_REAL_CHROMIUM=1, AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js>) and answer every host from fixtures.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";
import { HELIX_RUM_EGRESS_PURPOSES, DEFAULT_COLLECT_BASE_URL } from "../connectors/helix-rum/connector.js";

const ROOT = resolve(import.meta.dirname, "..");
const DEMO = join(ROOT, "demos/eds-target");
const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const read = (p) => readFileSync(join(DEMO, p), "utf8");
const ORIGIN = "https://demo.test";

describe("072-04 AC1: variant switch", () => {
  const head = read("head.html");
  const aem = read("scripts/aem.js");
  it("defaults to airlock and selects stock only with ?rum=stock, before aem.js loads", () => {
    expect(head).toMatch(/get\('rum'\) === 'stock' \? 'stock' : 'airlock'/);
    expect(head).toMatch(/__demoRumVariant === 'airlock'\) window\.__airlockOwnsRum = true/);
    expect(head.indexOf("__airlockOwnsRum")).toBeLessThan(head.indexOf("/scripts/aem.js"));
    expect(head).not.toMatch(/SAMPLE_PAGEVIEWS_AT_RATE/);
    expect(read("index.html")).toContain("__demoRumVariant");
  });
  it("neutralizes stock egress in one place and boots bootHelixRum only for the airlock variant", () => {
    expect(aem).toMatch(/if \(window\.__airlockOwnsRum\) return;/);
    const src = read("scripts/scripts.js");
    expect(src).toMatch(/__demoRumVariant !== 'airlock'\) return;/);
    expect(src).toMatch(/bootHelixRum\(\)/);
  });
  it("documents the flag", () => {
    expect(read("README.md")).toMatch(/\/\?rum=stock/);
  });
});

describe("072-04 AC4: known loss stated", () => {
  const readme = read("README.md");
  it("names the dropped checkpoints and the unchecked live wire shape", () => {
    expect(readme).toMatch(/drops the enhancer's interaction and lifecycle checkpoints/);
    expect(readme).toMatch(/spec 030/);
    expect(readme).toMatch(/live `ot\.aem\.live` wire shape stays unchecked until/);
  });
});

describe("072-04 AC5: no new allowlist", () => {
  it("adds no endpoint or allowlist to the demo; the connector ceiling is ot.aem.live with the measurement purpose only", () => {
    const src = ["scripts/scripts.js", "scripts/demo-config.js"].map(read).join("\n");
    expect(src).not.toMatch(/endpoints|allowlist|egressPurposes|ot\.aem\.live|rum\.hlx\.page/);
    expect(DEFAULT_COLLECT_BASE_URL).toBe("https://ot.aem.live");
    expect(HELIX_RUM_EGRESS_PURPOSES).toEqual(["measurement"]);
  });
});

describe.runIf(real)("072-04 AC2/AC3: checkpoints in real Chromium (fixtures only)", () => {
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
  const VENDOR = /adobedc\.(demdex|net)|edge\.adobedc\.net/;
  let browser;
  beforeAll(() => {
    execFileSync("node", [join(ROOT, "test/helpers/locked-node.mjs"), join(DEMO, "build.mjs")], { cwd: ROOT, stdio: "pipe", env: process.env });
  }, 120000);
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser?.close(); });

  const cors = (req) => ({ "access-control-allow-origin": req.headers().origin || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" });
  const fixture = (n) => JSON.parse(read(`fixtures/${n}.json`));

  async function run(query) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    // Every page is RUM-sampled (Math.random() = 0) so the hits are deterministic.
    await page.addInitScript(() => { Math.random = () => 0; });
    const rum = [];
    const other = [];
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === ORIGIN && url.pathname.startsWith("/.rum/")) {
        // stock sampleRUM's collector is the page's own origin (EDS proxies /.rum to OpTel)
        let body = null;
        try { body = JSON.parse(req.postData()); } catch { /* not JSON */ }
        rum.push({ url: req.url(), method: req.method(), body });
        return route.fulfill({ status: 204, headers: cors(req), body: "" });
      }
      if (url.origin === ORIGIN) {
        const rel = url.pathname === "/" ? "/index.html" : url.pathname;
        const file = join(DEMO, rel);
        if (!file.startsWith(DEMO) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ status: 200, contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
      }
      if (url.host === "ot.aem.live") {
        if (url.pathname.includes("helix-rum-enhancer")) {
          return route.fulfill({ status: 200, headers: { "content-type": "text/javascript", ...cors(req) }, body: read("fixtures/rum-enhancer-stub.js") });
        }
        if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors(req), body: "" });
        let body = null;
        try { body = JSON.parse(req.postData()); } catch { /* not JSON */ }
        rum.push({ url: req.url(), method: req.method(), body });
        return route.fulfill({ status: 204, headers: cors(req), body: "" });
      }
      if (VENDOR.test(url.host)) {
        if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors(req), body: "" });
        if (req.method() !== "POST") return route.fulfill({ status: 204, headers: cors(req), body: "" });
        const consent = url.pathname.includes("set-consent");
        const { _comment, ...answer } = consent ? fixture("set-consent") : fixture("interact-offers");
        return route.fulfill({ status: 200, headers: { "content-type": "application/json", ...cors(req) }, body: JSON.stringify(answer) });
      }
      other.push(req.url());
      return route.abort();
    });
    await page.goto(`${ORIGIN}/${query}`);
    await page.waitForFunction(() => window.__demo && window.__demo.done, null, { timeout: 30000 });
    return { page, ctx, rum, other, errors };
  }

  const checkpoints = (r) => r.rum.map((h) => h.body && h.body.checkpoint);
  const hide = (page) => page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
  });

  it("airlock (default): top, error and cwv reach only ot.aem.live, sampling is minted on the main thread, and a measurement deny holds at the seal", async () => {
    const r = await run("");
    try {
      expect(await r.page.evaluate(() => window.__demoRumVariant)).toBe("airlock");
      expect(await r.page.evaluate(() => window.__demo.rumFailed)).toBeUndefined();
      expect(await r.page.evaluate(() => window.__demo.rum && window.__demo.rum.sampled)).toBe(true);
      await r.page.waitForTimeout(1500);
      await r.page.evaluate(() => setTimeout(() => { throw new Error("demo-optel-error"); }, 0));
      await r.page.waitForTimeout(1500);
      await hide(r.page);
      await r.page.waitForTimeout(1500);
      const cps = checkpoints(r);
      for (const c of ["top", "error", "cwv"]) expect(cps, `checkpoint ${c} in ${cps}`).toContain(c);
      expect(new Set(cps).size).toBeGreaterThan(0);
      expect(cps.every((c) => ["top", "error", "cwv"].includes(c))).toBe(true);
      // nothing doubled: stock egress is neutralized, so exactly one `top`
      expect(cps.filter((c) => c === "top")).toHaveLength(1);
      expect(r.rum.every((h) => new URL(h.url).origin === "https://ot.aem.live")).toBe(true);
      // sampling minted once on the main thread: every hit carries the same id and weight, in the URL ceiling too
      const ids = new Set(r.rum.map((h) => h.body.id));
      expect(ids.size).toBe(1);
      expect([...ids][0]).toMatch(/^[0-9a-f]{9}$/);
      expect(new Set(r.rum.map((h) => h.body.weight))).toEqual(new Set([100]));
      expect(r.rum.every((h) => new URL(h.url).pathname === "/.rum/100")).toBe(true);
      expect(r.other).toEqual([]);

      // an explicit measurement deny holds new checkpoints at the seal. Each error is thrown from its own script
      // (distinct sourceURL), so no source-based deduplication can hide a leak, and a final grant proves the error path was live.
      const throwAt = (name) => r.page.addScriptTag({ content: `setTimeout(() => { throw new Error("${name}"); }, 0);\n//# sourceURL=${name}.js` });
      const before = r.rum.length;
      await r.page.evaluate(() => window.__demo.rum.setConsent({ measurement: "denied" }));
      await throwAt("deny-one");
      await throwAt("deny-two");
      await r.page.waitForTimeout(2000);
      expect(r.rum.length).toBe(before);
      expect(r.other).toEqual([]);
      await r.page.evaluate(() => window.__demo.rum.setConsent({ measurement: "granted" }));
      await throwAt("granted-one");
      await r.page.waitForTimeout(2000);
      const afterGrant = r.rum.slice(before).filter((h) => h.body && h.body.checkpoint === "error");
      expect(afterGrant.length, "the error path is live again after the grant").toBeGreaterThan(0);
      expect(r.other).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);

  it("stock (?rum=stock): sampleRUM sends its checkpoints, including enhancer experiment checkpoints, and the martech sampleRUM bridge works", async () => {
    const r = await run("?rum=stock");
    try {
      expect(await r.page.evaluate(() => window.__demoRumVariant)).toBe("stock");
      expect(await r.page.evaluate(() => window.__demo.rum)).toBeUndefined(); // bootHelixRum not booted
      // the delayed phase loads the enhancer (3s)
      await r.page.waitForFunction(() => document.querySelector('script[src*="rum-enhancer"]'), null, { timeout: 15000 });
      await r.page.waitForTimeout(1500);
      const cps = checkpoints(r);
      expect(cps).toContain("top");
      expect(cps).toContain("experiment");
      expect(cps.filter((c) => c === "top")).toHaveLength(1);

      // the library's bridge subscribes through stock sampleRUM's `rum` event
      const seen = await r.page.evaluate(async () => {
        const got = [];
        const subscribe = window.__demo.martech.initRumTracking(window.hlx.rum.sampleRUM);
        subscribe("viewblock", (d) => got.push(d));
        window.hlx.rum.sampleRUM("viewblock", { source: "demo" });
        return got;
      });
      expect(seen).toHaveLength(1);
      expect(seen[0].checkpoint).toBe("viewblock");
      expect(r.other).toEqual([]);
      expect(r.errors).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);
});
