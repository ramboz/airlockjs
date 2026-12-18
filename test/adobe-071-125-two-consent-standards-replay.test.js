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

  it("071-125 S-04.4 both arms send the Adobe 2.0 call to /ee/v1 then the Adobe 1.0 call on the cluster path; each writes a hash key per standard.version", async () => {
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
    // S-04.4: the chamber's seal grants both consent-hash keys (OD-C57-7), so it writes the same two keys with the recorded hashes and drops nothing.
    expect(chamber.results.run.afterSecond).toEqual(stock.results.run.afterSecond);
    expect(chamber.diagnostics.filter((d) => d.kind === "storage-scope" && d.disposition === "dropped")).toEqual([]);
    expect(chamber.network.map((n) => new URL(n.url).pathname)).toEqual(stock.network.map((n) => new URL(n.url).pathname));
  }, T);

  // OD-C57-8: a returning visitor has the saved Adobe 1.0 hash (and stock's consent and identity cookies) at boot and the site repeats the same
  // Adobe 1.0-only setConsent. Stock sends nothing (the stored hash matches), so the chamber must not reset the seal to pending: events stay released.
  it("071-125 a returning visitor repeating the same Adobe 1.0 setConsent sends no request and leaves events released, not held (OD-C57-8)", async () => {
    const fx = await loadFixture(FIXTURE);
    const returning = { ...fx, manifest: { ...fx.manifest, input_state: { ...fx.manifest.input_state, storage_before: fx.manifest.input_state.storage_after } } };
    const r = await replayFixture(browser, returning, {
      seed: true, event: null, skipSteps: true, bootOptions: { consentHold: null, thirdPartyCookiesEnabled: false },
      respond: async () => "abort",
      run: async (page) => {
        const call = await chamberCall(page, A1);
        await page.evaluate(() => window.__handle.push({ event: "page_view", xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } } } }));
        await page.waitForTimeout(2500);
        return { call };
      },
    });
    // The seal is not pending: no event is held at it.
    expect(r.diagnostics.filter((d) => d.kind === "consent" && d.disposition === "held")).toEqual([]);
    expect(r.results.run.call).toEqual({});
    expect(r.network.filter((n) => /privacy\/set-consent/.test(n.url))).toEqual([]);
    // Released, not held: the page view leaves the chamber toward the Edge interact endpoint.
    expect(r.network.filter((n) => n.method === "POST" && /\/ee\/.*\/interact/.test(n.url)).length).toBeGreaterThan(0);
  }, T);

  // OD-C57-8 / review v2 N1: stock clears its hash store unless the identity cookie exists AND the stored consent parses with a `general` entry,
  // so a consent cookie without `general` must not be trusted: the same repeat then goes to the Edge like stock.
  it("071-125 a saved hash with a consent cookie lacking a general entry is not trusted, so the repeat is sent like stock (OD-C57-8)", async () => {
    const fx = await loadFixture(FIXTURE);
    const after = fx.manifest.input_state.storage_after;
    const cookies = after.cookies.map((c) => (/_consent$/.test(c.name) ? { ...c, value: "x=y" } : c));
    const returning = { ...fx, manifest: { ...fx.manifest, input_state: { ...fx.manifest.input_state, storage_before: { ...after, cookies } } } };
    const r = await replayFixture(browser, returning, {
      seed: true, event: null, skipSteps: true, bootOptions: { consentHold: null, thirdPartyCookiesEnabled: false },
      respond: async () => "abort",
      run: async (page) => ({ call: await chamberCall(page, A1).catch((e) => ({ error: String(e) })) }),
    });
    expect(r.network.filter((n) => /privacy\/set-consent/.test(n.url)).length).toBeGreaterThan(0);
  }, T);

  // OD-C57-9 (option b): a refusal is never short-circuited by a seeded hash. The hash keys and cookies are chamber-writable, so a planted
  // matching hash (here the stock hash of {general:"out"}) must not swallow the page's Adobe 1.0 refusal: the call goes to the seal, which is
  // left pending (the refusal is not sent here) and no event is released: held, fail-safe, not denied.
  it("071-125 a planted hash matching an Adobe 1.0 general:out refusal does not swallow it: the seal leaves granted and events are held (OD-C57-9)", async () => {
    const fx = await loadFixture(FIXTURE);
    const after = fx.manifest.input_state.storage_after;
    const ls = { ...after.local_storage, [KEY("Adobe.1.0")]: "c9b8d236" };
    const returning = { ...fx, manifest: { ...fx.manifest, input_state: { ...fx.manifest.input_state, storage_before: { ...after, local_storage: ls } } } };
    const r = await replayFixture(browser, returning, {
      seed: true, event: null, skipSteps: true, bootOptions: { consentHold: null, thirdPartyCookiesEnabled: false },
      respond: async () => "abort",
      run: async (page) => {
        const call = await chamberCall(page, [{ standard: "Adobe", version: "1.0", value: { general: "out" } }]).catch((e) => ({ error: String(e) }));
        await page.evaluate(() => window.__handle.push({ event: "page_view", xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } } } }));
        await page.waitForTimeout(2500);
        return { call };
      },
    });
    expect(r.network.filter((n) => n.method === "POST" && /\/ee\/.*\/interact/.test(n.url))).toEqual([]);
    expect(r.diagnostics.filter((d) => d.kind === "consent" && d.disposition === "held").length).toBeGreaterThan(0);
  }, T);

  // Review v3 B3 (OD-C57-9 allowlist): a call is short-circuited by a seeded hash only when EVERY entry is an explicit grant (Adobe 1.0
  // `general:"in"`, Adobe 2.0 with every `val` "y"). Any other entry sends the whole call to the seal, so nothing is released.
  const fnv = (entry) => {
    const { standard: _s, version: _v, ...rest } = entry;
    const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
    let t = 2166136261;
    for (const b of new TextEncoder().encode(canon(rest))) { t ^= b; t = Math.imul(t, 16777619); }
    return (t >>> 0).toString(16).padStart(8, "0");
  };
  const seededCall = async (planted, consent) => {
    const fx = await loadFixture(FIXTURE);
    const after = fx.manifest.input_state.storage_after;
    const returning = { ...fx, manifest: { ...fx.manifest, input_state: { ...fx.manifest.input_state, storage_before: { ...after, local_storage: { ...after.local_storage, ...planted } } } } };
    return replayFixture(browser, returning, {
      seed: true, event: null, skipSteps: true, bootOptions: { consentHold: null, thirdPartyCookiesEnabled: false },
      respond: async () => "abort",
      run: async (page) => {
        await chamberCall(page, consent).catch((e) => ({ error: String(e) }));
        await page.evaluate(() => window.__handle.push({ event: "page_view", xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } } } }));
        await page.waitForTimeout(2500);
        return {};
      },
    });
  };
  const heldNotReleased = (r) => {
    expect(r.network.filter((n) => n.method === "POST" && /\/ee\/.*\/interact/.test(n.url))).toEqual([]);
    expect(r.diagnostics.filter((d) => d.kind === "consent" && d.disposition === "held").length).toBeGreaterThan(0);
  };
  it("071-125 [Adobe 1.0 out, Adobe 1.0 in] with the honest saved in-hash is not short-circuited: the refusal reaches the seal (review v3 B3a)", async () => {
    heldNotReleased(await seededCall({}, [{ standard: "Adobe", version: "1.0", value: { general: "out" } }, A1[0]]));
  }, T);
  it("071-125 [Adobe 1.0 in, Adobe 2.0 collect n] with a planted 2.0 hash is not short-circuited (review v3 B3b)", async () => {
    const a2n = { standard: "Adobe", version: "2.0", value: { collect: { val: "n" } } };
    heldNotReleased(await seededCall({ [KEY("Adobe.2.0")]: fnv(a2n) }, [A1[0], a2n]));
  }, T);
  it("071-125 a planted hash matching an Adobe 2.0 collect pending entry is not short-circuited (review v3 N-c)", async () => {
    const a2p = { standard: "Adobe", version: "2.0", value: { collect: { val: "pending" } } };
    heldNotReleased(await seededCall({ [KEY("Adobe.2.0")]: fnv(a2p) }, [a2p]));
  }, T);
  it("071-125 a planted hash matching an Adobe 1.0 general:pending entry is not short-circuited: only an explicit grant skips (review v4 item 6)", async () => {
    const a1p = { standard: "Adobe", version: "1.0", value: { general: "pending" } };
    heldNotReleased(await seededCall({ [KEY("Adobe.1.0")]: fnv(a1p) }, [a1p]));
  }, T);
});
