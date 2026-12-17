// Spec 071-105 (SR-29.1, SR-29.2, SR-06; owner decision OD-3 = (b) / OD-4 = (a), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a):
// `prehidingStyle` and `targetMigrationEnabled` compared between the pinned stock bundle recorded locally with its request held
// (test/fixtures/adobe-capture/local-recording-071-105.json, `rig/adobe-local-recording.mjs --slice=071-105`, 0 outbound, no response served)
// and the Airlock arm (the real chamber and seam in real Chromium). Gated like the other real-browser tests and counted only from the guarded
// offline run (071-56). Each anchored assertion carries its row ID within two lines (R56-6); a row whose arms diverge is pinned open and NOT accepted.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { PERSONALIZATION_KEYS_105_SPECS } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const MIGRATION_ON = fileURLToPath(new URL("../rig/alloy-target-migration-on-config.js", import.meta.url));
const HOST = "main--aem-eds-airlock-poc--adobe-rnd.aem.page";
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-105.json", "utf8"));

describe("071-105 the recording is local, held and answers nothing", () => {
  it("071-105 the recording made no outbound request and served no response", () => {
    expect(RECORDING.provenance.slice).toBe("071-105");
    expect(RECORDING.provenance.outbound_requests).toBe(0);
    for (const [name, sc] of Object.entries(RECORDING.scenarios)) {
      expect(sc.outbound, name).toEqual([]);
      expect(JSON.stringify(sc)).not.toMatch(/"response_body"|"response":/);
    }
    expect(Object.keys(RECORDING.scenarios).sort()).toEqual(Object.keys(PERSONALIZATION_KEYS_105_SPECS).sort());
  });
});

