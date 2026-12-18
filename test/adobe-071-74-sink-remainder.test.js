// Spec 071-74 (ADR-0073 remainder): S-04.1 and S-14 replayed through the local receiving sink, stock Alloy 2.31.1 on the
// main thread (the reference arm) against the REAL chamber, both in real Chromium. Every Edge request of both arms goes
// through the sink (recorded bytes, in recording order, a refusal fails the run); each row compares the two arms on the
// row's whole defining clause. Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from
// the guarded offline run (vitest.offline.config.js). Each anchored assertion carries its row ID within two lines (R56-6).
// Rows marked NOT accepted pin why they stay open.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, readdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { GUARD_FILES, EVIDENCE_DIR, computeBindings } from "./helpers/offline-evidence.js";
import { createSink, loadFixtureFile, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const ORG = "DEADBEEFDEADBEEFDEADBEEF_AdobeOrg";
const IDC = "CiY1OTkzNjkyNDYzNjkyNDAwMTY3MzgzMzAzOTE2NTQzODA5Mzk0NVISCO_qhqWfNBABGAEqA09SMjAA8AHv6oalnzQ=";

describe("071-74 the sink is bound into the guard evidence hash", () => {
  it("071-74 binding: test/helpers/airlock-sink.js is a guard file, so a changed sink invalidates the evidence", () => {
    expect(GUARD_FILES).toContain("test/helpers/airlock-sink.js");
    expect(computeBindings(process.cwd(), []).guardSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe.runIf(real)("071-74 sink remainder (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-74", ledger, EVIDENCE_DIR);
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
  // "__jar" is not a command: it reads the page's kndctr cookies between two commands, before any response could rewrite them.
  // Stock Alloy on the main thread: the documented queue stub, the pinned bundle; the cookie jar is read after configure and
  // after the first command, before any response could rewrite it.
  const stockRun = (page, config, calls) => page.evaluate(async ({ config, calls }) => {
      window.__alloyNS = ["stockAlloy"];
      window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
      window.stockAlloy.q = [];
      await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
      const out = [];
      for (const [cmd, opts] of calls) out.push(cmd === "__jar" ? { ok: document.cookie.split("; ").filter((c) => c.startsWith("kndctr_DEADBEEFDEADBEEFDEADBEEF_AdobeOrg_")).map((c) => c.slice("kndctr_DEADBEEFDEADBEEFDEADBEEF_AdobeOrg_".length)).sort() } : await window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) })));
      return out;
  }, { config, calls });
  const chamberRun = async (page, calls) => {
    const out = [];
    for (const [cmd, opts] of calls) {
      out.push(await page.evaluate(async ({ cmd, opts }) => {
        try {
          if (cmd === "__jar") return { ok: document.cookie.split("; ").filter((c) => c.startsWith("kndctr_DEADBEEFDEADBEEFDEADBEEF_AdobeOrg_")).map((c) => c.slice("kndctr_DEADBEEFDEADBEEFDEADBEEF_AdobeOrg_".length)).sort() };
          const h = window.__handle;
          const v = cmd === "sendEvent" ? await h.sendEvent(opts) : await h.command(cmd, opts);
          return { ok: JSON.parse(JSON.stringify(v ?? null)) };
        } catch (e) { return { err: String(e && e.message) }; }
      }, { cmd, opts }));
    }
    return out;
  };
  const wire = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url)).map((n) => n.body);
  const bothSeen = (sink) => {
    sink.assertNoRefusals();
    sink.assertReceipt();
    const arms = sink.ledger().records.map((x) => x.arm);
    expect(arms.filter((a) => a === "stock").length).toBe(arms.filter((a) => a === "chamber").length);
  };
  const pairOn = async (row, fixture, { stockConfig = {}, boot = { consentHold: false }, calls, extraCookies }) => {
    const sink = await open(row, fixture);
    const stock = await replayFixture(browser, fixture, { extraCookies, boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, stockConfig, calls) });
    const chamber = await replayFixture(browser, fixture, { extraCookies, event: null, bootOptions: boot, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
    bothSeen(sink);
    return { sink, stock, chamber };
  };

  describe("S-04 consent cookie", () => {
    const ck = (host, k, value) => ({ name: `kndctr_${ORG}_${k}`, value, domain: host });
    const hostOf = () => new URL(loadFixtureFile("s1-base").data.manifest.input_state.url).hostname;

    it("071-74 S-04.1 a stored consent cookie is removed when the identity cookie is missing, and kept when it is present, the same as stock", async () => {
      const host = hostOf();
      const calls = [["getLibraryInfo", {}], ["__jar", {}], ["sendEvent", { xdm: { eventType: PV } }]];
      const without = await pairOn("S-04.1", "s1-base", { calls, extraCookies: [ck(host, "consent", "general=in")] });
      // The control keeps an identity cookie, which moves later requests to the or2 host (no recording there), so it reads the jar only.
      const withId = await pairOn("S-04.1", "s1-base", { calls: calls.slice(0, 2), extraCookies: [ck(host, "identity", IDC), ck(host, "consent", "general=in")] });
      // S-04.1: with only the consent cookie both arms have removed it before the first request.
      expect(without.stock.results.run[1].ok).toEqual([]);
      expect(without.chamber.results.run[1].ok).toEqual([]);
      // S-04.1: with the identity cookie present both arms keep the consent cookie, so the removal is conditional.
      expect(withId.stock.results.run[1].ok).toEqual(["consent=general=in", `identity=${IDC}`]);
      expect(withId.chamber.results.run[1].ok).toEqual(withId.stock.results.run[1].ok);
      // The event still goes through the sink on both arms, as one interact request each.
      expect(wire(without.stock, /\/v1\/interact\?/)).toHaveLength(1);
      expect(wire(without.chamber, /\/v1\/interact\?/)).toHaveLength(1);
    }, T);
  });

  describe("S-14 retry delay timer", () => {
    const fixtures = () => readdirSync("test/fixtures/adobe-capture").filter((f) => f.endsWith(".json")).map((f) => loadFixtureFile(f.slice(0, -5)));
    it("071-74 S-14 (NOT accepted: no recorded response is retryable and none carries Retry-After, so the sink cannot serve one and the timer is not observable) the corpus holds no 429, 502, 503 or 504", () => {
      const reqs = fixtures().flatMap((f) => (f.data.requests || []).map((q) => ({ file: f.name, status: q.status, retryAfter: q.response_headers?.["retry-after"], url: q.url })));
      expect(reqs.filter((q) => [429, 502, 503, 504].includes(q.status))).toEqual([]);
      expect(reqs.filter((q) => q.retryAfter !== undefined)).toEqual([]);
      // The only recorded non-200 Edge answers are a 400 (s8-non200) and a 401 (s9-12), which Alloy does not retry.
      expect(reqs.filter((q) => /\/ee\//.test(q.url) && q.status && ![200, 204].includes(q.status)).map((q) => [q.file, q.status]).sort()).toEqual([["s8-non200", 400], ["s9-12", 401]]);
    });
  });
});
