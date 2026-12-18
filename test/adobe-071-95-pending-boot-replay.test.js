// Spec 071-95: SR-12.5 with both arms booted consent PENDING. Stock Alloy 2.31.1 (`defaultConsent: "pending"`) and the real chamber
// (`consentHold: null`, which the worker configures pending) replay one recorded exchange through the local receiving sink
// (ADR-0073); `setConsent` is started un-awaited and a send is issued while it is in flight. Clause (Consent/createComponent.js,
// `consent.suspend`): other egress is held until the set-consent response, so the interact must leave after it. The identity cookie is
// seeded, which removes the 071-66/071-72 identity-hold confound.
//
// PENDING THE LIVE CAPTURE: until `test/fixtures/adobe-capture/071-95-pending-in-flight.json` exists (derived by
// `probes/derive-071-95-fixtures.mjs` from the one granted live run), the replay uses the 071-93 or2 in-flight fixture as a STAND-IN
// with the same request shape (set-consent then interact). Stand-in titles say so and never count as acceptance evidence.
// Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { existsSync, readFileSync, mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";
import { pendingHoldViolations } from "./helpers/pending-hold.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 30000;
const ORG = "DEADBEEFDEADBEEFDEADBEEF_AdobeOrg";
const COOKIE_KEY = (k) => `kndctr_${ORG}_${k}`;
const WARM = [
  { name: COOKIE_KEY("cluster"), value: "or2" },
  { name: COOKIE_KEY("identity"), value: "redacted-identity-cookie" },
  { name: "AMCV_DEADBEEFDEADBEEFDEADBEEF%40AdobeOrg", value: "MCMID|00000000000000000000000000000000000001" },
];
const LIVE = "071-95-pending-in-flight";
const STAND_IN = "071-93-or2-in-flight";
const haveLive = existsSync(new URL(`./fixtures/adobe-capture/${LIVE}.json`, import.meta.url));
// The stand-in only has one set-consent exchange; the live capture has two (A awaited, then B in flight). Duplicate the recorded
// set-consent entry in a temp dir so the sink serves both, in order.
function fixtureSource() {
  if (haveLive) return { name: LIVE, dir: undefined, data: null };
  const dir = mkdtempSync(join(tmpdir(), "airlock-95-"));
  const data = JSON.parse(readFileSync(new URL(`./fixtures/adobe-capture/${STAND_IN}.json`, import.meta.url), "utf8"));
  const at = data.requests.findIndex((r) => /set-consent/.test(r.url));
  data.requests.splice(at, 0, JSON.parse(JSON.stringify(data.requests[at])));
  data.requests.forEach((r, i) => { r.seq = i + 1; });
  writeFileSync(join(dir, `${STAND_IN}.json`), JSON.stringify(data));
  return { name: STAND_IN, dir, data };
}
// A stand-in fixture (no live capture on disk) must never count as acceptance evidence.

describe("071-95 pending-hold order check discriminates (no browser)", () => {
  it("passes when the interact leaves after the set-consent response", () => {
    expect(pendingHoldViolations([{ kind: "consent", start: 0, end: 600 }, { kind: "interact", start: 605, end: 900 }], { minConsentMs: 550 })).toEqual([]);
  });
  it("fails a chamber that lets the interact leave while set-consent is still in flight", () => {
    const leaked = [{ kind: "consent", start: 0, end: 600 }, { kind: "interact", start: 40, end: 300 }];
    expect(pendingHoldViolations(leaked, { minConsentMs: 550 })).toContain("interact-left-before-consent-response");
  });
  it("fails a chamber that sends the interact before set-consent was even sent", () => {
    const early = [{ kind: "interact", start: 0, end: 100 }, { kind: "consent", start: 200, end: 800 }];
    expect(pendingHoldViolations(early)).toEqual(expect.arrayContaining(["interact-left-before-consent-response", "interact-before-set-consent-in-wire-order"]));
  });
  it("fails when no interact or no consent request is observed, and when consent was never in flight", () => {
    expect(pendingHoldViolations([{ kind: "consent", start: 0, end: 5 }])).toEqual(["no-interact-request"]);
    expect(pendingHoldViolations([{ kind: "interact", start: 0, end: 5 }])).toEqual(["no-set-consent-request"]);
    expect(pendingHoldViolations([{ kind: "consent", start: 0, end: 5 }, { kind: "interact", start: 6, end: 9 }], { minConsentMs: 550 })).toEqual(["consent-not-in-flight"]);
  });
});

