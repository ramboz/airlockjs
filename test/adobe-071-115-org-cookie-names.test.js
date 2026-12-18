// Spec 071-115: the configured orgId namespaces the client-side cookie names (SR-25.4). Stock Alloy 2.31.1 on the main thread (the
// reference arm) against the REAL chamber, both in real Chromium, both answered only by the ADR-0073 local sink from the committed
// s1-base and s2-base recordings (a refusal fails the run). Cookies for two organisations sit in the same browser; both arms boot as
// the second one. In pinned Alloy 2.31.1 the client derives the identity, cluster and consent names (K(e,t), defined at byte 6348) only to read them (6709, 17433, 28836, 65745) and to clear consent (66864); the state-entry filter kn (28113) matches the same prefix; those names are written only from the Edge state:store keys. K is also used by Advertising (kndctr_<org>_advertising, read and write) and Brand Concierge (kndctr_<org>_bc_session_id), outside this row. Gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded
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
const PV = "web.webpagedetails.pageViews";
const BARE_A = "DEADBEEFDEADBEEFDEADBEEF";
const BARE_B = "BBBBBBBBBBBBBBBBBBBBBBBB";
const ORG_B = `${BARE_B}@AdobeOrg`;
const IDENTITY_A = "CiY1OTkzNjkyNDYzNjkyNDAwMTY3MzgzMzAzOTE2NTQzODA5Mzk0NVISCO_qhqWfNBABGAEqA09SMjAA8AHv6oalnzQ=";
const IDENTITY_B = "CiY5MDc4ODAwMjAyODkzMTgzNzU0MjcwODIzNzI0NjAzMjY4MDY0NFISCOuPgqWfNBABGAEqA09SMjAA8AHrj4KlnzQ=";
const name = (bare, kind) => `kndctr_${bare}_AdobeOrg_${kind}`;

describe.runIf(real)("071-115 orgId namespaces the cookie names, client side (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-115", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  const respondFrom = (sink, arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  const stockRun = (page, orgId) => page.evaluate(async ({ orgId, pv }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId, defaultConsent: "in", debugEnabled: false });
    return window.stockAlloy("sendEvent", { xdm: { eventType: pv } }).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
  }, { orgId, pv: PV });
  const chamberRun = (page) => page.evaluate(async (pv) => {
    try { return { ok: JSON.parse(JSON.stringify((await window.__handle.sendEvent({ xdm: { eventType: pv } })) ?? null)) }; } catch (e) { return { err: String(e && e.message) }; }
  }, PV);

  // Both arms boot as ORG_B with no fixture cookies; only the cookies given here exist. The sink answers from `fixture`.
  const pair = async (fixture, cookies) => {
    const host = new URL(loadFixtureFile(fixture).data.manifest.input_state.url).hostname;
    const extraCookies = cookies.map(([n, value]) => ({ name: n, value, domain: host }));
    const sink = await createSink({ fixture });
    sinks.push({ row: "SR-25.4", sink });
    const common = { seed: false, extraCookies, event: null };
    const stock = await replayFixture(browser, fixture, { ...common, boot: false, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, ORG_B) });
    const chamber = await replayFixture(browser, fixture, { ...common, bootOptions: { orgId: ORG_B }, respond: respondFrom(sink, "chamber"), run: chamberRun });
    sink.assertNoRefusals();
    return { stock, chamber };
  };
  const interacts = (r) => r.network.filter((n) => n.method === "POST" && /\/v\d+\/interact\?/.test(n.url));
  const pathOf = (n) => new URL(n.url).pathname;
  const entryKeys = (n) => (JSON.parse(n.body).meta?.state?.entries ?? []).map((e) => e.key).sort();

  it("071-115 SR-25.4 the second organisation's hint, identity and names are used, the first organisation's are ignored, and no URL carries either id", async () => {
    const { stock, chamber } = await pair("s2-base", [
      [name(BARE_A, "cluster"), "va6"], [name(BARE_A, "identity"), IDENTITY_A],
      [name(BARE_B, "cluster"), "or2"], [name(BARE_B, "identity"), IDENTITY_B],
    ]);
    const s = interacts(stock);
    const c = interacts(chamber);
    // SR-25.4: the orgB cluster value ("or2") picks the path, not the orgA one ("va6"), on both arms.
    expect(s.map(pathOf)).toEqual(["/ee/or2/v1/interact"]);
    expect(c.map(pathOf)).toEqual(s.map(pathOf));
    // SR-25.4: the state entries carry only the orgB names, the same on both arms.
    expect(entryKeys(s[0])).toEqual([name(BARE_B, "cluster"), name(BARE_B, "identity")]);
    expect(entryKeys(c[0])).toEqual(entryKeys(s[0]));
    // SR-25.4: neither organisation id is in any request URL, raw or encoded.
    for (const n of [...stock.network, ...chamber.network]) {
      expect(decodeURIComponent(n.url)).not.toContain("AdobeOrg");
      expect(n.url).not.toContain(BARE_A);
      expect(n.url).not.toContain(BARE_B);
    }
  }, T);

  it("071-115 SR-25.4 with only the first organisation's cookies present, both arms send the unhinted path with no state entries", async () => {
    const { stock, chamber } = await pair("s1-base", [[name(BARE_A, "cluster"), "or2"], [name(BARE_A, "identity"), IDENTITY_A]]);
    const s = interacts(stock);
    const c = interacts(chamber);
    // SR-25.4: orgA's "or2" hint and identity are not read by an orgB client.
    expect(s.map(pathOf)).toEqual(["/ee/v1/interact"]);
    expect(c.map(pathOf)).toEqual(s.map(pathOf));
    expect(entryKeys(s[0])).toEqual([]);
    expect(entryKeys(c[0])).toEqual([]);
  }, T);

  it("071-115 SR-25.4 a second-organisation consent cookie of out stops sending on both arms; a first-organisation one does not", async () => {
    const out = await pair("s1-base", [[name(BARE_B, "identity"), IDENTITY_B], [name(BARE_B, "consent"), "general=out"]]);
    // SR-25.4: the orgB consent cookie is read, so neither arm sends an interact request.
    expect(interacts(out.stock)).toHaveLength(0);
    expect(interacts(out.chamber)).toHaveLength(0);
    // SR-25.4: both arms resolve (neither rejects or fails early) with nothing returned; the chamber adds its usual empty lists.
    expect(out.stock.results.run).toEqual({ ok: {} });
    expect(out.chamber.results.run).toEqual({ ok: { decisions: [], destinations: [], propositions: [] } });
    const foreign = await pair("s1-base", [[name(BARE_A, "identity"), IDENTITY_A], [name(BARE_A, "consent"), "general=out"]]);
    // SR-25.4: the orgA consent cookie is not read, so both arms still send.
    expect(interacts(foreign.stock)).toHaveLength(1);
    expect(interacts(foreign.chamber)).toHaveLength(1);
  }, T);

  it("071-115 SR-25.4 a second-organisation consent cookie with no second-organisation identity cookie is cleared by both arms, and both still send", async () => {
    const cleared = await pair("s1-base", [[name(BARE_B, "consent"), "general=out"]]);
    // SR-25.4: stock clears the orgB consent cookie when orgB has no identity cookie and then sends; the chamber does the same.
    for (const r of [cleared.stock, cleared.chamber]) {
      expect(interacts(r)).toHaveLength(1);
      expect(r.pageCookies.map((c) => c.name)).not.toContain(name(BARE_B, "consent"));
    }
  }, T);
});
