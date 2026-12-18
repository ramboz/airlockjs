// Spec 071-125: S-04.4, a consent hash is written for each `standard.version` key. Stock Alloy 2.31.1 and the REAL chamber, both
// booted consent pending, each call setConsent Adobe 2.0 then Adobe 1.0 against one local receiving sink (ADR-0073) that serves only
// the redacted derivation of the 071-124 live capture (`test/fixtures/adobe-capture/071-124-two-consent-standards.json`, derived by
// `probes/derive-071-124-fixtures.mjs`); a refusal fails the run. No live traffic. Gated like the other real-browser tests
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run (vitest.offline.config.js).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture, loadFixture } from "../rig/adobe-b1-replay.mjs";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 30000;
const FIXTURE = "071-124-two-consent-standards";
const ORG = "908936ED5D35CC220A495CD4_AdobeOrg";
const KEY = (std) => `com.adobe.alloy.${ORG}.consentHashes.${std}`;
const A2 = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
const A1 = [{ standard: "Adobe", version: "1.0", value: { general: "in" } }];

describe.runIf(real)("071-125 S-04.4 two consent standards in one session (real Chromium, sink-served from the 071-124 capture)", () => {
  let browser;
  let sink;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => {
    await browser?.close();
    if (guarded && sink) {
      const ledger = { schema: "airlock-sink-ledger/1", ...sink.ledger(), launchArgs: launchArgsUsed() };
      ledger.records = ledger.records.map((r) => ({ row: "S-04.4", ...r }));
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeSinkLedger("071-125", ledger, EVIDENCE_DIR);
    }
    await sink?.close().catch(() => {});
  });

  const respondFrom = (arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const hashKeys = (page) => page.evaluate((prefix) => Object.keys(localStorage).filter((k) => k.includes(prefix)).sort().map((k) => [k, localStorage.getItem(k)]), `${ORG}.consentHashes.`);
  const stockRun = (page) => page.evaluate(async () => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "pending", thirdPartyCookiesEnabled: false, debugEnabled: false });
  });
  const stockCall = (page, consent) => page.evaluate(async (c) => {
    const v = await Promise.race([window.stockAlloy("setConsent", { consent: c }), new Promise((r) => setTimeout(() => r("__UNSETTLED__"), 6000))]);
    return JSON.parse(JSON.stringify(v ?? null));
  }, consent);
  const chamberCall = (page, consent) => page.evaluate(async (c) => {
    const v = await Promise.race([window.__handle.setAdobeConsent(c, {}), new Promise((r) => setTimeout(() => r("__UNSETTLED__"), 6000))]);
    return JSON.parse(JSON.stringify(v ?? null));
  }, consent);

  const runArm = (arm) => replayFixture(browser, FIXTURE, {
    seed: false, event: null, skipSteps: true,
    ...(arm === "stock" ? { boot: false } : { bootOptions: { consentHold: null, thirdPartyCookiesEnabled: false } }),
    respond: respondFrom(arm),
    run: async (page) => {
      if (arm === "stock") await stockRun(page);
      const call = arm === "stock" ? stockCall : chamberCall;
      const first = await call(page, A2);
      const afterFirst = await hashKeys(page);
      const second = await call(page, A1);
      const afterSecond = await hashKeys(page);
      return { first, second, afterFirst, afterSecond };
    },
  });

  it("071-125 S-04.4 (NOT accepted: the chamber arm drops the Adobe 1.0 hash key) both arms send the Adobe 2.0 call to /ee/v1 then the Adobe 1.0 call on the cluster path; stock writes a hash key per standard.version, the chamber only the Adobe 2.0 key", async () => {
    sink = await createSink({ fixture: FIXTURE });
    const stored = (await loadFixture(FIXTURE)).manifest.input_state.storage_after.local_storage;
    const stock = await runArm("stock");
    const chamber = await runArm("chamber");
    sink.assertNoRefusals();
    sink.assertReceipt();
    for (const [arm, r] of [["stock", stock], ["chamber", chamber]]) {
      const posts = r.network.filter((n) => n.method === "POST" && /privacy\/set-consent/.test(n.url));
      // S-04.4: two set-consent requests per arm, the second on the cluster path set by the first response's state:store; no-recorded-match is 0 (assertNoRefusals).
      expect(posts.map((p) => new URL(p.url).pathname), arm).toEqual(["/ee/v1/privacy/set-consent", "/ee/or2/v1/privacy/set-consent"]);
      expect(r.results.run.first, arm).toEqual({});
      expect(r.results.run.second, arm).toEqual({});
      // S-04.4: after the first success only the Adobe 2.0 hash key exists, with the recorded hash.
      expect(r.results.run.afterFirst, arm).toEqual([[KEY("Adobe.2.0"), stored[KEY("Adobe.2.0")]]]);
    }
    // S-04.4: stock writes a hash key for each standard.version after success, with the recorded hashes.
    expect(stock.results.run.afterSecond).toEqual([[KEY("Adobe.1.0"), stored[KEY("Adobe.1.0")]], [KEY("Adobe.2.0"), stored[KEY("Adobe.2.0")]]]);
    // S-04.4 (the gap that keeps the row open): the chamber's storage grant names only the Adobe 2.0 key (connectors/alloy/connector.js
    // alloyStorageGrant), so the seal drops the Adobe 1.0 write-back and only one hash key exists after the second success.
    expect(chamber.results.run.afterSecond).toEqual([[KEY("Adobe.2.0"), stored[KEY("Adobe.2.0")]]]);
    expect(chamber.diagnostics.filter((d) => d.kind === "storage-scope" && d.disposition === "dropped").map((d) => d.name)).toEqual([KEY("Adobe.1.0")]);
    expect(chamber.network.map((n) => new URL(n.url).pathname)).toEqual(stock.network.map((n) => new URL(n.url).pathname));
  }, T);
});
