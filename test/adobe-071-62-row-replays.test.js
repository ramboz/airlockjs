// Spec 071-62 (H3 replay batch: propositions / consent): row-bound assertions replayed through the REAL chamber and seam
// in real Chromium, against recorded captures only (test/fixtures/adobe-capture/). Gated like the other real-browser tests:
// `AIRLOCK_REAL_CHROMIUM=1`, and counted only from the guarded offline run (vitest.offline.config.js, 071-56).
// Each row's anchored assertion carries its ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture, PAGE_VIEW } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const ORG = "908936ED5D35CC220A495CD4";
const posts = (fixture) => fixture.requests.filter((r) => r.method === "POST");
const stepResult = async (name, step) => (await loadFixture(name)).capture.steps.find((s) => s.step === step).result;
const interacts = (r) => r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url));
const setConsents = (r) => r.network.filter((n) => n.method === "POST" && n.url.includes("/privacy/set-consent"));
const bodyOf = (n) => JSON.parse(n.body);
const brief = (list) => list.map((p) => ({ id: p.id, scope: p.scope, renderAttempted: p.renderAttempted }));
// The page's call into the airlock handle; the value is JSON-cloned so a test can compare it to the recorded step result.
const call = (page, fn, arg) => page.evaluate(async ({ fn, arg }) => {
  try { return { ok: JSON.parse(JSON.stringify((await new Function("h", "arg", `return (${fn})(h, arg)`)(window.__handle, arg)) ?? null)) }; } catch (e) { return { err: String(e && e.message) }; }
}, { fn, arg });
const adobe = (value) => [{ standard: "Adobe", version: "2.0", value }];
const IN = adobe({ collect: { val: "y" } });
const OUT = adobe({ collect: { val: "n" } });
const HOLD = { consentHold: null };

