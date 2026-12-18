// Spec 071-111 (E-35; owner decision OD-3 = (b) / OD-4 = (a), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a):
// a link filter that throws on a real click, compared between the pinned stock bundle recorded locally with its request held
// (test/fixtures/adobe-capture/local-recording-071-111.json, `rig/adobe-local-recording.mjs --slice=071-111`, 0 outbound, no response served)
// and the Airlock arm: the same filter text served from the chamber config file, a real <a> click through the REAL chamber and seam in real Chromium.
// Gated like the other real-browser tests (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run (071-56).
// A row whose arms diverge is pinned open and NOT accepted (R56-6: each anchored assertion carries its row ID within two lines).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { CLICKS_111 } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-071-111.json", "utf8"));
const stock = (name) => RECORDING.scenarios[name];
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const interacts = (r) => [...new Set(r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url)).map((n) => n.body))];

describe("071-111 the recording is local, held and answers nothing", () => {
  it("071-111 E-35 the recording made no outbound request, served no response and sent no click request", () => {
    expect(RECORDING.provenance.slice).toBe("071-111");
    expect(RECORDING.provenance.outbound_requests).toBe(0);
    expect(Object.keys(RECORDING.scenarios).sort()).toEqual(Object.keys(CLICKS_111).sort());
    for (const [name, sc] of Object.entries(RECORDING.scenarios)) {
      expect(sc.outbound, name).toEqual([]);
      expect(JSON.stringify(sc)).not.toMatch(/"response_body"|"response":/);
      // E-35: the filter ran once and no click request was made.
      expect([sc.result.calls, sc.result.requests], name).toEqual([1, 0]);
    }
  });
});

describe.runIf(real)("071-111 a throwing link filter: stock recording versus the real chamber (real Chromium)", () => {
  let browser;
  let dir;
  let n = 0;
  beforeAll(async () => { browser = await chromium.launch(); mkdirSync(join(process.cwd(), "rig/out"), { recursive: true }); dir = mkdtempSync(join(process.cwd(), "rig/out/click-failure-111-")); }, T);
  afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }); });

  // The recorder's filter source as the chamber config file; `calls` is reported through the worker console.
  const chamberFile = (spec) => `let n = 0;
Object.defineProperty(self, "calls", { get: () => n, set: (v) => { n = v; console.log("CALLS:" + v); } });
self.defineChamberConfig({ ${/debugEnabled: false/.test(spec.top || "") ? "debugEnabled: false, " : ""}${spec.cc ? `clickCollection: { ${spec.cc} }` : `onBeforeLinkClickSend: ${spec.legacy}`} });`;
  const viaAirlock = async (name) => {
    const spec = CLICKS_111[name];
    const chamberConfigFile = join(dir, `config-${++n}.js`);
    writeFileSync(chamberConfigFile, chamberFile(spec));
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null, respond: () => "abort", chamberConfigFile,
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>window.__diag=[];window.__rejections=[];window.addEventListener("unhandledrejection",(e)=>window.__rejections.push(String(e.reason&&e.reason.message||e.reason)));window.addEventListener("error",(e)=>window.__rejections.push(String(e.message)));AirlockEds.bootAlloy(Object.assign(${JSON.stringify(BASE)},{clickCollectionEnabled:true,onDiagnostic:(d)=>window.__diag.push(d)})).then((h)=>{window.__handle=h;window.__boot="ok"},(e)=>{window.__boot="rej:"+e.message});</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        return page.evaluate(async (href) => {
          const link = document.createElement("a"); link.id = "lnk"; link.href = href; link.textContent = "Go"; document.body.appendChild(link);
          document.addEventListener("click", (e) => e.preventDefault());
          link.click();
          await new Promise((res) => setTimeout(res, 2500));
          return { boot: window.__boot, diag: window.__diag, rejections: window.__rejections };
        }, spec.href);
      },
    });
    const calls = r.logs.filter((l) => l.startsWith("CALLS:")).map((l) => Number(l.slice(6)));
    return { run: r.results.run, requests: interacts(r).length, calls: calls.length ? calls[calls.length - 1] : 0, logs: r.logs, network: r.network };
  };

  // E-35 is OPEN (differential, pinned, not accepted). Stock does not log the failure: the throw rejects the click's lifecycle promise inside Alloy and
  // surfaces as an unhandled promise rejection on the page (a `pageerror`, with or without debugEnabled). The chamber catches it, sends nothing, and reports
  // it as the `click-filter-threw` and `chamber-config-callback-threw` diagnostics; no error and no log line reaches the page. Same request outcome (none),
  // same filter call count, different failure channel. A Tier A question (should the chamber surface the failure as an unhandled page rejection?).
  it.each(Object.keys(CLICKS_111))("071-111 E-35 (open, not accepted) %s: both arms send nothing; stock surfaces an unhandled page rejection, the chamber a diagnostic", async (name) => {
    const rec = stock(name).result;
    const air = await viaAirlock(name);
    // E-35: agreed part: the filter ran once, no click request on either arm, no command rejection.
    expect([rec.calls, rec.requests, rec.configure]).toEqual([1, 0, { ok: {} }]);
    expect([air.calls, air.requests, air.run.boot]).toEqual([1, 0, "ok"]);
    // E-35: stock reports the failure as an unhandled rejection that reaches the page, with the filter's message.
    expect(rec.pageRejections).toHaveLength(1);
    expect(rec.pageRejections[0]).toMatch(/An error occurred while executing the onClick lifecycle hook\.\nCaused by: filter boom/);
    expect(stock(name).console.join("\n")).toMatch(/^pageerror: [\s\S]*filter boom/m);
    // E-35: the chamber reports a diagnostic and nothing reaches the page.
    expect(air.run.rejections).toEqual([]);
    expect(air.logs.filter((l) => /filter boom|onClick lifecycle/.test(l))).toEqual([]);
    expect(air.run.diag.map((d) => d.kind)).toEqual(expect.arrayContaining(["click-filter-threw", "chamber-config-callback-threw"]));
    expect(air.run.diag.find((d) => d.kind === "click-filter-threw").reason).toMatch(/filter boom/);
  }, T);
});