describe.runIf(real)("071-105 prehidingStyle and targetMigrationEnabled: stock recording versus the real chamber (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });
  const stock = (name) => RECORDING.scenarios[name].result;

  // One Airlock-arm run of a recorded scenario's plain-data spec; the request is aborted and its body read from the aborted request.
  const viaAirlock = async (name) => {
    const spec = PERSONALIZATION_KEYS_105_SPECS[name];
    const seen = [];
    const boot = { ...BASE, ...(spec.config?.prehidingStyle ? { prehidingStyle: spec.config.prehidingStyle } : {}) };
    const extraCookies = (spec.cookies || []).map((c) => { const [nv] = c.split(";"); const i = nv.indexOf("="); return { name: nv.slice(0, i), value: nv.slice(i + 1), domain: HOST, path: "/" }; });
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null, extraCookies,
      chamberConfigFile: spec.config?.targetMigrationEnabled ? MIGRATION_ON : null,
      respond: async (req) => {
        if (!(req.method() === "POST" && /\/v1\/interact\?/.test(req.url()))) return "abort";
        seen.push({ url: req.url(), body: req.postData() });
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
        return { boot: await page.evaluate(() => window.__boot), afterBoot, whilePending: await prehide() };
      },
    });
    const bodies = seen.map((x) => JSON.parse(x.body));
    return { ...r.results.run, urls: seen.map((x) => new URL(x.url).pathname), meta: bodies.map((b) => b.meta || null) };
  };

  const pre = (r) => r.prehideWhilePending !== undefined ? r.prehideWhilePending : r.whilePending;
  const metaOf = (m) => JSON.parse(JSON.stringify(m).replace(/"domain":"[^"]*"/g, '"domain":"HOST"'));
  const STYLE = { tag: "style", parent: "head", text: "body { opacity: 0 !important }" };
  const both = async (name) => ({ rec: stock(name), air: await viaAirlock(name) });

  it("071-105 SR-29.1 prehidingStyle set with renderDecisions true: the style element is in head while the request is pending, and absent when unset, on both arms", async () => {
    const set = await both("prehiding-render-set");
    const unset = await both("prehiding-render-unset");
    // SR-29.1: stock and the chamber both hold the page behind one style element in head while the personalization request is pending.
    expect(pre(set.rec)).toEqual(STYLE);
    expect(pre(set.air)).toEqual(STYLE);
    expect(pre(unset.rec)).toBeNull();
    expect(pre(unset.air)).toBeNull();
  }, T * 2);

  it("071-105 SR-29.1 PINNED OPEN: stock prehides only a request that renders; the chamber prehides at boot whatever the event asks", async () => {
    for (const name of ["prehiding-no-render-set", "prehiding-default-render-set"]) {
      const { rec, air } = await both(name);
      // SR-29.1 stays open: stock adds no style for an event that does not render decisions; the chamber has already applied it at boot.
      expect(pre(rec), name).toBeNull();
      expect(air.afterBoot, name).toEqual(STYLE);
      expect(pre(air), name).toEqual(STYLE);
    }
  }, T * 2);

  it("071-105 SR-29.2 PINNED OPEN: targetMigrationEnabled sets meta.target.migration on both arms, but only stock reads the mbox cookies", async () => {
    const on = await both("migration-on-cookies");
    const off = await both("migration-off-cookies");
    const onNone = await both("migration-on-no-cookies");
    // SR-29.2: the option reaches the request on both arms (meta.target.migration true) and is absent when off.
    expect(on.rec.meta[0].target).toEqual({ migration: true });
    expect(on.air.meta[0].target).toEqual({ migration: true });
    expect(onNone.air.meta[0].target).toEqual(onNone.rec.meta[0].target);
    expect(off.rec.meta[0].target).toBeUndefined();
    expect(off.air.meta[0].target).toBeUndefined();
    // SR-29.2 stays open: stock forwards the mbox cookie in meta.state.entries and the mboxEdgeCluster in the URL path (t34); the chamber does neither.
    expect(on.rec.meta[0].state.entries).toEqual([{ key: "mbox", value: "session#abc123#1700000000" }]);
    expect(on.air.meta[0].state.entries).toBeUndefined();
    expect(on.rec.urls[0]).toMatch(/\/ee\/t34\/v1\/interact\?/);
    expect(on.air.urls[0]).toBe("/ee/v1/interact");
    expect(metaOf(off.air.meta)).toEqual([{ queueTimeMillis: expect.any(Number), state: { domain: "HOST", cookiesEnabled: true } }]);
  }, T * 4);

  // SR-06: the Adobe-sent s1-base interact response body is applied through applyResponse on both arms; no request is made.
  const BODY = JSON.parse(readFileSync("test/fixtures/adobe-capture/s1-base.json", "utf8")).requests.find((r) => /\/v1\/interact/.test(r.url)).response_body;
  const cookiesOf = (page) => page.evaluate(() => Object.fromEntries(document.cookie.split("; ").filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; })));
  const applyBoth = async () => {
    const stockArm = await replayFixture(browser, "s1-base", {
      boot: false, event: null, respond: () => "abort",
      run: async (page) => {
        const r = await page.evaluate(async ({ cfg, body }) => {
          window.__alloyNS = ["stockAlloy"];
          window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
          window.stockAlloy.q = [];
          await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
          window.stockAlloy("configure", { ...cfg, defaultConsent: "in", debugEnabled: false });
          const out = { cookiesBefore: document.cookie };
          out.apply = await window.stockAlloy("applyResponse", { responseBody: JSON.parse(body), renderDecisions: false });
          out.identity = await window.stockAlloy("getIdentity");
          return out;
        }, { cfg: { datastreamId: BASE.datastreamId, orgId: BASE.orgId }, body: BODY });
        return { ...r, cookies: await cookiesOf(page) };
      },
    });
    const chamberArm = await replayFixture(browser, "s1-base", {
      event: null, bootOptions: { consentHold: false }, respond: () => "abort",
      run: async (page) => {
        await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
        const r = await page.evaluate(async (body) => {
          const out = { cookiesBefore: document.cookie };
          out.apply = await window.__handle.command("applyResponse", { responseBody: JSON.parse(body), renderDecisions: false });
          out.identity = await window.__handle.command("getIdentity", {});
          return out;
        }, BODY);
        return { ...r, cookies: await cookiesOf(page) };
      },
    });
    return { stock: stockArm.results.run, chamber: chamberArm.results.run };
  };

  it("071-105 SR-06 applyResponse processes the identity, personalization and state handles of the recorded body identically on both arms", async () => {
    const { stock: st, chamber: ch } = await applyBoth();
    // SR-06: the identity handle sets the ECID, the state:store handle writes the identity and cluster cookies, and the decisions come back, on both arms.
    expect(st.cookiesBefore).toBe("");
    expect(ch.cookiesBefore).toBe("");
    expect(ch.identity).toEqual(st.identity);
    expect(st.identity.identity.ECID).toBe("90788002028931837542708237246032680644");
    // SR-06: the cookies the handles write are identical on both arms.
    expect(ch.cookies).toEqual(st.cookies);
    expect(Object.keys(st.cookies).filter((k) => k.startsWith("kndctr_"))).toHaveLength(2);
    expect(ch.apply).toEqual(st.apply);
    expect(st.apply.decisions).toHaveLength(2);
  }, T * 3);
});
