// Spec 071-110 (subscribeRulesetItems on recorded responses): stock Alloy 2.31.1 on the main thread (the reference arm)
// against the REAL chamber, both in real Chromium, every Edge request of both arms answered by the ADR-0073 sink from the
// recorded s1-base bytes (zero outbound, no synthetic response). Gated like the other real-browser tests
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run (vitest.offline.config.js). Each anchored
// assertion carries its row ID within two lines (R56-6). Rows marked NOT accepted pin why they stay open.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { GUARD_FILES, EVIDENCE_DIR, computeBindings } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const FIXTURE = "s1-base";

describe("071-110 the sink is bound into the guard evidence hash", () => {
  it("071-110 binding: test/helpers/airlock-sink.js is a guard file, so a changed sink invalidates the evidence", () => {
    expect(GUARD_FILES).toContain("test/helpers/airlock-sink.js");
    expect(computeBindings(process.cwd(), []).guardSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

// The scenario body runs inside the page against `api` ({ subscribe(opts), send() }) and returns a JSON log.
const SCENARIOS = {
  unsubscribe: `
    const log = { calls: { a: 0, b: 0 }, order: [] };
    const a = await api.subscribe({ callback: () => { log.calls.a++; } });
    const b = await api.subscribe({ callback: () => { log.calls.b++; } });
    log.keys = Object.keys(a);
    log.aType = typeof a.unsubscribe;
    log.afterSubscribe = { ...log.calls };
    log.first = a.unsubscribe();
    log.second = a.unsubscribe();
    await api.send();
    log.afterSend = { ...log.calls };
    b.unsubscribe();
    return log;`,
  replay: `
    const log = { order: [], late: [], early: [] };
    await api.subscribe({ callback: function (p, h) { log.early.push({ p: JSON.parse(JSON.stringify(p)), n: arguments.length, h: typeof h }); log.order.push("early"); } });
    log.beforeSend = log.early.length;
    await api.send();
    log.order.push("sent");
    log.afterSend = log.early.length;
    await api.subscribe({ callback: function (p, h) { log.late.push({ p: JSON.parse(JSON.stringify(p)), n: arguments.length, h: typeof h }); log.order.push("late"); } });
    log.afterLate = log.late.length;
    return log;`,
  timing: `
    const log = { order: [] };
    await api.subscribe({ callback: () => { log.order.push("callback"); } });
    await api.send();
    log.order.push("resolved");
    return log;`,
  filters: `
    const log = { calls: {}, args: {} };
    const opts = { none: {}, surfaces: { surfaces: ["web://example.com/#x"] }, emptySurfaces: { surfaces: [] }, schemas: { schemas: ["https://ns.adobe.com/personalization/html-content-item"] } };
    for (const [k, o] of Object.entries(opts)) {
      log.calls[k] = 0;
      await api.subscribe({ ...o, callback: function (p, h) { log.calls[k]++; log.args[k] = { p: JSON.parse(JSON.stringify(p)), n: arguments.length, h: typeof h }; } });
    }
    await api.send();
    return log;`,
};

describe.runIf(real)("071-110 subscribeRulesetItems (real Chromium, sink-served s1-base)", () => {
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
      writeSinkLedger("071-110", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  const respondFrom = (sink, arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const stockRun = (page, body) => page.evaluate(async (body) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false });
    const api = {
      subscribe: (o) => window.stockAlloy("subscribeRulesetItems", o),
      send: () => window.stockAlloy("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } }),
    };
    return new Function("api", `return (async () => { ${body} })();`)(api);
  }, body);
  const chamberRun = (page, body) => page.evaluate(async (body) => {
    const h = window.__handle;
    const api = {
      subscribe: (o) => h.subscribeRulesetItems(o),
      send: () => h.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews" } }),
    };
    return new Function("api", `return (async () => { ${body} })();`)(api);
  }, body);
  const pair = async (row, scenario) => {
    const sink = await createSink({ fixture: FIXTURE });
    sinks.push({ row, sink });
    const body = SCENARIOS[scenario];
    const stock = await replayFixture(browser, FIXTURE, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, body) });
    const chamber = await replayFixture(browser, FIXTURE, { event: null, bootOptions: { consentHold: false }, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, body) });
    return { stock: stock.results.run, chamber: chamber.results.run, ledger: sink.ledger().records };
  };
  const noRefusal = (r) => expect(r.ledger.filter((x) => x.outcome === "refused")).toEqual([]);

  describe("accepted rows", () => {
    it("071-110 SR-09.2 subscribeRulesetItems resolves exactly an unsubscribe function; calling it (twice) stops delivery to that subscriber only, on both arms", async () => {
      const r = await pair("SR-09.2", "unsubscribe");
      for (const arm of [r.stock, r.chamber]) {
        expect(arm.keys).toEqual(["unsubscribe"]);
        expect(arm.aType).toBe("function");
        expect(arm.afterSubscribe).toEqual({ a: 0, b: 0 });
        expect(arm.afterSend).toEqual({ a: 0, b: 1 });
      }
      // SR-09.2 chamber equals stock on the whole observable result
      expect(r.chamber).toEqual(r.stock);
      noRefusal(r);
    }, T);

    it("071-110 SR-09.4 a subscriber registered after an emission is replayed the last emission once at registration, and one registered before any emission is not called, on both arms", async () => {
      const r = await pair("SR-09.4", "replay");
      for (const arm of [r.stock, r.chamber]) {
        expect(arm.beforeSend).toBe(0);
        expect(arm.afterSend).toBe(1);
        expect(arm.afterLate).toBe(1);
        expect(arm.late[0].p).toEqual({ propositions: [] });
        expect(arm.order).toEqual(["early", "sent", "late"]);
      }
      // SR-09.4 chamber equals stock on the whole observable result
      expect(r.chamber).toEqual(r.stock);
      noRefusal(r);
    }, T);

    it("071-110 SR-09.6 with only the default boot (no personalization or onDecisions wiring) a subscriber is still called on a page-view send, on both arms", async () => {
      const r = await pair("SR-09.6", "replay");
      for (const arm of [r.stock, r.chamber]) {
        expect(arm.early).toHaveLength(1);
        expect(arm.early[0].p).toEqual({ propositions: [] });
      }
      // SR-09.6 chamber equals stock on the whole observable result
      expect(r.chamber.early).toEqual(r.stock.early);
      noRefusal(r);
    }, T);
  });

  describe("rows that stay open (pinned, not counted)", () => {
    it("071-110 SR-09.1 (NOT accepted: grouping, filtering and the collect helper need a recorded ruleset-item response, and s1-base carries none) each emission calls the subscriber once with a propositions object and a helper function on both arms", async () => {
      const r = await pair("SR-09.1", "filters");
      for (const arm of [r.stock, r.chamber]) {
        expect(arm.args.none).toEqual({ p: { propositions: [] }, n: 2, h: "function" });
      }
      expect(r.chamber.args.none).toEqual(r.stock.args.none);
      noRefusal(r);
    }, T);

    it("071-110 SR-09.3 (NOT accepted: with an empty emission a surfaces or schemas filter cannot be told from no filter) every filter variant is called once with an empty propositions list on both arms", async () => {
      const r = await pair("SR-09.3", "filters");
      expect(r.stock.calls).toEqual({ none: 1, surfaces: 1, emptySurfaces: 1, schemas: 1 });
      expect(r.chamber.calls).toEqual(r.stock.calls);
      expect(r.chamber.args).toEqual(r.stock.args);
      noRefusal(r);
    }, T);

    it("071-110 SR-09.5 (NOT accepted: only the order against the send promise is observable, not the response-handling pipeline the row defines) the subscriber runs before the send promise resolves on both arms", async () => {
      const r = await pair("SR-09.5", "timing");
      expect(r.stock.order).toEqual(["callback", "resolved"]);
      expect(r.chamber.order).toEqual(r.stock.order);
      noRefusal(r);
    }, T);
  });
});