describe.runIf(real)("071-62 recorded-capture replays (real Chromium)", () => {
  let browser;
  const replay = (name, opts) => replayFixture(browser, name, opts);
  const sendOn = (name, options, boot) => replay(name, { event: null, bootOptions: boot, run: (page) => call(page, "(h, o) => h.sendEvent(o)", options) });
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  describe("SR-03: the sendEvent result", () => {
    it("071-62 SR-03.1 the result always carries a propositions array, empty when the answer returned none", async () => {
      const none = await sendOn("s9-00", { xdm: PAGE_VIEW.xdm });
      const answered = JSON.parse(posts(none.fixture)[0].response_body).handle.map((h) => h.type);
      expect(answered).not.toContain("personalization:decisions");
      // SR-03.1: the recorded answer carries no personalization:decisions handle, yet the result still has `propositions`, as `[]`.
      expect(none.results.run.ok.propositions).toEqual([]);
      expect(none.results.run.ok.propositions).toEqual((await stepResult("s9-00", "sendEvent")).propositions);
      const some = await sendOn("s1-base", { xdm: PAGE_VIEW.xdm });
      // SR-03.1: and a non-empty answer fills the same array.
      expect(brief(some.results.run.ok.propositions)).toEqual(brief((await stepResult("s1-base", "sendEvent")).propositions));
      expect(some.results.run.ok.propositions).toHaveLength(2);
    }, T);

    it("071-62 SR-03.2 unrendered visible items are in decisions; render-attempted ones are not", async () => {
      const mixed = await sendOn("s4-active-base", { xdm: PAGE_VIEW.xdm, renderDecisions: true });
      const rec = await stepResult("s4-active-base", "sendEvent");
      const { propositions, decisions } = mixed.results.run.ok;
      // SR-03.2: with some propositions rendered and one not, decisions holds exactly the proposition for which rendering was not attempted.
      expect(brief(propositions).map((p) => p.renderAttempted)).toEqual([true, true, false]);
      expect(decisions.map((d) => d.id)).toEqual(propositions.filter((p) => !p.renderAttempted).map((p) => p.id));
      expect(decisions.map((d) => d.id)).toEqual(rec.decisions.map((d) => d.id));
      const allRendered = await sendOn("s4-base", { xdm: PAGE_VIEW.xdm, renderDecisions: true });
      // SR-03.2: when every proposition was render-attempted, none of them appears in decisions.
      expect(allRendered.results.run.ok.propositions.every((p) => p.renderAttempted)).toBe(true);
      expect(allRendered.results.run.ok.decisions).toEqual([]);
    }, T);
  });

  describe("SR-41.4: renderDecisions false by default", () => {
    it("071-62 SR-41.4 renderDecisions false or omitted returns the propositions unrendered and sends no display notification", async () => {
      const rendered = await sendOn("s4-active-base", { xdm: PAGE_VIEW.xdm, renderDecisions: true });
      expect(rendered.results.run.ok.propositions.some((p) => p.renderAttempted)).toBe(true);
      expect(interacts(rendered)).toHaveLength(2);
      for (const options of [{ xdm: PAGE_VIEW.xdm }, { xdm: PAGE_VIEW.xdm, renderDecisions: false }]) {
        const r = await sendOn("s4-active-base", options);
        // SR-41.4: the same answer that renders under renderDecisions:true comes back with nothing render-attempted, and no display notification follows.
        expect(r.results.run.ok.propositions).toHaveLength(3);
        expect(r.results.run.ok.propositions.map((p) => p.renderAttempted)).toEqual([false, false, false]);
        expect(interacts(r)).toHaveLength(1);
      }
    }, T);
  });

  describe("SR-04: the request carries xdm and edgeConfigOverrides", () => {
    it("071-62 SR-04.1 the sendEvent request carries the custom xdm", async () => {
      const recorded = JSON.parse(posts(await loadFixture("s3-base"))[0].request_body).events[0].xdm;
      const custom = { eventType: recorded.eventType, eventMergeId: recorded.eventMergeId, _airlock064: recorded._airlock064 };
      const r = await sendOn("s3-base", { xdm: custom });
      // SR-04.1: the page's custom xdm keys, not defaults, reach events[0].xdm on the wire.
      const sent = bodyOf(interacts(r)[0]).events[0].xdm;
      expect(sent._airlock064).toEqual({ probe: "custom-xdm" });
      expect(sent.eventMergeId).toBe("airlock064-merge-1");
      expect(sent).toMatchObject(custom);
    }, T);

    it("071-62 SR-04.5 (NOT accepted: product gap) a per-event edgeConfigOverrides is not carried onto the wire by the handle", async () => {
      const recorded = JSON.parse(posts(await loadFixture("s9-00"))[0].request_body).meta.configOverrides;
      const overrides = { com_adobe_target: { enabled: false }, com_adobe_analytics: { enabled: false } };
      expect(recorded).toEqual(overrides);
      const r = await sendOn("s9-00", { xdm: PAGE_VIEW.xdm, edgeConfigOverrides: overrides });
      // SR-04.5 (open): stock carries the override as meta.configOverrides (recorded); the airlock request has none, so the row cannot be accepted.
      expect(r.results.run.ok).toEqual(await stepResult("s9-00", "sendEvent"));
      expect(bodyOf(interacts(r)[0]).meta.configOverrides).toBeUndefined();
    }, T);
  });

  describe("SR-12: setConsent", () => {
    it("071-62 SR-12.1 setConsent resolves with no value although the response carries identity data", async () => {
      const r = await replay("s6-in", { event: null, bootOptions: HOLD, run: (page) => call(page, "(h, c) => h.setAdobeConsent(c)", IN) });
      const recordedResponse = JSON.parse(posts(r.fixture)[0].response_body);
      expect(recordedResponse.handle.map((h) => h.type)).toContain("identity:result");
      // SR-12.1: the setConsent answer includes an ECID, and the call still resolves with the empty result the capture recorded.
      expect(r.results.run).toEqual({ ok: {} });
      expect(r.results.run.ok).toEqual(await stepResult("s6-in", "setConsent:in"));
      expect(JSON.stringify(r.results.run)).not.toContain("ECID");
    }, T);

    it("071-62 SR-12.2 the consent object is carried in the set-consent request, for y and n", async () => {
      for (const [name, consent] of [["s6-in", IN], ["s6-out", OUT]]) {
        const r = await replay(name, { event: null, bootOptions: HOLD, run: (page) => call(page, "(h, c) => h.setAdobeConsent(c)", consent) });
        // SR-12.2: whatever the verdict, the request's consent array deep-equals what was passed and what was recorded.
        expect(setConsents(r)).toHaveLength(1);
        expect(bodyOf(setConsents(r)[0]).consent).toEqual(consent);
        expect(JSON.parse(posts(r.fixture)[0].request_body).consent).toEqual(consent);
      }
    }, T);
  });

  describe("E-19.1: a send while consent is pending waits", () => {
    it("071-62 E-19.1 queued sends make no egress until consent is in, then both proceed after the set-consent", async () => {
      const r = await replay("s6-pending-in", {
        event: null,
        bootOptions: HOLD,
        run: async (page) => {
          await page.evaluate((xdm) => { window.__sent = [window.__handle.sendEvent({ xdm }), window.__handle.sendEvent({ xdm: { eventType: "web.webpagedetails.pageViews" } })]; }, PAGE_VIEW.xdm);
          await page.waitForTimeout(1000);
          const held = await page.evaluate(() => window.__observed.length);
          await call(page, "(h, c) => h.setAdobeConsent(c)", IN);
          const settled = await page.evaluate(() => Promise.allSettled(window.__sent).then((x) => x.map((y) => y.status)));
          return { held, settled };
        },
      });
      // E-19.1: nothing left the chamber while consent was pending; afterwards the set-consent goes first and both queued sends follow.
      expect(r.results.run.held).toBe(0);
      expect(r.results.run.settled).toEqual(["fulfilled", "fulfilled"]);
      const order = r.network.map((n) => (n.url.includes("/privacy/set-consent") ? "set-consent" : "interact"));
      expect(order).toEqual(["set-consent", "interact", "interact"]);
      expect(posts(r.fixture).map((q) => (q.url.includes("/privacy/set-consent") ? "set-consent" : "interact"))).toEqual(order);
    }, T);
  });

  describe("S-04.4: the consent-hash store", () => {
    it("071-62 S-04.4 the Adobe 2.0 consent hash is stored only after setConsent succeeds (one standard recorded, so the row stays open)", async () => {
      const key = `com.adobe.alloy.${ORG}_AdobeOrg.consentHashes.Adobe.2.0`;
      const r = await replay("s6-in", {
        event: null,
        bootOptions: HOLD,
        run: async (page) => {
          const before = await page.evaluate((k) => localStorage.getItem(k), key);
          await call(page, "(h, c) => h.setAdobeConsent(c)", IN);
          return { before, after: await page.evaluate((k) => localStorage.getItem(k), key) };
        },
      });
      // S-04.4 (not accepted): the key is absent before and holds the recorded hash after. Only the Adobe 2.0 key is recorded, so "each standard.version" stays unproven.
      expect(r.results.run.before).toBeNull();
      expect(r.results.run.after).toBe(r.fixture.manifest.input_state.storage_after.local_storage[key]);
      expect(r.results.run.after).toBe("eddc028c");
    }, T);
  });
});
