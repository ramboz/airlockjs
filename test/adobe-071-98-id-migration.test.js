// Spec 071-98 (ADR-0074): `idMigrationEnabled` is a chamber config file key handed to stock `configure`. SR-28.1 (false: the legacy
// AMCV_<org> cookie is neither read nor written) and SR-28.2 (true: an existing legacy ECID cookie becomes the identity) are compared
// between stock Alloy 2.31.1 on the main thread and the chamber, both served only recorded bytes by the ADR-0073 local sink, with the
// cookie seeded and absent and the option true and false. No live run and no new recording. Real-browser tests are gated
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run. Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { validateChamberConfig, mergeChamberConfig } from "../connectors/alloy/chamber-config.js";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 90000;
const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = { true: join(ROOT_DIR, "rig/alloy-id-migration-on-config.js"), false: join(ROOT_DIR, "rig/alloy-id-migration-off-config.js") };
const ORG = "908936ED5D35CC220A495CD4@AdobeOrg";
const COOKIE_NAME = `AMCV_${encodeURIComponent(ORG)}`;
const SEED_ECID = "11112222333344445555666677778888999900";
const SEED_VALUE = `MCMID|${SEED_ECID}`;
const PV = "web.webpagedetails.pageViews";
const HOST = "main--aem-eds-airlock-poc--adobe-rnd.aem.page";

describe("071-98 idMigrationEnabled is a plain chamber file key", () => {
  it("071-98 the file may carry idMigrationEnabled true or false: it is not blocked, not mirrored, and the merge keeps it", () => {
    for (const value of [true, false]) {
      expect(() => validateChamberConfig({ idMigrationEnabled: value }, {}, {})).not.toThrow();
      expect(mergeChamberConfig({ idMigrationEnabled: value }, {}).idMigrationEnabled).toBe(value);
    }
  });
});

