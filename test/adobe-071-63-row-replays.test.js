// Spec 071-63 (REC: local recording batch): row-bound assertions replayed through the REAL chamber and seam in real Chromium,
// compared against the stock bundle's recorded in-page outputs (test/fixtures/adobe-capture/local-recording-071-63.json).
// Nothing here touches the network: the Airlock arm aborts every request. Gated like the other real-browser tests:
// `AIRLOCK_REAL_CHROMIUM=1`, and counted only from the guarded offline run (vitest.offline.config.js, 071-56).
// Each accepted row's anchored assertion carries its ID within two lines (R56-6); open rows pin the divergence and are NOT accepted.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const FIXTURE = "test/fixtures/adobe-capture/local-recording-071-63.json";
const recording = () => JSON.parse(readFileSync(FIXTURE, "utf8"));
const stock = (scenario) => recording().scenarios[scenario].result;

const ORG = "908936ED5D35CC220A495CD4@AdobeOrg";
const DS = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";
const BASE = { datastreamId: DS, orgId: ORG, consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };

// The page runs `src` with the command bridge `a` and `settle`, which turns a call into { ok } or { err }.
const SETTLE = "const settle = (p) => p.then((v) => ({ ok: v === undefined ? null : JSON.parse(JSON.stringify(v)) }), (e) => ({ err: String(e && e.message) }));";

