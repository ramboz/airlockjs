// Spec 071-101: per-call `mergeId` on sendEvent (SR-04.4) and a local `edgeConfigOverrides` on setConsent (SR-12.4), replayed through the ADR-0073
// local receiving sink: stock Alloy 2.31.1 on the main thread against the REAL chamber, both in real Chromium; every Edge request of both arms
// is answered from a recorded body. Gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run. Each anchored assertion
// carries its row ID within two lines (R56-6).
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
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
const GLOBAL = { unknownKey: { nested: true }, another: 1 };
const LOCAL = { another: 2, extra: { deep: [1] } };
const MERGED = { unknownKey: { nested: true }, another: 2, extra: { deep: [1] } };

describe.runIf(real)("071-101 per-call mergeId and setConsent edgeConfigOverrides (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-101", ledger, EVIDENCE_DIR);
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
      window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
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
            // The page's `alloy(cmd, opts)` is the command bridge over the handle; the per-call fields are the bridge's to forward.
            const alloy = window.__alloy101 || (window.__alloy101 = window.AirlockEds.createAlloyCommandBridge(window.__handle));
            const v = await alloy(cmd, opts);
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


  const send = async (row, options, bootOptions = {}) => {
    const sink = await open(row, "s1-base");
    const calls = [["sendEvent", options]];
    const stock = await stockArm(sink, "s1-base", {}, calls);
    const chamber = await chamberArm(sink, "s1-base", { consentHold: false, ...bootOptions }, calls);
    bothSeen(sink);
    const [s] = wire(stock, /\/v1\/interact\?/);
    const [c] = wire(chamber, /\/v1\/interact\?/);
    return { s: JSON.parse(s), c: JSON.parse(c), sText: s, cText: c };
  };
  const consent = async (row, { stockConfig = {}, boot = {}, opts }) => {
    const sink = await open(row, "s6-in");
    const calls = [["setConsent", opts]];
    const stock = await stockArm(sink, "s6-in", { defaultConsent: "pending", ...stockConfig }, calls);
    const chamber = await chamberArm(sink, "s6-in", { consentHold: null, ...boot }, calls);
    bothSeen(sink);
    return { s: JSON.parse(wire(stock, /\/privacy\/set-consent/)[0]), c: JSON.parse(wire(chamber, /\/privacy\/set-consent/)[0]), diag: chamber.diagnostics };
  };

  it("071-101 SR-04.4 sendEvent mergeId reaches the request as events[0].xdm.eventMergeId, the same as stock", async () => {
    const id = "5b7a2d3e-8f0e-4c7a-9a55-0d5c6f2a9e11";
    const { s, c, sText, cText } = await send("SR-04.4", { xdm: { eventType: PV }, mergeId: id });
    // SR-04.4: stock carries the id as xdm.eventMergeId; the chamber request carries the same id and the whole bodies agree.
    expect(s.events[0].xdm.eventMergeId).toBe(id);
    expect(c.events[0].xdm.eventMergeId).toBe(id);
    expect(diffBodies(cText, sText)).toEqual([]);
  }, T);

  it("071-101 SR-12.4 a local setConsent edgeConfigOverrides reaches meta.configOverrides, the same as stock, under the host opt-in", async () => {
    const { s, c } = await consent("SR-12.4", { boot: { allowEdgeConfigOverrides: true }, opts: { consent: IN, edgeConfigOverrides: LOCAL } });
    // SR-12.4: stock puts the local override on the consent request meta; the chamber with the host opt-in sends the same object.
    expect(s.meta.configOverrides).toEqual(LOCAL);
    expect(c.meta.configOverrides).toEqual(s.meta.configOverrides);
  }, T);

  it("071-101 SR-12.4 without the host opt-in the setConsent edgeConfigOverrides is dropped (default unchanged)", async () => {
    const { s, c, diag } = await consent("SR-12.4", { opts: { consent: IN, edgeConfigOverrides: LOCAL } });
    // SR-12.4: stock sends the override; the default chamber (no allowEdgeConfigOverrides) carries none and says why.
    expect(s.meta.configOverrides).toEqual(LOCAL);
    expect(c.meta && c.meta.configOverrides).toBeUndefined();
    const d = diag.filter((x) => x.kind === "unsupported-option" && x.option === "edgeConfigOverrides");
    expect(d).toHaveLength(1);
    expect(d[0].keys).toEqual(["another", "extra"]);
  }, T);

  it("071-101 SR-12.4 a host allow-list array carries only the listed keys and diagnoses the rest", async () => {
    const { c, diag } = await consent("SR-12.4", { boot: { allowEdgeConfigOverrides: ["another"] }, opts: { consent: IN, edgeConfigOverrides: LOCAL } });
    expect(c.meta.configOverrides).toEqual({ another: 2 });
    const d = diag.filter((x) => x.kind === "unsupported-option" && x.option === "edgeConfigOverrides");
    expect(d).toHaveLength(1);
    expect(d[0].keys).toEqual(["extra"]);
  }, T);

  it("071-101 SR-35.2 (precedence, as 071-97) a local setConsent override wins per top-level key over the global one on both arms", async () => {
    const g = { edgeConfigOverrides: GLOBAL };
    const { s, c } = await consent("SR-35.2", { stockConfig: g, boot: { ...g, allowEdgeConfigOverrides: true }, opts: { consent: IN, edgeConfigOverrides: LOCAL } });
    // SR-35.2: shallow replace per key, no deep merge, on the consent request of stock and of the chamber.
    expect(s.meta.configOverrides).toEqual(MERGED);
    expect(c.meta.configOverrides).toEqual(MERGED);
  }, T);
});
