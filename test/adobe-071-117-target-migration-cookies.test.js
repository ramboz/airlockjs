// Spec 071-117 (SR-29.2; Tier A under OD-7 and its extension, owner-decision-c51-batch4-approval.md sha256 17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb,
// owner-decision-07117-od7-extension.md sha256 28e6dd8af017e0c27fcf57f21058a32a3b4598a7f3e3b38fb27294944b5b43fb):
// `targetMigrationEnabled` forwards the Target `mbox` cookie in `meta.state.entries` and uses the `/ee/t34/` path hint, as stock does.
// Evidence: the 071-105 held-request recording (test/fixtures/adobe-capture/local-recording-071-105.json, 0 outbound) against the Airlock arm (the real chamber
// and seam in real Chromium); gated like the other real-browser tests and counted only from the guarded offline run (071-56). Each anchored assertion
// carries its row ID within two lines (R56-6).
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { PERSONALIZATION_KEYS_105_SPECS } from "../rig/adobe-local-recording.mjs";
import { ALLOY_COOKIE_NAMES, ALLOY_COOKIE_PURPOSES, alloyCookieNames, alloyCookiePurposes, createAlloyConnector } from "../connectors/alloy/connector.js";
import { resolvePageOptions } from "../adapters/eds/chamber-config.js";
import { validateChamberConfig, mergeChamberConfig } from "../connectors/alloy/chamber-config.js";
import { ALLOY_STOCK_ENDPOINTS } from "../connectors/alloy/connector.js";
import { checkEndpointCeiling } from "../core/endpoint-ceiling.js";
import { createMartech } from "../adapters/eds/martech.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const HOST = "main--aem-eds-airlock-poc--adobe-rnd.aem.page";
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-105.json", "utf8"));

describe("071-117 the migration cookie grant is the narrowest that works", () => {
  it("071-117 SR-29.2 the default grant is the stock set, by reference, when the option is absent or not true", () => {
    // SR-29.2: nothing changes for a page that does not turn the option on.
    for (const v of [undefined, false, "true", 1, null]) {
      expect(alloyCookieNames(v)).toBe(ALLOY_COOKIE_NAMES);
      expect(alloyCookiePurposes(v)).toBe(ALLOY_COOKIE_PURPOSES);
    }
    expect(ALLOY_COOKIE_NAMES).toEqual(["com.adobe.alloy.getTld", "kndctr_", "AMCV_", "demdex", "s_ecid"]);
  });

  it("071-117 SR-29.2 the option adds exactly mbox and mboxEdgeCluster, each with the personalization purpose", () => {
    // SR-29.2: two exact names, no prefix, nothing else.
    expect(alloyCookieNames(true)).toEqual([...ALLOY_COOKIE_NAMES, "mbox", "mboxEdgeCluster"]);
    expect(alloyCookiePurposes(true)).toEqual({ ...ALLOY_COOKIE_PURPOSES, mbox: ["personalization"], mboxEdgeCluster: ["personalization"] });
    expect(Object.isFrozen(alloyCookiePurposes(true))).toBe(true);
  });

  it("071-117 SR-29.2 the manifest declares the migration cookies only when the connector config turns the option on", () => {
    const off = createAlloyConnector({ datastreamId: "d", orgId: "o" }).manifest;
    const on = createAlloyConnector({ datastreamId: "d", orgId: "o", targetMigrationEnabled: true }).manifest;
    // SR-29.2: the default manifest keeps the very same array; the migration one extends it and its purposes.
    expect(off.capabilities.cookies).toBe(ALLOY_COOKIE_NAMES);
    expect(on.capabilities.cookies).toEqual(alloyCookieNames(true));
    expect(on.purposes.cookies).toEqual(alloyCookiePurposes(true));
  });
});