describe.runIf(real)("071-63 local-recording replays (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  // Boots the page normally (event:null: no pageview) and runs `src` against the command bridge. Every request is aborted.
  const viaBridge = async (src, bootOptions = {}) => {
    const r = await replayFixture(browser, "s4-base", {
      event: null, bootOptions, respond: () => "abort",
      run: (page) => page.evaluate(async (code) => {
        const a = window.AirlockEds.createAlloyCommandBridge(window.__handle, { onDiagnostic: () => {} });
        return await new Function("a", `${code.settle} return (async () => {${code.src}})()`)(a);
      }, { src, settle: SETTLE }),
    });
    return r.results.run;
  };

  // Boots with the given options and no automatic handle, then reports how the boot settled and runs `src` with the handle `h`.
  const bootWith = async (options, src = 'return await settle(h.command("getLibraryInfo"));') => {
    const opts = { ...BASE, ...options };
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null, respond: () => "abort",
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>window.__boot="pending";AirlockEds.bootAlloy(${JSON.stringify(opts)}).then((h)=>{window.__handle=h;window.__boot="ok";},(e)=>{window.__boot="rej:"+e.message});</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot !== "pending", null, { timeout: 30000 });
        return page.evaluate(async (code) => {
          const h = window.__handle;
          const settle = (p) => p.then((v) => ({ ok: v === undefined ? null : JSON.parse(JSON.stringify(v)) }), (e) => ({ err: String(e && e.message) }));
          const out = h ? await new Function("h", "settle", `return (async () => {${code}})()`)(h, settle) : null;
          return { boot: window.__boot, out };
        }, src);
      },
    });
    return r.results.run;
  };

  describe("E-04: validator messages through the chamber", () => {
    let run;
    beforeAll(async () => {
      run = await viaBridge(`return {
        required: await settle(a("applyResponse", {})),
        unknownField: await settle(a("applyResponse", { responseBody: { handle: [] }, foo: 1 })),
        objectOf: await settle(a("applyResponse", { responseBody: "x" })),
        arrayOf: await settle(a("applyResponse", { responseBody: { handle: [1] } })),
        defaultLink: await settle(a("getIdentity", { namespaces: "x" })),
        sendEventLink: await settle(a("sendEvent", { type: 5 })),
        applyResponseLink: await settle(a("applyResponse", {})),
      };`);
    }, T);

    it("071-63 E-04.1 the required validator reports that the option is required", () => {
      expect(stock("validators").required.err).toContain("'responseBody' is a required option");
      // E-04.1: a missing required option is rejected with the stock "'path' is a required option" text, verbatim.
      expect(run.required.err).toBe(stock("validators").required.err);
    });

    it("071-63 E-04.2 the noUnknownFields validator reports an unknown field", () => {
      expect(stock("validators").unknownField.err).toContain("'foo': Unknown field.");
      // E-04.2: an extra key is rejected, and the message names that key as an unknown field.
      expect(run.unknownField.err).toBe(stock("validators").unknownField.err);
    });

    it("071-63 E-04.3 the objectOf validator reports Expected an object, but got the value", () => {
      expect(stock("validators").objectOf.err).toContain("'responseBody': Expected an object, but got \"x\".");
      // E-04.3: a non-object value at a path is rejected with the path, the expected type and the offending value.
      expect(run.objectOf.err).toBe(stock("validators").objectOf.err);
    });

    it("071-63 E-04.4 the arrayOf validator reports the same shape for an element, with its index in the path", () => {
      expect(stock("validators").arrayOf.err).toContain("'responseBody.handle[0]': Expected an object, but got 1.");
      // E-04.4: the bad element is reported at its indexed path.
      expect(run.arrayOf.err).toBe(stock("validators").arrayOf.err);
    });

    it("071-63 E-04.6 option errors end with the default documentation link", () => {
      expect(stock("validators").defaultLink.err).toMatch(/For command documentation see: https:\/\/adobe\.ly\/3sHgQHb$/);
      // E-04.6: a getIdentity option error ends with the default link https://adobe.ly/3sHgQHb.
      expect(run.defaultLink.err).toBe(stock("validators").defaultLink.err);
    });

    it("071-63 E-04.7 sendEvent option errors link the sendEvent documentation instead", () => {
      expect(stock("validators").sendEventLink.err).toMatch(/https:\/\/adobe\.ly\/3GQ3Q7t$/);
      // E-04.7: a sendEvent option error ends with https://adobe.ly/3GQ3Q7t, not the default link.
      expect(run.sendEventLink.err).toBe(stock("validators").sendEventLink.err);
      expect(run.sendEventLink.err).not.toContain("3sHgQHb");
    });

    it("071-63 E-04.8 applyResponse option errors end with an empty documentation link", () => {
      expect(stock("validators").applyResponseLink.err).toMatch(/For command documentation see: $/);
      // E-04.8: the applyResponse error ends with "For command documentation see: " and nothing after it.
      expect(run.applyResponseLink.err).toBe(stock("validators").applyResponseLink.err);
      expect(run.applyResponseLink.err).toMatch(/see: $/);
    });

    it("071-63 E-41 a command error is rethrown with its message prefixed by the instance name", () => {
      const errs = [run.required, run.defaultLink, run.sendEventLink].map((x) => x.err);
      for (const e of errs) expect(e.startsWith("[alloy] ")).toBe(true);
      // E-41: stock prefixes each command error with [alloy]; the chamber's instance is named alloy and returns the same prefixed text for three different commands.
      expect(errs).toEqual([stock("validators").required.err, stock("validators").defaultLink.err, stock("validators").sendEventLink.err]);
    });

    it("071-63 E-04.5 (NOT accepted: not reachable) no command exposed by the airlock reaches a mapOf validator", () => {
      // E-04.5: the stock mapOf message was not triggerable locally (applyPropositions metadata is not validated without personalization set up), and applyPropositions is not a host command.
      expect(recording().scenarios.validators.rows).toContain("E-04.5");
      expect(Object.keys(stock("validators"))).not.toContain("mapOf");
    });
  });

  describe("E-06: configuration errors", () => {
    it("071-63 E-06.3 a wrong-typed orgId rejects the configuration with the stock type message", async () => {
      const want = stock("config-wrong-type").configure.err;
      expect(want).toContain("'orgId': Expected a string, but got 5.");
      const r = await bootWith({ orgId: 5 });
      // E-06.3: the number 5 where a string is required fails the chamber's configure, and the failure carries the stock "Expected a string, but got 5." text. Only the string type is covered; the other types stay unexercised.
      expect(r.out.err).toContain("failed to configure");
      expect(r.out.err).toContain(want);
    }, T);

    it("071-63 E-06.1 (NOT accepted: partial) a missing orgId matches stock, but a missing datastream is rejected with the adapter's own text", async () => {
      const wantOrg = stock("config-errors").missingOrg.err;
      const noOrg = await bootWith({ orgId: undefined });
      expect(noOrg.out.err).toContain(wantOrg);
      const noDs = await bootWith({ datastreamId: undefined });
      // E-06.1 (open): stock rejects a missing datastreamId with its configuration message; bootAlloy rejects first with its own text.
      expect(stock("config-missing-datastream").configure.err).toContain("'datastreamId' is a required option");
      expect(noDs.boot).not.toContain("Resolve these configuration problems");
    }, T);

    it("071-63 E-06.4 (NOT accepted: adapter pre-validation) a bad edgeDomain is rejected by bootAlloy before the stock validator runs", async () => {
      const r = await bootWith({ edgeDomain: "bad domain!" });
      // E-06.4 (open): stock reports 'edgeDomain': Expected a valid domain; the airlock rejects with bootAlloy's own text.
      expect(stock("config-bad-edge-domain").configure.err).toContain("'edgeDomain': Expected a valid domain");
      expect(r.boot).not.toContain("Expected a valid domain");
    }, T);
  });

  describe("E-10: getIdentity and third-party cookies", () => {
    it("071-63 E-10 getIdentity rejects the CORE namespace when third-party cookies are disabled", async () => {
      const want = stock("third-party-cookies-off").core.err;
      const r = await bootWith({ thirdPartyCookiesEnabled: false }, 'return await settle(h.command("getIdentity", { namespaces: ["CORE"] }));');
      expect(r.boot).toBe("ok");
      // E-10: with thirdPartyCookiesEnabled:false the CORE namespace request is rejected locally, with the stock message, before any request.
      expect(r.out.err).toBe(want);
      expect(r.out.err).toContain("The CORE namespace cannot be requested when third-party cookies are disabled");
    }, T);
  });

  describe("open rows: pinned divergences (NOT accepted)", () => {
    it("071-63 E-01 E-02 E-03 (NOT accepted) the bridge has no configured-first state and refuses non-host commands with its own text", async () => {
      const r = await viaBridge(`return { first: await settle(a("configure", {})), second: await settle(a("configure", {})), bogus: await settle(a("bogus", {})) };`);
      // E-01 (open): stock rejects the second configure; the bridge resolves every configure.
      expect(stock("configure-twice").second.err).toContain("may only be configured once");
      expect(r.second).toEqual({ ok: {} });
      // E-03 (open): stock lists the available commands; the airlock refusal names its host-command allowlist instead.
      expect(stock("unknown-command").unknown.err).toContain("List of available commands: configure, setDebug");
      expect(r.bogus.err).toContain("is not a host command");
      expect(r.bogus.err).not.toContain("setDebug");
      // E-02 (open): stock rejects a command before configure; the airlock boots configured, so that state does not exist.
      expect(stock("command-before-configure").getLibraryInfo.err).toContain("must be configured first");
    }, T);

    it("071-63 SR-02.1 (NOT accepted) setDebug is not a host command", async () => {
      const r = await viaBridge(`return await settle(a("setDebug", { enabled: true }));`);
      // SR-02.1 (open): stock logs debug lines after setDebug{enabled:true}; the airlock refuses the command.
      expect(stock("debug-on-off").on).toEqual({ ok: {} });
      expect(recording().scenarios["debug-on-off"].console.some((l) => l.includes("setDebug command resolved"))).toBe(true);
      expect(r.err).toContain("is not a host command");
    }, T);

    it("071-63 SR-02.2 (NOT accepted) debugEnabled in the boot options is not forwarded to the chamber", async () => {
      const r = await bootWith({ debugEnabled: true }, 'return (await h.command("getLibraryInfo")).libraryInfo.configs.debugEnabled;');
      // SR-02.2 (open): stock reports debugEnabled:true after a configure with it; the chamber's configuration stays false.
      expect(stock("debug-config").lib.debugEnabled).toBe(true);
      expect(r.out).toBe(false);
    }, T);

    it("071-63 E-05 (NOT accepted) an edgeConfigId alias maps, but a conflicting datastreamId is not rejected", async () => {
      const alias = await bootWith({ datastreamId: undefined, edgeConfigId: DS }, 'return (await h.command("getLibraryInfo")).libraryInfo.configs.datastreamId;');
      expect(alias.out).toBe(stock("edge-config-id").lib.datastreamId);
      const conflict = await bootWith({ edgeConfigId: "11111111-1111-1111-1111-111111111111" });
      // E-05 (open): stock rejects the conflict with "The field 'edgeConfigId' is deprecated"; bootAlloy picks datastreamId and boots.
      expect(stock("edge-config-id-conflict").configure.err).toContain("'edgeConfigId' is deprecated");
      expect(conflict.boot).toBe("ok");
    }, T);

    it("071-63 E-07 (NOT accepted) after a failed configure stock rejects later commands, and the airlock has no such state", async () => {
      // E-07 (open): the register (corrected by 071-63) says commands reject with "must be configured first", as the recording shows for stock.
      expect(stock("failed-configure-pending").getLibraryInfo.err).toContain("must be configured first");
      const r = await bootWith({ orgId: undefined });
      expect(r.out.err).toContain("failed to configure");
      expect(r.out.err).not.toContain("must be configured first");
    }, T);
  });
});
