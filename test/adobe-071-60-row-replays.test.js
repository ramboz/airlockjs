// Spec 071-60 (H1 replay batch): row-bound assertions replayed through the REAL chamber and seam in real Chromium,
// against recorded captures only (test/fixtures/adobe-capture/). Gated like the other real-browser tests:
// `AIRLOCK_REAL_CHROMIUM=1`, and counted only from the guarded offline run (vitest.offline.config.js, 071-56).
// Each accepted row's anchored assertion carries its ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture, splitRequestUrl } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const posts = (fixture) => fixture.requests.filter((r) => r.method === "POST");
const edge = (r) => r.network.filter((n) => /adobedc|edge\./.test(n.url) && n.method === "POST");
const sentEvents = (r) => edge(r).flatMap((n) => JSON.parse(n.body).events ?? []);
const recordedEvents = (fixture) => posts(fixture).flatMap((q) => (q.request_body ? JSON.parse(q.request_body).events ?? [] : []));
const libraryInfo = (r) => r.results.getLibraryInfo.result.libraryInfo;
const GET_INFO = [{ command: "getLibraryInfo" }];

// Minutes west of UTC for `timeZone` at `iso`, the sign Alloy's placeContext uses.
function offsetMinutes(timeZone, iso) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(new Date(iso)).find((p) => p.type === "timeZoneName").value;
  const m = /GMT([+-])(\d\d):(\d\d)/.exec(part);
  return m ? -(m[1] === "+" ? 1 : -1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

describe.runIf(real)("071-60 recorded-capture replays (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  describe("SR-25: the datastream id is the configId query value", () => {
    it("071-60 SR-25.3 the interact URL carries the configured datastreamId as configId", async () => {
      const cases = [
        ["s1-base", undefined],
        ["s8-non200", "00000000-0000-4000-8000-000000000064"],
      ];
      for (const [name, datastreamId] of cases) {
        const r = await replayFixture(browser, name, { bootOptions: datastreamId ? { datastreamId } : {} });
        const recorded = new URL(posts(r.fixture)[0].url).searchParams.get("configId");
        const sent = new URL(r.observed[0].url).searchParams.get("configId");
        // SR-25.3: configId equals the configured datastreamId, and the recorded capture agrees.
        expect(sent).toBe(datastreamId ?? "23190fa7-9e6b-4250-b87b-abcdc8ebc297");
        expect(sent).toBe(recorded);
        expect(splitRequestUrl(r.observed[0].url).stable).toBe(splitRequestUrl(posts(r.fixture)[0].url).stable);
      }
    }, T);
  });

  describe("SR-27/SR-28: default consent and the identity query", () => {
    it("071-60 SR-27.1 defaultConsent in releases the event with no set-consent call", async () => {
      const r = await replayFixture(browser, "s1-base", { commands: GET_INFO });
      expect(libraryInfo(r).configs.defaultConsent).toBe("in");
      // SR-27.1: with defaultConsent "in" and no stored consent, the event leaves and no consent request does.
      expect(edge(r).map((n) => new URL(n.url).pathname)).toEqual(["/ee/v1/interact"]);
      expect(r.network.some((n) => /set-consent/.test(n.url))).toBe(false);
      expect(posts(r.fixture).map((q) => new URL(q.url).pathname)).toEqual(["/ee/v1/interact"]);
    }, T);

    it("071-60 SR-28.3 the identity query fetches ECID and CORE with third-party cookies on", async () => {
      const r = await replayFixture(browser, "s1-base", { commands: GET_INFO });
      expect(libraryInfo(r).configs.thirdPartyCookiesEnabled).toBe(true);
      const body = JSON.parse(edge(r)[0].body);
      // SR-28.3: the identity fetch list includes the core namespace, as recorded.
      expect(body.query.identity.fetch).toEqual(["ECID", "CORE"]);
      expect(JSON.parse(posts(r.fixture)[0].request_body).query.identity.fetch).toEqual(["ECID", "CORE"]);
    }, T);
  });

  describe("SR-30: default context collection", () => {
    it("071-60 SR-30.1 xdm.web carries the page URL, name and referrer as recorded", async () => {
      for (const name of ["s1-base", "s1-referrer"]) {
        const r = await replayFixture(browser, name);
        const [sent] = sentEvents(r);
        const [rec] = recordedEvents(r.fixture);
        // SR-30.1: the web context is collected and equals the recording.
        expect(sent.xdm.web).toEqual(rec.xdm.web);
        expect(sent.xdm.web.webPageDetails).toEqual({ URL: r.fixture.manifest.input_state.url, name: "airlock064-page" });
        expect(sent.xdm.web.webReferrer.URL).toBe(r.fixture.manifest.input_state.referrer || "");
      }
    }, T);

    it("071-60 SR-30.2 xdm.device equals the recorded device for each viewport", async () => {
      for (const name of ["s1-base", "s1-viewport"]) {
        const r = await replayFixture(browser, name);
        const [sent] = sentEvents(r);
        const [rec] = recordedEvents(r.fixture);
        // SR-30.2: the device context is collected and equals the recording for that viewport.
        expect(sent.xdm.device).toEqual(rec.xdm.device);
        expect(sent.xdm.device).toMatchObject({ screenWidth: r.fixture.manifest.input_state.viewport.width, screenHeight: r.fixture.manifest.input_state.viewport.height });
      }
    }, T);

    it("071-60 SR-30.3 xdm.environment equals the recorded environment for each viewport", async () => {
      for (const name of ["s1-base", "s1-viewport"]) {
        const r = await replayFixture(browser, name);
        const [sent] = sentEvents(r);
        const [rec] = recordedEvents(r.fixture);
        // SR-30.3: the environment context is collected and equals the recording for that viewport.
        expect(sent.xdm.environment).toEqual(rec.xdm.environment);
        expect(sent.xdm.environment.type).toBe("browser");
      }
    }, T);

    it("071-60 SR-30.4 xdm.placeContext carries the offset of the page timezone", async () => {
      const offsets = [];
      for (const name of ["s1-base", "s1-timezone"]) {
        const r = await replayFixture(browser, name);
        const [sent] = sentEvents(r);
        const [rec] = recordedEvents(r.fixture);
        // SR-30.4: placeContext is present on the page-view event and its offset matches the timezone input.
        expect(sent.xdm.placeContext).toBeTypeOf("object");
        expect(sent.xdm.placeContext.localTimezoneOffset).toBe(offsetMinutes(r.fixture.manifest.input_state.timezone, sent.xdm.timestamp));
        expect(rec.xdm.placeContext.localTimezoneOffset).toBe(offsetMinutes(r.fixture.manifest.input_state.timezone, rec.xdm.timestamp));
        expect(sent.xdm.placeContext.localTime).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/);
        offsets.push(sent.xdm.placeContext.localTimezoneOffset);
      }
      expect(new Set(offsets).size).toBe(2);
    }, T);

    it("071-60 SR-30.7 every egress event carries timestamp and implementationDetails", async () => {
      for (const name of ["s1-base", "s3-base"]) {
        const r = await replayFixture(browser, name, name === "s3-base" ? { event: { event: "page_view", xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock064-page" } }, eventMergeId: "airlock064-merge-1", _airlock064: { probe: "custom-xdm" } } } } : {});
        const events = sentEvents(r);
        expect(events.length).toBeGreaterThan(0);
        for (const e of events) {
          // SR-30.7: timestamp and implementationDetails are present on every event that leaves.
          expect(e.xdm.timestamp).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
          expect(e.xdm.implementationDetails).toEqual({ name: "https://ns.adobe.com/experience/alloy", version: "2.31.1", environment: "browser" });
        }
        for (const e of recordedEvents(r.fixture)) expect(e.xdm.implementationDetails).toEqual(events[0].xdm.implementationDetails);
      }
    }, T);
  });

  describe("SR-14: getLibraryInfo reports the effective build", () => {
    it("071-60 SR-14.2 libraryInfo.configs equals the recorded effective config", async () => {
      // The capture page configured clickCollectionEnabled:false (probes/adobe-compatibility/capture-session.mjs:52); the replay boots the same option.
      const r = await replayFixture(browser, "s1-base", { bootOptions: { clickCollectionEnabled: false }, commands: GET_INFO });
      const recorded = (await loadFixture("s1-base")).capture.steps.find((s) => s.step === "getLibraryInfo").result.libraryInfo;
      // SR-14.2: the effective config, with the function-valued entry serialized as source text, equals the recording.
      expect(libraryInfo(r).configs).toEqual(recorded.configs);
      expect(typeof libraryInfo(r).configs.onBeforeEventSend).toBe("string");
    }, T);

    it("071-60 SR-14.3 libraryInfo.commands is the sorted registered command list", async () => {
      const r = await replayFixture(browser, "s1-base", { commands: GET_INFO });
      const recorded = (await loadFixture("s1-base")).capture.steps.find((s) => s.step === "getLibraryInfo").result.libraryInfo;
      // SR-14.3: the commands list (incl. configure and setDebug) equals the recording and is sorted.
      expect(libraryInfo(r).commands).toEqual(recorded.commands);
      expect(libraryInfo(r).commands).toEqual([...libraryInfo(r).commands].sort());
      expect(libraryInfo(r).commands).toEqual(expect.arrayContaining(["configure", "setDebug"]));
    }, T);

    it("071-60 SR-14.4 libraryInfo.components is the registered component list", async () => {
      const r = await replayFixture(browser, "s1-base", { commands: GET_INFO });
      const recorded = (await loadFixture("s1-base")).capture.steps.find((s) => s.step === "getLibraryInfo").result.libraryInfo;
      // SR-14.4: the components list equals the recording.
      expect(libraryInfo(r).components).toEqual(recorded.components);
      expect(libraryInfo(r).components).toHaveLength(15);
    }, T);
  });
});
