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
  if (n === "node_modules" || (dir.endsWith("scripts") && n === "airlock") || (dir === DEMO && n === "plugins")) return [];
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

describe("072-08 S6c-3c-3: the demo opts in to the hub session", () => {
  it("opts in to airlock.hubSession with ?hubSession=1, carries the canonical prestart snippet (chamber + hub worker) and builds the hub worker", () => {
    expect(read("scripts/scripts.js")).toMatch(/get\('hubSession'\) === '1' \? \{ hubSession: true \}/);
    expect(read("scripts/demo-config.js")).not.toMatch(/hubSession/);
    expect(read("index.html")).toContain(readFileSync(join(ROOT, "adapters/eds/prestart.snippet.js"), "utf8").trim());
    expect(read("build.mjs")).toMatch(/"hub\.worker":\s*join\(root, "core\/hub\.worker\.js"\)/);
    expect(read("scripts/scripts-direct.js")).not.toMatch(/hubSession/);
  });
});

describe("072-01 AC3: hero and XT block", () => {
  it("reserves the hero before paint and fills both scopes from fixtures", () => {
    const src = read("scripts/scripts.js");
    expect(src.indexOf("reservePersonalization(")).toBeGreaterThan(-1);
    expect(src.indexOf("reservePersonalization(")).toBeLessThan(src.indexOf("body.classList.add('appear')"));
    const scopes = items(fixture("interact-offers")).map((i) => i.scope);
    expect(new Set(scopes)).toEqual(new Set(["demo-hero", "__view__"]));
    expect(new Set(items(fixture("interact-offers-recorded-shape")).map((i) => i.scope))).toEqual(new Set(["demo-hero", "demo-xt-offer"]));
    expect(read("scripts/demo-config.js")).toContain("decisionScopes: [HERO_SCOPE, XT_SCOPE]");
  });
});

describe("072-05: the reserved XT placement (real form-based delivery)", () => {
  it("reserves the XT box on the offer block next to the hero", async () => {
    const { RESERVE_CONFIG, HERO_SCOPE, XT_SCOPE } = await import(join(DEMO, "scripts/demo-config.js"));
    const placements = RESERVE_CONFIG.connectors[0].placements;
    expect(placements.map((p) => [p.scope, p.selector])).toEqual([[HERO_SCOPE, "main .hero"], [XT_SCOPE, "main .offer"]]);
    expect(read("index.html")).toMatch(/<main>[\s\S]*class="offer"/);
  });
  it("the recorded-shape fixture has the field shape of a recorded named-scope html offer", () => {
    const keys = (o) => Object.keys(o).sort();
    const recorded = JSON.parse(readFileSync(join(ROOT, "test/fixtures/adobe-capture/s4-active-base.json"), "utf8"));
    const find = (o) => (o && typeof o === "object" ? (o.scope && o.scope !== "__view__" && Array.isArray(o.items) ? o : Object.values(o).map(find).find(Boolean)) : undefined);
    const ref = find(recorded);
    const { renderAttempted, ...refProp } = ref;
    for (const p of fixture("interact-offers-recorded-shape").handle[0].payload) {
      expect(keys(p)).toEqual(keys(refProp));
      expect(keys(p.scopeDetails)).toEqual(keys(ref.scopeDetails));
      expect(p.scopeDetails.strategies).toEqual(ref.scopeDetails.strategies);
      expect(p.items.map((i) => [keys(i), keys(i.data), i.schema])).toEqual(ref.items.map((i) => [keys(i), keys(i.data), i.schema]));
    }
  });
});

