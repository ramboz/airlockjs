// Spec 071-114 (S-05, no Tier A): the apex-domain probe. Stock Alloy 2.31.1 (utils/getApexDomain.js) writes a `com.adobe.alloy.getTld` cookie at
// each shorter host suffix and expires it once the jar reads it back. Every `document.cookie` write is recorded on the stock arm and on the
// chamber arm (an init script hooks the setter before any other script), on s1-base and s2-base, with the recorded Edge answer served by the
// ADR-0073 local sink (no live run, no new recording). The row text is about cleanup: every probe write is followed by its expiry and the
// probe is absent from the final jar. The write sequences are compared but not required to be equal. Real-browser tests are gated
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run. Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { COOKIE_HOOK_SCRIPT, probeWrites, isExpiry } from "../rig/adobe-cookie-probe-hook.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 90000;
const HOST = "main--aem-eds-airlock-poc--adobe-rnd.aem.page";
const PROBE = "com.adobe.alloy.getTld";
const PV = "web.webpagedetails.pageViews";
const HOOK = `<script>${COOKIE_HOOK_SCRIPT}</script>`;

describe("071-114 the probe hook classifies cookie writes", () => {
  it("071-114 an expiry write is recognised and a probe write is found by name", () => {
    const writes = [`${PROBE}=1; domain=x.test`, `${PROBE}=; domain=x.test; expires=Thu, 01 Jan 1970 00:00:00 GMT`, "other=1"];
    expect(probeWrites(writes)).toHaveLength(2);
    expect(isExpiry(writes[0])).toBe(false);
    expect(isExpiry(writes[1])).toBe(true);
  });
});

describe.runIf(real)("071-114 apex-domain probe cleanup: stock versus the chamber (real Chromium)", () => {
  let browser;
  const sinks = [];
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => {
    await browser?.close();
    if (guarded && sinks.length) {
      const ledgers = sinks.map(({ row, sink }) => ({ row, ledger: sink.ledger() }));
      const ledger = {
        schema: "airlock-sink-ledger/1",
        boundAddress: ledgers[0].ledger.boundAddress,
        received: ledgers.reduce((n, l) => n + l.ledger.received, 0),
        relayed: ledgers.reduce((n, l) => n + l.ledger.relayed, 0),
        served: ledgers.reduce((n, l) => n + l.ledger.served, 0),
        refused: ledgers.reduce((n, l) => n + l.ledger.refused, 0),
        launchArgs: launchArgsUsed(),
        records: ledgers.flatMap(({ row, ledger: l }) => l.records.map((r) => ({ row, ...r }))),
      };
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeSinkLedger("071-114", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  // The sink serves the first interact request; later requests of the run are held, never refused or invented.
  const respondFrom = (sink, arm, asked) => async (req) => {
    const wanted = /\/v1\/interact$/.test(new URL(req.url()).pathname);
    if (!wanted) return "abort";
    asked.push(arm);
    if (asked.filter((a) => a === arm).length > 1) await new Promise(() => {});
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const stockRun = (page) => page.evaluate(async (pv) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false });
    window.stockAlloy("sendEvent", { xdm: { eventType: pv } }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
  }, PV);
  const chamberRun = async (page) => {
    await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
    await page.evaluate(async (pv) => {
      window.__handle.sendEvent({ xdm: { eventType: pv } }).catch(() => {});
      await new Promise((r) => setTimeout(r, 2500));
    }, PV);
  };
  const jarOf = async (page) => (await page.context().cookies()).map((c) => ({ name: c.name, domain: c.domain })).sort((a, b) => a.name.localeCompare(b.name));

  const arms = async (fixture) => {
    const sink = await createSink({ fixture });
    sinks.push({ row: "S-05", sink });
    const asked = [];
    const collect = async (page) => ({ writes: await page.evaluate(() => window.__cookieWrites.slice()), jar: await jarOf(page) });
    const stock = await replayFixture(browser, fixture, {
      boot: false, event: null, headHtml: HOOK, respond: respondFrom(sink, "stock", asked),
      run: async (page) => { await stockRun(page); return collect(page); },
    });
    const chamber = await replayFixture(browser, fixture, {
      event: null, headHtml: HOOK, bootOptions: { consentHold: false }, respond: respondFrom(sink, "chamber", asked),
      run: async (page) => { await chamberRun(page); return collect(page); },
    });
    return { stock: stock.results.run, chamber: chamber.results.run };
  };
  const cleanedUp = (writes) => {
    const probes = probeWrites(writes);
    // Every probe write that is not an expiry is followed later by an expiry of the same probe at the same domain.
    return probes.every((w, i) => isExpiry(w) || probes.slice(i + 1).some((x) => isExpiry(x) && domainOf(x) === domainOf(w)));
  };
  const domainOf = (w) => (/domain=([^;]+)/i.exec(w) || [])[1];

  for (const fixture of ["s1-base", "s2-base"]) {
    it(`071-114 S-05 ${fixture} both arms write the apex probe, expire it, and leave it out of the final jar`, async () => {
      const { stock, chamber } = await arms(fixture);
      for (const arm of [stock, chamber]) {
        // S-05: the probe is written at least once, every probe write is followed by its expiry, and no probe cookie is left in the jar.
        expect(probeWrites(arm.writes).length).toBeGreaterThan(1);
        expect(cleanedUp(arm.writes)).toBe(true);
        expect(arm.jar.some((c) => c.name === PROBE)).toBe(false);
      }
      // S-05: the surviving jar is the same set of cookie names and domains on both arms.
      expect(chamber.jar).toEqual(stock.jar);
    }, T * 2);
  }

  it("071-114 S-05 s1-base the identity cookie lands on the domain the probe settled on, on both arms", async () => {
    const { stock, chamber } = await arms("s1-base");
    for (const arm of [stock, chamber]) {
      const settled = domainOf(probeWrites(arm.writes).find(isExpiry));
      const identity = arm.jar.filter((c) => /_identity$/.test(c.name));
      // S-05: the identity cookie is scoped to the apex the probe found (a Domain cookie is listed as ".host").
      expect(identity.length).toBeGreaterThan(0);
      for (const c of identity) expect(c.domain.replace(/^\./, "")).toBe(settled);
    }
  }, T * 2);
});
