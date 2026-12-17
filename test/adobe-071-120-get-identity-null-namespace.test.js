// Spec 071-120: getIdentity resolves `null` for a namespace the server did not return (SR-10.1), replayed through the ADR-0073 local
// receiving sink: stock Alloy 2.31.1 on the main thread against the REAL chamber, both in real Chromium; every Edge request of both arms is
// answered from a recorded body (s2-base interact, whose identity:result holds only ECID; s1-base for the non-vacuity control). Gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded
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

describe.runIf(real)("071-120 getIdentity null namespace (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-120", ledger, EVIDENCE_DIR);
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
  const wire = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url));
  const INTERACT = /\/v1\/interact\?/;
  const ACQUIRE = /\/identity\/acquire\?/;
  // sendEvent first caches the identity from the response, so both getIdentity calls are answered without a network call; the order matters.
  const CALLS = [["sendEvent", { xdm: { eventType: PV } }], ["getIdentity", { namespaces: ["ECID", "CORE"] }], ["getIdentity", { namespaces: ["CORE"] }]];
  const pair = async (row, fixture) => {
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, {}, CALLS) });
    const chamber = await replayFixture(browser, fixture, {
      event: null,
      skipSteps: true, // the rig's own recorded steps would run getIdentity before the call under test
      bootOptions: { consentHold: false },
      respond: respondFrom(sink, "chamber"),
      run: (page) => chamberRun(page, CALLS),
    });
    sink.assertNoRefusals();
    sink.assertReceipt();
    return { stock, chamber };
  };

  it("071-120 SR-10.1 a namespace the server did not return resolves null on both arms, with one interact and no acquire", async () => {
    const { stock, chamber } = await pair("SR-10.1", "s2-base");
    for (const r of [stock, chamber]) {
      // SR-10.1: the identity is answered from the cache the interact filled; nothing else crosses.
      expect(wire(r, INTERACT)).toHaveLength(1);
      expect(wire(r, ACQUIRE)).toHaveLength(0);
    }
    const s = stock.results.run.slice(1);
    const c = chamber.results.run.slice(1);
    // SR-10.1: recorded s2-base returns only ECID, so CORE is null in the keyed result and the requested namespaces are exactly the keys.
    expect(Object.keys(s[0].ok.identity)).toEqual(["ECID", "CORE"]);
    expect(s[0].ok.identity.ECID).toBeTypeOf("string");
    expect(s[0].ok.identity.CORE).toBeNull();
    expect(s[1].ok.identity).toEqual({ CORE: null });
    // SR-10.1: the chamber returns stock's whole result, `edge` member included.
    expect(c).toEqual(s);
  }, T);

  it("071-120 SR-10.1 control: on s1-base, where CORE is recorded, the same calls return it, so the null above comes from the recording", async () => {
    const { stock, chamber } = await pair("SR-10.1", "s1-base");
    const s = stock.results.run.slice(1);
    // SR-10.1: with CORE present on both arms the value is not null.
    expect(s[0].ok.identity.CORE).toBeTypeOf("string");
    expect(chamber.results.run.slice(1)).toEqual(s);
  }, T);
});
