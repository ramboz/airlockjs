// Spec 071-83 (ADR-0074): `onBeforeEventSend` declared in the chamber config file runs INSIDE the chamber, in the stock Alloy
// pipeline, so its error semantics are stock's. Rows E-15, E-16, SR-21.1-21.4 are replayed through the REAL chamber in real Chromium
// and compared with the stock bundle's recorded behaviour (local-recording-071-65.json for E-15/E-16, -071-75.json and -071-83.json for the rest).
// The Airlock arm aborts every request and reads the wire event from the aborted request's body; the hook's calls are counted from the
// chamber worker's console, because the hook cannot touch a page global. Gated like the other real-browser tests: `AIRLOCK_REAL_CHROMIUM=1`.
// Fixtures: test/fixtures/adobe-capture/local-recording-071-65.json, local-recording-071-75.json and local-recording-071-83.json.
// Each accepted row's anchored assertion carries its ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { HOOKS_75, HOOKS_83 } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const fixture = (n) => JSON.parse(readFileSync(`test/fixtures/adobe-capture/local-recording-${n}.json`, "utf8")).scenarios;
const S65 = fixture("071-65");
const S75 = fixture("071-75");
const S83 = fixture("071-83");

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const EVENT = '{ xdm: { eventType: "web.webpagedetails.pageViews" }, data: { orig: 1 } }';
const MARK = "HOOKCALL";
// The recorded hooks count with a page global; in the chamber file the same text counts with a console line.
const chamberSrc = (src) => src.replaceAll("calls += 1", `console.log("${MARK}")`);
const interacts = (r) => [...new Set(r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url)).map((n) => n.body))].map((b) => JSON.parse(b));

