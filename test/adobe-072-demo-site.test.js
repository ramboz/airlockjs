// Spec 072-01: the EDS Target demo site (demos/eds-target). Hermetic checks on the config and fixtures, plus a
// real-Chromium smoke (gated: AIRLOCK_REAL_CHROMIUM=1, AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js>) that serves
// the site and answers the vendor hosts from the local fixtures only.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const ROOT = resolve(import.meta.dirname, "..");
const DEMO = join(ROOT, "demos/eds-target");
const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const read = (p) => readFileSync(join(DEMO, p), "utf8");
const fixture = (n) => JSON.parse(read(`fixtures/${n}.json`));
const ORIGIN = "https://demo.test";
const ALLOWED = ["setHtml", "setText", "setAttribute", "setImageSource"];

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  if (n === "node_modules" || (dir.endsWith("scripts") && n === "airlock")) return [];
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const sourceFiles = () => walk(DEMO).filter((p) => /\.(js|mjs|json|html|md|css|svg|sh)$/.test(p) && !p.endsWith("package-lock.json"));
const items = (f) => f.handle.flatMap((h) => h.payload).flatMap((p) => p.items.map((i) => ({ scope: p.scope, ...i })));

describe("072-01 AC1: layout", () => {
  it("documents the exact start command, keeps the testbed untouched and has a stage script", () => {
    const readme = read("README.md");
    expect(readme).toContain("bash demos/eds-target/stage.sh");
    expect(readme).toContain("node demos/eds-target/build.mjs");
    expect(existsSync(join(DEMO, "stage.sh"))).toBe(true);
    expect(read("package.json")).toContain("aem up");
    const base = execFileSync("git", ["log", "--format=%H", "--grep=^docs(adobe): 072-01 ready", "-1"], { cwd: ROOT, encoding: "utf8" }).trim();
    const diff = base ? execFileSync("git", ["diff", "--name-only", `${base}~1`, "--", "probes/eds-testbed"], { cwd: ROOT, encoding: "utf8" }) : "";
    expect(diff).toBe("");
  });
});

