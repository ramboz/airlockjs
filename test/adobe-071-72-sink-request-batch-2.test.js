// Spec 071-72 (ADR-0073 batch 2): request-side rows replayed through the local receiving sink, stock Alloy 2.31.1 on the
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

describe("071-72 the sink is bound into the guard evidence hash", () => {
  it("071-72 binding: test/helpers/airlock-sink.js is a guard file, so a changed sink invalidates the evidence", () => {
    expect(GUARD_FILES).toContain("test/helpers/airlock-sink.js");
    expect(computeBindings(process.cwd(), []).guardSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe.runIf(real)("071-72 sink request batch 2 (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-72", ledger, EVIDENCE_DIR);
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

  const pairOn = async (row, fixture, { stockConfig = {}, boot = { consentHold: false }, calls, headHtml, extraCookies }) => {
    const sink = await open(row, fixture);
    const common = { headHtml, extraCookies };
    const stock = await replayFixture(browser, fixture, { ...common, boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, stockConfig, calls) });
    const chamber = await replayFixture(browser, fixture, { ...common, event: null, bootOptions: boot, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
    bothSeen(sink);
    return { sink, stock, chamber };
  };
  const interactOf = (r) => JSON.parse(wire(r, /\/v1\/interact\?/)[0]);

  describe("SR-30 required contexts", () => {
    it("071-72 SR-30.7 timestamp and implementationDetails are collected whatever context is listed, the same as stock", async () => {
      const bodies = [];
      for (const context of [["device"], ["web"], []]) {
        const { stock, chamber } = await pairOn("SR-30.7", "s1-base", { stockConfig: { context }, boot: { consentHold: false, context }, calls: [["sendEvent", { xdm: { eventType: PV } }]] });
        const [sText] = wire(stock, /\/v1\/interact\?/);
        const [cText] = wire(chamber, /\/v1\/interact\?/);
        bodies.push({ context, s: JSON.parse(sText), c: JSON.parse(cText), sText, cText });
      }
      for (const { context, s, c, sText, cText } of bodies) {
        // SR-30.7: with context ${JSON.stringify(context)} both requests still carry xdm.timestamp and xdm.implementationDetails, and the whole bodies agree.
        for (const b of [s, c]) {
          expect(b.events[0].xdm.timestamp).toBeTypeOf("string");
          expect(b.events[0].xdm.implementationDetails.name).toBeTypeOf("string");
        }
        // SR-30.7: the details block is stock's.
        expect(c.events[0].xdm.implementationDetails).toEqual(s.events[0].xdm.implementationDetails);
        expect(diffBodies(cText, sText)).toEqual([]);
      }
      // A list without device leaves device out on both wires, so the required groups are not just "everything".
      const web = bodies.find((b) => b.context[0] === "web");
      expect(web.s.events[0].xdm.device).toBeUndefined();
      expect(web.c.events[0].xdm.device).toBeUndefined();
    }, T);
  });

  describe("SR-11 appendIdentityToUrl", () => {
    it("071-72 SR-11.2 the identity parameter is joined with ?, & or nothing (bare ?), and the fragment stays after it, the same as stock", async () => {
      const urls = ["https://d.example/p", "https://d.example/p?x=1", "https://d.example/p?", "https://d.example/p#frag", "https://d.example/p?x=1#frag"];
      const calls = [["sendEvent", { xdm: { eventType: PV } }], ...urls.map((url) => ["appendIdentityToUrl", { url }])];
      const { stock, chamber } = await pairOn("SR-11.2", "s1-base", { calls });
      const norm = (r) => r.results.run.slice(1).map((x) => x.ok.url.replace(/TS%3D\d+/, "TS%3DT"));
      const s = norm(stock);
      const c = norm(chamber);
      // SR-11.2: for each URL shape both arms return the same URL; the separator and the fragment position are stock's.
      expect(s).toEqual([
        expect.stringMatching(/^https:\/\/d\.example\/p\?adobe_mc=/),
        expect.stringMatching(/^https:\/\/d\.example\/p\?x=1&adobe_mc=/),
        expect.stringMatching(/^https:\/\/d\.example\/p\?adobe_mc=[^?&#]+$/),
        expect.stringMatching(/^https:\/\/d\.example\/p\?adobe_mc=[^#]+#frag$/),
        expect.stringMatching(/^https:\/\/d\.example\/p\?x=1&adobe_mc=[^#]+#frag$/),
      ]);
      // SR-11.2: both arms agree.
      expect(c).toEqual(s);
    }, T);
  });

  describe("SR-12 consent gate", () => {
    it("071-72 SR-12.5 no other egress leaves while setConsent is in flight, the same as stock", async () => {
      const sink = await open("SR-12.5", "s6-in");
      const times = { stock: [], chamber: [] };
      const timed = (arm) => async (req) => {
        const start = Date.now();
        const isConsent = /set-consent/.test(req.url());
        if (isConsent) await new Promise((r) => setTimeout(r, 600));
        const out = await respondFrom(sink, arm)(req);
        times[arm].push({ kind: isConsent ? "consent" : "interact", start, end: Date.now() });
        return out;
      };
      const calls = [["setConsent", { consent: IN }], ["sendEvent", { xdm: { eventType: PV } }]];
      // setConsent and sendEvent are issued together (not awaited in turn), as a page does.
      const both = (page, run) => run(page);
      const stock = await replayFixture(browser, "s6-in", { boot: false, event: null, respond: timed("stock"), run: (page) => both(page, () => page.evaluate(async ({ calls }) => {
        window.__alloyNS = ["stockAlloy"];
        window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
        window.stockAlloy.q = [];
        await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
        window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false });
        return Promise.all(calls.map(([cmd, opts]) => window.stockAlloy(cmd, opts).then(() => "ok", (e) => String(e && e.message))));
      }, { calls })) });
      const chamber = await replayFixture(browser, "s6-in", { event: null, bootOptions: { consentHold: null, defaultConsent: "in" }, respond: timed("chamber"), run: (page) => page.evaluate(async ({ consent }) => {
        const h = window.__handle;
        return Promise.all([h.setAdobeConsent(consent, {}), h.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews" } })].map((p) => p.then(() => "ok", (e) => String(e && e.message))));
      }, { consent: IN }) });
      bothSeen(sink);
      for (const [arm, r] of [["stock", stock], ["chamber", chamber]]) {
        const consent = times[arm].find((t) => t.kind === "consent");
        const interact = times[arm].find((t) => t.kind === "interact");
        // SR-12.5: the interact request is issued only after the (delayed) consent response, on both arms, and both calls resolve.
        expect(consent.end - consent.start).toBeGreaterThanOrEqual(550);
        expect(interact.start).toBeGreaterThanOrEqual(consent.end);
        expect(r.results.run).toEqual(["ok", "ok"]);
      }
      expect(wire(stock, /.*/).length).toBe(wire(chamber, /.*/).length);
    }, T);

    it("071-72 SR-12.6 (NOT accepted: no recording shows the queue-empty cookie re-read) a stored consent cookie without the consent request is honored only with the identity cookie", async () => {
      const host = new URL(loadFixtureFile("s6-in").data.manifest.input_state.url).hostname;
      const cookie = (k, value) => ({ name: `kndctr_908936ED5D35CC220A495CD4_AdobeOrg_${k}`, value, domain: host });
      const { stock, chamber } = await pairOn("SR-12.6", "s6-in", { stockConfig: { defaultConsent: "pending" }, boot: { consentHold: null }, calls: [["setConsent", { consent: IN }]], extraCookies: [cookie("consent", "general=in")] });
      // SR-12.6: with only the consent cookie both arms still send the consent request (the cookie is not applied); the re-read after an empty queue is not recorded, which is why the row stays open.
      expect(wire(stock, /\/privacy\/set-consent/)).toHaveLength(1);
      expect(wire(chamber, /\/privacy\/set-consent/)).toHaveLength(1);
    }, T);
  });

  describe("S-04 consent hash store", () => {
    const KEY = "com.adobe.alloy.908936ED5D35CC220A495CD4_AdobeOrg.consentHashes.Adobe.2.0";
    const readHash = (page) => page.evaluate((k) => localStorage.getItem(k), KEY);
    const withHash = (run) => async (page) => { const out = await run(page); return { out, hash: await readHash(page) }; };

    it("071-72 S-04.5 a setConsent whose consent matches the stored hash sends no request, the same as stock", async () => {
      const sink = await open("S-04.5", "s6-in");
      const calls = [["setConsent", { consent: IN }], ["setConsent", { consent: IN }]];
      const mark = (page) => page.evaluate(() => 0);
      const stock = await replayFixture(browser, "s6-in", { boot: false, event: null, respond: respondFrom(sink, "stock"), run: async (page) => { const out = await stockRun(page, { defaultConsent: "pending" }, calls); return { out, hash: await readHash(page) }; } });
      const chamber = await replayFixture(browser, "s6-in", { event: null, bootOptions: { consentHold: null }, respond: respondFrom(sink, "chamber"), run: async (page) => { const out = await chamberRun(page, calls); await mark(page); return { out, hash: await readHash(page) }; } });
      bothSeen(sink);
      // S-04.5: the first setConsent sends one consent request on each arm and stores the hash; the repeat with the same consent sends none, so each arm sent exactly one.
      expect(wire(stock, /\/privacy\/set-consent/)).toHaveLength(1);
      expect(wire(chamber, /\/privacy\/set-consent/)).toHaveLength(1);
      expect(stock.results.run.hash).toBe("eddc028c");
      expect(chamber.results.run.hash).toBe(stock.results.run.hash);
      expect(stock.results.run.out.every((x) => x.ok !== undefined)).toBe(true);
      expect(chamber.results.run.out.every((x) => x.ok !== undefined)).toBe(true);
    }, T);

    it("071-72 S-04.4 (NOT accepted: only the Adobe.2.0 key is recorded) after a successful setConsent the hash for Adobe.2.0 is stored, as stock does", async () => {
      const sink = await open("S-04.4", "s6-in");
      const calls = [["setConsent", { consent: IN }]];
      const stock = await replayFixture(browser, "s6-in", { boot: false, event: null, respond: respondFrom(sink, "stock"), run: withHash((page) => stockRun(page, { defaultConsent: "pending" }, calls)) });
      const chamber = await replayFixture(browser, "s6-in", { event: null, bootOptions: { consentHold: null }, respond: respondFrom(sink, "chamber"), run: withHash((page) => chamberRun(page, calls)) });
      bothSeen(sink);
      // S-04.4: both arms store the one recorded key's hash; a second standard or version has no recorded consent exchange, which is why the row stays open.
      expect(stock.results.run.hash).toBe("eddc028c");
      expect(chamber.results.run.hash).toBe(stock.results.run.hash);
    }, T);
  });

  describe("SR-10 getIdentity", () => {
    it("071-72 SR-10.1 (NOT accepted: the null clause is not recorded) getIdentity keys the result by each requested namespace", async () => {
      const calls = [["sendEvent", { xdm: { eventType: PV } }], ["getIdentity", { namespaces: ["ECID", "CORE"] }], ["getIdentity", { namespaces: ["CORE"] }]];
      const { stock, chamber } = await pairOn("SR-10.1", "s1-base", { calls });
      const s = stock.results.run.slice(1);
      const c = chamber.results.run.slice(1);
      // SR-10.1: both arms return only the requested namespaces; no recording lacks a namespace, so the null clause is unproven and the row stays open.
      expect(Object.keys(s[0].ok.identity)).toEqual(["ECID", "CORE"]);
      expect(Object.keys(s[1].ok.identity)).toEqual(["CORE"]);
      expect(c).toEqual(s);
    }, T);
  });

  describe("SR-27 consent precedence", () => {
    it("071-72 SR-27.2 (NOT accepted: only the cookie-out direction is servable) a stored consent cookie of out beats defaultConsent in, so neither arm sends the event", async () => {
      const host = new URL(loadFixtureFile("s6-in").data.manifest.input_state.url).hostname;
      const ck = (k, value) => ({ name: `kndctr_908936ED5D35CC220A495CD4_AdobeOrg_${k}`, value, domain: host });
      const idc = "CiY1OTkzNjkyNDYzNjkyNDAwMTY3MzgzMzAzOTE2NTQzODA5Mzk0NVISCO_qhqWfNBABGAEqA09SMjAA8AHv6oalnzQ=";
      const { stock, chamber } = await pairOn("SR-27.2", "s6-in", { stockConfig: { defaultConsent: "in" }, boot: { consentHold: null, defaultConsent: "in" }, calls: [["sendEvent", { xdm: { eventType: PV } }]], extraCookies: [ck("identity", idc), ck("consent", "general=out")] });
      // SR-27.2: with the cookie out and the default in, both arms send no request; the opposite direction (cookie in, default out) needs a recorded consent exchange on the or2 host, which no recording has, so the row stays open.
      expect(wire(stock, /\/v1\/interact\?/)).toHaveLength(0);
      expect(wire(chamber, /\/v1\/interact\?/)).toHaveLength(0);
    }, T);
  });
});
