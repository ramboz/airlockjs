// Spec 071-64 (re-acceptance after bugs 009, 010 and 011): row-bound assertions replayed through the REAL chamber and seam
// in real Chromium, against recorded captures only (test/fixtures/adobe-capture/). Gated like the other real-browser tests:
// `AIRLOCK_REAL_CHROMIUM=1`, and counted only from the guarded offline run (vitest.offline.config.js, 071-56).
// Each row's anchored assertion carries its ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { loadFixture, replayFixture, PAGE_VIEW } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const posts = (fixture) => fixture.requests.filter((r) => r.method === "POST");
const interacts = (r) => r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url));
const stepResult = async (name, step) => (await loadFixture(name)).capture.steps.find((s) => s.step === step).result;
const OVERRIDES = { com_adobe_target: { enabled: false }, com_adobe_analytics: { enabled: false } };
const HOOK = "function (c) { return c.xdm; }";
const LINK_HOOK = "(o) => o";

describe.runIf(real)("071-64 recorded-capture re-acceptance replays (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  describe("SR-14.2: libraryInfo.configs with page function options", () => {
    it("071-64 SR-14.2 configs equals the recorded effective config and serializes the page's function options as source text", async () => {
      const r = await replayFixture(browser, "s1-base", {
        bootExpr: `{ clickCollectionEnabled: false, onBeforeLinkClickSend: ${LINK_HOOK} }`,
        run: (page) => page.evaluate(async (hook) => {
          const alloy = window.AirlockEds.createAlloyCommandBridge(window.__handle);
          await alloy("configure", { onBeforeEventSend: new Function(`return (${hook})`)() });
          return alloy("getLibraryInfo");
        }, HOOK),
      });
      const configs = r.results.run.libraryInfo.configs;
      const recorded = (await stepResult("s1-base", "getLibraryInfo")).libraryInfo.configs;
      // SR-14.2: function-valued entries are the page's own functions as source text (not Alloy's defaults) ...
      expect(configs.onBeforeEventSend).toBe(HOOK);
      expect(configs.onBeforeLinkClickSend).toBe(LINK_HOOK);
      expect(recorded.onBeforeEventSend).not.toBe(HOOK);
      // SR-14.2: ... and every other entry equals the recorded effective config.
      const rest = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== "onBeforeEventSend" && k !== "onBeforeLinkClickSend"));
      expect(rest(configs)).toEqual(rest(recorded));
      expect(typeof recorded.onBeforeEventSend).toBe("string");
    }, T);
  });

  describe("S-01: state:store cookies with server-given attributes", () => {
    it("071-64 S-01 a state:store handle writes each cookie with its value, lifetime and the server-given SameSite (None carries Secure)", async () => {
      const r = await replayFixture(browser, "s1-base");
      const stores = posts(r.fixture).flatMap((q) => JSON.parse(q.response_body).handle.filter((h) => h.type === "state:store")).flatMap((h) => h.payload);
      expect(stores.map((s) => s.attrs.SameSite)).toEqual(["None", "None"]);
      for (const s of stores) {
        const c = r.pageCookies.find((x) => x.name === s.key);
        expect(c, s.key).toBeDefined();
        // S-01: the recorded server attribute SameSite=None reaches the page cookie (with Secure, which None requires), beside value and lifetime.
        expect(c.sameSite).toBe(s.attrs.SameSite);
        expect(c.secure).toBe(true);
        expect(c.value).toBe(s.value);
        // Host-only: no Domain attribute is carried, so the cookie domain has no leading dot.
        expect(c.domain.startsWith(".")).toBe(false);
        expect(Math.abs(c.expires - (Date.now() / 1000 + s.maxAge))).toBeLessThan(300);
      }
    }, T);
  });

  describe("SR-04.5: the sendEvent request carries edgeConfigOverrides", () => {
    it("071-64 SR-04.5 a per-event edgeConfigOverrides reaches meta.configOverrides as recorded when the host opts in, and is dropped by default", async () => {
      const recorded = JSON.parse(posts(await loadFixture("s9-00"))[0].request_body).meta.configOverrides;
      expect(recorded).toEqual(OVERRIDES);
      const send = async (boot) => {
        const r = await replayFixture(browser, "s9-00", {
          event: null,
          bootExpr: `{ ${boot} onDiagnostic: (d) => (window.__diags ||= []).push(d) }`,
          run: (page) => page.evaluate(async ({ xdm, overrides }) => {
            const out = await window.__handle.sendEvent({ xdm, edgeConfigOverrides: overrides });
            return { out: JSON.parse(JSON.stringify(out ?? null)), diags: window.__diags || [] };
          }, { xdm: PAGE_VIEW.xdm, overrides: OVERRIDES }),
        });
        return { r, body: JSON.parse(interacts(r)[0].body), diags: r.results.run.diags.filter((d) => d.kind === "unsupported-option") };
      };
      const optedIn = await send("allowEdgeConfigOverrides: true,");
      // SR-04.5: the Edge request carries the page's overrides exactly as the recorded stock request did.
      expect(optedIn.body.meta.configOverrides).toEqual(recorded);
      expect(optedIn.diags).toEqual([]);
      expect(optedIn.r.results.run.out).toEqual(await stepResult("s9-00", "sendEvent"));
      // ADR-0071 (owner decision B): without the host's opt-in the default is drop plus a diagnostic.
      const dflt = await send("");
      expect(dflt.body.meta.configOverrides).toBeUndefined();
      expect(dflt.diags.map((d) => d.option)).toEqual(["edgeConfigOverrides"]);
    }, T);
  });
});
