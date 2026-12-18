// Spec 071-126: REC-4 chamber query parity (capture plan c57-capture-plan-ext.md section 2, item 2). On the existing `s1-base` recording, stock
// Alloy 2.31.1 on the main thread and the REAL chamber, both in real Chromium, send the planned REC-4 `sendEvent`; every Edge request is
// answered from the recording (zero outbound). The chamber's query must match stock: the page surface, the `ruleset-item` schema and the
// sink shape (both arms agree). If this fails, REC-4 is not run. Gated (`AIRLOCK_REAL_CHROMIUM=1`).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { createSink, matchKey } from "./helpers/airlock-sink.js";
import { recordViolation } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const RULESET = "https://ns.adobe.com/personalization/ruleset-item";
// The REC-4 call exactly as the probe sends it.
const REC4 = { renderDecisions: false, xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock-other" } } }, personalization: { defaultPersonalizationEnabled: true } };

describe.runIf(real)("071-126 REC-4 chamber query parity on s1-base (real Chromium, sink-served, zero outbound)", () => {
  let browser;
  let sink;
  beforeAll(async () => { browser = await chromium.launch(); sink = await createSink({ fixture: "s1-base" }); }, T);
  afterAll(async () => { await sink?.close().catch(() => {}); await browser?.close(); });

  const respondFrom = (arm) => async (req) => {
    const out = await sink.handle({ method: req.method(), url: req.url(), body: req.postData(), arm });
    if (out.outcome === "served") return { status: out.status, headers: out.headers, body: out.body };
    if (out.outcome === "refused") recordViolation("no-recorded-match", `${req.method()} ${out.key || out.reason}`);
    return "abort";
  };
  // `cfg` is the page's configure options; the chamber gets the same two through its boot options.
  const stockRun = (cfg) => (page) => page.evaluate(async ({ opts, cfg }) => {
    window.__alloyNS = ["stockAlloy"];
    window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
    window.stockAlloy.q = [];
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "0000000000000000000000AA@AdobeOrg", defaultConsent: "in", ...cfg });
    return window.stockAlloy("sendEvent", opts).then((v) => ({ ok: Object.keys(v ?? {}).sort() }), (e) => ({ err: String(e && e.message).slice(0, 80) }));
  }, { opts: REC4, cfg });
  const chamberRun = async (page) => page.evaluate(async (opts) => {
    try {
      const alloy = window.AirlockEds.createAlloyCommandBridge(window.__handle);
      const v = await alloy("sendEvent", opts);
      return { ok: Object.keys(JSON.parse(JSON.stringify(v ?? {}))).sort() };
    } catch (e) { return { err: String(e && e.message).slice(0, 80) }; }
  }, REC4);
  const interact = (r) => r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url));
  // Held-request mode: the request is aborted (nothing is answered) and its body is read from the aborted request.
  const held = () => async () => "abort";
  const arms = async (cfg, boot, respond) => {
    const stock = await replayFixture(browser, "s1-base", { boot: false, event: null, respond: respond("stock"), run: stockRun(cfg) });
    const chamber = await replayFixture(browser, "s1-base", { event: null, bootOptions: { consentHold: false, ...boot }, respond: respond("chamber"), run: chamberRun });
    const [s] = interact(stock);
    const [c] = interact(chamber);
    expect(s, "stock sent one interact").toBeTruthy();
    expect(c, "chamber sent one interact").toBeTruthy();
    return { stock, chamber, s, c, sq: JSON.parse(s.body).events[0].query.personalization, cq: JSON.parse(c.body).events[0].query.personalization };
  };
  const sameQuery = ({ s, c, sq, cq }) => {
    expect(sq.schemas).toContain(RULESET);
    expect(cq.schemas).toEqual(sq.schemas);
    expect(cq.surfaces).toEqual(sq.surfaces);
    expect(cq.surfaces.length).toBeGreaterThan(0);
    expect(cq.decisionScopes ?? []).toEqual(sq.decisionScopes ?? []);
    expect(matchKey("POST", c.url, c.body)).toBe(matchKey("POST", s.url, s.body));
  };

  it("071-126 the chamber REC-4 sendEvent sends the same personalization query (surface, ruleset-item schema, scopes) and sink key as stock, served from s1-base", async () => {
    const r = await arms({}, {}, respondFrom);
    sink.assertNoRefusals();
    sameQuery(r);
    expect(r.stock.results.run).toEqual(r.chamber.results.run);
  }, T);

  it("071-126 with the REC-4 live config (thirdPartyCookiesEnabled false) the chamber arm sends the same personalization query as stock (held requests, nothing answered)", async () => {
    const r = await arms({ thirdPartyCookiesEnabled: false }, { thirdPartyCookiesEnabled: false }, held);
    sameQuery(r);
    expect(new URL(r.s.url).hostname).toBe("edge.adobedc.net");
    expect(new URL(r.c.url).hostname).toBe("edge.adobedc.net");
    expect(JSON.parse(r.c.body).query.identity.fetch).toEqual(JSON.parse(r.s.body).query.identity.fetch);
  }, T);
});
