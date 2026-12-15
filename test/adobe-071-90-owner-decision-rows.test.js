// Spec 071-90 (owner-decision rows left open by 071-73): E-17.1, E-17.2 and S-12.4 compared through the local receiving sink,
// stock Alloy 2.31.1 on the main thread (the reference arm) against the REAL chamber, both in real Chromium. Every Edge request of both
// arms goes through the sink (recorded bytes; a refusal fails the run). Gated like the other real-browser tests
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run (vitest.offline.config.js). Each anchored assertion carries
// its row ID within two lines (R56-6). SR-25.7 is intentional non-parity (owner decision, ADR-0011) and stays open: its test only pins
// the divergence in 071-73.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { GUARD_FILES, EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const OUT = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];

describe("071-90 the sink stays bound into the guard evidence hash", () => {
  it("071-90 binding: test/helpers/airlock-sink.js is a guard file, so a changed sink invalidates the evidence", () => {
    expect(GUARD_FILES).toContain("test/helpers/airlock-sink.js");
  });
});

describe.runIf(real)("071-90 owner-decision rows (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-90", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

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
  const stockRun = (page, config, calls) => page.evaluate(async ({ config, calls }) => {
      window.__alloyNS = ["stockAlloy"];
      window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
      window.stockAlloy.q = [];
      await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
      const out = [];
      for (const [cmd, opts, nowait] of calls) {
        const p = window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
        out.push(nowait ? p : await p);
      }
      return Promise.all(out);
  }, { config, calls });
  const chamberRun = async (page, calls) => {
    const out = [];
    await page.evaluate(() => { window.__pending = []; });
    for (const [cmd, opts, nowait] of calls) {
      const slot = out.length;
      out.push(null);
      const run = page.evaluate(async ({ cmd, opts, nowait, slot }) => {
        const go = async () => {
          try {
            const h = window.__handle;
            const v = cmd === "sendEvent" ? await h.sendEvent(opts) : cmd === "setConsent" ? await h.setAdobeConsent(opts.consent, { identityMap: opts.identityMap }) : await h.command(cmd, opts);
            return { ok: JSON.parse(JSON.stringify(v ?? null)) };
          } catch (e) { return { err: String(e && e.message) }; }
        };
        if (!nowait) return go();
        window.__pending[slot] = go();
        return null;
      }, { cmd, opts, nowait, slot });
      out[slot] = nowait ? (await run, "pending") : await run;
    }
    for (let i = 0; i < out.length; i++) if (out[i] === "pending") out[i] = await page.evaluate((i) => window.__pending[i], i);
    return out;
  };
  const pair = async (row, fixture, { stockConfig = {}, boot = { consentHold: false }, calls }) => {
    const sink = await open(row, fixture);
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, stockConfig, calls) });
    const chamber = await replayFixture(browser, fixture, { event: null, bootOptions: boot, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
    return { chamberResponses: chamber.responses, chamberObserved: chamber.observed, stock: stock.results.run, chamber: chamber.results.run, ledger: sink.ledger().records, stockUrls: stock.network.map((n) => n.url), chamberUrls: chamber.network.map((n) => n.url) };
  };

  describe("E-17: events after consent goes out settle with stock's empty result", () => {
    it("071-90 E-17.1 an event queued during pending consent settles with {} once consent is out, as on stock, and sends nothing", async () => {
      const r = await pair("E-17.1", "s6-out", { stockConfig: { defaultConsent: "pending" }, boot: { consentHold: null }, calls: [["sendEvent", { xdm: { eventType: PV } }, true], ["setConsent", { consent: OUT }]] });
      // E-17.1: the queued event's result is stock's `{}` on both arms, neither rejects, and no interact request leaves on either arm.
      expect(r.stock[0]).toEqual({ ok: {} });
      expect(r.chamber[0]).toEqual(r.stock[0]);
      expect(r.chamber[1]).toEqual(r.stock[1]);
      expect(r.ledger.filter((x) => x.matchKey.includes("interact"))).toEqual([]);
    }, T);

    it("071-90 E-17.2 a new event after consent out settles with {} on both arms and sends nothing", async () => {
      const r = await pair("E-17.2", "s6-out", { stockConfig: { defaultConsent: "pending" }, boot: { consentHold: null }, calls: [["setConsent", { consent: OUT }], ["sendEvent", { xdm: { eventType: PV } }], ["sendEvent", { xdm: { eventType: PV } }]] });
      expect(r.stock[1]).toEqual({ ok: {} });
      expect(r.stock[2]).toEqual({ ok: {} });
      // E-17.2: a new event after consent out (twice) resolves `{}` on stock and on the chamber, and no interact request leaves on either arm.
      expect(r.chamber[1]).toEqual(r.stock[1]);
      expect(r.chamber[2]).toEqual(r.stock[2]);
      expect(r.ledger.filter((x) => x.matchKey.includes("interact"))).toEqual([]);
    }, T);

    it("071-90 E-17 control: an event sent while consent is in still carries its interact result (the {} is for declined consent only)", async () => {
      const r = await pair("E-17.control", "s6-in", { stockConfig: { defaultConsent: "pending" }, boot: { consentHold: null }, calls: [["setConsent", { consent: IN }], ["sendEvent", { xdm: { eventType: PV } }]] });
      expect(r.stock[1].ok).toHaveProperty("propositions");
      expect(r.chamber[1].ok).toHaveProperty("propositions");
      expect(r.ledger.filter((x) => x.arm === "chamber" && x.matchKey.includes("interact")).length).toBe(1);
    }, T);
  });

  describe("S-12.4: a beacon send processes no response", () => {
    it("071-90 S-12.4 the served 204 of a beacon send is dropped: both arms resolve the beacon at once and the chamber relays no response", async () => {
      const r = await pair("S-12.4", "s10-base", { stockConfig: { defaultConsent: "pending", thirdPartyCookiesEnabled: false }, boot: { consentHold: null, thirdPartyCookiesEnabled: false }, calls: [["setConsent", { consent: IN }], ["sendEvent", { xdm: { eventType: PV } }], ["sendEvent", { xdm: { eventType: PV }, documentUnloading: true }]] });
      // S-12.4: the unload send resolves at once on both arms, the beacon reaches /collect on both arms, and the chamber's served 204 is not relayed back (no response is processed).
      // Residual (not this row, not fixed here): stock's beacon result has no `decisions` key; the chamber's carries `decisions: []`.
      expect(r.stock[2]).toEqual({ ok: { destinations: [], propositions: [] } });
      expect(r.chamber[2]).toEqual({ ok: { decisions: [], destinations: [], propositions: [] } });
      expect(r.ledger.filter((x) => x.matchKey.includes("collect")).map((x) => x.arm).sort()).toEqual(["chamber", "stock"]);
      expect(r.chamberObserved.filter((x) => x.beacon === true).length).toBe(1);
      // S-12.4: the chamber relays no response for the beacon, so only the non-beacon requests have one.
      expect(r.chamberResponses.length).toBe(r.chamberObserved.filter((x) => x.beacon !== true).length);
    }, T);
  });
});
