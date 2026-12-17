// Spec 071-113: the Assurance validation token (SR-37) and the stored Assurance client id (S-07), compared between stock Alloy 2.31.1 on the
// main thread and the Airlock arm (real chamber and seam) in real Chromium. The page URL carries `adb_validation_sessionid=<session>` (a
// test-chosen page input, as the config values of 071-100 and the page storage of 071-99 are). Load 1 is answered by the ADR-0073 local sink
// from the recorded s1-base interact body; load 2 (same storage) is a held request that is never answered, so only the serialized query is compared.
// Real-browser tests are gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run.
// Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { loadFixture, replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 90000;
const PV = "web.webpagedetails.pageViews";
const CLIENT_KEY = "com.adobe.alloy.validation.clientId";
const SESSION = "11111111-aaaa-4bbb-8ccc-222222222222";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe.runIf(real)("071-113 Assurance validation token and stored client id (real Chromium)", () => {
  let browser;
  let sink;
  let runsPromise;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  // Both arms run once, inside the first test that asks, so the guard attributes the traffic to a test.
  const getRuns = () => (runsPromise ??= (async () => {
    sink = await createSink({ fixture: "s1-base" });
    const fixture = structuredClone(await loadFixture("s1-base"));
    const u = new URL(fixture.manifest.input_state.url);
    u.searchParams.set("adb_validation_sessionid", SESSION);
    fixture.manifest.input_state.url = u.toString();
    const out = {};
    for (const arm of ["stock", "chamber"]) out[arm] = await twoLoads(fixture, arm);
    return out;
  })());
  afterAll(async () => {
    await browser?.close();
    if (sink) {
      if (guarded) {
        mkdirSync(EVIDENCE_DIR, { recursive: true });
        const l = sink.ledger();
        writeSinkLedger("071-113", { schema: "airlock-sink-ledger/1", boundAddress: l.boundAddress, received: l.received, relayed: l.relayed, served: l.served, refused: l.refused, launchArgs: launchArgsUsed(), records: l.records.map((r) => ({ row: "SR-37,S-07", ...r })) }, EVIDENCE_DIR);
      }
      await sink.close().catch(() => {});
    }
  });

  const keys = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("com.adobe.alloy.")).map((k) => [k, localStorage.getItem(k)])));
  const stockLoad = (page, wait) => page.evaluate(async ({ pv, wait }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false });
    const p = window.stockAlloy("sendEvent", { xdm: { eventType: pv } });
    if (wait) await p;
  }, { pv: PV, wait });
  const chamberLoad = async (page, wait) => {
    await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
    await page.evaluate(async ({ pv, wait }) => {
      const p = window.__handle.sendEvent({ xdm: { eventType: pv } });
      if (wait) await p; else p.catch(() => {});
    }, { pv: PV, wait });
  };

  async function twoLoads(fixture, arm) {
    const asked = [[], []];
    let n = 0;
    const respond = async (req) => {
      const isInteract = /\/v\d+\/interact/.test(new URL(req.url()).pathname);
      if (isInteract) asked[n].push(req.url());
      if (n === 1) { await new Promise(() => {}); }
      const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
      if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
      if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
      return "abort";
    };
    const r = await replayFixture(browser, fixture, {
      seed: false, event: null, boot: arm !== "stock", respond,
      run: async (page) => {
        const load = arm === "stock" ? stockLoad : chamberLoad;
        await load(page, true);
        const afterFirst = await keys(page);
        n = 1;
        await page.reload({ waitUntil: "load" });
        if (arm !== "stock") await page.waitForFunction(() => window.__worker && window.__handle, null, { timeout: 30000 });
        await load(page, false);
        for (let i = 0; i < 100 && !asked[1].length; i++) await page.waitForTimeout(100);
        return { afterFirst, afterSecond: await keys(page) };
      },
    });
    return { ...r.results.run, asked };
  }

  const tokenOf = (url) => new URL(url).searchParams.get("adobeAepValidationToken");
  const clientOf = (url) => tokenOf(url).split("|")[1];

  it("071-113 SR-37 each arm's interact query carries the page session id and the stored client id in adobeAepValidationToken, the same shape on both", async () => {
    const runs = await getRuns();
    for (const arm of ["stock", "chamber"]) {
      const url = runs[arm].asked[0][0];
      expect(url).toBeTruthy();
      // SR-37 anchor: the field is the page's session id, a pipe, then the client id.
      const parts = tokenOf(url).split("|");
      expect(parts).toHaveLength(2);
      expect(parts[0]).toBe(SESSION);
      // SR-37 anchor: the client id half is the stored value.
      expect(parts[1]).toBe(runs[arm].afterFirst[CLIENT_KEY]);
      expect(parts[1]).toMatch(UUID);
    }
    expect(runs.chamber.asked[0][0].split("?")[0]).toBe(runs.stock.asked[0][0].split("?")[0]);
  }, T * 2);

  it("071-113 SR-37 the client id in the token equals the stored one on each arm", async () => {
    const runs = await getRuns();
    for (const arm of ["stock", "chamber"]) {
      // SR-37 anchor: the token's client id is the localStorage value.
      expect(clientOf(runs[arm].asked[0][0])).toBe(runs[arm].afterFirst[CLIENT_KEY]);
    }
  }, T);

  it("071-113 S-07 the client id is persisted under the stock key on load 1 on both arms", async () => {
    const runs = await getRuns();
    for (const arm of ["stock", "chamber"]) {
      // S-07 anchor: the key exists after load 1 and holds a generated uuid.
      expect(runs[arm].afterFirst[CLIENT_KEY]).toMatch(UUID);
    }
  }, T);

  it("071-113 S-07 load 2 on the same storage keeps the stored id and sends it again on both arms", async () => {
    const runs = await getRuns();
    for (const arm of ["stock", "chamber"]) {
      // S-07 anchor: the second load reuses, not regenerates.
      expect(runs[arm].afterFirst[CLIENT_KEY]).toMatch(UUID);
      expect(runs[arm].afterSecond[CLIENT_KEY]).toBe(runs[arm].afterFirst[CLIENT_KEY]);
      expect(clientOf(runs[arm].asked[1][0])).toBe(runs[arm].afterFirst[CLIENT_KEY]);
    }
  }, T);
});