describe.runIf(real)("071-98 idMigrationEnabled against the legacy AMCV cookie (real Chromium)", () => {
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
      writeSinkLedger("071-98", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  // The sink serves the first Edge request of the kind under test; later requests of the run are held, never refused or invented.
  const respondFrom = (sink, arm, asked, kind) => async (req) => {
    const wanted = kind.test(new URL(req.url()).pathname);
    if (wanted) asked.push({ arm, url: req.url(), body: req.postData() });
    if (!wanted) return "abort";
    if (asked.filter((x) => x.arm === arm).length > 1) await new Promise(() => {});
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const stockRun = (page, config) => page.evaluate(async ({ config, pv }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
    window.stockAlloy("sendEvent", { xdm: { eventType: pv } }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
  }, { config, pv: PV });
  const chamberRun = (page) => page.evaluate(async (pv) => {
    window.__handle.sendEvent({ xdm: { eventType: pv } }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2500));
  }, PV);
  // The cookie jar, not document.cookie: the jar shows the Domain attribute (a Domain cookie is listed as ".host", a host-only one as "host").
  const jarOf = async (page) => (await page.context().cookies()).filter((c) => c.name.startsWith("AMCV_")).map((c) => ({ name: decodeURIComponent(c.name), value: c.value, domain: c.domain })).sort((a, b) => a.domain.localeCompare(b.domain));
  const amcv = async (page) => (await jarOf(page)).map((c) => c.value);

  // One arm pair for a fixture, a seeded or absent AMCV cookie and the option value. The first Edge request and the AMCV cookie values are kept.
  const pair = async (row, fixture, kind, { seeded, option }) => {
    const sink = await createSink({ fixture });
    sinks.push({ row, sink });
    const asked = [];
    const extraCookies = seeded ? [{ name: COOKIE_NAME, value: SEED_VALUE, domain: HOST }] : [];
    const stockConfig = { idMigrationEnabled: option };
    // s5-fresh records only the identity acquire the chamber sends first; stock sends a direct interact it has no recording for, so that fixture runs the chamber arm alone.
    const stock = fixture !== "s1-base" ? { results: { run: { amcv: [], jar: [] } } } : await replayFixture(browser, fixture, {
      boot: false, event: null, extraCookies, respond: respondFrom(sink, "stock", asked, kind),
      run: async (page) => { await stockRun(page, stockConfig); return { amcv: await amcv(page), jar: await jarOf(page) }; },
    });
    // consentHold false opens the analytics_storage and personalization purposes the AMCV_ cookie grant needs; stock runs defaultConsent "in".
    const chamber = await replayFixture(browser, fixture, {
      event: null, extraCookies, chamberConfigFile: FILE[option], bootOptions: { consentHold: false },
      respond: respondFrom(sink, "chamber", asked, kind),
      run: async (page) => {
        await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
        await chamberRun(page);
        return { amcv: await amcv(page), jar: await jarOf(page) };
      },
    });
    const first = (arm) => asked.find((x) => x.arm === arm);
    const ecidOf = (x) => { const b = x && JSON.parse(x.body || "{}"); return b && b.xdm && b.xdm.identityMap && b.xdm.identityMap.ECID && b.xdm.identityMap.ECID[0].id; };
    return {
      stock: { path: first("stock") ? new URL(first("stock").url).pathname : undefined, ecid: ecidOf(first("stock")), amcv: stock.results.run.amcv, jar: stock.results.run.jar },
      chamber: { path: first("chamber") && new URL(first("chamber").url).pathname, ecid: ecidOf(first("chamber")), amcv: chamber.results.run.amcv, jar: chamber.results.run.jar },
    };
  };

  const has = (fixture) => fixture === "s1-base";
    it("071-98 SR-28.1 s1-base idMigrationEnabled false in the chamber file: no legacy ECID is read and no AMCV cookie is written, as on stock", async () => {
      const fixture = "s1-base"; const kind = /\/v1\/interact$/;
      const seeded = await pair("SR-28.1", fixture, kind, { seeded: true, option: false });
      expect(seeded.chamber.path).toMatch(kind);
      // SR-28.1: a seeded legacy cookie is not read: the request carries no ECID, and the seeded cookie is left as it was.
      expect(seeded.chamber.ecid).toBeUndefined();
      expect(seeded.chamber.amcv).toEqual([SEED_VALUE]);
      const absent = await pair("SR-28.1", fixture, kind, { seeded: false, option: false });
      // SR-28.1 anchor: with no cookie, none is written by the chamber.
      expect(absent.chamber.amcv).toEqual([]);
      if (has(fixture)) {
        expect(seeded.stock.path).toBe(seeded.chamber.path);
        expect(seeded.stock.ecid).toBeUndefined();
        expect(seeded.stock.amcv).toEqual([SEED_VALUE]);
        expect(absent.stock.amcv).toEqual([]);
        // With the option false both arms leave the jar identical, Domain attribute included.
        expect(seeded.chamber.jar).toEqual(seeded.stock.jar);
        expect(absent.chamber.jar).toEqual(absent.stock.jar);
      }
    }, T);

    it("071-98 SR-28.2 s1-base idMigrationEnabled true in the chamber file: an existing legacy ECID cookie becomes the identity, as on stock, and the chamber writes the cookie host-only where stock sets a Domain", async () => {
      const fixture = "s1-base"; const kind = /\/v1\/interact$/;
      const seeded = await pair("SR-28.2", fixture, kind, { seeded: true, option: true });
      expect(seeded.chamber.path).toMatch(kind);
      // SR-28.2: the seeded ECID is the identity sent by the chamber, and on stock.
      expect(seeded.chamber.ecid).toBe(SEED_ECID);
      const absent = await pair("SR-28.2", fixture, kind, { seeded: false, option: true });
      expect(absent.chamber.ecid).toBeUndefined();
      // SR-28.2 anchor: with no cookie, the chamber writes one AMCV cookie holding the identity it acquired.
      expect(absent.chamber.amcv).toHaveLength(1);
      expect(absent.chamber.amcv[0]).toMatch(/^MCMID\|\d{20,}$/);
      if (has(fixture)) {
        expect(seeded.stock.path).toBe(seeded.chamber.path);
        expect(seeded.stock.ecid).toBe(SEED_ECID);
        expect(absent.stock.ecid).toBeUndefined();
        expect(absent.stock.amcv).toHaveLength(1);
        expect(absent.stock.amcv[0]).toMatch(/^MCMID\|\d{20,}$/);
        // Known divergence, pinned: the cookie value matches stock but the attribute does not. Stock writes it with a Domain
        // (".host"), the chamber host-only. Seeded, stock keeps the host-only seed and adds a Domain cookie; the chamber
        // overwrites the seed in place. Not a granted Tier A change.
        expect(absent.stock.jar.map((c) => c.domain)).toEqual(["." + HOST]);
        expect(absent.chamber.jar.map((c) => c.domain)).toEqual([HOST]);
        expect(absent.chamber.jar[0].value).toBe(absent.stock.jar[0].value);
        expect(seeded.stock.jar.map((c) => [c.domain, c.value])).toEqual([["." + HOST, expect.stringMatching(/^MCMID\|\d{20,}$/)], [HOST, SEED_VALUE]]);
        expect(seeded.chamber.jar.map((c) => c.domain)).toEqual([HOST]);
        expect(seeded.chamber.jar[0].value).toBe(seeded.stock.jar[0].value);
      }
    }, T);

    it("071-98 s5-fresh chamber-only idMigrationEnabled false: the acquire carries no legacy ECID and no AMCV cookie is written", async () => {
      const fixture = "s5-fresh"; const kind = /\/identity\/acquire$/;
      const seeded = await pair("s5-fresh-corroboration", fixture, kind, { seeded: true, option: false });
      expect(seeded.chamber.path).toMatch(kind);
      // s5-fresh corroboration, false: the acquire carries no legacy ECID.
      expect(seeded.chamber.ecid).toBeUndefined();
      expect(seeded.chamber.amcv).toEqual([SEED_VALUE]);
      const absent = await pair("s5-fresh-corroboration", fixture, kind, { seeded: false, option: false });
      expect(absent.chamber.amcv).toEqual([]);
      if (has(fixture)) {
        expect(seeded.stock.path).toBe(seeded.chamber.path);
        expect(seeded.stock.ecid).toBeUndefined();
        expect(seeded.stock.amcv).toEqual([SEED_VALUE]);
        expect(absent.stock.amcv).toEqual([]);
      }
    }, T);

    it("071-98 s5-fresh chamber-only idMigrationEnabled true: the acquire carries the seeded legacy ECID and writes the cookie when absent", async () => {
      const fixture = "s5-fresh"; const kind = /\/identity\/acquire$/;
      const seeded = await pair("s5-fresh-corroboration", fixture, kind, { seeded: true, option: true });
      expect(seeded.chamber.path).toMatch(kind);
      // s5-fresh corroboration, true: the acquire carries the seeded ECID.
      expect(seeded.chamber.ecid).toBe(SEED_ECID);
      const absent = await pair("s5-fresh-corroboration", fixture, kind, { seeded: false, option: true });
      expect(absent.chamber.ecid).toBeUndefined();
      expect(absent.chamber.amcv).toHaveLength(1);
      expect(absent.chamber.amcv[0]).toMatch(/^MCMID\|\d{20,}$/);
      if (has(fixture)) {
        expect(seeded.stock.path).toBe(seeded.chamber.path);
        expect(seeded.stock.ecid).toBe(SEED_ECID);
        expect(absent.stock.ecid).toBeUndefined();
        expect(absent.stock.amcv).toHaveLength(1);
        expect(absent.stock.amcv[0]).toMatch(/^MCMID\|\d{20,}$/);
      }
    }, T);
});
