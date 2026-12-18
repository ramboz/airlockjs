// Spec 071-119: a local getIdentity `edgeConfigOverrides` (SR-35.2), host-vetted like setConsent's (OD-9), replayed through the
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
// `unknownKey` is nested in both: a shallow replace keeps only the local `{ other }`, a deep merge would also keep the global `nested`.
const GLOBAL = { unknownKey: { nested: true }, another: 1 };
const LOCAL = { unknownKey: { other: true }, another: 2, extra: { deep: [1] } };
const MERGED = { unknownKey: { other: true }, another: 2, extra: { deep: [1] } };

describe.runIf(real)("071-119 local getIdentity edgeConfigOverrides (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-119", ledger, EVIDENCE_DIR);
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
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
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
    const { allow, ...bootRest } = boot;
    const chamber = await replayFixture(browser, fixture, {
      event: null,
      skipSteps: true, // the rig's own recorded getIdentity would acquire the identity first (without the override) and the call under test would hit the cache
      bootOptions: { ...(allow === false ? {} : { allowEdgeConfigOverrides: true }), ...bootRest },
      respond: respondFrom(sink, "chamber"),
      run: (page) => chamberRun(page, calls),
    });
    sink.assertNoRefusals();
    sink.assertReceipt();
    return { stock, chamber, sink };
  };
  const ACQUIRE = /\/identity\/acquire\?/;
  const overridesOf = (r, re) => wire(r, re).map((b) => b.meta && b.meta.configOverrides);

  const id = (cfg) => ({ stockConfig: { edgeConfigOverrides: GLOBAL }, boot: { edgeConfigOverrides: GLOBAL, consentHold: false, ...cfg } });

  it("071-119 SR-35.2 a local getIdentity override merges over the global on identity/acquire, as on stock", async () => {
    const r = await pair("SR-35.2", "s5-fresh", { ...id({}), calls: [["getIdentity", { edgeConfigOverrides: LOCAL }]] });
    // SR-35.2: stock replaces per top-level key (no deep merge: `unknownKey` is the local object only); the chamber request carries the same object.
    expect(overridesOf(r.stock, ACQUIRE)).toEqual([MERGED]);
    expect(overridesOf(r.chamber, ACQUIRE)).toEqual(overridesOf(r.stock, ACQUIRE));
  }, T);

  it("071-119 SR-35.2 the host allow-list array carries only the listed local getIdentity keys and diagnoses the rest", async () => {
    const r = await pair("SR-35.2", "s5-fresh", { ...id({ allowEdgeConfigOverrides: ["unknownKey", "another"] }), calls: [["getIdentity", { edgeConfigOverrides: LOCAL }]] });
    // SR-35.2: `another` crosses, `extra` is not allowed: dropped and diagnosed, never sent.
    expect(overridesOf(r.chamber, ACQUIRE)).toEqual([{ unknownKey: { other: true }, another: 2 }]);
    expect(r.chamber.diagnostics.some((d) => d.kind === "unsupported-option" && d.option === "edgeConfigOverrides" && (d.keys || []).includes("extra"))).toBe(true);
  }, T);

  it("071-119 SR-35.2 without the host's allow a local getIdentity override is dropped and diagnosed", async () => {
    const r = await pair("SR-35.2", "s5-fresh", { stockConfig: {}, boot: { consentHold: false, allow: false }, calls: [["getIdentity", { edgeConfigOverrides: LOCAL }]] });
    // SR-35.2: a page cannot reach the override without the host's opt-in.
    expect(overridesOf(r.chamber, ACQUIRE)).toEqual([undefined]);
    expect(r.chamber.diagnostics.some((d) => d.kind === "unsupported-option" && d.option === "edgeConfigOverrides")).toBe(true);
  }, T);

  it("071-119 SR-35.2 a getIdentity call without a local override still sends the global only", async () => {
    const r = await pair("SR-35.2", "s5-fresh", { ...id({}), calls: [["getIdentity", {}]] });
    // SR-35.2: the no-override call is unchanged.
    expect(overridesOf(r.chamber, ACQUIRE)).toEqual([GLOBAL]);
  }, T);
});