describe("072-01 AC2: the product entry", () => {
  const src = read("scripts/scripts.js");
  const cfg = read("scripts/demo-config.js");
  it("boots through initMartech with martechConfig.airlock and the standard EDS phases", () => {
    expect(src).toMatch(/initMartech\(WEB_SDK_CONFIG,\s*\{[\s\S]*airlock:\s*\{[^}]*reservedPlacements/);
    expect(cfg).toMatch(/bundleUrl:/);
    expect(cfg).toMatch(/workerUrl:/);
    expect(src).toMatch(/martechEager\(\)/);
    expect(src).toMatch(/martechLazy\(\)/);
    expect(src).toMatch(/martechDelayed\(\)/);
  });
  it("does not use a handle, AIRLOCK_BOOT, a pre-booted chamber or window.alloy", () => {
    for (const f of ["scripts/scripts.js", "scripts/demo-config.js", "index.html"]) {
      expect(read(f)).not.toMatch(/AIRLOCK_BOOT|getAirlockHandle|bootAlloy|window\.alloy|\bboot:/);
    }
  });
});

describe("072-01 AC3: hero and XT block", () => {
  it("reserves the hero before paint and fills both scopes from fixtures", () => {
    const src = read("scripts/scripts.js");
    expect(src.indexOf("reservePersonalization(")).toBeGreaterThan(-1);
    expect(src.indexOf("reservePersonalization(")).toBeLessThan(src.indexOf("body.classList.add('appear')"));
    const scopes = items(fixture("interact-offers")).map((i) => i.scope);
    expect(new Set(scopes)).toEqual(new Set(["demo-hero", "demo-xt-offer"]));
    expect(read("scripts/demo-config.js")).toContain("decisionScopes: [HERO_SCOPE, XT_SCOPE]");
  });
});

describe("072-01 AC4: fixture action types", () => {
  it("the offers fixture uses only the four allowed types and covers each", () => {
    const types = items(fixture("interact-offers")).filter((i) => i.schema.endsWith("dom-action")).map((i) => i.data.type);
    expect(new Set(types)).toEqual(new Set(ALLOWED));
    expect(items(fixture("interact-offers")).every((i) => /html-content-item$|dom-action$/.test(i.schema))).toBe(true);
  });
  it("customCode appears only in the negative fixture", () => {
    expect(items(fixture("interact-customcode")).map((i) => i.data.type)).toEqual(["customCode"]);
    expect(JSON.stringify(fixture("interact-offers"))).not.toContain("customCode");
  });
});

describe("072-01 AC5: placeholders only", () => {
  const SECRET = [/\bBearer\s+[A-Za-z0-9._-]{20,}/, /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, /\bsk-[A-Za-z0-9]{20,}/, /\bghp_[A-Za-z0-9]{20,}/, /AKIA[0-9A-Z]{16}/, /(client_secret|api[_-]?key|password)\s*[:=]\s*["'][^"']{8,}/i];
  const ORG_RE = /\b([0-9A-Fa-f]{24})@AdobeOrg\b/g;
  const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g;
  it("uses placeholder org and datastream values", () => {
    const cfg = read("scripts/demo-config.js");
    expect(cfg).toContain("DEMOPLACEHOLDER000000000@AdobeOrg");
    expect(cfg).toContain("00000000-0000-0000-0000-000000000000");
  });
  it("no file carries a real-shaped org id, an unexpected UUID or a secret pattern", () => {
    for (const f of sourceFiles()) {
      const text = readFileSync(f, "utf8");
      expect(text.match(ORG_RE), `${f}: 24-hex org id`).toBeNull();
      for (const u of text.match(UUID_RE) || []) expect(u, `${f}: UUID`).toMatch(/^0{8}-0{4}-0{4}-0{4}-0{11}[0-9]$|^0{8}-0{4}-0{4}-0{4}-0{12}$/);
      for (const re of SECRET) expect(text, `${f}: ${re}`).not.toMatch(re);
    }
  });
});

describe.runIf(real)("072-01 AC6: smoke in real Chromium (fixtures only)", () => {
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
  const VENDOR = /adobedc\.(demdex|net)|edge\.adobedc\.net/;
  let browser;
  beforeAll(() => {
    execFileSync("node", [join(DEMO, "build.mjs")], { cwd: ROOT, stdio: "pipe", env: process.env });
  }, 60000);
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser?.close(); });

  const cors = (req) => ({ "access-control-allow-origin": req.headers().origin || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" });

  async function run(interact) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const vendor = [];
    const other = [];
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === ORIGIN) {
        const rel = url.pathname === "/" ? "/index.html" : url.pathname;
        const file = join(DEMO, rel);
        if (!file.startsWith(DEMO) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ status: 200, contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
      }
      // OpTel (slice 072-04) may send a sampled hit to ot.aem.live; answered locally, never counted as other egress.
      if (url.host === "ot.aem.live") return route.fulfill({ status: 204, headers: cors(req), body: "" });
      if (VENDOR.test(url.host)) {
        const consent = url.pathname.includes("set-consent");
        let body;
        try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
        vendor.push({ method: req.method(), path: url.pathname, consent, body });
        if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors(req), body: "" });
        if (req.method() !== "POST") return route.fulfill({ status: 204, headers: cors(req), body: "" });
        const { _comment, ...answer } = consent ? fixture("set-consent") : interact;
        return route.fulfill({ status: 200, headers: { "content-type": "application/json", ...cors(req) }, body: JSON.stringify(answer) });
      }
      other.push(req.url());
      return route.abort();
    });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.__demo && window.__demo.done, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    return { page, ctx, vendor, other, errors };
  }

  const interacts = (r) => r.vendor.filter((v) => v.method === "POST" && !v.consent && v.body);
  const eventTypes = (r) => interacts(r).flatMap((v) => (v.body.events || []).map((e) => e.xdm && e.xdm.eventType));

  it("renders the hero and XT offers from the fixtures, with one page view, one display and no other egress", async () => {
    const r = await run(fixture("interact-offers"));
    try {
      expect(await r.page.evaluate(() => window.__demo.martechFailed)).toBeUndefined();
      expect(await r.page.locator("main .hero h1").textContent()).toContain("Challenger hero");
      expect(await r.page.locator(".offer .offer-title").textContent()).toBe("XT offer: 20% off");
      expect(await r.page.locator(".offer .offer-text strong").textContent()).toBe("Limited");
      expect(await r.page.locator(".offer .offer-cta").getAttribute("href")).toBe("/pricing?offer=xt");
      expect(await r.page.locator(".offer .offer-img").getAttribute("src")).toBe("/media/challenger.svg");
      const types = eventTypes(r);
      expect(types.filter((t) => t === "web.webpagedetails.pageViews")).toHaveLength(1);
      const shown = interacts(r).flatMap((v) => v.body.events || []).flatMap((e) => ((e.xdm._experience || {}).decisioning || {}).propositions || []).map((p) => p.scope);
      expect(shown.sort()).toEqual(["demo-hero", "demo-xt-offer"]);
      expect(types.filter((t) => t === "decisioning.propositionDisplay")).toHaveLength(1);
      expect(r.other).toEqual([]);
      expect(r.errors).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);

  it("customCode renders nothing", async () => {
    const r = await run(fixture("interact-customcode"));
    try {
      expect(await r.page.locator(".offer .offer-title").textContent()).toBe("Control offer");
      expect(await r.page.evaluate(() => window.__customCodeRan)).toBeUndefined();
      expect(r.other).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);
});
