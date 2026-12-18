// Spec 071-121: "Identity cookie not found" lets the queued events through (E-20). Stock Alloy 2.31.1 on the main thread (the reference arm)
// against the REAL chamber, both in real Chromium, both answered only by the ADR-0073 local sink from the committed s6-in recording (interacts
// seq 3 and 4, same match key, no identity cookie in either answer; a refusal fails the run). With only the org cluster cookie on the page and
// thirdPartyCookiesEnabled:false, the first request starts the identity wait, the second is queued behind it (stock logs "Delaying request while
// retrieving ECID from server."), the answer carries no identity cookie, the wait rejects internally and the queued request still goes out as an
// interact. Only the response trigger is shown; the request-failure trigger needs a second recorded entry after a failure. Gated
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run. Each anchored assertion carries its row ID within two lines (R56-6).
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
const IDENTITY_A = "CiY1OTkzNjkyNDYzNjkyNDAwMTY3MzgzMzAzOTE2NTQzODA5Mzk0NVISCO_qhqWfNBABGAEqA09SMjAA8AHv6oalnzQ=";
const name = (kind) => `kndctr_${BARE_A}_AdobeOrg_${kind}`;

describe.runIf(real)("071-121 identity cookie not found lets queued events through (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-121", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

  // Arrival and serve order of the interacts per arm; the first answer is held so a request sent without waiting for it would arrive first.
  const order = { stock: [], chamber: [] };
  const respondFrom = (sink, arm) => async (req) => {
    const isInteract = req.method() === "POST" && /\/v\d+\/interact\?/.test(req.url());
    const n = isInteract ? order[arm].filter((e) => e.startsWith("recv")).length + 1 : 0;
    if (isInteract) order[arm].push(`recv${n}`);
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (isInteract && n === 1) await new Promise((r) => setTimeout(r, 300));
    if (isInteract) order[arm].push(`serve${n}`);
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  // Two sendEvents issued together, so the second is queued behind the first one's identity wait.
  const stockRun = (page) => page.evaluate(async ({ pv }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", defaultConsent: "in", thirdPartyCookiesEnabled: false, debugEnabled: false });
    const one = () => window.stockAlloy("sendEvent", { xdm: { eventType: pv } }).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
    return Promise.all([one(), one()]);
  }, { pv: PV });
  const chamberRun = (page) => page.evaluate(async (pv) => {
    const one = () => window.__handle.sendEvent({ xdm: { eventType: pv } }).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) }));
    return Promise.all([one(), one()]);
  }, PV);

  const pair = async (cookies) => {
    order.stock.length = 0; order.chamber.length = 0;
    const fixture = "s6-in";
    const host = new URL(loadFixtureFile(fixture).data.manifest.input_state.url).hostname;
    const extraCookies = cookies.map(([n, value]) => ({ name: n, value, domain: host }));
    const sink = await createSink({ fixture });
    sinks.push({ row: "E-20", sink });
    const common = { seed: false, extraCookies, event: null };
    const stock = await replayFixture(browser, fixture, { ...common, boot: false, respond: respondFrom(sink, "stock"), run: stockRun });
    const chamber = await replayFixture(browser, fixture, { ...common, bootOptions: { consentHold: false, thirdPartyCookiesEnabled: false }, respond: respondFrom(sink, "chamber"), run: chamberRun });
    sink.assertNoRefusals();
    return { stock, chamber, order: { stock: [...order.stock], chamber: [...order.chamber] } };
  };
  const interacts = (r) => r.network.filter((n) => n.method === "POST" && /\/v\d+\/interact\?/.test(n.url));
  const pathOf = (n) => new URL(n.url).pathname;
  const entryKeys = (n) => (JSON.parse(n.body).meta?.state?.entries ?? []).map((e) => e.key).sort();
  const CLUSTER = [name("cluster"), "or2"];

  it("071-121 E-20 with no identity cookie in the answer, both arms still send the queued second request, both calls resolve and the chamber equals stock", async () => {
    const { stock, chamber, order: seen } = await pair([CLUSTER]);
    // E-20: one at a time on both arms; the second request arrives only after the first answer was served.
    expect(seen.stock).toEqual(["recv1", "serve1", "recv2", "serve2"]);
    expect(seen.chamber).toEqual(["recv1", "serve1", "recv2", "serve2"]);
    for (const r of [stock, chamber]) {
      // E-20: exactly two interacts, both to the or2 path, both served (no refusal).
      expect(interacts(r).map(pathOf)).toEqual(["/ee/or2/v1/interact", "/ee/or2/v1/interact"]);
      // E-20: both sendEvent promises resolve (the internal identity-wait rejection is not surfaced).
      expect(r.results.run.every((x) => "ok" in x)).toBe(true);
    }
    // E-20: the chamber results deep-equal stock, apart from the chamber's usual empty `decisions` list (as in 071-115).
    const plain = (rs) => rs.map(({ ok }) => ({ ok: { ...ok, decisions: ok.decisions?.length ? ok.decisions : undefined } }));
    expect(plain(chamber.results.run)).toEqual(plain(stock.results.run));
  }, T);

  it("071-121 E-20 neither arm ends with an identity cookie, and the released second request carries no identity entry", async () => {
    const { stock, chamber } = await pair([CLUSTER]);
    for (const r of [stock, chamber]) {
      // E-20: the jar has no identity cookie after the run.
      expect(r.pageCookies.map((c) => c.name)).not.toContain(name("identity"));
      // E-20: the second interact has no identity state entry.
      expect(entryKeys(interacts(r)[1])).not.toContain(name("identity"));
    }
    expect(entryKeys(interacts(chamber)[1])).toEqual(entryKeys(interacts(stock)[1]));
  }, T);

  it("071-121 E-20 contrast: with a valid identity cookie seeded both requests carry the identity entry on both arms, so the no-cookie case is a different branch", async () => {
    const { stock, chamber } = await pair([CLUSTER, [name("identity"), IDENTITY_A]]);
    for (const r of [stock, chamber]) {
      // E-20: both requests carry the identity entry when the cookie exists.
      expect(interacts(r).map(entryKeys)).toEqual([[name("cluster"), name("identity")], [name("cluster"), name("identity")]]);
    }
  }, T);
});