describe("071-117 the demdex location-hint interact path is inside the ceiling", () => {
  const allowed = (u) => checkEndpointCeiling(u, ALLOY_STOCK_ENDPOINTS).verdict === "allow";
  it("071-117 SR-29.2 the t34 interact on the Adobe domain is allowed and nothing wider is (owner-decision-07117-demdex-ceiling.md sha256 70e566e1b0b68edffc675ffaced8b38fc26db21758294ff5dd642a655a16a884)", () => {
    // SR-29.2: exactly one extra entry, interact only, one path segment for the hint.
    expect(allowed("https://adobedc.demdex.net/ee/t34/v1/interact")).toBe(true);
    for (const u of ["https://adobedc.demdex.net/ee/t34/v1/collect", "https://adobedc.demdex.net/ee/t34/v1/identity/acquire", "https://adobedc.demdex.net/ee/a/b/v1/interact", "https://adobedc.demdex.net/ee/t34/v1/privacy/set-consent", "https://other.demdex.net/ee/t34/v1/interact"]) {
      expect(allowed(u)).toBe(false);
    }
  });
});

describe("071-117 the option reaches the chamber from the page", () => {
  it("071-117 SR-29.2 chamberConfig.targetMigrationEnabled folds into the page options and a conflicting value is refused", () => {
    // SR-29.2: the page chamberConfig carries the option like the other plain keys.
    expect(resolvePageOptions({ chamberConfig: { targetMigrationEnabled: true } }).options.targetMigrationEnabled).toBe(true);
    expect(() => resolvePageOptions({ targetMigrationEnabled: false, chamberConfig: { targetMigrationEnabled: true } })).toThrow(/targetMigrationEnabled differs/);
  });

  it("071-117 SR-29.2 the chamber file may repeat the page value and never change it", () => {
    // SR-29.2: the host decides the grant from the page, so a file value that differs, or has no page value, is a conflict.
    expect(() => validateChamberConfig({ targetMigrationEnabled: true }, { targetMigrationEnabled: true })).not.toThrow();
    expect(() => validateChamberConfig({ targetMigrationEnabled: true }, {})).toThrow(/targetMigrationEnabled/);
    expect(() => validateChamberConfig({ targetMigrationEnabled: true }, { targetMigrationEnabled: false })).toThrow(/targetMigrationEnabled/);
    expect(mergeChamberConfig({}, { targetMigrationEnabled: true }).targetMigrationEnabled).toBe(true);
  });

  it("071-117 SR-29.2 the martech library carries targetMigrationEnabled to bootAlloy and does not call it inert", async () => {
    const boot = vi.fn(async () => ({ sendEvent: vi.fn(), applyPropositions: vi.fn(), command: vi.fn(), setConsent: vi.fn(), setAdobeConsent: vi.fn() }));
    const diags = [];
    const m = createMartech(undefined, { boot, onDiagnostic: (d) => diags.push(d) });
    await m.initMartech({ orgId: "ORG@AdobeOrg", datastreamId: "12345678-1234-1234-1234-123456789012", targetMigrationEnabled: true }, { airlock: { bundleUrl: "https://airlock.example/alloy.js" } });
    // SR-29.2: the option reaches the boot call, and is not diagnosed.
    expect(boot.mock.calls[0][0].targetMigrationEnabled).toBe(true);
    expect(diags.filter((d) => d.option === "targetMigrationEnabled")).toEqual([]);
  });
});

