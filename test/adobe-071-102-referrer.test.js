// Spec 071-102: SR-30.6 one-time analytics referrer without `web`. Stock Alloy 2.31.1 on the main thread (the reference
// arm) against the REAL chamber, both in real Chromium, every Edge request served by the ADR-0073 sink from recorded bytes
// (a refusal fails the run). Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the
// guarded offline run (vitest.offline.config.js).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { diffBodies, replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";
const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";


describe.runIf(real)("071-102 one-time analytics referrer (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-102", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  // Both arms answer every Edge request from the sink; a refusal aborts the request and fails the guard.
  const respondFrom = (sink, arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const open = async (row, fixture) => {
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    return sink;
  };
  // Stock Alloy on the main thread: the documented queue stub, the pinned bundle, the page's calls in order.
  const stockRun = (page, config, calls) => page.evaluate(async ({ config, calls }) => {
      window.__alloyNS = ["stockAlloy"];
      window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
      window.stockAlloy.q = [];
      await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
      const out = [];
      for (const [cmd, opts] of calls) out.push(await window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) })));
      return out;
  }, { config, calls });
  const stockArm = (sink, fixture, config, calls) => replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, config, calls) });
  // The airlock arm: the real chamber boots, the same calls go through the page handle.
  const chamberRun = async (page, calls) => {
      const out = [];
      for (const [cmd, opts] of calls) {
        out.push(await page.evaluate(async ({ cmd, opts }) => {
          try {
            const h = window.__handle;
            const v = cmd === "sendEvent" ? await h.sendEvent(opts) : cmd === "setConsent" ? await h.setAdobeConsent(opts.consent, { identityMap: opts.identityMap }) : await h.command(cmd, opts);
            return { ok: JSON.parse(JSON.stringify(v ?? null)) };
          } catch (e) { return { err: String(e && e.message) }; }
        }, { cmd, opts }));
      }
      return out;
  };
  const chamberArm = (sink, fixture, bootOptions, calls) => replayFixture(browser, fixture, { event: null, bootOptions, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
  const wire = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url)).map((n) => n.body);
  const bothSeen = (sink) => {
    sink.assertNoRefusals();
    sink.assertReceipt();
    const arms = sink.ledger().records.map((x) => x.arm);
    expect(arms.filter((a) => a === "stock").length).toBe(arms.filter((a) => a === "chamber").length);
  };


  const pair = async (row, context) => {
    const fixture = "s1-referrer";
    const sink = await open(row, fixture);
    const calls = [["sendEvent", { xdm: { eventType: PV } }]];
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, { context }, calls) });
    const chamber = await replayFixture(browser, fixture, { event: null, bootOptions: { consentHold: false, context }, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
    bothSeen(sink);
    const [sText] = wire(stock, /\/v1\/interact\?/);
    const [cText] = wire(chamber, /\/v1\/interact\?/);
    return { s: JSON.parse(sText), c: JSON.parse(cText), sText, cText };
  };
  const REFERRER = (b) => b.events[0].data?.__adobe?.analytics?.referrer;
  const RECORDED = "https://referrer.example/start";

  it("071-102 SR-30.6 oneTimeAnalyticsReferrer listed without web carries the recorded referrer, the same as stock", async () => {
    const alone = await pair("SR-30.6", ["oneTimeAnalyticsReferrer"]);
    // SR-30.6: with only oneTimeAnalyticsReferrer listed, stock and the chamber both send the recorded referrer and the whole bodies agree.
    expect(REFERRER(alone.s)).toBe(RECORDED);
    expect(REFERRER(alone.c)).toBe(RECORDED);
    expect(diffBodies(alone.cText, alone.sText)).toEqual([]);
  }, T);

  it("071-102 SR-30.6 with web also listed both arms still carry the referrer and agree", async () => {
    const both = await pair("SR-30.6", ["web", "oneTimeAnalyticsReferrer"]);
    // SR-30.6: the control with web listed (unchanged from 071-71).
    expect(REFERRER(both.s)).toBe(RECORDED);
    expect(REFERRER(both.c)).toBe(RECORDED);
    expect(diffBodies(both.cText, both.sText)).toEqual([]);
  }, T);

  it("071-102 SR-30.6 not listed, not sent: neither arm carries the one-time referrer, and with it listed alone the page URL and title are absent from both requests", async () => {
    for (const context of [["web"], ["device"]]) {
      const r = await pair("SR-30.6", context);
      // SR-30.6: without oneTimeAnalyticsReferrer neither request carries the one-time referrer.
      expect(REFERRER(r.s)).toBeUndefined();
      expect(REFERRER(r.c)).toBeUndefined();
    }
    const alone = await pair("SR-30.6", ["oneTimeAnalyticsReferrer"]);
    // SR-30.6: the page URL and title are not collected on either arm when web is unlisted.
    expect(alone.s.events[0].xdm.web?.webPageDetails).toBeUndefined();
    expect(alone.c.events[0].xdm.web?.webPageDetails).toBeUndefined();
  }, T);
});