describe.runIf(real)("071-83 chamber-file onBeforeEventSend (real Chromium)", () => {
  let browser;
  let dir;
  // The config file is written inside the repo (rig/out is untracked) so the offline guard counts it as a static, repo-local file.
  beforeAll(async () => { browser = await chromium.launch(); mkdirSync(join(ROOT, "rig/out"), { recursive: true }); dir = mkdtempSync(join(ROOT, "rig/out/hook-83-")); }, T);
  afterAll(async () => { await browser?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

  // Boots with `hook` (source text) declared in the chamber config file, sends one event and reports the outcome.
  let n = 0;
  const play = async (hook, { send = EVENT, bootOptions = {} } = {}) => {
    const file = hook === null ? "self.defineChamberConfig({});" : `self.defineChamberConfig({ onBeforeEventSend: ${chamberSrc(hook)} });`;
    const logs = [];
    const chamberConfigFile = join(dir, `config-${++n}.js`);
    writeFileSync(chamberConfigFile, file);
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null, respond: () => "abort", chamberConfigFile,
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>AirlockEds.bootAlloy(${JSON.stringify({ ...BASE, ...bootOptions })}).then((h)=>{window.__handle=h;window.__boot="ok"},(e)=>{window.__boot="rej:"+e.message});</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        for (const w of page.workers()) w.on("console", (m) => logs.push(m.text()));
        return page.evaluate(async (code) => {
          const settle = (p, ms = 1500) => Promise.race([
            p.then((v) => ({ ok: v === undefined ? null : JSON.parse(JSON.stringify(v)) }), (e) => ({ err: String(e && e.message) })),
            new Promise((res) => setTimeout(() => res({ pending: true }), ms)),
          ]);
          const out = window.__handle ? await settle(window.__handle.sendEvent(new Function(`return (${code})`)())) : null;
          await new Promise((res) => setTimeout(res, 500));
          return { boot: window.__boot, sendEvent: out };
        }, send);
      },
    });
    return { run: r.results.run, bodies: interacts(r), calls: logs.filter((l) => l.includes(MARK)).length };
  };
  const wire = (r) => r.bodies[0]?.events?.[0] ?? null;

  describe("E-15 and E-16: a throwing hook and a false return", () => {
    it("071-83 E-15 a throwing onBeforeEventSend in the chamber file rejects sendEvent with stock's error and sends nothing", async () => {
      const rec = S65["hook-throws"].result;
      const r = await play('(c) => { calls += 1; throw new Error("hook failed"); }');
      // E-15: the hook ran once inside the chamber, sendEvent rejected with the recorded stock text, and no event was sent.
      expect(r.run.sendEvent.err).toBe(rec.sendEvent.err);
      expect(r.calls).toBe(rec.hookCalls);
      expect(r.bodies).toHaveLength(0);
    }, T);

    it("071-83 E-16 a chamber-file onBeforeEventSend returning false resolves sendEvent empty and sends nothing", async () => {
      const rec = S65["hook-returns-false"].result;
      const r = await play("(c) => { calls += 1; return false; }");
      // Stock's resolved value is {}; the public handle returns its usual { propositions, decisions, destinations } shape, empty here.
      expect(rec.sendEvent.ok).toEqual({});
      // E-16: the hook ran once, sendEvent resolved (as the recorded stock did) and no event was sent.
      expect(r.run.sendEvent.ok).toEqual({ propositions: [], decisions: [], destinations: [] });
      expect(r.calls).toBe(rec.hookCalls);
      expect(r.bodies).toHaveLength(0);
    }, T);
  });

  describe("SR-21: what the hook edits and returns", () => {
    it("071-83 SR-21.1 a hook's mutation of the xdm is on the wire event exactly as stock sent it", async () => {
      const rec = S75["hook-mutates-xdm-data"];
      const r = await play(HOOKS_75["hook-mutates-xdm-data"].src);
      // SR-21.1: the fields the hook set, and the collected context around them, match the recorded stock event.
      expect(wire(r).xdm.web.webPageDetails.name).toBe(rec.result.event.xdm.web.webPageDetails.name);
      expect(wire(r).xdm.custom).toEqual(rec.result.event.xdm.custom);
      expect(wire(r).xdm.eventType).toBe(rec.result.event.xdm.eventType);
      expect(r.calls).toBe(rec.result.hookCalls);
    }, T);

    it("071-83 SR-21.1 deleting a collected xdm field in the hook removes it from the wire, as stock does", async () => {
      const rec = S83["hook-deletes-implementation-details"].result;
      expect(rec.event.xdm.implementationDetails).toBeUndefined();
      const r = await play(HOOKS_83["hook-deletes-implementation-details"].src);
      // SR-21.1: no implementationDetails on the wire, the hook's own field present.
      expect(wire(r).xdm.implementationDetails).toBeUndefined();
      expect(wire(r).xdm.custom).toBe(rec.event.xdm.custom);
      expect(r.calls).toBe(rec.hookCalls);
    }, T);

    it("071-83 SR-21.3 a hook's mutation of the data is on the wire event, as stock sent it", async () => {
      const rec = S75["hook-mutates-xdm-data"].result;
      const r = await play(HOOKS_75["hook-mutates-xdm-data"].src);
      // SR-21.3: the data is the recorded stock one (the page's own key plus the hook's).
      expect(wire(r).data).toEqual(rec.event.data);
    }, T);

    it("071-83 SR-21.1 and SR-21.3 reassigning the xdm and data sends exactly the reassigned objects, as stock does", async () => {
      const rec = S75["hook-reassigns-xdm-data"].result;
      const r = await play(HOOKS_75["hook-reassigns-xdm-data"].src);
      // SR-21.1 / SR-21.3: the recorded stock xdm is exactly the reassigned object, with no collected context added back.
      expect(Object.keys(rec.event.xdm).sort()).toEqual(["eventType", "reassigned"]);
      expect(wire(r).xdm).toEqual(rec.event.xdm);
      expect(wire(r).data).toEqual(rec.event.data);
    }, T);

    it("071-83 SR-21.2 a hook that empties the xdm sends no xdm, as stock does", async () => {
      const rec = S75["hook-empties-xdm"].result;
      const r = await play(HOOKS_75["hook-empties-xdm"].src);
      // SR-21.2: stock sent no xdm; the chamber adds none back.
      expect(rec.event.xdm).toBeUndefined();
      expect(wire(r).xdm).toBeUndefined();
      expect(wire(r).data).toEqual(rec.event.data);
    }, T);

    it("071-83 SR-21.4 a hook returning true, undefined or 0 does not cancel the event; only the literal false does", async () => {
      for (const name of ["hook-returns-true", "hook-returns-undefined", "hook-returns-zero"]) {
        const rec = S75[name].result;
        const r = await play(HOOKS_75[name].src);
        // SR-21.4: the event is sent as stock sent it, and the hook ran once.
        expect(r.bodies).toHaveLength(rec.requests);
        expect(wire(r).xdm.eventType).toBe(rec.event.xdm.eventType);
        expect(wire(r).data).toEqual(rec.event.data);
        expect(r.calls).toBe(rec.hookCalls);
      }
    }, T * 3);
  });

  describe("ADR-0074 Q6: the chamber does not scaffold data.__adobe", () => {
    it("071-83 a hook writing data.__adobe.analytics without creating it rejects sendEvent, exactly as stock does", async () => {
      const rec = S83["hook-writes-adobe-uncreated"].result;
      const r = await play(HOOKS_83["hook-writes-adobe-uncreated"].src);
      expect(rec.sendEvent.name).toBe("TypeError");
      expect(r.run.sendEvent.err).toBe(rec.sendEvent.err);
      expect(r.bodies).toHaveLength(0);
    }, T);

    it("071-83 a hook that creates data.__adobe first sends it on the wire, as stock does", async () => {
      const rec = S83["hook-creates-adobe-first"].result;
      const r = await play(HOOKS_83["hook-creates-adobe-first"].src);
      expect(wire(r).data.__adobe).toEqual(rec.event.data.__adobe);
    }, T);
  });
});
