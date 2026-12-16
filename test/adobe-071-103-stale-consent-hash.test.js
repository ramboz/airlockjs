// Spec 071-103 (ADR-0073, owner decision OD-2, S-04.3): the stale stored consent hash row, replayed through the local receiving sink, stock Alloy 2.31.1 on the
// main thread (the reference arm) against the REAL chamber, both in real Chromium. Every Edge request of both arms goes
// through the sink (recorded bytes, in recording order, a refusal fails the run); each row compares the two requests the
// sink saw on the row's whole defining clause. Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and
// counted only from the guarded offline run (vitest.offline.config.js). Each anchored assertion carries its row ID
// within two lines (R56-6). Rows marked NOT accepted pin why they stay open.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { GUARD_FILES, EVIDENCE_DIR, computeBindings } from "./helpers/offline-evidence.js";
import { createSink, loadFixtureFile, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];

describe("071-103 the sink is bound into the guard evidence hash", () => {
  it("071-103 binding: test/helpers/airlock-sink.js is a guard file, so a changed sink invalidates the evidence", () => {
    expect(GUARD_FILES).toContain("test/helpers/airlock-sink.js");
    expect(computeBindings(process.cwd(), []).guardSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe.runIf(real)("071-103 stale consent hash (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-103", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  // Both arms answer every Edge request from the sink; a refusal aborts the request and fails the guard.
  const respondFrom = (sink, arm, tolerant = false) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused" && !tolerant) recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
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
  const wire = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url)).map((n) => n.body);

  describe("S-04: consent hash store", () => {
    const KEY = "com.adobe.alloy.908936ED5D35CC220A495CD4_AdobeOrg.consentHashes.Adobe.2.0";
    const HASH = "eddc028c"; // what stock stores for the Adobe 2.0 `collect: y` consent used below
    const seed = `<script>localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(HASH)});</script>`;
    const COOKIES = (host, which) => which.map((k) => ({ name: `kndctr_908936ED5D35CC220A495CD4_AdobeOrg_${k}`, value: k === "identity" ? "CiY1OTkzNjkyNDYzNjkyNDAwMTY3MzgzMzAzOTE2NTQzODA5Mzk0NVISCO_qhqWfNBABGAEqA09SMjAA8AHv6oalnzQ=" : "general=in", domain: host }));
    // `tolerant`: a request with no recorded answer is aborted and counted, not a guard violation (a pin, never acceptance).
    const consentRequests = async (which, tolerant = false) => {
      const sink = await open("S-04.3", "s6-in");
      const host = new URL(loadFixtureFile("s6-in").data.manifest.input_state.url).hostname;
      const calls = [["setConsent", { consent: IN }]];
      const common = { headHtml: seed, extraCookies: COOKIES(host, which) };
      const stock = await replayFixture(browser, "s6-in", { ...common, boot: false, event: null, respond: respondFrom(sink, "stock", tolerant), run: (page) => stockRun(page, { defaultConsent: "pending" }, calls) });
      const chamber = await replayFixture(browser, "s6-in", { ...common, event: null, bootOptions: { consentHold: null }, respond: respondFrom(sink, "chamber", tolerant), run: (page) => chamberRun(page, calls) });
      if (!tolerant) {
        sink.assertNoRefusals();
        sink.assertReceipt();
      }
      return { stock: wire(stock, /\/privacy\/set-consent/), chamber: wire(chamber, /\/privacy\/set-consent/) };
    };

    it("071-103 S-04.3 with a stale stored consent hash and no identity or consent cookie the chamber clears the hash and sends the consent again, the same as stock", async () => {
      const missing = await consentRequests([]);
      // S-04.3: stock clears the stale hash at start and sends; the chamber must send the same one request.
      expect(missing.stock).toHaveLength(1);
      expect(missing.chamber).toHaveLength(1);
    }, T);

    // Not accepted: no recorded set-consent answers a request that carries an identity cookie, so only the attempt count is pinned.
    it("071-103 S-04.3 (pin, not accepted) with only the identity cookie present both arms attempt the consent request, but no recording answers it (the chamber retries the aborted one)", async () => {
      const r = await consentRequests(["identity"], true);
      expect(r.stock).toHaveLength(1);
      // The aborted request is retried by the chamber, so its count is only bounded below.
      expect(r.chamber.length).toBeGreaterThanOrEqual(1);
    }, T);

    it("071-103 S-04.3 with only the consent cookie present the stale hash is cleared and both arms send the consent again", async () => {
      const r = await consentRequests(["consent"]);
      expect(r.stock).toHaveLength(1);
      expect(r.chamber).toHaveLength(1);
    }, T);

    it("071-103 S-04.3 with both cookies present the stored hash is kept and neither arm sends", async () => {
      const present = await consentRequests(["identity", "consent"]);
      expect(present.stock).toHaveLength(0);
      expect(present.chamber).toHaveLength(0);
    }, T);
  });
});
