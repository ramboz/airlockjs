// Spec 071-86 (ADR-0074 D2): a page `defaultConsent: "out"` holds until the consent manager grants; the worker never resets it to
// "pending"; bad values are rejected like stock and "in" is refused. E-18 and E-19.3 are compared through the local receiving sink
// (ADR-0073), stock Alloy 2.31.1 on the main thread (the reference arm) against the REAL chamber, both in real Chromium, both
// served only recorded bytes (a refusal fails the run). The stock declined-path recording is the local one of 071-65
// (test/fixtures/adobe-capture/local-recording-071-65.json, no Edge traffic). Gated like the other real-browser tests
// (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run. Each anchored assertion carries its row ID within two
// lines (R56-6). E-06.6 stays open: only its first half (the stock message) is pinned here.
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { bootAlloy } from "../adapters/eds/index.js";
import { mergeDefaultConsent } from "../connectors/alloy/consent.js";
import { EVIDENCE_DIR } from "./helpers/offline-evidence.js";
import { createSink, writeSinkLedger } from "./helpers/airlock-sink.js";
import { recordViolation, launchArgsUsed } from "./helpers/offline-guard.js";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const guarded = real && globalThis.__airlockOfflineGuard === true;
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
const LANDING = "https://example.com/landing";
const recorded = (scenario) => JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-65.json", "utf8")).scenarios[scenario].result;

describe("071-86 the merge: a page out is never replaced by the derived pending", () => {
  it("071-86 merge: page out wins over a derived pending; otherwise the derived posture, then the page value", () => {
    expect(mergeDefaultConsent("out", "pending")).toBe("out");
    expect(mergeDefaultConsent("out", undefined)).toBe("out");
    expect(mergeDefaultConsent(undefined, "pending")).toBe("pending");
    expect(mergeDefaultConsent("pending", undefined)).toBe("pending");
    expect(mergeDefaultConsent(undefined, undefined)).toBeUndefined();
  });
});

describe("071-86 bootAlloy validates the page defaultConsent", () => {
  const base = { bundleUrl: "/rig/alloy.min.js", datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg" };

  it("071-86 a bad value is rejected with stock's own message (E-06.6 stays open: the multi-problem and wrong-type clauses are not met)", async () => {
    const want = recorded("default-consent-enum").configure.err;
    await expect(bootAlloy({ ...base, defaultConsent: "maybe" })).rejects.toThrow(want);
  });

  it("071-86 a non-string value is rejected like stock, quoting the value as given", async () => {
    await expect(bootAlloy({ ...base, defaultConsent: 5 })).rejects.toThrow(/'defaultConsent': Expected one of these values: \["in","out","pending"\], but got 5\./);
  });

  it("071-86 \"in\" is refused with a pointer to the consent manager", async () => {
    await expect(bootAlloy({ ...base, defaultConsent: "in" })).rejects.toThrow(/defaultConsent "in" is refused.*consent manager/);
  });

  it("071-86 \"out\" with the consent hold off and no consent is refused: nothing could ever lift it", async () => {
    await expect(bootAlloy({ ...base, defaultConsent: "out", consentHold: false })).rejects.toThrow(/defaultConsent "out" cannot be lifted.*consent manager/);
  });
});

describe.runIf(real)("071-86 defaultConsent out (real Chromium, sink-served)", () => {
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
      writeSinkLedger("071-86", ledger, EVIDENCE_DIR);
    }
  });
  afterEach(async () => { for (const s of sinks) await s.sink.close().catch(() => {}); });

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
      for (const [cmd, opts] of calls) out.push(await window.stockAlloy(cmd, opts).then((v) => ({ ok: JSON.parse(JSON.stringify(v ?? null)) }), (e) => ({ err: String(e && e.message) })));
      return out;
  }, { config, calls });
  const chamberRun = (page, calls) => page.evaluate(async (calls) => {
    const out = [];
    for (const [cmd, opts] of calls) {
      try {
        const h = window.__handle;
        const v = cmd === "sendEvent" ? await h.sendEvent(opts) : cmd === "setConsent" ? await h.setAdobeConsent(opts.consent, {}) : await h.command(cmd, opts);
        out.push({ ok: JSON.parse(JSON.stringify(v ?? null)) });
      } catch (e) { out.push({ err: String(e && e.message) }); }
    }
    return out;
  }, calls);
  // Stock gets `defaultConsent: "out"`; the chamber gets the page option, with a consent manager wired but silent (a pending vector).
  const pair = async (row, fixture, calls) => {
    const sink = await open(row, fixture);
    const stock = await replayFixture(browser, fixture, { boot: false, event: null, respond: respondFrom(sink, "stock"), run: (page) => stockRun(page, { defaultConsent: "out" }, calls) });
    const chamber = await replayFixture(browser, fixture, { event: null, bootOptions: { consentHold: null, defaultConsent: "out" }, respond: respondFrom(sink, "chamber"), run: (page) => chamberRun(page, calls) });
    return { stock: stock.results.run, chamber: chamber.results.run, ledger: sink.ledger().records };
  };
  const interacts = (r, arm) => r.ledger.filter((x) => x.arm === arm && x.matchKey.includes("interact")).length;

  it("071-86 E-18 with defaultConsent out a send resolves {} and sends nothing, as on stock; it is lifted only by the grant, and the earlier send is not flushed", async () => {
    const r = await pair("E-18", "s6-in", [["sendEvent", { xdm: { eventType: PV } }], ["setConsent", { consent: IN }], ["sendEvent", { xdm: { eventType: PV } }]]);
    // E-18: the stock recording of the declined path (a send resolves `{}`), then the same on the chamber arm, and no interact leaves before the grant.
    expect(r.stock[0]).toEqual(recorded("default-out-send").sendEvent);
    expect(r.chamber[0]).toEqual(r.stock[0]);
    // After the grant both arms send exactly one interact (the later event); the event made while out is dropped, never queued and flushed (never "pending").
    expect(r.stock[2].ok).toHaveProperty("propositions");
    expect(r.chamber[2].ok).toHaveProperty("propositions");
    expect(interacts(r, "stock")).toBe(1);
    expect(interacts(r, "chamber")).toBe(1);
  }, T);

  it("071-86 E-19.3 with defaultConsent out appendIdentityToUrl returns its options unchanged and sends nothing, on stock and on the chamber", async () => {
    const r = await pair("E-19.3", "s6-in", [["appendIdentityToUrl", { url: LANDING }]]);
    // E-19.3: the stock recording returns the url unchanged; the chamber arm does the same and no request reaches the sink from either arm.
    expect(r.stock[0]).toEqual(recorded("append-identity-default-out").appendIdentityToUrl);
    expect(r.chamber[0]).toEqual(r.stock[0]);
    expect(r.ledger).toEqual([]);
  }, T);
});
