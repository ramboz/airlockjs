// Spec 071-123 (ADR-0073 sink, owner decision OD-14, owner-decision-c55-batch5-approval.md sha256 e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef):
// E-36.2 an ID-sync failure does not reject sendEvent. THE FAILURE IS BUILT BY THIS TEST, NOT RECORDED: in the s9-05 recording both ID-sync image
// hops (cm.everesttech.net/cm/dd, a 302 with no body, and dpm.demdex.net/ibs, a gif) succeeded live; the sink can never answer them, so this test opts the
// sink in (`idSyncFailure: true`) to abort exactly those two recorded hops. The opt-in is off by default and every other unmatched request still fails
// the run (ADR-0073 (b)); the unit tests below prove that. The browser test is gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`)
// and counted only from the guarded offline run (vitest.offline.config.js). Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, loadFixtureFile, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed, violations, clearViolations } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const FIXTURE = "s9-05";
const PV = "web.webpagedetails.pageViews";
const recorded = loadFixtureFile(FIXTURE).data.requests;
const CM = recorded.find((r) => new URL(r.url).hostname === "cm.everesttech.net");
const HOPS = ["cm.everesttech.net", "dpm.demdex.net"];
const IBS = recorded.find((r) => new URL(r.url).hostname === "dpm.demdex.net");

describe("071-123 the sink's ID-sync failure opt-in is off by default and narrow", () => {
  let sink;
  afterEach(async () => { await sink?.close(); sink = null; });
  const get = (url) => ({ method: "GET", url });

  it("071-123 E-36.2 by default the recorded ID-sync hops are still refused, and the refusal is a violation", async () => {
    sink = await createSink({ fixture: FIXTURE });
    // E-36.2: ADR-0073 (b) unchanged without the opt-in.
    for (const r of [CM, IBS]) {
      const out = await sink.handle(get(r.url));
      expect(out.outcome).toBe("refused");
      expect(out.reason).toBe("no-recorded-match");
    }
    expect(sink.refusals()).toHaveLength(2);
    expect(sink.ledger()).not.toHaveProperty("constructedFailures");
  });

  it("071-123 E-36.2 with the opt-in on, exactly the two recorded ID-sync hops are aborted and labelled constructed", async () => {
    sink = await createSink({ fixture: FIXTURE, idSyncFailure: true });
    // E-36.2: the same live query values are not needed; the recorded origin and path decide.
    const a = await sink.handle(get(CM.url));
    const b = await sink.handle(get(IBS.url));
    expect([a.outcome, b.outcome]).toEqual(["failure", "failure"]);
    const ledger = sink.ledger();
    expect(ledger.records.map((r) => r.outcome)).toEqual(["constructed-failure", "constructed-failure"]);
    expect(ledger.records.some((r) => r.outcome === "recorded-failure")).toBe(false);
    expect(ledger.constructedFailures).toBe(2);
    expect(ledger.refused).toBe(0);
    expect(sink.receipt().ok).toBe(true);
  });

  it("071-123 E-36.2 with the opt-in on, every other unmatched request is still refused and fails the run", async () => {
    sink = await createSink({ fixture: FIXTURE, idSyncFailure: true });
    const cases = [
      get("https://cm.everesttech.net/cm/other?d_uuid=1"),
      get("https://dpm.demdex.net/other:dpid=411"),
      { method: "POST", url: CM.url, body: "{}" },
      get("https://cm.everesttech.net.evil.example/cm/dd?d_uuid=1"),
      get("https://example.com/cm/dd?d_uuid=1"),
      { method: "POST", url: "https://adobedc.demdex.net/ee/v1/interact?configId=x&requestId=y", body: JSON.stringify({ events: [{ xdm: { eventType: "never.recorded" } }] }) },
      get("https://adobedc.demdex.net/ee/v1/interact?configId=x"),
    ];
    for (const c of cases) {
      const out = await sink.handle(c);
      expect(out.outcome, `${c.method} ${c.url}`).toBe("refused");
    }
    expect(sink.refusals()).toHaveLength(cases.length);
    expect(sink.assertNoRefusals).toThrow(/no-recorded-match/);
    // E-36.2: the refusal still reaches the guard through fulfillRoute (ADR-0073 (b)).
    const route = { request: () => ({ method: () => "GET", url: () => "https://cm.everesttech.net/cm/other", postData: () => null }), fulfill: async () => {}, abort: async () => {} };
    await sink.fulfillRoute(route);
    expect(violations().map((v) => v.kind)).toEqual(["no-recorded-match"]);
    clearViolations();
  });

  it("071-123 E-36.2 the opt-in does not apply to an ID-sync hop the fixture did not record", async () => {
    sink = await createSink({ fixture: "s6-in", idSyncFailure: true });
    const out = await sink.handle(get(CM.url));
    // E-36.2: s6-in recorded no ID-sync hop, so nothing is constructed for it.
    expect(out.outcome).toBe("refused");
  });
});

