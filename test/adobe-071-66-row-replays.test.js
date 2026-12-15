// Spec 071-66 (H4 replay batch on existing fixtures): row-bound assertions replayed through the REAL chamber and seam
// in real Chromium, against recorded captures only (test/fixtures/adobe-capture/). Gated like the other real-browser tests:
// `AIRLOCK_REAL_CHROMIUM=1`, and counted only from the guarded offline run (vitest.offline.config.js, 071-56).
// Each row's anchored assertion carries its ID within two lines (R56-6). Rows marked NOT accepted pin why they stay open.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture, PAGE_VIEW } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const posts = (fixture) => fixture.requests.filter((r) => r.method === "POST");
const stepResult = async (name, step) => (await loadFixture(name)).capture.steps.find((s) => s.step === step).result;
const egress = (r, re) => r.network.filter((n) => n.method === "POST" && re.test(n.url));
const interacts = (r) => egress(r, /\/v1\/interact\?/);
const setConsents = (r) => egress(r, /\/privacy\/set-consent/);
const bodyOf = (n) => JSON.parse(n.body);
const recordedBody = (fixture, re) => JSON.parse(posts(fixture).find((q) => re.test(q.url)).request_body);
const call = (page, fn, arg) => page.evaluate(async ({ fn, arg }) => {
  try { return { ok: JSON.parse(JSON.stringify((await new Function("h", "arg", `return (${fn})(h, arg)`)(window.__handle, arg)) ?? null)) }; } catch (e) { return { err: String(e && e.message) }; }
}, { fn, arg });
const IN = [{ standard: "Adobe", version: "2.0", value: { collect: { val: "y" } } }];
const HOLD = { consentHold: null };