describe("072-07: the direct-Alloy baseline page", () => {
  const direct = read("direct.html");
  const src = read("scripts/scripts-direct.js");
  it("is index.html with only the title, canonical, RUM variant, entry script and preload hints changed", () => {
    const strip = (h) => h.replace(/<title>[^<]*<\/title>/, "").replace(/<link rel="canonical"[^>]*>/, "")
      .replace(/<!--[\s\S]*?-->\s*<script nonce="aem">[\s\S]*?<\/script>/, "")
      .replace(/<!-- EXPERIMENTAL early hub boot[\s\S]*?-->\s*<script nonce="aem">[\s\S]*?<\/script>\s*/, "")
      .replace(/<link nonce="aem" rel="preload" as="script" href="\/scripts\/airlock\/alloy\.min\.js"\/>[\s\S]*?__airlockPrestart[\s\S]*?<\/script>\s*/, "").replace(/scripts-direct\.js|scripts\.js/, "")
      .replace(/<!--[^>]*-->\s*(<link (?:nonce="aem" )?rel="(?:preload|modulepreload|preconnect)"[^>]*>\s*)+(?=<\/head>)/, "");
    expect(strip(direct)).toBe(strip(read("index.html")));
    // Stock README step 1 on the direct arm, with the nonce the strict-dynamic CSP needs (else the preload is refused); the Airlock arm gets the page-side equivalent and the same preconnect.
    expect(direct).toContain('<link nonce="aem" rel="preload" as="script" crossorigin="anonymous" href="/plugins/martech/src/index.js"/>');
    expect(direct).toContain('<link nonce="aem" rel="preload" as="script" crossorigin="anonymous" href="/plugins/martech/src/alloy.min.js"/>');
    for (const h of [direct, read("index.html")]) expect(h).toContain('<link rel="preconnect" href="https://edge.adobedc.net"/>');
    expect(read("index.html")).toContain('<link rel="modulepreload" href="/scripts/airlock/martech.js"/>');
    // 072-08: the Airlock arm starts its worker at first parse (head snippet) and warms Alloy and the chamber config for the worker's importScripts.
    expect(read("index.html")).toContain("__airlockPrestart");
    expect(read("index.html")).toContain('href="/airlock/chambers/alloy.config.js"');
    expect(direct).not.toContain("__airlockPrestart");
    expect(direct).toContain("window.__demoRumVariant = 'stock'");
    expect(direct).not.toContain("__airlockOwnsRum");
    expect(direct).toContain('src="/scripts/scripts-direct.js"');
  });
  it("uses stock aem-martech with the shared config and no Airlock module", () => {
    expect(src).toMatch(/^import \* as martech from '\.\.\/plugins\/martech\/src\/index\.js';$/m);
    expect(src).toMatch(/initMartech\(WEB_SDK_CONFIG, MARTECH_CONFIG\)/);
    expect(src).toMatch(/updateUserConsent\(DEMO_CONSENT\)/);
    expect(src).not.toMatch(/scripts\/airlock|AIRLOCK_URLS/);
    expect(src.indexOf("reserveBoxes()")).toBeLessThan(src.indexOf("body.classList.add('appear')"));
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
    execFileSync("node", [join(ROOT, "test/helpers/locked-node.mjs"), join(DEMO, "build.mjs")], { cwd: ROOT, stdio: "pipe", env: process.env });
  }, 120000);
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser?.close(); });

  const cors = (req) => ({ "access-control-allow-origin": req.headers().origin || "*", "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" });

  async function run(interact, path = "/") {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const vendor = [];
    const other = [];
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const csp = [];
    page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) csp.push(m.text().slice(0, 120)); });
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
    await page.goto(`${ORIGIN}${path}`);
    await page.waitForFunction(() => window.__demo && window.__demo.done, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    return { page, ctx, vendor, other, errors, csp };
  }

  const interacts = (r) => r.vendor.filter((v) => v.method === "POST" && !v.consent && v.body);
  const eventTypes = (r) => interacts(r).flatMap((v) => (v.body.events || []).map((e) => e.xdm && e.xdm.eventType));

  it("072-08 S6c-3c-3: the built demo boots the hub path offline (hub worker spawned, session published, page view reaches the edge through the pump; render is S7)", async () => {
    expect(existsSync(join(DEMO, "scripts/airlock/hub.worker.js"))).toBe(true);
    const r = await run(fixture("interact-offers"), "/?hubSession=1");
    try {
      expect(await r.page.evaluate(() => window.__airlockHubSession === true && !!window.__airlockHub)).toBe(true);
      expect(await r.page.evaluate(() => window.__demo.martechFailed)).toBeUndefined();
      expect(eventTypes(r)).toContain("web.webpagedetails.pageViews");
      expect(r.other).toEqual([]);
      expect(r.errors).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);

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
      expect(shown.sort()).toEqual(["__view__", "demo-hero"]);
      expect(types.filter((t) => t === "decisioning.propositionDisplay")).toHaveLength(1);
      expect(r.other).toEqual([]);
      expect(r.errors).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);

  const shownScopes = (r) => interacts(r).flatMap((v) => v.body.events || []).flatMap((e) => ((e.xdm._experience || {}).decisioning || {}).propositions || []).map((p) => p.scope).sort();
  const withoutXt = () => {
    const f = fixture("interact-offers-recorded-shape");
    f.handle[0].payload = f.handle[0].payload.filter((p) => p.scope !== "demo-xt-offer");
    return f;
  };

  it("072-05: a recorded-shape html XT offer fills the reserved offer box (matching audience)", async () => {
    const r = await run(fixture("interact-offers-recorded-shape"), "/?audience=vip");
    try {
      expect(await r.page.evaluate(() => window.__demo.martechFailed)).toBeUndefined();
      expect(await r.page.locator("main .hero h1").textContent()).toContain("Challenger hero");
      expect(await r.page.locator("main .offer .offer-title").textContent()).toBe("VIP offer: 20% off");
      expect(await r.page.locator("main .offer[data-airlock-filled=\"1\"]").count()).toBe(1);
      expect(await r.page.locator("main .offer-cta").count()).toBe(0);
      expect(eventTypes(r).filter((t) => t === "web.webpagedetails.pageViews")).toHaveLength(1);
      expect(shownScopes(r)).toEqual(["demo-hero", "demo-xt-offer"]);
      expect(r.other).toEqual([]);
      expect(r.errors).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);

  it("072-05: with no XT decision (other audience) the control offer is revealed unclipped and not reported", async () => {
    const r = await run(withoutXt());
    try {
      await r.page.waitForFunction(() => document.querySelector("main .offer").style.visibility === "visible", null, { timeout: 10000 });
      expect(await r.page.locator("main .offer .offer-title").textContent()).toBe("Control offer");
      const fits = await r.page.evaluate(() => { const b = document.querySelector("main .offer"); return b.scrollHeight <= b.clientHeight; });
      expect(fits).toBe(true);
      expect(shownScopes(r)).toEqual(["demo-hero"]);
      expect(r.errors).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);

  // 072-05 AC3 rehearsal: the live run sends its link click through the library's documented manual path.
  it("072-05: a link click sent with sendAnalyticsEvent leaves the browser once", async () => {
    const r = await run(fixture("interact-offers-recorded-shape"));
    try {
      await r.page.evaluate(() => window.__demo.martech.sendAnalyticsEvent({
        eventType: "web.webinteraction.linkClicks",
        web: { webInteraction: { name: "offer-cta", type: "other", URL: `${location.origin}/pricing`, linkClicks: { value: 1 } } },
      }));
      await r.page.waitForTimeout(500);
      const clicks = interacts(r).filter((v) => (v.body.events || []).some((e) => e.xdm.eventType === "web.webinteraction.linkClicks"));
      expect(clicks).toHaveLength(1);
      expect(clicks[0].body.events[0].xdm.web.webInteraction.linkClicks.value).toBe(1);
      expect(r.other).toEqual([]);
    } finally { await r.ctx.close(); }
  }, 90000);

  it("072-07: the direct baseline fills the hero and the XT offer from the same response, one page view", async () => {
    const r = await run(fixture("interact-offers-recorded-shape"), "/direct.html");
    try {
      expect(await r.page.evaluate(() => window.__demo.variant)).toBe("direct");
      expect(await r.page.evaluate(() => window.__demo.martechFailed)).toBeUndefined();
      expect(await r.page.evaluate(() => typeof window.alloy)).toBe("function");
      expect(await r.page.locator("main .hero h1").textContent()).toContain("Challenger hero");
      expect(await r.page.locator("main .offer .offer-title").textContent()).toBe("VIP offer: 20% off");
      expect(await r.page.locator("main .offer[data-airlock-filled=\"1\"]").count()).toBe(1);
      expect(eventTypes(r).filter((t) => t === "web.webpagedetails.pageViews")).toHaveLength(1);
      expect(shownScopes(r)).toEqual(["demo-hero", "demo-xt-offer"]);
      expect(r.other).toEqual([]);
      expect(r.errors).toEqual([]);
      // The README preload hints must not be refused by the page CSP (strict-dynamic needs their nonce).
      expect(r.csp).toEqual([]);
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
