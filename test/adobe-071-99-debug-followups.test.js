// Spec 071-99: two rows made reachable by 071-85's debug relay, compared through the local receiving sink (ADR-0073): stock Alloy 2.31.1 on
// the main thread (the reference arm) against the REAL chamber, both in real Chromium, served only recorded bytes. SR-41.6 adds the logged
// authoring warning and the absence of personalization work to the request half 071-71 already matched; S-06 reads the page's session-storage
// debug key after `setDebug` true and false. Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the
// guarded offline run. Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { diffBodies, replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE_ON = join(ROOT_DIR, "rig/alloy-debug-on-config.js");
const AUTHORING_WARNING = /Rendering is disabled for authoring mode\./;

describe.runIf(real)("071-99 debug follow-ups (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-99", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  const respondFrom = (sink, arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  // Watches the page for style elements (the prehiding style) added while the calls run, and the session-storage debug key after each call.
  const WATCH = () => {
    window.__styleIds = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeName === "STYLE") window.__styleIds.push(n.id || "(no id)"); }).observe(document.documentElement, { childList: true, subtree: true });
  };
  const debugKeys = () => Object.keys(sessionStorage).filter((k) => /instance\.[^.]+\.debug$/.test(k)).map((k) => `${k.replace(/instance\.[^.]+\.debug$/, "instance.NAME.debug")}=${sessionStorage.getItem(k)}`);
  const stockRun = (page, config, calls) => page.evaluate(async ({ config, calls, watch, keys }) => {
    // eslint-disable-next-line no-new-func
    new Function(`(${watch})()`)();
    const readKeys = new Function(`return (${keys})()`);
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
    const out = [];
    for (const [cmd, opts] of calls) {
      const r = await window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
      out.push({ ...r, keys: readKeys(), styles: [...window.__styleIds] });
    }
    return out;
  }, { config, calls, watch: WATCH.toString(), keys: debugKeys.toString() });
  const chamberRun = (page, calls) => page.evaluate(async ({ calls, watch, keys }) => {
    new Function(`(${watch})()`)();
    const readKeys = new Function(`return (${keys})()`);
    const out = [];
    for (const [cmd, opts] of calls) {
      let r;
      try {
        const h = window.__handle;
        const v = cmd === "sendEvent" ? await h.sendEvent(opts) : await h.command(cmd, opts);
        r = { ok: JSON.parse(JSON.stringify(v ?? null)) };
      } catch (e) { r = { err: String(e && e.message) }; }
      out.push({ ...r, keys: readKeys(), styles: [...window.__styleIds] });
    }
    return out;
  }, { calls, watch: WATCH.toString(), keys: debugKeys.toString() });

  // One arm pair on the recorded `fixture`; `search` is appended to the page URL before the calls run.
  const pair = async (row, { fixture, stockConfig = {}, file = FILE_ON, bootOptions = {}, calls, search = "" }) => {
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    const pre = async (page) => { if (search) await page.evaluate((s) => history.pushState({}, "", s), search); };
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: async (page) => { await pre(page); return stockRun(page, { debugEnabled: true, ...stockConfig }, calls); } });
    const chamber = await replayFixture(browser, fixture, { event: null, chamberConfigFile: file, bootOptions: { consentHold: false, ...bootOptions }, respond: respondFrom(sink, "chamber"), run: async (page) => { await pre(page); return chamberRun(page, calls); } });
    sink.assertNoRefusals();
    const post = (r) => r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url)).map((n) => n.body);
    const warnings = (r, prefix) => r.logs.filter((l) => l.startsWith(prefix) && AUTHORING_WARNING.test(l)).map((l) => l.replace(prefix, "[alloy]"));
    return { s: stock.results.run, c: chamber.results.run, sBodies: post(stock), cBodies: post(chamber), sWarn: warnings(stock, "[stockAlloy]"), cWarn: warnings(chamber, "[alloy]"), sink };
  };

  it("071-99 SR-41.6 in authoring mode both arms log the warning, send personalization enabled:false and start no personalization work", async () => {
    const calls = [["sendEvent", { xdm: { eventType: PV }, renderDecisions: true }]];
    const authoring = await pair("SR-41.6", { fixture: "s1-base", calls, search: "/?adobe_authoring_enabled=true" });
    const normal = await pair("SR-41.6", { fixture: "s1-base", calls: [["sendEvent", { xdm: { eventType: PV } }]] });
    const [sText] = authoring.sBodies;
    const [cText] = authoring.cBodies;
    // SR-41.6: with adobe_authoring_enabled in the page URL both requests send personalization enabled:false and agree on the whole body.
    expect(JSON.parse(sText).events[0].query.personalization).toEqual({ enabled: false });
    expect(JSON.parse(cText).events[0].query.personalization).toEqual({ enabled: false });
    expect(diffBodies(cText, sText)).toEqual([]);
    // SR-41.6: both page consoles log the authoring warning once, the same line.
    expect(authoring.sWarn).toHaveLength(1);
    expect(authoring.cWarn).toEqual(authoring.sWarn);
    // SR-41.6: neither arm adds a style element (the prehiding style) and neither renders a proposition.
    expect(authoring.s[0].styles).toEqual([]);
    expect(authoring.c[0].styles).toEqual(authoring.s[0].styles);
    // The chamber handle's result also carries `decisions: []` (the result-shape difference 071-83 E-16 pins); propositions and destinations agree and are empty.
    expect(authoring.s[0].ok).toEqual({ propositions: [], destinations: [] });
    expect(authoring.c[0].ok).toEqual({ propositions: [], decisions: [], destinations: [] });
    // SR-41.6: without the URL parameter neither arm logs the warning.
    expect(normal.sWarn).toEqual([]);
    expect(normal.cWarn).toEqual([]);
  }, T);

  it("071-99 S-06 setDebug true then false leaves the same session-storage debug key on the page on both arms", async () => {
    const r = await pair("S-06", { fixture: "s6-in", file: null, stockConfig: { debugEnabled: false }, calls: [["setDebug", { enabled: true }], ["setDebug", { enabled: false }]] });
    // S-06: after setDebug true the page holds the debug key on stock and the chamber writes the same key back.
    expect(r.s[0].keys.length).toBeGreaterThan(0);
    expect(r.c[0].keys).toEqual(r.s[0].keys);
    // S-06: after setDebug false the key matches stock's state (removed or false).
    expect(r.c[1].keys).toEqual(r.s[1].keys);
  }, T);
});