describe.runIf(real)("071-66 recorded-capture replays (real Chromium)", () => {
  let browser;
  const replay = (name, opts) => replayFixture(browser, name, opts);
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  describe("SR-01: configure", () => {
    it("071-66 SR-01 configure resolves and the effective configuration matches the recorded stock configs", async () => {
      const recorded = (await stepResult("s1-base", "getLibraryInfo")).libraryInfo;
      const r = await replay("s1-base", { event: null, bootOptions: { clickCollectionEnabled: recorded.configs.clickCollectionEnabled }, run: (page) => call(page, "(h) => h.command('getLibraryInfo')") });
      const configs = r.results.run.ok.libraryInfo.configs;
      const { onBeforeEventSend, ...rest } = recorded.configs;
      expect(Object.keys(rest).filter((k) => JSON.stringify(rest[k]) !== JSON.stringify(configs[k]))).toEqual([]);
      // SR-01: the chamber's configure resolved (the library answers), and its effective configs carry the recorded stock values for every key the capture page set or defaulted.
      expect(r.results.run.ok.libraryInfo.version).toBe(recorded.version);
    }, T);
  });

  describe("SR-10: getIdentity", () => {
    it("071-66 SR-10.3 getIdentity with no namespaces returns the ECID namespace only", async () => {
      const r = await replay("s5-fresh", { event: null, run: (page) => call(page, "(h) => h.command('getIdentity', {})") });
      const recorded = await stepResult("s5-fresh", "getIdentity");
      // SR-10.3: with no options, the result's identity carries ECID and nothing else, exactly the key set the stock capture returned, though the wire asked the Edge for ECID and CORE.
      expect(Object.keys(r.results.run.ok.identity)).toEqual(["ECID"]);
      expect(Object.keys(r.results.run.ok.identity)).toEqual(Object.keys(recorded.identity));
      expect(r.results.run.ok).toEqual(recorded);
      expect(bodyOf(egress(r, /\/identity\/acquire/)[0]).query.identity.fetch).toEqual(recordedBody(r.fixture, /\/identity\/acquire/).query.identity.fetch);
    }, T);
  });

  describe("SR-12.5: other egress is held while setConsent is in flight", () => {
    it("071-66 SR-12.5 (NOT accepted: no in-flight recording) the recorded s6-in order is consent then send, but it is an initial pending queue flush, not consent.suspend during setConsent", async () => {
      const recordedConsent = posts(await loadFixture("s6-in")).find((q) => /set-consent/.test(q.url));
      const r = await replay("s6-in", {
        event: null,
        bootOptions: HOLD,
        respond: async (req) => {
          if (!req.url().includes("/privacy/set-consent")) return null;
          await new Promise((res) => setTimeout(res, 1500));
          return { status: recordedConsent.status, headers: { "content-type": "application/json", "access-control-allow-origin": recordedConsent.response_headers["access-control-allow-origin"], "access-control-allow-credentials": "true" }, body: recordedConsent.response_body };
        },
        run: async (page) => {
          await page.evaluate((c) => { window.__consent = window.__handle.setAdobeConsent(c); }, IN);
          await page.waitForTimeout(500);
          await page.evaluate((xdm) => { window.__sent = window.__handle.sendEvent({ xdm }); }, PAGE_VIEW.xdm);
          await page.waitForTimeout(500);
          const interactsWhileInFlight = await page.evaluate(() => window.__observed.filter((o) => /\/interact\?/.test(o.url)).length);
          const consentSeen = await page.evaluate(() => window.__observed.some((o) => /set-consent/.test(o.url)));
          const settled = await page.evaluate(() => Promise.all([window.__consent, window.__sent]).then(() => "ok"));
          return { interactsWhileInFlight, consentSeen, settled };
        },
      });
      // SR-12.5 (open): no recording starts at consent in, calls setConsent and then sends in flight; s6-in is a pending-queue flush, and this boot holds consent, so the zero below does not prove suspension.
      expect(r.results.run.consentSeen).toBe(true);
      expect(r.results.run.interactsWhileInFlight).toBe(0);
      expect(r.results.run.settled).toBe("ok");
      expect(r.network.map((n) => (n.url.includes("/privacy/set-consent") ? "set-consent" : "interact"))).toEqual(["set-consent", "interact"]);
      expect(posts(r.fixture).slice(0, 2).map((q) => (q.url.includes("/privacy/set-consent") ? "set-consent" : "interact"))).toEqual(["set-consent", "interact"]);
    }, T);
  });

  describe("SR-28.4: thirdPartyCookiesEnabled false", () => {
    it("071-66 SR-28.4 with third-party cookies off the identity query fetches the ECID namespace only", async () => {
      const stockConsent = recordedBody(await loadFixture("s10-base"), /\/privacy\/set-consent/).consent;
      const off = await replay("s10-base", { event: null, bootOptions: { ...HOLD, thirdPartyCookiesEnabled: false }, run: (page) => call(page, "(h, c) => h.setAdobeConsent(c)", stockConsent) });
      const on = await replay("s6-in", { event: null, bootOptions: HOLD, run: (page) => call(page, "(h, c) => h.setAdobeConsent(c)", IN) });
      const stockOff = recordedBody(await loadFixture("s10-base"), /\/privacy\/set-consent/).query.identity.fetch;
      const stockOn = recordedBody(await loadFixture("s6-in"), /\/privacy\/set-consent/).query.identity.fetch;
      // SR-28.4: false narrows the fetch list to ["ECID"] as the stock capture recorded; the default (true) asks for ECID and CORE, as recorded.
      expect(bodyOf(setConsents(off)[0]).query.identity.fetch).toEqual(["ECID"]);
      expect(bodyOf(setConsents(off)[0]).query.identity.fetch).toEqual(stockOff);
      expect(bodyOf(setConsents(on)[0]).query.identity.fetch).toEqual(stockOn);
      expect(stockOn).toEqual(["ECID", "CORE"]);
    }, T);
  });

  describe("SR-41: renderDecisions and the personalization option", () => {
    it("071-66 SR-41.1 renderDecisions true renders the returned propositions and sends the display notification", async () => {
      const r = await replay("s4-base", { event: null, run: (page) => call(page, "(h, o) => h.sendEvent(o)", { xdm: PAGE_VIEW.xdm, renderDecisions: true }) });
      const recorded = await stepResult("s4-base", "sendEvent");
      const recordedNote = recordedBody(r.fixture, /\/or2\/v1\/interact/).events[0].xdm;
      const note = bodyOf(interacts(r)[1]).events[0].xdm;
      // SR-41.1: every returned proposition is render-attempted, and the display notification names the same propositions with the propositionDisplay event type the capture recorded.
      expect(r.results.run.ok.propositions.every((p) => p.renderAttempted)).toBe(true);
      expect(r.results.run.ok.propositions.map((p) => p.id)).toEqual(recorded.propositions.map((p) => p.id));
      expect(note.eventType).toBe("decisioning.propositionDisplay");
      expect(note._experience.decisioning.propositions.map((p) => p.id)).toEqual(recordedNote._experience.decisioning.propositions.map((p) => p.id));
      expect(note._experience.decisioning.propositionEventType).toEqual(recordedNote._experience.decisioning.propositionEventType);
    }, T);

    it("071-66 SR-41.3 (NOT accepted: partial) the personalization option is carried in the request; the applyResponse half is not replayed", async () => {
      const scopes = ["airlock.readiness.2e2319c8", "__view__"];
      const recorded = recordedBody(await loadFixture("s9-01"), /\/v1\/interact/).events[0].query.personalization;
      expect(recorded.decisionScopes).toEqual(scopes);
      const r = await replay("s9-01", { event: null, run: (page) => call(page, "(h, o) => h.sendEvent(o)", { xdm: PAGE_VIEW.xdm, personalization: { decisionScopes: scopes, surfaces: recorded.surfaces } }) });
      const sent = bodyOf(interacts(r)[0]).events[0].query.personalization;
      // SR-41.3 (open): the request half holds (the scopes and surfaces reach query.personalization); the applyResponse half has no capture of its own.
      expect(sent.decisionScopes).toEqual(scopes);
      expect(sent.surfaces).toEqual(recorded.surfaces);
    }, T);
  });

  describe("S-12.4 and S-13: the beacon response", () => {
    it("071-66 S-12.4 (accepted by 071-90) a beacon send resolves immediately with an empty result and its served 204 is no longer relayed as a response", async () => {
      const fixture = await loadFixture("s10-base");
      const kind = (url) => (/\/privacy\/set-consent/.test(url) ? "consent" : /\/collect\?/.test(url) ? "collect" : "interact");
      const answers = Object.fromEntries(posts(fixture).map((q) => [kind(q.url), q]));
      expect(answers.collect.status).toBe(204);
      expect(answers.collect.response_body).toBeFalsy();
      const collectServed = { done: false };
      const r = await replay("s10-base", {
        event: null,
        bootOptions: { ...HOLD, thirdPartyCookiesEnabled: false },
        respond: async (req) => {
          const a = answers[kind(req.url())];
          if (kind(req.url()) === "collect") { await new Promise((res) => setTimeout(res, 2000)); collectServed.done = true; }
          const headers = Object.fromEntries(Object.entries(a.response_headers).filter(([k]) => /^(access-control|x-adobe-edge|content-type)/i.test(k)));
          return { status: a.status, headers, body: a.response_body || "" };
        },
        run: async (page) => {
          await call(page, "(h, c) => h.setAdobeConsent(c)", IN);
          await call(page, "(h, o) => h.sendEvent(o)", { xdm: PAGE_VIEW.xdm });
          const before = await page.evaluate(() => window.__responses.length);
          const t0 = Date.now();
          const beacon = await call(page, "(h, o) => h.sendEvent(o)", { xdm: PAGE_VIEW.xdm, documentUnloading: true });
          const ms = Date.now() - t0;
          for (let i = 0; i < 100 && !collectServed.done; i++) await page.waitForTimeout(100);
          await page.waitForTimeout(500);
          return { beacon, ms, before, served: collectServed.done, after: await page.evaluate(() => window.__responses.length) };
        },
      });
      // S-12.4: the unload send goes to /collect and resolves with an empty result well before the delayed 204 is served (the "resolves immediately" half).
      expect(egress(r, /\/collect\?/)).toHaveLength(1);
      expect(r.results.run.ms).toBeLessThan(1500);
      expect(r.results.run.beacon.ok).toEqual({ decisions: [], destinations: [], propositions: [] });
      expect(r.results.run.served).toBe(true);
      // S-12.4: 071-90 drops the served recorded 204 of the beacon, so no response is relayed to the main thread (no response is processed).
      expect(r.results.run.after).toBe(r.results.run.before);
    }, T);

    it("071-66 S-13 (NOT accepted: no merge evidence) the beacon's edge header is recorded but the merge-versus-overwrite is not observable", async () => {
      const a = await loadFixture("s13-default");
      const b = await loadFixture("s13-vpn-ch");
      const regions = [a, b].map((f) => posts(f)[0].response_headers["x-adobe-edge"]);
      // S-13 (open): the s13 captures hold interact answers only; the beacon edge header is in s10-base alone, with no read-back of the merged region.
      expect(regions.every((x) => typeof x === "string")).toBe(true);
      expect(posts(await loadFixture("s10-base")).find((q) => /\/collect\?/.test(q.url)).response_headers["x-adobe-edge"]).toBe("OR2;9");
    }, T);
  });

  describe("SR-03.3: merged return values", () => {
    it("071-66 SR-03.3 (NOT accepted: ordering unobservable) one response yields a combined propositions list, but merge order needs several components", async () => {
      const r = await replay("s9-01", { event: null, run: (page) => call(page, "(h, o) => h.sendEvent(o)", { xdm: PAGE_VIEW.xdm }) });
      const recorded = await stepResult("s9-01", "sendEvent");
      // SR-03.3 (open): the combined list from one answer matches the capture, but concatenation order across lifecycle, caller and pre-request components is not observable in a one-response capture.
      expect(r.results.run.ok.propositions.map((p) => p.id)).toEqual(recorded.propositions.map((p) => p.id));
    }, T);
  });
});
