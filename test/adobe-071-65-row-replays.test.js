// Spec 071-65 (REC-2: second local recording batch): row-bound assertions replayed through the REAL chamber and seam in real
// Chromium, compared against the stock bundle's recorded in-page outputs (test/fixtures/adobe-capture/local-recording-071-65.json).
// The Airlock arm aborts every request; the SR-13 replay loads the s3-base capture for its request shape only, and its wire request is read from the aborted request's body.
// Gated like the other real-browser tests: `AIRLOCK_REAL_CHROMIUM=1`, and counted only from the guarded offline run (071-56).
// Each accepted row's anchored assertion carries its ID within two lines (R56-6); open rows pin the divergence and are NOT accepted.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { replayFixture, loadFixture } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const FIXTURE = "test/fixtures/adobe-capture/local-recording-071-65.json";
const recording = () => JSON.parse(readFileSync(FIXTURE, "utf8"));
const stock = (scenario) => recording().scenarios[scenario].result;

const ORG = "908936ED5D35CC220A495CD4@AdobeOrg";
const DS = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";
const BASE = { datastreamId: DS, orgId: ORG, consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const URL_IN = "https://example.com/landing";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe.runIf(real)("071-65 local-recording replays (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  // Boots with the given options and runs `src` against the handle `h`. `respond` defaults to aborting every request.
  // `workerLogs`, when given, collects the chamber worker's console lines emitted while `src` runs.
  const bootWith = async (options, src = 'return await settle(h.command("getLibraryInfo"));', respond = () => "abort", fixtureName = "s4-base", workerLogs = null) => {
    const opts = { ...BASE, ...options };
    const r = await replayFixture(browser, fixtureName, {
      boot: false, event: null, respond,
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>window.__boot="pending";AirlockEds.bootAlloy(${JSON.stringify(opts)}).then((h)=>{window.__handle=h;window.__boot="ok";},(e)=>{window.__boot="rej:"+e.message});</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot !== "pending", null, { timeout: 30000 });
        if (workerLogs) workerLogs.push("workers:" + page.workers().length);
        if (workerLogs) for (const w of page.workers()) w.on("console", (m) => workerLogs.push(`${m.type()}: ${m.text()}`));
        return page.evaluate(async (code) => {
          const h = window.__handle;
          const settle = (p) => p.then((v) => ({ ok: v === undefined ? null : JSON.parse(JSON.stringify(v)) }), (e) => ({ err: String(e && e.message) }));
          const out = h ? await new Function("h", "settle", `return (async () => {${code}})()`)(h, settle) : null;
          return { boot: window.__boot, out };
        }, src);
      },
    });
    return r;
  };
  // Boots with a function-valued option (written as page source, since a function cannot be JSON-encoded) and reports the diagnostics.
  const withCallback = async (extra) => (await replayFixture(browser, "s4-base", {
    boot: false, event: null, respond: () => "abort",
    headHtml: '<script src="/rig/airlock-eds.js"></script>',
    bodyHtml: `<script>window.__calls=0;window.__diag=[];AirlockEds.bootAlloy(Object.assign(${JSON.stringify(BASE)},{${extra},onDiagnostic:(d)=>window.__diag.push(d.kind)})).then(()=>{window.__boot="ok"},(e)=>{window.__boot="rej:"+e.message});</script>`,
    run: async (page) => {
      await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
      return page.evaluate(() => ({ boot: window.__boot, calls: window.__calls, diag: window.__diag }));
    },
  })).results.run;
  const run = async (options, src) => (await bootWith(options, src)).results.run;

  describe("SR-13: createEventMergeId", () => {
    it("071-65 SR-13 createEventMergeId returns an id that reaches the sendEvent request as xdm.eventMergeId", async () => {
      const shape = stock("merge-id");
      expect(shape.first.ok.eventMergeId).toMatch(UUID);
      expect(Object.keys(shape.first.ok)).toEqual(["eventMergeId"]);
      expect(shape.first.ok.eventMergeId).not.toBe(shape.second.ok.eventMergeId);
      const recorded = JSON.parse((await loadFixture("s3-base")).requests.find((q) => q.method === "POST").request_body).events[0].xdm;
      const src = `const id = await h.command("createEventMergeId");
        const sent = await settle(h.sendEvent({ xdm: { eventType: ${JSON.stringify(recorded.eventType)}, eventMergeId: id.eventMergeId } }));
        return { id, sent };`;
      const r = await bootWith({}, src, undefined, "s3-base");
      const interact = r.network.find((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url));
      const wire = JSON.parse(interact.body).events[0].xdm;
      // SR-13: the airlock id has the stock shape ({ eventMergeId: uuid }, a fresh one per call) and, used as xdm.eventMergeId, is the id on the wire.
      expect(r.results.run.out.id.eventMergeId).toMatch(UUID);
      expect(wire.eventMergeId).toBe(r.results.run.out.id.eventMergeId);
      expect(Object.keys(r.results.run.out.id)).toEqual(Object.keys(shape.first.ok));
    }, T);
  });

  describe("open rows: pinned divergences (NOT accepted)", () => {
    it("071-65 E-19.2 (NOT accepted: partial) with consent pending the result matches stock but the stock warning cannot be observed through the airlock", async () => {
      const rec = recording().scenarios["append-identity-pending"];
      const want = rec.result.appendIdentityToUrl.ok;
      expect(want).toEqual({ url: URL_IN });
      // Stock (debugEnabled:true) logs the row's warning; the recording captured it.
      const stockWarning = rec.console.find((l) => l.startsWith("warning:"));
      expect(stockWarning).toContain("Unable to append identity to url. Consent is pending.");
      const logs = [];
      const full = await bootWith({ consentHold: undefined, debugEnabled: true }, `const lib = await settle(h.command("getLibraryInfo")); const ap = await settle(h.command("appendIdentityToUrl", { url: ${JSON.stringify(URL_IN)} })); return { cfg: lib.ok.libraryInfo.configs, ap };`, undefined, undefined, logs);
      const o = full.results.run.out;
      // E-19.2 (open): the pending posture, the unchanged result and zero requests all match stock ...
      expect(o.cfg.defaultConsent).toBe("pending");
      expect(o.ap.ok).toEqual(want);
      expect(full.network).toEqual([]);
      // ... but debugEnabled is not forwarded (the chamber reports false and setDebug is not a host command), so the warning never appears.
      expect(o.cfg.debugEnabled).toBe(false);
      expect(logs.filter((l) => /Consent is pending/.test(l))).toEqual([]);
    }, T);

    it("071-65 E-06.3 (NOT accepted: partial) of the seven wrong types only the string type reaches the chamber's validator", async () => {
      // E-06.3 (open): stock rejects every wrong type with "Expected <type>, but got <value>"; the recording covers boolean, callback, regexp, array and number too (integer: stock resolves 12.5, so it is not rejected).
      expect(stock("wrong-type-boolean").configure.err).toContain("Expected true or false");
      expect(stock("wrong-type-callback").configure.err).toContain("Expected a function");
      expect(stock("wrong-type-regexp").configure.err).toContain("Expected a string");
      expect(stock("wrong-type-array").configure.err).toContain("Expected an array");
      expect(stock("wrong-type-number").configure.err).toContain("Expected a number");
      // The boolean is rejected by bootAlloy with its own text, so the stock text never appears.
      const bool = await run({ thirdPartyCookiesEnabled: "yes" });
      expect(bool.boot).not.toContain("Expected true or false");
      // A non-array context is silently replaced by the default context instead of being rejected.
      const arr = await run({ context: "web" });
      expect(arr.boot).toBe("ok");
      // A function-valued onBeforeEventSend never crosses the airlock, so no callback validator runs.
      const cb = await run({ onBeforeEventSend: 5 });
      expect(cb.boot).toBe("ok");
    }, T);

    it("071-65 E-06.9 (NOT accepted: one forwardable problem) only orgId reaches the chamber validator, so a multi-problem message cannot be produced", async () => {
      // E-06.9 (open): the recorded stock message lists one problem here and ends with the documentation URL; the airlock cannot forward a second invalid value.
      const want = stock("config-all-problems").configure.err;
      expect(want).toMatch(/For configuration documentation see: https:\/\/adobe\.ly\/3sHh553$/);
      expect(want.match(/\n\t - /g)).toHaveLength(1);
      const r = await run({ orgId: 5, context: ["bogus"] });
      expect(r.out.err).toContain(want.split("\nFor configuration documentation")[0]);
    }, T);

    it("071-65 E-06.6 (NOT accepted: not forwardable) defaultConsent is derived by the chamber, so an out-of-enum value cannot be configured", async () => {
      // E-06.6 (open): stock rejects defaultConsent:"maybe" with an anyOf message; bootAlloy never forwards the option.
      expect(stock("default-consent-enum").configure.err).toContain("'defaultConsent': Expected one of these values");
      const r = await run({ defaultConsent: "maybe" }, 'return (await h.command("getLibraryInfo")).libraryInfo.configs.defaultConsent;');
      expect(r.boot).toBe("ok");
      expect(r.out).not.toBe("maybe");
    }, T);

    it("071-65 E-15 E-16 (NOT accepted) onBeforeEventSend is a function and does not cross the airlock", async () => {
      // E-15 (open): stock runs the hook and rejects with its error; E-16 (open): stock resolves when the hook returns false. Both ran the hook once in the recording.
      expect(stock("hook-throws").sendEvent.err).toContain("Caused by: hook failed");
      expect(stock("hook-throws").hookCalls).toBe(1);
      expect(stock("hook-returns-false").hookCalls).toBe(1);
      const r = await withCallback("onBeforeEventSend:()=>{window.__calls+=1;return false;}");
      expect(r.boot).toBe("ok");
      expect(r.diag).toContain("unsupported-callback");
      expect(r.calls).toBe(0);
    }, T);

    it("071-65 E-18 E-19.3 (NOT accepted) defaultConsent out cannot be configured through the airlock", async () => {
      // E-18 (open): stock with defaultConsent:"out" resolves sendEvent with {} here, and E-19.3 (open): appendIdentityToUrl returns its options unchanged.
      expect(stock("default-out-send").sendEvent).toEqual({ ok: {} });
      expect(stock("append-identity-default-out").appendIdentityToUrl.ok).toEqual({ url: URL_IN });
      // bootAlloy forwards defaultConsent only as "pending"; a declined state needs a set-consent request and an Edge answer, which this batch cannot serve.
      const r = await run({ defaultConsent: "out" }, 'return (await h.command("getLibraryInfo")).libraryInfo.configs.defaultConsent;');
      expect(r.boot).toBe("ok");
      expect(r.out).not.toBe("out");
    }, T);

    it("071-65 SR-22.3 (NOT accepted) filterClickProperties is refused as a function and never reaches the config validator", async () => {
      // SR-22.3 (open): stock accepts the option (recorded); the airlock emits unsupported-callback and does not forward it.
      expect(stock("click-filter-config").configure).toEqual({ ok: {} });
      const r = await withCallback("clickCollection:{filterClickProperties:(p)=>p}");
      expect(r.boot).toBe("ok");
      expect(r.diag).toContain("unsupported-callback");
    }, T);

    it("071-65 SR-35.3 (NOT accepted) a configuration-level edgeConfigOverrides is not forwarded to the chamber", async () => {
      // SR-35.3 (open): stock keeps the unvalidated override content in its configs; the airlock's getLibraryInfo has none.
      expect(stock("global-config-overrides").lib.edgeConfigOverrides).toEqual({ unknownKey: { nested: true }, another: 1 });
      const r = await run({ edgeConfigOverrides: { unknownKey: { nested: true }, another: 1 } }, 'return (await h.command("getLibraryInfo")).libraryInfo.configs.edgeConfigOverrides;');
      expect(r.out).not.toEqual({ unknownKey: { nested: true }, another: 1 });
    }, T);
  });
});
