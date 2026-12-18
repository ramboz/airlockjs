// Spec 072-03 (SR-05.1, SR-05.3, SR-05.4, SR-05.5, SR-05.17, SR-05.19, SR-07): the DOM actions the EDS Target demo uses, compared between the
// pinned stock bundle recorded locally (test/fixtures/adobe-capture/local-recording-072-03.json, `rig/adobe-local-recording.mjs --slice=072-03`,
// 0 outbound, no response served) and the Airlock arm (the real chamber and seam in real Chromium). The propositions are command arguments held
// in the test page, not Adobe answers; no recorded Adobe response carries a dom-action item (checked at 072-03), so no response is served.
// Gated like the other real-browser tests and counted only from the guarded offline run (071-56). Each anchored assertion carries its row ID
// within two lines (R56-6); a row whose arms diverge is pinned open and NOT accepted.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";
import { DOM_ACTIONS_72 } from "../rig/adobe-local-recording.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const BASE = { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", consentHold: false, bundleUrl: "/rig/alloy.min.js", workerUrl: "/rig/chamber.js" };
const RECORDING = JSON.parse(readFileSync("test/fixtures/adobe-capture/local-recording-072-03.json", "utf8"));
const stock = (name) => RECORDING.scenarios[name].result;

describe("072-03 the recording is local and answers nothing", () => {
  it("072-03 the recording made no outbound request and served no response", () => {
    expect(RECORDING.provenance.slice).toBe("072-03");
    expect(RECORDING.provenance.outbound_requests).toBe(0);
    for (const [name, sc] of Object.entries(RECORDING.scenarios)) {
      expect(sc.outbound, name).toEqual([]);
      expect(JSON.stringify(sc)).not.toMatch(/"response_body"|"response":/);
    }
    expect(Object.keys(RECORDING.scenarios).sort()).toEqual(Object.keys(DOM_ACTIONS_72).sort());
  });
});

