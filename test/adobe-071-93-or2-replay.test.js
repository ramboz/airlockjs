// Spec 071-93: offline stock-vs-Airlock replay of the 071-92 live capture for SR-12.5, SR-12.6, SR-27.2 and E-19.4. Stock
// Alloy 2.31.1 on the main thread (the reference arm) and the REAL chamber each run the row against one local receiving sink
// (ADR-0073) that serves only the redacted derivation of the recorded exchange (`test/fixtures/adobe-capture/071-93-*.json`,
// derived by `probes/derive-071-93-fixtures.mjs`); a refusal fails the run. No live traffic. Gated like the other real-browser
// tests (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run (vitest.offline.config.js). Each anchored
// assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 30000;
const PV = "web.webpagedetails.pageViews";
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
const ORG = "DEADBEEFDEADBEEFDEADBEEF_AdobeOrg";
const COOKIE_KEY = (k) => `kndctr_${ORG}_${k}`;
// The recorded warm profile of the capture: cluster, identity and AMCV cookies, no consent cookie yet.
const WARM = [
  { name: COOKIE_KEY("cluster"), value: "or2" },
  { name: COOKIE_KEY("identity"), value: "redacted-identity-cookie" },
  { name: "AMCV_DEADBEEFDEADBEEFDEADBEEF%40AdobeOrg", value: "MCMID|00000000000000000000000000000000000001" },
];

