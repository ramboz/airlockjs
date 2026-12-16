// Spec 071-109 (ADR-0073 sink, ADR-0074): E-11 a network failure is reported and re-thrown. Stock Alloy 2.31.1 on the main
// thread (the reference arm) against the REAL chamber, both in real Chromium. Every Edge request of both arms goes through the
// sink (recorded bytes, in recording order, a refusal fails the run). The failure is the recorded error answer `s8-blocked`
// (recorded failed interacts, served as recorded-failure), not a refused request. Gated like the other real-browser tests
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run (vitest.offline.config.js). This is a PINNING test, not acceptance evidence: E-11 stays open (no observable onRequestFailure outcome). E-12 is NOT claimed here (no malformed body is recorded).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";

describe.runIf(real)("071-109 network failure (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-109", ledger, EVIDENCE_DIR);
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
  const stockRun = (page, calls) => page.evaluate(async ({ calls }) => {
      window.__alloyNS = ["stockAlloy"];
      window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
      window.stockAlloy.q = [];
      await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false });
      const out = [];
      for (const [cmd, opts] of calls) {
        out.push(await window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) })));
      }
      return out;
  }, { calls });
  const chamberRun = async (page, calls) => {
    const out = [];
    for (const [cmd, opts] of calls) {
      out.push(await page.evaluate(async ({ cmd, opts }) => {
        try {
          const v = cmd === "sendEvent" ? await window.__handle.sendEvent(opts) : await window.__handle.command(cmd, opts);
          return { ok: JSON.parse(JSON.stringify(v ?? null)) };
        } catch (e) { return { err: String(e && e.message) }; }
      }, { cmd, opts }));
    }
    return out;
  };
  const pair = async (row, fixture, calls) => {
    const sink = await open(row, fixture);
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, calls) });
    const chamber = await replayFixture(browser, fixture, { event: null, bootOptions: { consentHold: false }, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
    return { stock: stock.results.run, chamber: chamber.results.run, ledger: sink.ledger().records };
  };
  const msg = (r) => (r.err || "").replace(/^\[[a-zA-Z]+\] /, "").replace(/requestId": "[^"]*"/, "");

  it("071-109 E-11 (NOT accepted: no observable onRequestFailure outcome; the pre-hidden style is revealed by the chamber on failure but stays in stock, so the third clause is open) a network failure rejects sendEvent with the same message on both arms, and the failure is the recorded one, not a refused request", async () => {
    const recordedText = readFileSync("test/fixtures/adobe-capture/s8-blocked.json", "utf8");
    expect(recordedText).toContain("Network request failed");
    const r = await pair("E-11", "s8-blocked", [["sendEvent", { xdm: { eventType: PV } }]]);
    expect(r.stock[0].err).toContain("An error occurred while executing the sendEvent command");
    expect(r.stock[0].err).toContain("Network request failed");
    expect(r.stock[0].err).toContain("Failed to fetch");
    expect(r.chamber[0].err).toContain("Network request failed");
    expect(msg(r.chamber[0]).replace("[alloy]", "")).toBe(msg(r.stock[0]).replace("[stockAlloy]", ""));
    expect(r.ledger.filter((x) => x.outcome === "refused")).toEqual([]);
    expect(r.ledger.filter((x) => x.outcome === "recorded-failure").length).toBe(4);
    expect(r.ledger.filter((x) => x.outcome !== "recorded-failure")).toEqual([]);
  }, T);

  // Pre-hiding probe: records #alloy-prehiding add/remove on the main thread around a failing sendEvent(renderDecisions).
  const PREHIDE = "body{opacity:0}";
  const probe = () => {
    window.__ph = [];
    new MutationObserver((ms) => { for (const m of ms) { for (const n of m.addedNodes) if (n.id === "alloy-prehiding") window.__ph.push("add"); for (const n of m.removedNodes) if (n.id === "alloy-prehiding") window.__ph.push("remove"); } }).observe(document.head, { childList: true });
  };
  const settle = async (page) => {
    await page.waitForTimeout(3500);
    return page.evaluate(() => ({ ph: window.__ph, left: !!document.getElementById("alloy-prehiding") }));
  };
  const opts = { renderDecisions: true, xdm: { eventType: PV } };

  it("071-109 pin: on the failed first request stock Alloy keeps the pre-hiding style while the chamber removes it (the E-11 onRequestFailure outcome diverges, so E-11 stays open)", async () => {
    const sink = await open("E-11-prehide", "s8-blocked");
    const stock = await replayFixture(browser, "s8-blocked", { boot: false, event: null, respond: respondFrom(sink, "stock"), run: async (page) => {
      await page.evaluate(probe);
      const r = await page.evaluate(async ({ opts, PREHIDE }) => {
        window.__alloyNS = ["stockAlloy"];
        window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
        window.stockAlloy.q = [];
        await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
        window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, prehidingStyle: PREHIDE });
        const p = window.stockAlloy("sendEvent", opts).then(() => "ok", (e) => String(e && e.message));
        await new Promise((r) => setTimeout(r, 0));
        const before = !!document.getElementById("alloy-prehiding");
        return { before, res: await p };
      }, { opts, PREHIDE });
      return { ...r, ...(await settle(page)) };
    } });
    const chamber = await replayFixture(browser, "s8-blocked", { event: null, bootOptions: { consentHold: false, prehidingStyle: PREHIDE }, respond: respondFrom(sink, "chamber"), run: async (page) => {
      await page.evaluate(probe);
      const r = await page.evaluate(async ({ opts }) => {
        const p = window.__handle.sendEvent(opts).then(() => "ok", (e) => String(e && e.message));
        await new Promise((r) => setTimeout(r, 0));
        const before = !!document.getElementById("alloy-prehiding") || window.__ph.includes("add");
        return { before, res: await p };
      }, { opts });
      return { ...r, ...(await settle(page)) };
    } });
    const s = stock.results.run, c = chamber.results.run;
    expect(s.res).toContain("Network request failed");
    expect(c.res).toContain("Network request failed");
    expect(s.before).toBe(true);
    expect(c.before).toBe(true);
    expect(s.left).toBe(true);
    expect(c.left).toBe(false);
    expect(c.ph).toContain("remove");
    expect(s.ph).not.toContain("remove");
  }, T);
});
