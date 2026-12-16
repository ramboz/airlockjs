// Spec 071-84 (SR-22.1 to SR-22.3, SR-23.1 to SR-23.4): the link-click filters come from the chamber config file
// (airlock/chambers/alloy.config.js) and run in the chamber. The main thread sends a plain-data copy of the click and gets a verdict.
// Each row is replayed through the REAL chamber and seam in real Chromium and compared with the stock bundle's recorded behavior
// (test/fixtures/adobe-capture/local-recording-071-75.json, and -071-84.json for SR-22.3). The Airlock arm aborts every request and
// reads the wire event from the aborted request's body. Gated like the other real-browser tests: `AIRLOCK_REAL_CHROMIUM=1`, counted
// only from the guarded offline run (071-56). Each accepted row's anchored assertion carries its ID within two lines (R56-6);
// open rows pin the divergence and are NOT accepted.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { CLICKS_75, CLICKS_84 } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const fixture = (file, scenario) => JSON.parse(readFileSync(`test/fixtures/adobe-capture/${file}`, "utf8")).scenarios[scenario].result;
const stock = (scenario) => fixture("local-recording-071-75.json", scenario);
const stock84 = (scenario) => fixture("local-recording-071-84.json", scenario);
const SPECS = { ...CLICKS_75, ...CLICKS_84 };

const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
// The chamber retries an aborted request with the same body, so distinct bodies are the distinct events sent.
const interacts = (r) => [...new Set(r.network.filter((n) => n.method === "POST" && /\/v1\/interact\?/.test(n.url)).map((n) => n.body))].map((b) => JSON.parse(b));
const withoutPage = (data) => JSON.parse(JSON.stringify(data, (k, v) => (k === "page" ? undefined : v)));
const webInteraction = (e) => e && e.xdm.web.webInteraction;
const wireEvent = (r) => r.bodies[0]?.events?.[0] ?? null;

// The recorder's filter source, as the chamber config file: `calls` and `seen` are reported through the worker console.
// `eventGroupingEnabled` is plain data and stays on the page (ADR-0074); only the functions move to the file.
const groupingOnPage = (spec) => /eventGroupingEnabled: true/.test(spec.cc || "");
const fileCc = (spec) => (spec.cc || "").replace(/eventGroupingEnabled: true,?\s*/, "").trim();
const chamberFile = (spec) => `let n = 0;
Object.defineProperty(self, "calls", { get: () => n, set: (v) => { n = v; console.log("CALLS:" + v); } });
const seen = { push: (x) => console.log("SEEN:" + JSON.stringify(x)) };
self.defineChamberConfig({ ${fileCc(spec) ? `clickCollection: { ${fileCc(spec)} }` : ""}${fileCc(spec) && spec.legacy ? "," : ""}${spec.legacy ? ` onBeforeLinkClickSend: ${spec.legacy}` : ""} });`;
// Clicks the link in a microtask right after the page's click listener is installed, which is before the chamber's first message can arrive.
const EARLY_PRELUDE = (href) => `(function(){var add=document.addEventListener.bind(document),done=false;document.addEventListener=function(t,f,o){add(t,f,o);if(t==="click"&&!done&&f!==window.__noop){done=true;queueMicrotask(function(){var l=document.createElement("a");l.id="lnk";l.href=new Function("return "+${JSON.stringify(href)})();l.textContent="Go";document.body.appendChild(l);l.click();});}};window.__noop=function(e){e.preventDefault()};add("click",window.__noop);})();`;
const tagged = (logs, tag) => logs.filter((l) => l.startsWith(tag)).map((l) => l.slice(tag.length));