describe.runIf(real)("071-93 or2 consent and identity-failure replay (real Chromium, sink-served from the 071-92 capture)", () => {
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
      writeSinkLedger("071-93", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  const respondFrom = (sink, arm, delayConsentMs = 0, times = null) => async (req) => {
    const start = Date.now();
    const isConsent = /set-consent/.test(req.url());
    if (isConsent && delayConsentMs) await new Promise((r) => setTimeout(r, delayConsentMs));
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (times) times[arm].push({ kind: isConsent ? "consent" : /\/interact\?/.test(req.url()) ? "interact" : "other", start, end: Date.now() });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const open = async (row, fixture) => {
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    return sink;
  };
  // The page's calls in order; `__cookie` writes a cookie the way another tab would, `__together` issues the rest at once.
  const stockRun = (page, config, calls, together) => page.evaluate(async ({ config, calls, together }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
    const one = (cmd, opts) => {
      if (cmd === "__cookie") { document.cookie = `${opts.name}=${opts.value}; path=/; Secure`; return Promise.resolve({ ok: null }); }
      return Promise.race([window.stockAlloy(cmd, opts), new Promise((r) => setTimeout(() => r("__UNSETTLED__"), 6000))]).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
    };
    if (together) return Promise.all(calls.map(([cmd, opts]) => one(cmd, opts)));
    const out = [];
    for (const [cmd, opts] of calls) out.push(await one(cmd, opts));
    return out;
  }, { config, calls, together });
  const chamberRun = (page, calls, together) => page.evaluate(async ({ calls, together }) => {
    const h = window.__handle;
    const one = async (cmd, opts) => {
      try {
        if (cmd === "__cookie") { document.cookie = `${opts.name}=${opts.value}; path=/; Secure`; return { ok: null }; }
        const call = cmd === "sendEvent" ? h.sendEvent(opts) : cmd === "setConsent" ? h.setAdobeConsent(opts.consent, { identityMap: opts.identityMap }) : h.command(cmd, opts);
        const v = await Promise.race([call, new Promise((r) => setTimeout(() => r("__UNSETTLED__"), 6000))]);
        return { ok: JSON.parse(JSON.stringify(v ?? null)) };
      } catch (e) { return { err: String(e && e.message) }; }
    };
    if (together) return Promise.all(calls.map(([cmd, opts]) => one(cmd, opts)));
    const out = [];
    for (const [cmd, opts] of calls) out.push(await one(cmd, opts));
    return out;
  }, { calls, together });
  const wire = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url));
  const bothSeen = (sink, relaxed) => {
    sink.assertNoRefusals();
    sink.assertReceipt();
    const arms = sink.ledger().records.map((x) => x.arm);
    if (!relaxed) expect(arms.filter((a) => a === "stock").length).toBe(arms.filter((a) => a === "chamber").length);
  };
  // Both arms on one sink, in the same order, against the same recorded exchange and the same starting cookies.
  const pair = async (row, fixture, { stockConfig = {}, boot = { consentHold: null }, calls, together = false, seed = true, extraCookies = [], delayConsentMs = 0, relaxed = false }) => {
    const sink = await open(row, fixture);
    const times = { stock: [], chamber: [] };
    const common = { seed, extraCookies: extraCookies.map((c) => ({ domain: "127.0.0.1", ...c })), event: null, skipSteps: true };
    const stock = await replayFixture(browser, fixture, { ...common, boot: false, respond: respondFrom(sink, "stock", delayConsentMs, times), run: (page) => stockRun(page, stockConfig, calls, together) });
    const chamber = await replayFixture(browser, fixture, { ...common, bootOptions: boot, respond: respondFrom(sink, "chamber", delayConsentMs, times), run: (page) => chamberRun(page, calls, together) });
    bothSeen(sink, relaxed);
    return { sink, stock, chamber, times };
  };
  const interactOf = (r) => wire(r, /\/v1\/interact\?/);

  describe("SR-12 consent gate, on the recorded or2 consent exchange", () => {
    it("071-93 SR-12.5 (NOT accepted: the chamber boots pending because the seam refuses defaultConsent in, so the chamber boots pending while stock is configured in; both arms are not configured alike and the chamber cannot fail the goes-pending clause) with the identity cookie present, a send issued while setConsent is in flight waits for the consent response on both arms", async () => {
      const calls = [["setConsent", { consent: IN }], ["sendEvent", { xdm: { eventType: PV } }]];
      const { stock, chamber, times } = await pair("SR-12.5", "071-93-or2-in-flight", { seed: false, extraCookies: WARM, calls, together: true, stockConfig: { defaultConsent: "in" }, boot: { consentHold: null }, delayConsentMs: 600 });
      for (const [arm, r] of [["stock", stock], ["chamber", chamber]]) {
        const consent = times[arm].find((t) => t.kind === "consent");
        const interact = times[arm].find((t) => t.kind === "interact");
        // SR-12.5: the interact request leaves only after the delayed consent response came back, on both arms.
        expect(consent.end - consent.start).toBeGreaterThanOrEqual(550);
        expect(interact.start).toBeGreaterThanOrEqual(consent.end);
        expect(r.results.run.map((x) => x.err)).toEqual([undefined, undefined]);
        // The identity cookie is already sent, so the hold is the consent hold and not the identity acquire hold (the 071-72 and 071-66 confound).
        expect(wire(r, /identity\/acquire/)).toHaveLength(0);
        expect(JSON.parse(wire(r, /set-consent/)[0].body).meta.state.entries.map((e) => e.key)).toContain(COOKIE_KEY("identity"));
        expect(wire(r, /set-consent/)).toHaveLength(1);
        expect(interactOf(r)).toHaveLength(1);
      }
      // SR-12.5: the two arms send the same requests in the same order.
      expect(chamber.network.map((n) => new URL(n.url).pathname)).toEqual(stock.network.map((n) => new URL(n.url).pathname));
    }, T);

    const cookieIn = { name: COOKIE_KEY("consent"), value: "general=in" };
    it("071-93 SR-12.6 (NOT accepted: the capture records only defaultConsent in and out, and stock latches an out default at configure, so a cookie that turns in later does not open it; the queue-empty re-read needs a pending default no recording has, and the chamber seam holds regardless) a stored consent cookie flipped to in after configure does not release a defaultConsent out send on stock", async () => {
      const calls = [["getLibraryInfo", {}], ["__cookie", cookieIn], ["sendEvent", { xdm: { eventType: PV } }]];
      const { stock, chamber } = await pair("SR-12.6", "071-93-or2-stored-in", { seed: false, extraCookies: WARM, calls, stockConfig: { defaultConsent: "out" }, boot: { consentHold: null }, relaxed: true });
      expect(stock.pageCookies.some((c) => c.name === COOKIE_KEY("consent") && c.value === "general=in")).toBe(true);
      expect(interactOf(stock)).toHaveLength(0);
      expect(r2(stock)).toEqual({ ok: {} });
      expect(interactOf(chamber)).toHaveLength(0);
      expect(r2(chamber).ok).toBe("__UNSETTLED__");
    }, T);
  });

  const r2 = (r) => r.results.run[2];

  describe("SR-27 consent precedence, on the recorded or2 exchange", () => {
    it("071-94 SR-27.2 a stored consent cookie of in beats defaultConsent out on stock, and the chamber sends the interact too", async () => {
      const calls = [["sendEvent", { xdm: { eventType: PV } }]];
      const { stock, chamber } = await pair("SR-27.2", "071-93-or2-stored-in", { calls, stockConfig: { defaultConsent: "out" }, boot: { consentHold: null, defaultConsent: "out" }, relaxed: true });
      // SR-27.2: same request count and order on both arms, and the send settles.
      expect(interactOf(stock)).toHaveLength(1);
      expect(stock.results.run[0].ok).not.toBe("__UNSETTLED__");
      // SR-27.2: the chamber sends the interact once, as stock does.
      expect(interactOf(chamber)).toHaveLength(1);
      expect(chamber.results.run[0].ok).not.toBe("__UNSETTLED__");
      expect(chamber.network.map((n) => new URL(n.url).pathname)).toEqual(stock.network.map((n) => new URL(n.url).pathname));
    }, T);

    // 071-94: the narrow cases around the stored-in read. Only the chamber side is asserted; the cookie value is the only input.
    const heldWith = (cookies, extra = {}) => pair("SR-27.2", "071-93-or2-stored-in", { seed: false, extraCookies: [...WARM, ...cookies], calls: [["sendEvent", { xdm: { eventType: PV } }]], stockConfig: { defaultConsent: "out" }, boot: { consentHold: null, defaultConsent: "out", ...extra }, relaxed: true });
    const noInputWarned = (r) => r.diagnostics.filter((d) => d.kind === "consent" && /no consent input wired/.test(d.reason ?? ""));
    it("071-94 SR-27.2 positive control: the same held setup with a stored general=in sends one interact and raises no no-consent-input warning", async () => {
      const { chamber } = await heldWith([{ name: COOKIE_KEY("consent"), value: "general=in" }]);
      expect(interactOf(chamber)).toHaveLength(1);
      expect(noInputWarned(chamber)).toHaveLength(0);
    }, T);
    it("071-94 SR-27.2 a stored consent cookie of out keeps the chamber send held", async () => {
      const { chamber } = await heldWith([{ name: COOKIE_KEY("consent"), value: "general=out" }]);
      expect(interactOf(chamber)).toHaveLength(0);
    }, T);
    it("071-94 SR-27.2 a missing consent cookie keeps the chamber send held, with the no-consent-input warning", async () => {
      const { chamber } = await heldWith([]);
      expect(interactOf(chamber)).toHaveLength(0);
      expect(noInputWarned(chamber)).toHaveLength(1);
    }, T);
    // R22 (owner decision): stock Alloy clears a consent cookie that has no identity cookie, so on the flag-off path it stays pending too.
    it("071-94 SR-27.2 a stored general=in with no identity cookie keeps the chamber send held, as stock does", async () => {
      const noIdentity = WARM.filter((c) => c.name !== COOKIE_KEY("identity"));
      const { chamber } = await pair("SR-27.2", "071-93-or2-stored-in", { seed: false, extraCookies: [...noIdentity, { name: COOKIE_KEY("consent"), value: "general=in" }], calls: [["sendEvent", { xdm: { eventType: PV } }]], stockConfig: { defaultConsent: "out" }, boot: { consentHold: null, defaultConsent: "out" }, relaxed: true });
      expect(interactOf(chamber)).toHaveLength(0);
      expect(noInputWarned(chamber)).toHaveLength(1);
    }, T);
    it("071-94 SR-27.2 a malformed or other-org consent cookie keeps the chamber send held", async () => {
      for (const cookies of [
        [{ name: COOKIE_KEY("consent"), value: "general=in2" }],
        [{ name: COOKIE_KEY("consent"), value: "garbage" }],
        [{ name: "kndctr_0000000000000000000000AA_AdobeOrg_consent", value: "general=in" }],
      ]) {
        const { chamber } = await heldWith(cookies);
        expect(interactOf(chamber)).toHaveLength(0);
        expect(noInputWarned(chamber)).toHaveLength(1);
      }
    }, T);
  });

  describe("E-19 appendIdentityToUrl with a failed identity fetch, on the recorded identity/acquire failure", () => {
    it("071-93 E-19.4 appendIdentityToUrl returns the url unchanged when the identity/acquire fetch fails, the same as stock", async () => {
      const url = "https://destination.example/landing";
      const calls = [["appendIdentityToUrl", { url }]];
      const { sink, stock, chamber } = await pair("E-19.4", "071-93-identity-failure", { calls, boot: { consentHold: false }, relaxed: true });
      // E-19.4: both arms tried the recorded failing acquire (served as a recorded failure, no response) and resolved with the url unchanged.
      expect(stock.results.run[0]).toEqual({ ok: { url } });
      expect(chamber.results.run[0]).toEqual({ ok: { url } });
      for (const r of [stock, chamber]) expect(wire(r, /identity\/acquire/).length).toBeGreaterThanOrEqual(1);
      // E-19.4: stock retries on the edge host; the chamber seal holds that second acquire (endpoint-ceiling), so the wire differs while the result does not.
      expect(wire(stock, /identity\/acquire/).length).toBe(2);
      expect(wire(chamber, /identity\/acquire/).length).toBe(1);
      expect(chamber.diagnostics.some((d) => d.kind === "endpoint-ceiling" && /identity\/acquire/.test(d.destination || ""))).toBe(true);
      expect(sink.ledger().records.filter((x) => x.outcome === "recorded-failure").length).toBe(sink.ledger().records.length);
    }, T);
  });
});