describe.runIf(real)("072-03 DOM actions: stock recording versus the real chamber (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  // One Airlock-arm run of a recorded scenario's plain-data spec; every request is aborted (the image preload request is held, never answered).
  const viaAirlock = async (name) => {
    const spec = DOM_ACTIONS_72[name];
    const seen = [];
    const r = await replayFixture(browser, "s4-base", {
      event: null, respond: async (req) => { seen.push({ method: req.method(), url: req.url() }); return "abort"; },
      boot: false,
      headHtml: '<script src="/rig/airlock-eds.js"></script>',
      bodyHtml: `<script>AirlockEds.bootAlloy(${JSON.stringify(BASE)}).then((h) => { window.__handle = h; window.__boot = "ok"; }, (e) => { window.__boot = String(e); });</script>`,
      run: async (page) => {
        await page.waitForFunction(() => window.__boot, null, { timeout: 30000 });
        return page.evaluate(async (s) => {
          const out = { applies: [] };
          document.body.innerHTML = s.body;
          const snap = () => Object.fromEntries(s.snap.map((id) => [id, document.getElementById(id) ? document.getElementById(id).outerHTML : null]));
          out.before = snap();
          for (let i = 0; i < s.applies; i++) {
            if (s.mutate && s.mutate[i]) document.getElementById(s.mutate[i].id).insertAdjacentHTML("beforeend", s.mutate[i].html);
            const result = await window.__handle.applyPropositions({ propositions: s.propositions }).then((v) => ({ ok: JSON.parse(JSON.stringify(v)) }), (e) => ({ err: String(e && e.message) }));
            out.applies.push({ result, after: snap() });
          }
          return out;
        }, spec);
      },
    });
    return { ...r.results.run, network: seen };
  };
  const lastAfter = (r) => r.applies[r.applies.length - 1].after;
  const rendered = (r) => r.applies.map((a) => a.result.ok && a.result.ok.propositions.map((p) => p.renderAttempted));

  it("072-03 SR-05.1 setHtml empties the container and appends the new content, on both arms", async () => {
    const rec = stock("set-html");
    const air = await viaAirlock("set-html");
    // SR-05.1: stock removed every old child node (the element, the loose text node and the span) and appended the new content; the chamber arm leaves the same markup.
    expect(rec.before.hero).toBe('<div id="hero"><p>old copy</p>loose text<span>old span</span></div>');
    expect(lastAfter(rec).hero).toBe('<div id="hero"><h2>New</h2><p>fresh copy</p></div>');
    // SR-05.1: the chamber arm's container markup equals stock's, and both arms report the proposition as render-attempted.
    expect(lastAfter(air).hero).toBe(lastAfter(rec).hero);
    expect(rendered(air)).toEqual(rendered(rec));
  }, T * 2);

  it("072-03 SR-05.3 setText sets the container textContent literally, on both arms", async () => {
    const rec = stock("set-text");
    const air = await viaAirlock("set-text");
    // SR-05.3: the markup-looking string is stored as text (escaped when serialized), replacing the old child element, on stock and the chamber.
    expect(lastAfter(rec).plain).toBe('<div id="plain">Plain &lt;b&gt;text&lt;/b&gt; only</div>');
    // SR-05.3: the chamber arm's container markup equals stock's.
    expect(lastAfter(air).plain).toBe(lastAfter(rec).plain);
    expect(rendered(air)).toEqual(rendered(rec));
  }, T * 2);

  it("072-03 SR-05.4 setAttribute sets each given attribute on the container, on both arms", async () => {
    const rec = stock("set-attribute");
    const air = await viaAirlock("set-attribute");
    // SR-05.4: both given attributes land on the container and its own class is kept, on stock and the chamber.
    expect(lastAfter(rec).tagged).toBe('<div id="tagged" class="c" data-variant="b" title="Variant B"></div>');
    // SR-05.4: the chamber arm's container markup equals stock's.
    expect(lastAfter(air).tagged).toBe(lastAfter(rec).tagged);
    expect(rendered(air)).toEqual(rendered(rec));
  }, T * 2);

  it("072-03 SR-05.5 setImageSource replaces src on an image container and leaves a non-image container unchanged, on both arms", async () => {
    const rec = stock("set-image-source");
    const air = await viaAirlock("set-image-source");
    // SR-05.5: the img container's src becomes the new URL; the div container targeted by the same action is byte-identical before and after, on stock and the chamber.
    expect(lastAfter(rec).photo).toBe('<img id="photo" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">');
    expect(lastAfter(air).photo).toBe(lastAfter(rec).photo);
    // SR-05.5: the non-image container is left unchanged on stock and on the chamber arm.
    expect(lastAfter(rec).notimg).toBe(rec.before.notimg);
    expect(lastAfter(air).notimg).toBe(air.before.notimg);
  }, T * 2);

  it("072-03 SR-05.17 (setHtml only, NOT accepted: the row spans 11 actions) re-applying to an already rendered container renders again, on both arms", async () => {
    const rec = stock("reapply");
    const air = await viaAirlock("reapply");
    // SR-05.17 (setHtml only): content added after the first render is wiped by the second apply, so the second apply rendered again, on stock and the chamber.
    expect(rec.applies[0].after.hero).toBe('<div id="hero"><p>render</p></div>');
    expect(rec.applies[1].after.hero).toBe('<div id="hero"><p>render</p></div>');
    expect(air.applies.map((a) => a.after.hero)).toEqual(rec.applies.map((a) => a.after.hero));
    expect(rendered(air)).toEqual(rendered(rec));
  }, T * 2);

  it("072-03 SR-05.19 (NOT accepted: preload) stock requests the image of inserted content; the chamber renderer has no preload step", async () => {
    const rec = RECORDING.scenarios.preload;
    // SR-05.19 (open): stock fetched the inserted image's URL (held, never answered); the chamber arm is not run here because its browser fetches the URL only after insertion (no preload),
    // which the guarded offline run records as a non-fixture request (see run-record-072-03.md), so the row stays open.
    expect(rec.requested.map((r) => r.url)).toEqual(["https://images.example.invalid/hero.png"]);
    expect(rec.result.applies[0].after.hero).toContain('src="https://images.example.invalid/hero.png"');
  }, T * 2);

  it("072-03 SR-07 applyPropositions renders the supplied propositions into the page, on both arms, and sends no request of its own", async () => {
    const rec = stock("set-html");
    const air = await viaAirlock("set-html");
    // SR-07: the supplied proposition is rendered into the container (stock's literal result) and marked render-attempted on stock.
    expect(lastAfter(rec).hero).toBe('<div id="hero"><h2>New</h2><p>fresh copy</p></div>');
    expect(rec.applies[0].result.ok.propositions.every((p) => p.renderAttempted)).toBe(true);
    // SR-07: the chamber arm renders the same markup, resolves the same proposition ids marked render-attempted, and sends no interact or collect request.
    expect(lastAfter(air).hero).toBe(lastAfter(rec).hero);
    expect(air.applies[0].result.ok.propositions.map((p) => p.id)).toEqual(rec.applies[0].result.ok.propositions.map((p) => p.id));
    expect(air.applies[0].result.ok.propositions.every((p) => p.renderAttempted)).toBe(true);
    expect(rec.requests).toBe(0);
    expect(air.network.filter((n) => /\/v1\/(interact|collect)\?/.test(n.url))).toEqual([]);
  }, T * 2);
});
