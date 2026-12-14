// Spec 071-73 (ADR-0073 response batch): response-side rows replayed through the local receiving sink, stock Alloy 2.31.1 on the
// main thread (the reference arm) against the REAL chamber, both in real Chromium. Every Edge request of both arms goes
// through the sink (recorded bytes, in recording order, a refusal fails the run); each row compares the two requests the
// sink saw on the row's whole defining clause. Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and
// counted only from the guarded offline run (vitest.offline.config.js). Each anchored assertion carries its row ID
// within two lines (R56-6). Rows marked NOT accepted pin why they stay open.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { GUARD_FILES, EVIDENCE_DIR, computeBindings } from "./helpers/offline-evidence.js";
import { createSink, loadFixtureFile, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const OUT = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } }];
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];

describe("071-73 the sink is bound into the guard evidence hash", () => {
  it("071-73 binding: test/helpers/airlock-sink.js is a guard file, so a changed sink invalidates the evidence", () => {
    expect(GUARD_FILES).toContain("test/helpers/airlock-sink.js");
    expect(computeBindings(process.cwd(), []).guardSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe.runIf(real)("071-73 sink response batch (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-73", ledger, EVIDENCE_DIR);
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
  const stockRun = (page, config, calls) => page.evaluate(async ({ config, calls }) => {
      window.__alloyNS = ["stockAlloy"];
      window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
      window.stockAlloy.q = [];
      await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
      const out = [];
      for (const [cmd, opts, nowait] of calls) {
        const p = window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
        out.push(nowait ? p : await p);
      }
      return Promise.all(out);
  }, { config, calls });
  const chamberRun = async (page, calls) => {
    const out = [];
    await page.evaluate(() => { window.__pending = []; });
    for (const [cmd, opts, nowait] of calls) {
      const slot = out.length;
      out.push(null);
      const run = page.evaluate(async ({ cmd, opts, nowait, slot }) => {
        const go = async () => {
          try {
            const h = window.__handle;
            const v = cmd === "sendEvent" ? await h.sendEvent(opts) : cmd === "setConsent" ? await h.setAdobeConsent(opts.consent, { identityMap: opts.identityMap }) : await h.command(cmd, opts);
            return { ok: JSON.parse(JSON.stringify(v ?? null)) };
          } catch (e) { return { err: String(e && e.message) }; }
        };
        if (!nowait) return go();
        window.__pending[slot] = go();
        return null;
      }, { cmd, opts, nowait, slot });
      out[slot] = nowait ? (await run, "pending") : await run;
    }
    for (let i = 0; i < out.length; i++) if (out[i] === "pending") out[i] = await page.evaluate((i) => window.__pending[i], i);
    return out;
  };
  const pair = async (row, fixture, { stockConfig = {}, boot = { consentHold: false }, calls }) => {
    const sink = await open(row, fixture);
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, stockConfig, calls) });
    const chamber = await replayFixture(browser, fixture, { event: null, bootOptions: boot, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
    return { stock: stock.results.run, chamber: chamber.results.run, ledger: sink.ledger().records, stockUrls: stock.network.map((n) => n.url), chamberUrls: chamber.network.map((n) => n.url) };
  };
  const msg = (r) => (r.err || "").replace(/^\[[a-zA-Z]+\] /, "").replace(/requestId": "[^"]*"/, "");
  const recorded = (needle) => readdirSync("test/fixtures/adobe-capture").filter((f) => f.endsWith(".json")).filter((f) => readFileSync(`test/fixtures/adobe-capture/${f}`, "utf8").includes(needle));

  describe("rows whose recorded clause is only partly servable", () => {
    it("071-73 E-12 (NOT accepted: no malformed body is recorded and onRequestFailure cannot cross the bridge) a recorded 400 throws with its status and body on both arms", async () => {
      const r = await pair("E-12", "s8-non200", { calls: [["sendEvent", { xdm: { eventType: PV } }]] });
      expect(r.stock[0].err).toContain("The server responded with a status code 400");
      expect(r.stock[0].err).toContain("EXEG-0003-400");
      expect(msg(r.chamber[0]).replace("[alloy]", "")).toBe(msg(r.stock[0]).replace("[stockAlloy]", ""));
      expect(r.ledger.filter((x) => x.outcome === "refused")).toEqual([]);
    }, T);

    it("071-73 SR-41.7 (NOT accepted: the pre-hidden style restore and the cancelled cache update are not observable, and s8-blocked records two failed interacts, seq 2 and 3, one per host, served per arm as recorded-failure) a failed first request rejects the same way on both arms", async () => {
      const r = await pair("SR-41.7", "s8-blocked", { stockConfig: { prehidingStyle: "body{opacity:0}" }, boot: { consentHold: false, prehidingStyle: "body{opacity:0}" }, calls: [["sendEvent", { xdm: { eventType: PV } }]] });
      expect(r.stock[0].err).toContain("Network request failed");
      expect(msg(r.chamber[0]).replace("[alloy]", "")).toBe(msg(r.stock[0]).replace("[stockAlloy]", ""));
      expect(r.ledger.filter((x) => x.outcome === "refused")).toEqual([]);
      expect(r.ledger.filter((x) => x.outcome === "recorded-failure").length).toBe(4);
    }, T);
  });

  describe("rows where the chamber differs from stock (product-change candidates, flagged, not fixed)", () => {
    it("071-73 SR-25.7 (NOT accepted: intentional non-parity under ADR-0011 Option C, awaiting the owner's classification; stock sends the override configId, the chamber holds it at the seal) a per-call datastreamId override", async () => {
      const dsOther = "11111111-2222-4333-8444-555555555555";
      const r = await pair("SR-25.7", "s6-in", { stockConfig: { defaultConsent: "pending" }, boot: { consentHold: null, allowEdgeConfigOverrides: true }, calls: [["setConsent", { consent: IN }], ["sendEvent", { xdm: { eventType: PV }, edgeConfigOverrides: { datastreamId: dsOther } }]] });
      expect(r.stock[1].ok).toBeTruthy();
      expect(r.chamber[1].err).toContain("held at the seal: config-integrity");
      expect(r.stockUrls.filter((u) => /\/interact\?/.test(u) && u.includes(`configId=${dsOther}`)).length).toBe(1);
      expect(r.chamberUrls.filter((u) => /\/interact\?/.test(u))).toEqual([]);
      expect(r.ledger.filter((x) => x.arm === "stock" && x.matchKey.includes("interact")).length).toBe(1);
      expect(r.ledger.filter((x) => x.arm === "chamber" && x.matchKey.includes("interact")).length).toBe(0);
    }, T);

    it("071-73 E-17.1 (NOT accepted: PRODUCT CHANGE ROW, the queued event settles with {} on stock and with three empty arrays on the chamber; the register's reject clause is what neither arm does) an event queued during pending consent settles once consent is out", async () => {
      const r = await pair("E-17.1", "s6-out", { stockConfig: { defaultConsent: "pending" }, boot: { consentHold: null }, calls: [["sendEvent", { xdm: { eventType: PV } }, true], ["setConsent", { consent: OUT }]] });
      expect(r.stock[0]).toEqual({ ok: {} });
      expect(r.chamber[0]).toEqual({ ok: { propositions: [], decisions: [], destinations: [] } });
      expect(r.ledger.filter((x) => x.matchKey.includes("interact"))).toEqual([]);
    }, T);

    it("071-73 E-17.2 (NOT accepted: PRODUCT CHANGE ROW, same result-shape difference after consent is out) a new event after consent out does not reject on stock and sends nothing on either arm", async () => {
      const r = await pair("E-17.2", "s6-out", { stockConfig: { defaultConsent: "pending" }, boot: { consentHold: null }, calls: [["setConsent", { consent: OUT }], ["sendEvent", { xdm: { eventType: PV } }], ["sendEvent", { xdm: { eventType: PV } }]] });
      expect(r.stock[2]).toEqual({ ok: {} });
      expect(r.chamber[2]).toEqual({ ok: { propositions: [], decisions: [], destinations: [] } });
    }, T);
  });

  describe("rows that need a recording the corpus does not hold", () => {
    it("071-73 SR-03.4 (NOT accepted: no recording carries an activation:pull handle) the destinations result cannot be compared", () => {
      expect(recorded("activation:pull")).toEqual([]);
    });
    const responseHandleTypes = () => {
      const types = new Set();
      let repeatedInOneResponse = 0;
      let rulesetInResponse = 0;
      let rulesetInRequest = 0;
      for (const f of readdirSync("test/fixtures/adobe-capture").filter((x) => x.endsWith(".json"))) {
        for (const q of loadFixtureFile(f.slice(0, -5)).data.requests || []) {
          if (/ruleset-item/.test(String(q.request_body || ""))) rulesetInRequest++;
          let j;
          try { j = JSON.parse(q.response_body); } catch { continue; }
          if (!j) continue;
          if (/ruleset-item/.test(JSON.stringify(j))) rulesetInResponse++;
          const own = (j.handle || []).map((h) => h.type);
          if (new Set(own).size !== own.length) repeatedInOneResponse++;
          for (const t of own) types.add(t);
        }
      }
      return { types: [...types].sort(), repeatedInOneResponse, rulesetInResponse, rulesetInRequest };
    };
    it("071-73 SR-03.3 (NOT accepted: no recording has several component responses in one response, so the merge order is not observable) the recorded handle types never repeat across components", () => {
      const { types, repeatedInOneResponse } = responseHandleTypes();
      expect(repeatedInOneResponse).toBe(0);
      expect(types).toEqual(["consent:preferences", "identity:exchange", "identity:result", "locationHint:result", "personalization:decisions", "state:store"]);
    });
    it("071-73 S-13 (NOT accepted: every recorded response repeats one x-adobe-edge value, so a merge cannot be told from an overwrite) the beacon edge info merge cannot be compared", () => {
      const vals = new Set(readdirSync("test/fixtures/adobe-capture").filter((f) => f.endsWith(".json")).flatMap((f) => (loadFixtureFile(f.slice(0, -5)).data.requests || []).map((q) => q.response_headers?.["x-adobe-edge"])).filter(Boolean));
      expect([...vals]).toEqual(["OR2;9"]);
    });
    it("071-73 SR-41.5 (NOT accepted: ruleset-item appears only in request schema lists, never in a response handle, so no ruleset keyed on a context value is served) the decisionContext merge cannot be compared", () => {
      const { rulesetInResponse, rulesetInRequest } = responseHandleTypes();
      expect(rulesetInRequest).toBeGreaterThan(0);
      expect(rulesetInResponse).toBe(0);
    });
    it("071-73 E-19.4 (NOT accepted: no identity/acquire failure is recorded) appendIdentityToUrl with a failed fetch cannot be compared", () => {
      const fails = readdirSync("test/fixtures/adobe-capture").filter((f) => f.endsWith(".json")).flatMap((f) => (loadFixtureFile(f.slice(0, -5)).data.requests || []).filter((q) => /identity\/acquire/.test(q.url || "") && q.status !== 200));
      expect(fails).toEqual([]);
    });
  });
});