describe.runIf(real)("071-95 SR-12.5 both arms booted consent pending (real Chromium, sink-served)", () => {
  let browser;
  const sinks = [];
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  const negatives = [];
  afterAll(async () => {
    await browser?.close();
    if (guarded && sinks.length) {
      const ledgers = sinks.map((sink) => sink.ledger());
      const ledger = {
        schema: "airlock-sink-ledger/1",
        boundAddress: ledgers[0].boundAddress,
        received: ledgers.reduce((n, l) => n + l.received, 0),
        relayed: ledgers.reduce((n, l) => n + l.relayed, 0),
        served: ledgers.reduce((n, l) => n + l.served, 0),
        refused: ledgers.reduce((n, l) => n + l.refused, 0),
        launchArgs: launchArgsUsed(),
        records: ledgers.flatMap((l) => l.records.map((r) => ({ row: "SR-12.5", ...r }))),
      };
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeSinkLedger("071-95", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of [...sinks, ...negatives]) await s.close().catch(() => {}); });

  const respondFrom = (sink, arm, delayConsentMs, times) => {
    let consents = 0;
    return async (req) => {
    const start = Date.now();
    const isConsent = /set-consent/.test(req.url());
    const nth = isConsent ? consents++ : 0;
    if (isConsent && nth >= 1 && delayConsentMs) await new Promise((r) => setTimeout(r, delayConsentMs));
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    times[arm].push({ kind: isConsent ? "consent" : /\/interact\?/.test(req.url()) ? "interact" : "other", start, end: Date.now() });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
    };
  };
  // Same page load: setConsent A awaited (consent becomes "in"), then setConsent B un-awaited (a different hash, else it is a no-op),
  // then sendEvent while B is in flight. Consent.suspend() must turn the state pending again so the send waits for B.
  const stockRun = (src) => (page) => page.evaluate(async (bundleSrc) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = bundleSrc; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "pending", debugEnabled: false });
    const settle = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r("__UNSETTLED__"), 6000))]).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
    const A = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
    const B = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" }, metadata: { time: "2026-01-01T00:00:00.000Z" } } }];
    const first = await settle(window.stockAlloy("setConsent", { consent: A }));
    const consent = window.stockAlloy("setConsent", { consent: B });
    const send = window.stockAlloy("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } });
    return [first, ...(await Promise.all([settle(consent), settle(send)]))];
  }, src);
  const chamberRun = (page) => page.evaluate(async () => {
    const h = window.__handle;
    const settle = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r("__UNSETTLED__"), 6000))]).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
    const A = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
    const B = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" }, metadata: { time: "2026-01-01T00:00:00.000Z" } } }];
    const first = await settle(h.setAdobeConsent(A, {}));
    const consent = h.setAdobeConsent(B, {});
    const send = h.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews" } });
    return [first, ...(await Promise.all([settle(consent), settle(send)]))];
  });
  const wire = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url));

  const runArms = async ({ stockBundleSrc = "/rig/alloy.min.js", serve = {}, negative = false } = {}) => {
    const src = fixtureSource();
    const sink = await createSink({ fixture: src.name, dir: src.dir });
    (negative ? negatives : sinks).push(sink);
    const fixture = src.data || src.name;
    const times = { stock: [], chamber: [] };
    const common = { seed: false, extraCookies: WARM.map((c) => ({ domain: "127.0.0.1", ...c })), event: null, skipSteps: true };
    const stock = await replayFixture(browser, fixture, { ...common, boot: false, serve, respond: respondFrom(sink, "stock", 600, times), run: stockRun(stockBundleSrc) });
    const chamber = await replayFixture(browser, fixture, { ...common, bootOptions: { consentHold: null }, respond: respondFrom(sink, "chamber", 600, times), run: chamberRun });
    return { sink, times, stock, chamber };
  };

  it("071-95 SR-12.5 other egress is held while setConsent is in flight: on both arms booted consent pending a send issued during the second setConsent leaves only after its response, in the same request order", async () => {
    expect(haveLive).toBe(true);
    const { sink, times, stock, chamber } = await runArms();
    sink.assertNoRefusals();
    for (const [arm, r] of [["stock", stock], ["chamber", chamber]]) {
      // SR-12.5: the interact leaves only after the delayed second set-consent response, on both arms.
      expect(pendingHoldViolations(times[arm], { minConsentMs: 550 })).toEqual([]);
      expect(r.results.run.map((x) => x.err)).toEqual([undefined, undefined, undefined]);
      // The identity cookie is already sent: the hold is the consent hold, not the identity-acquire hold (071-66/071-72 confound).
      expect(wire(r, /identity\/acquire/)).toHaveLength(0);
      expect(wire(r, /set-consent/)).toHaveLength(2);
      expect(wire(r, /\/v1\/interact\?/)).toHaveLength(1);
    }
    // SR-12.5: the arms are configured alike (pending) and send the same requests in the same order.
    expect(chamber.network.map((n) => new URL(n.url).pathname)).toEqual(stock.network.map((n) => new URL(n.url).pathname));
  }, T);

  // Negative check: Alloy 2.31.1 `consent.suspend(){e.pending()}` is the whole hold. A copy of the pinned bundle with it emptied
  // (temp dir, never the pinned file) must make the stock arm leak the interact, and the helper must flag it.
  // The guarded offline run refuses any non-recorded, non-pinned fulfilled file, and a patched bundle is one by design, so this check runs in the plain real-Chromium run only.
  it.skipIf(guarded)("071-95 SR-12.5 negative: a suspend(){} bundle mutant leaks the interact and the order check flags it", async () => {
    const pinned = readFileSync(process.env.AIRLOCK_ALLOY_BUNDLE, "utf8");
    expect(pinned.split("suspend(){e.pending()}")).toHaveLength(2);
    const mutant = pinned.replace("suspend(){e.pending()}", "suspend(){}");
    const { times } = await runArms({ negative: true, stockBundleSrc: "/rig/alloy-mutant.min.js", serve: { "/rig/alloy-mutant.min.js": mutant } });
    expect(pendingHoldViolations(times.stock, { minConsentMs: 550 })).toContain("interact-left-before-consent-response");
  }, T);
});