describe.runIf(real)("071-123 E-36.2 ID-sync failure does not reject sendEvent: stock versus the real chamber (real Chromium, sink-served, failure built by the test)", () => {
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
        constructedFailures: ledgers.reduce((n, l) => n + (l.ledger.constructedFailures || 0), 0),
        launchArgs: launchArgsUsed(),
        records: ledgers.flatMap(({ row, ledger: l }) => l.records.map((r) => ({ row, ...r }))),
      };
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeSinkLedger("071-123", ledger, EVIDENCE_DIR);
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

  it("071-123 E-36.2 sendEvent resolves on both arms while the recorded ID-sync hop is aborted (the failure is built by the test, not recorded)", async () => {
    const sink = await createSink({ fixture: FIXTURE, idSyncFailure: true });
    sinks.push({ row: "E-36.2", sink });
    const stock = await replayFixture(browser, FIXTURE, {
      boot: false, event: null, extraHosts: HOPS, respond: respondFrom(sink, "stock"),
      run: async (page) => {
        const r = await page.evaluate(async () => {
          window.__alloyNS = ["stockAlloy"];
          window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
          window.stockAlloy.q = [];
          await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
          window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false });
          return window.stockAlloy("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } }).then((v) => ({ ok: true, hasResult: !!v }), (e) => ({ err: String(e && e.message) }));
        });
        await page.waitForTimeout(1500);
        return r;
      },
    });
    const chamber = await replayFixture(browser, FIXTURE, {
      event: null, extraHosts: HOPS, bootOptions: { consentHold: false }, respond: respondFrom(sink, "chamber"),
      run: async (page) => {
        const r = await page.evaluate(async (type) => window.__handle.sendEvent({ xdm: { eventType: type } }).then((v) => ({ ok: true, hasResult: !!v }), (e) => ({ err: String(e && e.message) })), PV);
        await page.waitForTimeout(1500);
        return r;
      },
    });
    const ledger = sink.ledger();
    const hops = (arm) => ledger.records.filter((r) => r.arm === arm && r.outcome === "constructed-failure");
    // E-36.2: the hop failed on both arms, and sendEvent still resolved on both.
    expect(stock.results.run).toMatchObject({ ok: true });
    expect(chamber.results.run).toMatchObject({ ok: true });
    // Only cm/dd is requested (the ibs hop is its redirect target and is never issued once cm/dd fails): exactly that one failure per arm.
    expect(hops("stock").map((r) => r.intendedUrl)).toEqual(["https://cm.everesttech.net/cm/dd"]);
    expect(hops("chamber").map((r) => r.intendedUrl)).toEqual(["https://cm.everesttech.net/cm/dd"]);
    // E-36.2: nothing else was refused, so ADR-0073 (b) held for every other request of both arms.
    expect(ledger.refused).toBe(0);
    expect(ledger.records.filter((r) => r.outcome !== "served" && r.outcome !== "constructed-failure")).toEqual([]);
    sink.assertNoRefusals();
  }, T * 2);
});
