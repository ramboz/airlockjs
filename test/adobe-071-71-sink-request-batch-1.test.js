// Spec 071-71 (ADR-0073 batch 1): request-side rows replayed through the local receiving sink, stock Alloy 2.31.1 on the
// main thread (the reference arm) against the REAL chamber, both in real Chromium. Every Edge request of both arms goes
// through the sink (recorded bytes, in recording order, a refusal fails the run); each row compares the two requests the
// sink saw on the row's whole defining clause. Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and
// counted only from the guarded offline run (vitest.offline.config.js). Each anchored assertion carries its row ID
// within two lines (R56-6). Rows marked NOT accepted pin why they stay open.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { diffBodies, replayFixture } from "../rig/adobe-b1-replay.mjs";
import { GUARD_FILES, EVIDENCE_DIR, computeBindings } from "./helpers/offline-evidence.js";
import { createSink, loadFixtureFile, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];

describe("071-71 the sink is bound into the guard evidence hash", () => {
  it("071-71 binding: test/helpers/airlock-sink.js is a guard file, so a changed sink invalidates the evidence", () => {
    expect(GUARD_FILES).toContain("test/helpers/airlock-sink.js");
    expect(computeBindings(process.cwd(), []).guardSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe.runIf(real)("071-71 sink request batch 1 (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-71", ledger, EVIDENCE_DIR);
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

  describe("SR-04: sendEvent options", () => {
    const send = async (row, options, bootOptions = {}) => {
      const sink = await open(row, "s1-base");
      const calls = [["sendEvent", options]];
      const stock = await stockArm(sink, "s1-base", {}, calls);
      const chamber = await chamberArm(sink, "s1-base", { consentHold: false, ...bootOptions }, calls);
      bothSeen(sink);
      const [s] = wire(stock, /\/v1\/interact\?/);
      const [c] = wire(chamber, /\/v1\/interact\?/);
      return { sink, s: JSON.parse(s), c: JSON.parse(c), sText: s, cText: c };
    };

    it("071-71 SR-04.2 sendEvent data reaches the request as events[0].data, the same as stock", async () => {
      const data = { siteSection: "news", nested: { a: 1, list: ["x", "y"] } };
      const { s, c, sText, cText } = await send("SR-04.2", { xdm: { eventType: PV }, data });
      // SR-04.2: the request carries the page's data object, identical on the stock and the chamber wire, and the whole bodies agree.
      expect(s.events[0].data).toEqual(data);
      expect(c.events[0].data).toEqual(s.events[0].data);
      expect(diffBodies(cText, sText)).toEqual([]);
    }, T);

    it("071-71 SR-04.3 sendEvent type reaches the request as events[0].xdm.eventType, the same as stock", async () => {
      const { s, c, sText, cText } = await send("SR-04.3", { type: PV });
      // SR-04.3: with no xdm.eventType, the type option becomes the event type on both wires, and the whole bodies agree.
      expect(s.events[0].xdm.eventType).toBe(PV);
      expect(c.events[0].xdm.eventType).toBe(s.events[0].xdm.eventType);
      expect(diffBodies(cText, sText)).toEqual([]);
    }, T);

    it("071-71 SR-04.4 (NOT accepted: mergeId is validated, not forwarded) stock puts mergeId on the request as xdm.eventMergeId; the chamber request does not", async () => {
      const id = "5b7a2d3e-8f0e-4c7a-9a55-0d5c6f2a9e11";
      const { s, c } = await send("SR-04.4", { xdm: { eventType: PV }, mergeId: id });
      // SR-04.4: stock carries it; the airlock's request has no eventMergeId, which is why the row stays open.
      expect(s.events[0].xdm.eventMergeId).toBe(id);
      expect(c.events[0].xdm.eventMergeId).toBeUndefined();
    }, T);
  });

  describe("SR-12: setConsent identityMap", () => {
    it("071-71 SR-12.3 each setConsent identityMap entry is added to the consent request as an identity, the same as stock", async () => {
      const identityMap = { email: [{ id: "user@example.com", authenticatedState: "authenticated", primary: true }], crmId: [{ id: "c-42", authenticatedState: "ambiguous" }] };
      const sink = await open("SR-12.3", "s6-in");
      const calls = [["setConsent", { consent: IN, identityMap }]];
      const stock = await stockArm(sink, "s6-in", { defaultConsent: "pending" }, [["setConsent", { consent: IN, identityMap }]]);
      const chamber = await chamberArm(sink, "s6-in", { consentHold: null }, calls);
      bothSeen(sink);
      const s = JSON.parse(wire(stock, /\/privacy\/set-consent/)[0]);
      const c = JSON.parse(wire(chamber, /\/privacy\/set-consent/)[0]);
      // SR-12.3: both consent requests carry every passed entry under identityMap, and the two requests agree on the whole body.
      for (const [ns, entries] of Object.entries(identityMap)) expect(s.identityMap[ns]).toEqual(expect.arrayContaining(entries));
      expect(c.identityMap).toEqual(s.identityMap);
      expect(diffBodies(JSON.stringify(c), JSON.stringify(s))).toEqual([]);
    }, T);
  });

  describe("S-04: consent hash store", () => {
    const KEY = "com.adobe.alloy.908936ED5D35CC220A495CD4_AdobeOrg.consentHashes.Adobe.2.0";
    const HASH = "eddc028c"; // what stock stores for the Adobe 2.0 `collect: y` consent used below
    const seed = `<script>localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(HASH)});</script>`;
    const COOKIES = (host) => ["identity", "consent"].map((k) => ({ name: `kndctr_908936ED5D35CC220A495CD4_AdobeOrg_${k}`, value: k === "identity" ? "CiY1OTkzNjkyNDYzNjkyNDAwMTY3MzgzMzAzOTE2NTQzODA5Mzk0NVISCO_qhqWfNBABGAEqA09SMjAA8AHv6oalnzQ=" : "general=in", domain: host }));
    const consentRequests = async (extraCookies) => {
      const sink = await open("S-04.3", "s6-in");
      const host = new URL(loadFixtureFile("s6-in").data.manifest.input_state.url).hostname;
      const calls = [["setConsent", { consent: IN }]];
      const common = { headHtml: seed, extraCookies: extraCookies ? COOKIES(host) : [] };
      const stock = await replayFixture(browser, "s6-in", { ...common, boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, { defaultConsent: "pending" }, calls) });
      const chamber = await replayFixture(browser, "s6-in", { ...common, event: null, bootOptions: { consentHold: null }, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
      sink.assertNoRefusals();
      sink.assertReceipt();
      return { stock: wire(stock, /\/privacy\/set-consent/), chamber: wire(chamber, /\/privacy\/set-consent/) };
    };

    it("071-71 S-04.3 (NOT accepted: the chamber keeps the stale hash) with both cookies missing stock clears the stored consent hash and sends the consent again; the chamber sends nothing", async () => {
      const missing = await consentRequests(false);
      // S-04.3: stock sends the consent request despite a stale equal hash (the store is cleared at start); the chamber sends none, which is why the row stays open.
      expect(missing.stock).toHaveLength(1);
      expect(missing.chamber).toHaveLength(0);
      // With both cookies present the store is kept and neither arm sends.
      const present = await consentRequests(true);
      expect(present.stock).toHaveLength(0);
      expect(present.chamber).toHaveLength(0);
    }, T);
  });

  describe("SR-30: context", () => {
    it("071-71 SR-30.8 a default context group left out of an explicit context list is not collected, the same as stock", async () => {
      const sink = await open("SR-30.8", "s1-base");
      const calls = [["sendEvent", { xdm: { eventType: PV } }]];
      const stock = await stockArm(sink, "s1-base", { context: ["web"] }, calls);
      const chamber = await chamberArm(sink, "s1-base", { consentHold: false, context: ["web"] }, calls);
      bothSeen(sink);
      const s = JSON.parse(wire(stock, /\/v1\/interact\?/)[0]);
      const c = JSON.parse(wire(chamber, /\/v1\/interact\?/)[0]);
      // SR-30.8: with context ["web"], neither request carries device, environment or placeContext, and the whole bodies agree.
      for (const left of ["device", "environment", "placeContext"]) {
        expect(s.events[0].xdm[left]).toBeUndefined();
        expect(c.events[0].xdm[left]).toBeUndefined();
      }
      expect(s.events[0].xdm.web).toBeDefined();
      expect(c.events[0].xdm.web).toBeDefined();
      expect(diffBodies(JSON.stringify(c), JSON.stringify(s))).toEqual([]);
    }, T);
  });

  describe("SR-30 opt-in context and SR-41 authoring mode", () => {
    // Both arms send one event through the sink; `pre` runs in the page first (a location change).
    const pair = async (row, context, pre, fixture = "s1-base") => {
      const sink = await open(row, fixture);
      const calls = [["sendEvent", { xdm: { eventType: PV } }]];
      const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: async (page) => { if (pre) await page.evaluate(pre); return stockRun(page, { context }, calls); } });
      const chamber = await replayFixture(browser, fixture, { event: null, bootOptions: { consentHold: false, context }, respond: respondFrom(sink, "chamber"), run: async (page) => { if (pre) await page.evaluate(pre); return chamberRun(page, calls); } });
      bothSeen(sink);
      const [sText] = wire(stock, /\/v1\/interact\?/);
      const [cText] = wire(chamber, /\/v1\/interact\?/);
      return { s: JSON.parse(sText), c: JSON.parse(cText), sText, cText };
    };
    const HINTS = (b) => b.events[0].xdm.environment?.browserDetails?.userAgentClientHints;
    const REFERRER = (b) => b.events[0].data?.__adobe?.analytics?.referrer;

    it("071-71 SR-30.5 highEntropyUserAgentHints are collected only when listed in context, the same as stock", async () => {
      const listed = await pair("SR-30.5", ["web", "highEntropyUserAgentHints"]);
      const unlisted = await pair("SR-30.5", ["web"]);
      // SR-30.5: listed, both requests carry the hints and the whole bodies agree; not listed, neither carries them.
      expect(HINTS(listed.s)).toBeDefined();
      expect(HINTS(listed.c)).toEqual(HINTS(listed.s));
      expect(diffBodies(listed.cText, listed.sText)).toEqual([]);
      expect(HINTS(unlisted.s)).toBeUndefined();
      expect(HINTS(unlisted.c)).toBeUndefined();
    }, T);

    it("071-71 SR-30.6 (NOT accepted: the chamber collects the referrer only when web is also listed) oneTimeAnalyticsReferrer matches stock with web listed, diverges without it", async () => {
      const withWeb = await pair("SR-30.6", ["web", "oneTimeAnalyticsReferrer"], null, "s1-referrer");
      const alone = await pair("SR-30.6", ["oneTimeAnalyticsReferrer"], null, "s1-referrer");
      // SR-30.6: with web listed both requests carry the recorded referrer and agree; without web stock still sends it and the airlock request does not, which is why the row stays open.
      expect(REFERRER(withWeb.s)).toBe("https://referrer.example/start");
      expect(REFERRER(withWeb.c)).toEqual(REFERRER(withWeb.s));
      expect(diffBodies(withWeb.cText, withWeb.sText)).toEqual([]);
      expect(REFERRER(alone.s)).toBe("https://referrer.example/start");
      expect(REFERRER(alone.c)).toBeUndefined();
    }, T);

    it("071-71 SR-41.6 (NOT accepted: only the request half is checked) in authoring mode the request disables personalization (query.personalization.enabled false), the same as stock", async () => {
      const authoring = await pair("SR-41.6", ["web"], () => history.pushState({}, "", "/?adobe_authoring_enabled=true"));
      const normal = await pair("SR-41.6", ["web"]);
      // SR-41.6: with adobe_authoring_enabled in the page URL both requests send personalization enabled:false and agree on the whole body; without it neither does.
      expect(authoring.s.events[0].query.personalization).toEqual({ enabled: false });
      expect(authoring.c.events[0].query.personalization).toEqual({ enabled: false });
      expect(diffBodies(authoring.cText, authoring.sText)).toEqual([]);
      expect(normal.s.events[0].query.personalization.enabled).toBeUndefined();
      expect(normal.c.events[0].query.personalization.enabled).toBeUndefined();
    }, T);
  });
});