describe.runIf(real)("071-117 targetMigrationEnabled forwards the mbox cookies: stock recording versus the real chamber (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });
  const stock = (name) => RECORDING.scenarios[name].result;
  const endpoint = (u) => { const x = new URL(u); return x.origin + x.pathname; };

  // One Airlock-arm run of a recorded scenario's plain-data spec; the request is aborted and its body read from the aborted request.
  const viaAirlock = async (name, extraBoot = {}) => {
    const spec = PERSONALIZATION_KEYS_105_SPECS[name];
    const seen = [];
    const boot = { ...BASE, ...(spec.config?.targetMigrationEnabled ? { targetMigrationEnabled: true } : {}), ...extraBoot };
    const extraCookies = (spec.cookies || []).map((c) => { const [nv] = c.split(";"); const i = nv.indexOf("="); return { name: nv.slice(0, i), value: nv.slice(i + 1), domain: HOST, path: "/" }; });
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null, extraCookies,
      respond: async (req) => {
        if (!(req.method() === "POST" && /\/v1\/interact\?/.test(req.url()))) return "abort";
        seen.push({ url: req.url(), body: req.postData() });
        await new Promise(() => {}); // held like the recording: never answered
      },
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>AirlockEds.bootAlloy(${JSON.stringify(boot)}).then((h) => { window.__handle = h; window.__boot = "ok"; }, (e) => { window.__boot = String(e); });</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        await page.evaluate((ev) => { window.__handle.sendEvent(ev).catch(() => {}); }, spec.event || { xdm: { eventType: "web.webpagedetails.pageViews" } });
        await page.waitForTimeout(1500);
        return { boot: await page.evaluate(() => window.__boot) };
      },
    });
    const bodies = seen.map((x) => JSON.parse(x.body));
    return { ...r.results.run, urls: seen.map((x) => endpoint(x.url)), meta: bodies.map((b) => b.meta || null) };
  };
  const both = async (name, extraBoot) => ({ rec: stock(name), air: await viaAirlock(name, extraBoot) });

  it("071-117 SR-29.2 with the option on and the cookies present, both arms forward the mbox cookie and use the t34 path", async () => {
    const on = await both("migration-on-cookies");
    expect(on.air.boot).toBe("ok");
    expect(on.rec.meta[0].state.entries).toEqual([{ key: "mbox", value: "session#abc123#1700000000" }]);
    // SR-29.2: stock and the chamber send the same state entry and the same path.
    expect(on.air.meta[0].state.entries).toEqual(on.rec.meta[0].state.entries);
    expect(endpoint(on.rec.urls[0])).toBe("https://adobedc.demdex.net/ee/t34/v1/interact");
    expect(on.air.urls[0]).toBe(endpoint(on.rec.urls[0]));
    expect(on.air.meta[0].target).toEqual({ migration: true });
  }, T * 2);

  it("071-117 SR-29.2 with the option on and no Target cookies, both arms send the same target meta and no entries", async () => {
    const none = await both("migration-on-no-cookies");
    // SR-29.2: nothing is invented when the cookies are absent.
    expect(none.air.meta[0].target).toEqual(none.rec.meta[0].target);
    expect(none.air.meta[0].state.entries).toBeUndefined();
    expect(none.air.urls[0]).toBe(endpoint(none.rec.urls[0]));
  }, T * 2);

  it("071-117 SR-29.2 with the option off and the cookies present, neither arm forwards them", async () => {
    const off = await both("migration-off-cookies");
    // SR-29.2: the grant is gated on the option; the default path never sees the cookies.
    expect(off.rec.meta[0].target).toBeUndefined();
    expect(off.air.meta[0].target).toBeUndefined();
    expect(off.air.meta[0].state.entries).toBeUndefined();
    expect(off.rec.meta[0].state.entries).toBeUndefined();
    // Divergence, disclosed in the gap register: stock honours an existing mboxEdgeCluster hint even with the option off, so its path is /ee/t34/; the chamber is granted no cookie then and sends /ee/v1/interact.
    expect(endpoint(off.rec.urls[0])).toBe("https://adobedc.demdex.net/ee/t34/v1/interact");
    expect(off.air.urls[0]).toBe("https://adobedc.demdex.net/ee/v1/interact");
  }, T * 2);

  it("071-117 SR-29.2 a site that narrows the cookie grant still removes the migration cookies", async () => {
    const narrowed = await both("migration-on-cookies", { cookieGrantNarrowing: ["kndctr_"] });
    // SR-29.2: cookieGrantNarrowing narrows the migration names too (never wider).
    expect(narrowed.air.meta[0].state.entries).toBeUndefined();
    expect(narrowed.air.urls[0]).toBe("https://adobedc.demdex.net/ee/v1/interact");
  }, T * 2);
});
