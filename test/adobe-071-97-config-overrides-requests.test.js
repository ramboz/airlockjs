// Spec 071-97: global and local `edgeConfigOverrides` on events, getIdentity and setConsent (SR-35.1, SR-35.2), replayed through the
// ADR-0073 local receiving sink with `allowEdgeConfigOverrides: true` on the chamber arm: stock Alloy 2.31.1 on the main thread against the
// REAL chamber, both in real Chromium; every Edge request of both arms is answered from a recorded body (s1-base interact, s5-fresh
// identity/acquire, s6-in set-consent), the sink's match key ignores `meta`. Gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded
// offline run. Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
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

describe.runIf(real)("071-97 global and local edgeConfigOverrides (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-97", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  const respondFrom = (sink, arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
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
  const chamberRun = async (page, calls) => {
    await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
    const out = [];
    for (const [cmd, opts] of calls) {
      out.push(await page.evaluate(async ({ cmd, opts }) => {
        try {
          const h = window.__handle;
          const v = cmd === "sendEvent" ? await h.sendEvent(opts) : cmd === "setConsent" ? await h.setAdobeConsent(opts.consent, { identityMap: opts.identityMap, edgeConfigOverrides: opts.edgeConfigOverrides }) : await h.command(cmd, opts);
          return { ok: JSON.parse(JSON.stringify(v ?? null)) };
        } catch (e) { return { err: String(e && e.message) }; }
      }, { cmd, opts }));
    }
    return out;
  };
  const wire = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url)).map((n) => JSON.parse(n.body));
  // One stock arm and one chamber arm against the same recorded fixture; the chamber carries the host's allow for every override key.
  const pair = async (row, fixture, { stockConfig = {}, boot = {}, calls }) => {
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, stockConfig, calls) });
    const chamber = await replayFixture(browser, fixture, {
      event: null,
      bootOptions: { allowEdgeConfigOverrides: true, ...boot },
      respond: respondFrom(sink, "chamber"),
      run: (page) => chamberRun(page, calls),
    });
    sink.assertNoRefusals();
    sink.assertReceipt();
    return { stock, chamber, sink };
  };
  const INTERACT = /\/v1\/interact\?/;
  const ACQUIRE = /\/identity\/acquire\?/;
  const CONSENT = /\/privacy\/set-consent\?/;
  const overridesOf = (r, re) => wire(r, re).map((b) => b.meta && b.meta.configOverrides);

  it("071-97 SR-35.1 a global edgeConfigOverrides is merged into the request meta of events, getIdentity and setConsent, as on stock", async () => {
    const boot = { edgeConfigOverrides: GLOBAL };
    const events = await pair("SR-35.1", "s1-base", { stockConfig: boot, boot: { ...boot, consentHold: false }, calls: [["sendEvent", { xdm: { eventType: PV } }]] });
    const identity = await pair("SR-35.1", "s5-fresh", { stockConfig: boot, boot: { ...boot, consentHold: false }, calls: [["getIdentity", {}]] });
    const consent = await pair("SR-35.1", "s6-in", { stockConfig: { ...boot, defaultConsent: "pending" }, boot: { ...boot, consentHold: null }, calls: [["setConsent", { consent: IN }]] });
    // SR-35.1: stock puts the global overrides on meta.configOverrides of all three requests; the chamber's three requests carry the same object.
    expect(overridesOf(events.stock, INTERACT)).toEqual([GLOBAL]);
    expect(overridesOf(identity.stock, ACQUIRE)).toEqual([GLOBAL]);
    expect(overridesOf(consent.stock, CONSENT)).toEqual([GLOBAL]);
    expect(overridesOf(events.chamber, INTERACT)).toEqual(overridesOf(events.stock, INTERACT));
    expect(overridesOf(identity.chamber, ACQUIRE)).toEqual(overridesOf(identity.stock, ACQUIRE));
    // SR-35.1: the setConsent request of the chamber carries the same overrides as stock's.
    expect(overridesOf(consent.chamber, CONSENT)).toEqual(overridesOf(consent.stock, CONSENT));
  }, T);

  it("071-97 SR-35.2 (NOT accepted here; see 071-119) a local sendEvent override wins per top-level key, and the rig run's chamber getIdentity request keeps only the global", async () => {
    const boot = { edgeConfigOverrides: GLOBAL };
    const events = await pair("SR-35.2", "s1-base", { stockConfig: boot, boot: { ...boot, consentHold: false }, calls: [["sendEvent", { xdm: { eventType: PV }, edgeConfigOverrides: LOCAL }]] });
    // The events clause matches: another is the local value, unknownKey stays global, extra comes from the local, nothing is deep-merged.
    expect(overridesOf(events.stock, INTERACT)).toEqual([MERGED]);
    expect(overridesOf(events.chamber, INTERACT)).toEqual([MERGED]);
    const identity = await pair("SR-35.2", "s5-fresh", { stockConfig: boot, boot: { ...boot, consentHold: false }, calls: [["getIdentity", { edgeConfigOverrides: LOCAL }]] });
    // SR-35.2 pin: stock merges the local over the global on identity/acquire; the chamber request keeps only the global. This is a rig effect, not a product drop: replayFixture runs its own recorded getIdentity (without the override) first, so the call under test hits the identity cache. 071-119 holds the SR-35.2 evidence.
    expect(overridesOf(identity.stock, ACQUIRE)).toEqual([MERGED]);
    expect(overridesOf(identity.chamber, ACQUIRE)).toEqual([GLOBAL]);
  }, T);
});