describe.runIf(real)("071-84 link filters from the chamber file (real Chromium)", () => {
  let browser;
  let dir;
  let n = 0;
  // The config file is written inside the repo (rig/out is untracked) so the offline guard counts it as a static, repo-local file.
  beforeAll(async () => { browser = await chromium.launch(); mkdirSync(join(process.cwd(), "rig/out"), { recursive: true }); dir = mkdtempSync(join(process.cwd(), "rig/out/link-filter-84-")); }, T);
  afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }); });

  // A real <a> click on the page; the filter comes only from the served chamber config file.
  const viaClick = async (name, { file = null, early = false } = {}) => {
    const spec = SPECS[name];
    const href = spec.href.startsWith("https://local-recording.test") ? `location.origin + "/internal"` : JSON.stringify(spec.href);
    const chamberConfigFile = join(dir, `config-${++n}.js`);
    writeFileSync(chamberConfigFile, file ?? chamberFile(spec));
    const r = await replayFixture(browser, "s4-base", {
      boot: false, event: null, respond: () => "abort", chamberConfigFile,
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>window.__diag=[];${early ? EARLY_PRELUDE(href) : ""}AirlockEds.bootAlloy(Object.assign(${JSON.stringify(BASE)},{clickCollectionEnabled:true,${groupingOnPage(spec) ? "clickCollection:{eventGroupingEnabled:true}," : ""}onDiagnostic:(d)=>window.__diag.push(d)})).then((h)=>{window.__handle=h;window.__boot="ok"},(e)=>{window.__boot="rej:"+e.message});</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        return page.evaluate(async ([hrefExpr, earlyClick]) => {
          if (earlyClick) { await new Promise((res) => setTimeout(res, 2500)); return { boot: window.__boot, diag: window.__diag }; }
          const link = document.createElement("a"); link.id = "lnk"; link.href = new Function(`return ${hrefExpr}`)(); link.textContent = "Go"; document.body.appendChild(link);
          document.addEventListener("click", (e) => e.preventDefault());
          link.click();
          await new Promise((res) => setTimeout(res, 2500));
          return { boot: window.__boot, diag: window.__diag };
        }, [href, early]);
      },
    });
    const calls = tagged(r.logs, "CALLS:").map(Number);
    return { run: r.results.run, bodies: interacts(r), network: r.network, calls: calls.length ? calls[calls.length - 1] : 0, seen: tagged(r.logs, "SEEN:").map((x) => JSON.parse(x)), logs: r.logs };
  };

  describe("SR-22: filterClickDetails", () => {
    it("071-84 SR-22.1 filterClickDetails returning false suppresses the click; a Promise is not awaited, so it does not", async () => {
      const recFalse = stock("modern-filter-false");
      const recPromise = stock("modern-filter-promise-false");
      const recKeeps = stock("modern-filter-keeps");
      const rFalse = await viaClick("modern-filter-false");
      const rPromise = await viaClick("modern-filter-promise-false");
      const rKeeps = await viaClick("modern-filter-keeps");
      // SR-22.1: false sends nothing, as recorded; a returned Promise (not the literal false) sends the click, as recorded.
      expect(rFalse.bodies).toHaveLength(recFalse.requests);
      expect(rPromise.bodies).toHaveLength(recPromise.requests);
      expect(rKeeps.bodies).toHaveLength(recKeeps.requests);
      expect(rFalse.calls).toBe(recFalse.calls);
      // The filter receives the recorded property set, with the clicked element as plain data (the documented divergence).
      expect(rKeeps.seen[0].keys).toEqual(recKeeps.arg.keys);
      expect(rKeeps.seen[0].linkType).toBe(recKeeps.arg.linkType);
      expect(rKeeps.seen[0].linkName).toBe(recKeeps.arg.linkName);
      expect(rKeeps.seen[0].element).toBe(recKeeps.arg.element);
    }, T * 3);

    it("071-84 SR-22.2 filterClickDetails mutations to the click properties are kept on the wire event", async () => {
      const rec = stock("modern-filter-mutates");
      const r = await viaClick("modern-filter-mutates");
      // SR-22.2: the renamed link and region are the ones on the wire, as stock sent them.
      expect(webInteraction(wireEvent(r))).toEqual(webInteraction(rec.event));
    }, T);

    it("071-84 SR-22.3 filterClickProperties is accepted by the chamber config and, as in stock, is never called and changes nothing", async () => {
      for (const name of ["properties-filter-edits", "properties-filter-drops"]) {
        const rec = stock84(name);
        const r = await viaClick(name);
        // SR-22.3: stock never calls it (calls 0) and sends the click unchanged; the chamber boots, never calls it, and sends the same click.
        expect(rec.calls).toBe(0);
        expect(r.run.boot).toBe("ok");
        // SR-22.3: the chamber never calls it either, as stock.
        expect(r.calls).toBe(rec.calls);
        expect(r.bodies).toHaveLength(rec.requests);
        expect(webInteraction(wireEvent(r))).toEqual(webInteraction(rec.event));
      }
    }, T * 2);
  });

  describe("SR-23: the deprecated onBeforeLinkClickSend", () => {
    it("071-84 SR-23.1 onBeforeLinkClickSend is called as the fallback and receives the click's xdm, data and element", async () => {
      const rec = stock("legacy-filter-keeps");
      const r = await viaClick("legacy-filter-keeps");
      // SR-23.1: the fallback hook ran once with the recorded argument shape, and the click was sent.
      expect(r.seen[0]).toEqual(rec.arg);
      expect(r.calls).toBe(rec.calls);
      expect(r.bodies).toHaveLength(rec.requests);
    }, T);

    it("071-84 SR-23.2 onBeforeLinkClickSend returning false suppresses the click", async () => {
      const rec = stock("legacy-filter-false");
      const r = await viaClick("legacy-filter-false");
      // SR-23.2: nothing is sent, as recorded.
      expect(r.bodies).toHaveLength(rec.requests);
      expect(r.calls).toBe(rec.calls);
    }, T);

    it("071-84 SR-23.3 mutations to the click xdm and data are kept on the wire event", async () => {
      const rec = stock("legacy-filter-mutates");
      const r = await viaClick("legacy-filter-mutates");
      const wire = wireEvent(r);
      // SR-23.3: the renamed link and the extra data key are on the wire, as stock sent them.
      expect(webInteraction(wire)).toEqual(webInteraction(rec.event));
      expect(withoutPage(wire.data)).toEqual(withoutPage(rec.event.data));
      expect(wire.data.extra).toBe(rec.event.data.extra);
    }, T);

    it("071-84 SR-23.4 with event grouping, the legacy hook sends an internal link at once, and the modern filter wins over the legacy hook", async () => {
      const noFilter = stock("grouping-internal-no-filter");
      const legacy = stock("grouping-internal-legacy");
      const modern = stock("grouping-internal-modern");
      const both = stock("grouping-internal-both");
      const rNo = await viaClick("grouping-internal-no-filter");
      const rLegacy = await viaClick("grouping-internal-legacy");
      const rModern = await viaClick("grouping-internal-modern");
      const rBoth = await viaClick("grouping-internal-both");
      // SR-23.4: only the legacy-only configuration bypasses grouping (sent at once); no filter and the modern filter save the link instead; with both, the modern filter runs and the legacy hook does not.
      expect([rNo.bodies.length, rLegacy.bodies.length, rModern.bodies.length, rBoth.bodies.length]).toEqual([noFilter.requests, legacy.requests, modern.requests, both.requests]);
      expect(legacy.requests).toBe(1);
      // SR-23.4: with both set, the modern filter ran once and decided; the legacy hook did not.
      expect(rBoth.calls).toBe(both.calls);
      expect(rBoth.seen[0].keys).toEqual(both.arg.keys);
      expect(webInteraction(wireEvent(rLegacy)).type).toBe(webInteraction(legacy.event).type);
    }, T * 4);
  });

  describe("clicks before the chamber announces its filters", () => {
    it("071-84 a click in the same task as the boot call waits for the chamber-file filter, which suppresses it", async () => {
      const r = await viaClick("modern-filter-false", { early: true });
      expect(r.bodies).toHaveLength(0);
    }, T);
  });

  describe("the plain-data copy and the failure paths", () => {
    it("071-84 the filter's clickedElement is a plain snapshot and a throwing filter sends nothing and is diagnosed", async () => {
      const probe = `self.defineChamberConfig({ clickCollection: { filterClickDetails: (p) => { console.log("EL:" + JSON.stringify({ type: typeof p.clickedElement, nodeType: p.clickedElement.nodeType, tag: p.clickedElement.tagName, id: p.clickedElement.id, text: p.clickedElement.text })); throw new Error("filter boom"); } } });`;
      const r = await viaClick("modern-filter-keeps", { file: probe });
      expect(tagged(r.logs, "EL:").map((x) => JSON.parse(x))).toEqual([{ type: "object", tag: "A", id: "lnk", text: "Go" }]);
      expect(r.bodies).toHaveLength(0);
      const kinds = r.run.diag.map((d) => d.kind);
      expect(kinds).toContain("click-filter-threw");
      expect(kinds).toContain("chamber-config-callback-threw");
    }, T);
  });
});
