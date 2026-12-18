// Spec 071-61 (H2 replay batch: routing / identity / state): row-bound assertions replayed through the REAL chamber and seam
// in real Chromium, against recorded captures only (test/fixtures/adobe-capture/). Gated like the other real-browser tests:
// `AIRLOCK_REAL_CHROMIUM=1`, and counted only from the guarded offline run (vitest.offline.config.js, 071-56).
// Each row's anchored assertion carries its ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture, splitRequestUrl } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const ORG = "DEADBEEFDEADBEEFDEADBEEF";
const posts = (fixture) => fixture.requests.filter((r) => r.method === "POST");
const hosts = (r) => r.network.map((n) => new URL(n.url).hostname);
const pathOf = (url) => new URL(url).pathname;
const handles = (fixture, type) => posts(fixture).flatMap((q) => JSON.parse(q.response_body).handle.filter((h) => h.type === type));
const cookie = (r, name) => r.pageCookies.find((c) => c.name === name);
const GET_INFO = [{ command: "getLibraryInfo" }];

describe.runIf(real)("071-61 recorded-capture replays (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  describe("SR-25: routing of the interact URL", () => {
    it("071-61 SR-25.2 the interact path starts with the default edgeBasePath", async () => {
      for (const name of ["s1-base", "s2-base"]) {
        const r = await replayFixture(browser, name, { commands: GET_INFO });
        // SR-25.2: the first path segment is the edgeBasePath; only the default "ee" is recorded and the adapter does not forward a custom one.
        expect(r.results.getLibraryInfo.result.libraryInfo.configs.edgeBasePath).toBe("ee");
        expect(pathOf(r.network[0].url).split("/")[1]).toBe("ee");
        expect(pathOf(posts(r.fixture)[0].url).split("/")[1]).toBe("ee");
      }
    }, T);

    it("071-61 SR-25.4 the orgId is not in the interact URL and namespaces the cookie names", async () => {
      const other = "AAAAAAAAAAAAAAAAAAAAAAAA@AdobeOrg";
      for (const [orgId, name] of [[undefined, "s1-base"], [other, "s1-base"]]) {
        const r = await replayFixture(browser, name, { bootOptions: orgId ? { orgId } : {} });
        const orgBare = (orgId ?? `${ORG}@AdobeOrg`).split("@")[0];
        // SR-25.4: whatever the configured org, no request URL carries it (raw or encoded).
        for (const n of r.network) {
          expect(n.url).not.toContain(orgBare);
          expect(decodeURIComponent(n.url)).not.toContain("AdobeOrg");
        }
        for (const q of r.fixture.requests) expect(q.url).not.toContain(ORG);
      }
      const r = await replayFixture(browser, "s1-base");
      const names = r.pageCookies.map((c) => c.name);
      expect(names).toEqual(expect.arrayContaining([`kndctr_${ORG}_AdobeOrg_cluster`, `kndctr_${ORG}_AdobeOrg_identity`]));
      expect(r.fixture.manifest.input_state.storage_after.cookies.map((c) => c.name)).toEqual(expect.arrayContaining([`kndctr_${ORG}_AdobeOrg_cluster`]));
    }, T);

    it("071-61 SR-25.5 the first request goes to the ID domain and falls back to edgeDomain after demdex fails", async () => {
      const ok = await replayFixture(browser, "s1-base");
      // SR-25.5: the flagged first request goes to the third-party ID domain, as recorded.
      expect(hosts(ok)[0]).toBe("adobedc.demdex.net");
      expect(new URL(posts(ok.fixture)[0].url).hostname).toBe("adobedc.demdex.net");
      const failed = await replayFixture(browser, "s8-blocked");
      // SR-25.5: unless demdex has failed, then the retry goes to edgeDomain.
      expect(hosts(failed).slice(0, 2)).toEqual(["adobedc.demdex.net", "edge.adobedc.net"]);
      expect(posts(failed.fixture).slice(0, 2).map((q) => new URL(q.url).hostname)).toEqual(["adobedc.demdex.net", "edge.adobedc.net"]);
    }, T);

    it("071-61 SR-25.6 a stored location hint adds a path segment after edgeBasePath", async () => {
      const hinted = await replayFixture(browser, "s2-base");
      expect(hinted.fixture.manifest.input_state.storage_before.cookies.find((c) => c.name === `kndctr_${ORG}_AdobeOrg_cluster`).value).toBe("or2");
      // SR-25.6: with the cluster cookie stored, the path is /ee/<hint>/v1/interact.
      expect(pathOf(hinted.network[0].url)).toBe("/ee/or2/v1/interact");
      expect(splitRequestUrl(hinted.network[0].url).stable).toBe(splitRequestUrl(posts(hinted.fixture)[0].url).stable);
      const none = await replayFixture(browser, "s1-base");
      expect(pathOf(none.network[0].url)).toBe("/ee/v1/interact");
    }, T);
  });

  describe("E-14: demdex failure retried on edgeDomain", () => {
    it("071-61 E-14 the second egress targets edge.adobedc.net after the demdex request fails", async () => {
      const r = await replayFixture(browser, "s8-blocked");
      // E-14: the demdex request is blocked by the client, and the same interact is retried against the edge domain with the same requestId.
      expect(posts(r.fixture)[0].failure).toBeTruthy();
      expect(hosts(r)[0]).toBe("adobedc.demdex.net");
      // E-14: the retry goes to the edge domain.
      expect(hosts(r)[1]).toBe("edge.adobedc.net");
      expect(pathOf(r.network[1].url)).toBe("/ee/v1/interact");
      expect(new URL(r.network[1].url).searchParams.get("requestId")).toBe(new URL(r.network[0].url).searchParams.get("requestId"));
    }, T);
  });

  describe("SR-10/SR-11/SR-36: identity", () => {
    it("071-61 SR-10.2 getIdentity with an identity cookie resolves without a network request", async () => {
      const r = await replayFixture(browser, "s5-returning");
      const recorded = (await loadFixture("s5-returning")).capture.steps.find((s) => s.step === "getIdentity").result;
      // SR-10.2: only ECID requested and the identity cookie present: the ECID comes back and no Edge call is made.
      expect(r.results.getIdentity.result.identity.ECID).toBe(recorded.identity.ECID);
      expect(r.network).toEqual([]);
      expect(r.fixture.requests.filter((q) => q.method === "POST")).toEqual([]);
    }, T);

    it("071-61 SR-11.1 appendIdentityToUrl appends adobe_mc with TS, MCMID and the org, URL-encoded", async () => {
      const r = await replayFixture(browser, "s5-fresh");
      const url = r.results.appendIdentityToUrl.result.url;
      const ecid = r.results.getIdentity.result.identity.ECID;
      // SR-11.1: adobe_mc carries TS, MCMID and MCORGID, each URL-encoded; TS is volatile.
      expect(url).toMatch(new RegExp(`^https://destination\\.example/landing\\?adobe_mc=TS%3D\\d{10}%7CMCMID%3D${ecid}%7CMCORGID%3D${ORG}%2540AdobeOrg$`));
      const recorded = (await loadFixture("s5-fresh")).capture.steps.find((s) => s.step === "appendIdentityToUrl").result.url;
      expect(url.replace(/TS%3D\d+/, "TS")).toBe(recorded.replace(/TS%3D\d+/, "TS"));
    }, T);

    it("071-61 SR-11.3 an existing identity cookie supplies the ECID for appendIdentityToUrl without a network request", async () => {
      const r = await replayFixture(browser, "s5-returning");
      const seeded = r.fixture.manifest.input_state.storage_before.cookies.find((c) => c.name.startsWith("AMCV_")).value.split("|")[1];
      // SR-11.3: the cookie ECID lands in adobe_mc and egress stays empty.
      expect(r.results.appendIdentityToUrl.result.url).toContain(`MCMID%3D${seeded}%7C`);
      expect(r.network).toEqual([]);
    }, T);

    it("071-61 SR-36 getIdentity().edge exposes the region from x-adobe-edge", async () => {
      const fresh = await replayFixture(browser, "s5-fresh");
      const header = posts(fresh.fixture)[0].response_headers["x-adobe-edge"];
      expect(header).toBe("OR2;9");
      // SR-36: the region id in the x-adobe-edge header is returned as edge.regionId; with no network call edge is empty.
      expect(fresh.results.getIdentity.result.edge).toEqual({ regionId: 9 });
      const returning = await replayFixture(browser, "s5-returning");
      expect(returning.results.getIdentity.result.edge).toEqual({});
    }, T);
  });

  describe("S-01/S-03: cookies written from the response", () => {
    it("071-61 S-01 a state:store handle writes the cookie value and lifetime (SameSite not asserted: the host drops it)", async () => {
      const r = await replayFixture(browser, "s1-base");
      const stores = handles(r.fixture, "state:store").flatMap((h) => h.payload);
      expect(stores.map((s) => s.key)).toEqual([`kndctr_${ORG}_AdobeOrg_cluster`, `kndctr_${ORG}_AdobeOrg_identity`]);
      for (const s of stores) {
        const c = cookie(r, s.key);
        // S-01 (not accepted): value and lifetime (maxAge) come from the state:store entry. The recorded SameSite=None is not honoured:
        // the host's cookie write-back drops it (adapters/eds/index.js:2091-2095), so the row's "server-given attributes" clause stays open.
        expect(c).toBeDefined();
        expect(c.value).toBe(s.value);
        expect(Math.abs(c.expires - (Date.now() / 1000 + s.maxAge))).toBeLessThan(300);
      }
      expect(stores.map((s) => s.maxAge)).toEqual([1800, 34128000]);
    }, T);

    it("071-61 S-03 the legacy AMCV MCMID cookie is written when ID migration is on", async () => {
      const r = await replayFixture(browser, "s1-base", { commands: GET_INFO });
      expect(r.results.getLibraryInfo.result.libraryInfo.configs.idMigrationEnabled).toBe(true);
      const ecid = handles(r.fixture, "identity:result").flatMap((h) => h.payload).find((p) => p.namespace.code === "ECID").id;
      // S-03: the AMCV cookie for the org holds MCMID|<ECID> after the identity response.
      expect(decodeURIComponent(cookie(r, `AMCV_${ORG}%40AdobeOrg`)?.name ?? "")).toBe(`AMCV_${ORG}@AdobeOrg`);
      expect(cookie(r, `AMCV_${ORG}%40AdobeOrg`).value).toBe(`MCMID|${ecid}`);
    }, T);
  });
});
