// Spec 071-116 (SR-29.1; owner decision OD-6, sha256 17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb; OD-3 = (b)):
// `prehidingStyle` is applied only when an event that renders decisions is sent. Compared against the pinned stock bundle's recording
// (test/fixtures/adobe-capture/local-recording-071-105.json, request held, 0 outbound, no response served) and the real chamber in real Chromium.
// Gated like the other real-browser tests and counted only from the guarded offline run (071-56). Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { PERSONALIZATION_KEYS_105_SPECS } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-105.json", "utf8"));
const STYLE = { tag: "style", parent: "head", text: "body { opacity: 0 !important }" };

describe.runIf(real)("071-116 prehidingStyle applies only on a rendering request: stock recording versus the real chamber (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });
  const stock = (name) => RECORDING.scenarios[name].result;

  const viaAirlock = async (name) => {
    const spec = PERSONALIZATION_KEYS_105_SPECS[name];
    const boot = { ...BASE, ...(spec.config?.prehidingStyle ? { prehidingStyle: spec.config.prehidingStyle } : {}) };
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null,
      respond: async (req) => {
        if (!(req.method() === "POST" && /\/v1\/interact\?/.test(req.url()))) return "abort";
        await new Promise(() => {}); // held like the recording: never answered
      },
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>AirlockEds.bootAlloy(${JSON.stringify(boot)}).then((h) => { window.__handle = h; window.__boot = "ok"; }, (e) => { window.__boot = String(e); });</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        const prehide = () => page.evaluate(() => { const s = document.getElementById("alloy-prehiding"); return s ? { tag: s.tagName.toLowerCase(), parent: s.parentNode && s.parentNode.tagName.toLowerCase(), text: s.textContent } : null; });
        const afterBoot = await prehide();
        await page.evaluate((ev) => { window.__handle.sendEvent(ev).catch(() => {}); }, spec.event || { xdm: { eventType: "web.webpagedetails.pageViews" } });
        await page.waitForTimeout(1500);
        return { afterBoot, whilePending: await prehide() };
      },
    });
    return r.results.run;
  };
  const pre = (r) => r.prehideWhilePending !== undefined ? r.prehideWhilePending : r.whilePending;
  const both = async (name) => ({ rec: stock(name), air: await viaAirlock(name) });

  it("071-116 SR-29.1 a rendering request holds the style while pending, and nothing is hidden at boot, on both arms", async () => {
    const set = await both("prehiding-render-set");
    const unset = await both("prehiding-render-unset");
    // SR-29.1: the element is in head while the rendering request is pending on both arms.
    expect(pre(set.rec)).toEqual(STYLE);
    expect(pre(set.air)).toEqual(STYLE);
    // SR-29.1: the chamber no longer hides the page at boot, before any event.
    expect(set.air.afterBoot).toBeNull();
    // SR-29.1: stock shows nothing hidden after configure, before its request.
    expect(set.rec.prehideAfterConfigure).toBeNull();
    expect(pre(unset.rec)).toBeNull();
    expect(pre(unset.air)).toBeNull();
  }, T * 2);

  it("071-116 SR-29.1 an event that does not render, or omits renderDecisions, adds no style on either arm", async () => {
    for (const name of ["prehiding-no-render-set", "prehiding-default-render-set"]) {
      const { rec, air } = await both(name);
      // SR-29.1: stock adds no style for a non-rendering event, and the chamber now matches.
      expect(pre(rec), name).toBeNull();
      expect(air.afterBoot, name).toBeNull();
      expect(pre(air), name).toBeNull();
    }
  }, T * 2);
});
