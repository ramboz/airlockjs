// Spec 071-122: a corrupt ECID cookie falls back to the server (E-39). Stock Alloy 2.31.1 on the main thread (the reference arm) against the
// REAL chamber, both in real Chromium, both answered only by the ADR-0073 local sink from the committed s5-fresh recording (a refusal fails
// the run). TEST CONFIG, disclosed: both arms set `edgeDomain: "adobedc.demdex.net"` so the corrupt-cookie getIdentity request reaches the host
// where s5-fresh recorded its only identity/acquire answer; owner decision OD-13 (owner-decision-c55-batch5-approval.md, sha256
// e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef) grants this for E-39 only. No real site would use it; the evidence is "a
// cookie that fails to decode makes getIdentity ask the server", not that host. Gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded
// offline run. Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, loadFixtureFile, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const EDGE_DOMAIN = "adobedc.demdex.net";
const IDENTITY_COOKIE = "kndctr_DEADBEEFDEADBEEFDEADBEEF_AdobeOrg_identity";
// A valid wire value (071-115); its ECID is not the recorded s5-fresh one.
const IDENTITY_A = "CiY1OTkzNjkyNDYzNjkyNDAwMTY3MzgzMzAzOTE2NTQzODA5Mzk0NVISCO_qhqWfNBABGAEqA09SMjAA8AHv6oalnzQ=";
const SERVER_IDENTITY = "CiY3OTEwOTIyMDkzNjE0Njc4Mjk2NDMzODMxOTQwMDI0NTIwMTQ5OVISCN-ChqWfNBABGAEqA09SMjAA8AHfgoalnzQ="; // s5-fresh identity/acquire state:store
const ECID_A = "59936924636924001673833039165438093945";
// `12 00`: field 2, empty length-delimited ("No ECID found in cookie."). `17`: field 2, wire type 7 ("Unknown wire type: 7").
const NO_ECID = "EgA=";
const BAD_WIRE = "Fw==";

describe.runIf(real)("071-122 a corrupt ECID cookie falls back to the server (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-122", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  const respondFrom = (sink, arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const stockRun = (page) => page.evaluate(async (edgeDomain) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", debugEnabled: false, edgeDomain });
    return window.stockAlloy("getIdentity", { namespaces: ["ECID"] }).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
  }, EDGE_DOMAIN);
  const chamberRun = async (page) => {
    await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
    return page.evaluate(async () => {
      try { return { ok: JSON.parse(JSON.stringify((await window.__handle.command("getIdentity", { namespaces: ["ECID"] })) ?? null)) }; } catch (e) { return { err: String(e && e.message) }; }
    });
  };

  // Both arms start with only the seeded identity cookie; the sink answers from s5-fresh (one identity/acquire per arm).
  const pair = async (cookieValue) => {
    const fixture = "s5-fresh";
    const host = new URL(loadFixtureFile(fixture).data.manifest.input_state.url).hostname;
    const extraCookies = [{ name: IDENTITY_COOKIE, value: cookieValue, domain: host }];
    const sink = await createSink({ fixture });
    sinks.push({ row: "E-39", sink });
    const common = { seed: false, extraCookies, event: null, skipSteps: true };
    const stock = await replayFixture(browser, fixture, { ...common, boot: false, respond: respondFrom(sink, "stock"), run: stockRun });
    const chamber = await replayFixture(browser, fixture, { ...common, bootOptions: { edgeDomain: EDGE_DOMAIN, consentHold: false }, respond: respondFrom(sink, "chamber"), run: chamberRun });
    sink.assertNoRefusals();
    return { stock, chamber };
  };
  const acquires = (r) => r.network.filter((n) => n.method === "POST" && /\/identity\/acquire\?/.test(n.url));
  const ecidOf = (r) => r.results.run.ok?.identity?.ECID;
  const jarIdentity = (r) => r.pageCookies.filter((c) => c.name === IDENTITY_COOKIE).map((c) => c.value);

  it("071-122 E-39 no ECID in the cookie: getIdentity does not throw and asks the server once, on both arms", async () => {
      const { stock, chamber } = await pair(NO_ECID);
      // E-39: the corrupt cookie is not read; exactly one identity/acquire goes out per arm, to the configured edgeDomain.
      for (const r of [stock, chamber]) {
        const a = acquires(r);
        expect(a).toHaveLength(1);
        expect(new URL(a[0].url).host).toBe(EDGE_DOMAIN);
      }
      // E-39: both arms resolve with the server's ECID (not an error), and the chamber equals stock.
      expect(stock.results.run.err).toBeUndefined();
      expect(ecidOf(stock)).toMatch(/^\d{20,}$/);
      expect(ecidOf(chamber)).toBe(ecidOf(stock));
      expect(ecidOf(stock)).not.toBe(ECID_A);
      // E-39: the recorded state:store identity cookie is written on both arms (the seeded domain cookie may also remain; it is a seeding artifact).
      expect(jarIdentity(stock)).toContain(SERVER_IDENTITY);
      expect(jarIdentity(chamber)).toContain(SERVER_IDENTITY);
  }, T);

  it("071-122 E-39 an unknown wire type: getIdentity does not throw and asks the server once, on both arms", async () => {
      const { stock, chamber } = await pair(BAD_WIRE);
      // E-39: the corrupt cookie is not read; exactly one identity/acquire goes out per arm, to the configured edgeDomain.
      for (const r of [stock, chamber]) {
        const a = acquires(r);
        expect(a).toHaveLength(1);
        expect(new URL(a[0].url).host).toBe(EDGE_DOMAIN);
      }
      // E-39: both arms resolve with the server's ECID (not an error), and the chamber equals stock.
      expect(stock.results.run.err).toBeUndefined();
      expect(ecidOf(stock)).toMatch(/^\d{20,}$/);
      expect(ecidOf(chamber)).toBe(ecidOf(stock));
      expect(ecidOf(stock)).not.toBe(ECID_A);
      // E-39: the recorded state:store identity cookie is written on both arms (the seeded domain cookie may also remain; it is a seeding artifact).
      expect(jarIdentity(stock)).toContain(SERVER_IDENTITY);
      expect(jarIdentity(chamber)).toContain(SERVER_IDENTITY);
  }, T);

  it("071-122 E-39 contrast: a valid identity cookie answers from the cookie with no request on both arms", async () => {
    const { stock, chamber } = await pair(IDENTITY_A);
    // E-39: nothing goes to the server when the cookie decodes; the ECID is the cookie's.
    expect(acquires(stock)).toHaveLength(0);
    expect(acquires(chamber)).toHaveLength(0);
    expect(ecidOf(stock)).toBe(ECID_A);
    expect(ecidOf(chamber)).toBe(ECID_A);
  }, T);
});
