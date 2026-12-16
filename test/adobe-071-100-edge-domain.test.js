// Spec 071-100 (SR-25.1): a custom `edgeDomain` is the request host. Compared against the stock bundle recorded locally by 071-100
// (test/fixtures/adobe-capture/local-recording-071-100.json, zero outbound; owner decision OD-1 = yes (a)). Like 071-87 SR-25.2, stock's
// interact to the custom host is recorded as a request that is held and never answered (rig/adobe-local-recording.mjs); no response is
// served or invented, and only the request URL host and path are compared on stock and on the chamber.
// Real-browser tests are gated (`AIRLOCK_REAL_CHROMIUM=1`) and counted only from the guarded offline run.
// Each anchored assertion carries its row ID within two lines (R56-6).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { chromium } from "playwright";
import { replayFixture } from "../rig/adobe-b1-replay.mjs";

const real = process.env.AIRLOCK_REAL_CHROMIUM === "1";
const T = 60000;
const PV = "web.webpagedetails.pageViews";
const HOST = "edge.example.test";
const FIXTURE_DIR = "test/fixtures/adobe-capture";
const FIXTURE = `${FIXTURE_DIR}/local-recording-071-100.json`;
const scenarios = () => JSON.parse(readFileSync(FIXTURE, "utf8")).scenarios;
const recorded = (scenario) => scenarios()[scenario].result;
const recordedRequests = (scenario) => scenarios()[scenario].requested;

describe("071-100 no response is invented for the custom edge host", () => {
  const walk = (v, out) => {
    if (Array.isArray(v)) v.forEach((x) => walk(x, out));
    else if (v && typeof v === "object") {
      if (typeof v.url === "string" && v.url.includes(HOST) && ("response_body" in v || "response" in v)) out.push(v.url);
      Object.values(v).forEach((x) => walk(x, out));
    }
    return out;
  };
  it("071-100 SR-25.1 no capture fixture holds a response for an edge.example.test request, and the recording keeps only the request", () => {
    const served = readdirSync(FIXTURE_DIR).filter((f) => f.endsWith(".json")).flatMap((f) => walk(JSON.parse(readFileSync(`${FIXTURE_DIR}/${f}`, "utf8")), []).map((u) => `${f} ${u}`));
    expect(served).toEqual([]);
    const sc = scenarios()["edge-domain-custom-interact"];
    expect(sc.outbound).toEqual([]);
    expect(sc.requested.length).toBeGreaterThan(0);
    for (const r of sc.requested) expect(new URL(r.url).host).toBe(HOST);
    expect(JSON.stringify(sc)).not.toMatch(/local-stub|response_body/);
  });
});

describe.runIf(real)("071-100 edgeDomain is the request host (real Chromium)", () => {
  let browser;
  beforeAll(async () => { browser = await chromium.launch(); }, T);
  afterAll(async () => { await browser?.close(); });

  // Stock sends the first request (no ECID yet) to adobedc.demdex.net while third-party cookies are enabled, so the held run turns them off: then the edgeDomain is the host.
  // The request is held, so only the URL each arm asked for is compared (nothing is invented).
  const heldRun = async (config) => {
    const asked = [];
    const hold = (arm) => async (req) => { asked.push({ arm, url: req.url(), body: req.postData() }); await new Promise(() => {}); };
    const stock = await replayFixture(browser, "s1-base", {
      boot: false, event: null, extraHosts: [HOST], respond: hold("stock"),
      run: async (page) => {
        const configs = await page.evaluate(async ({ config, pv }) => {
          window.__alloyNS = ["stockAlloy"];
          window.stockAlloy = function () { const a = arguments; return new Promise((res, rej) => window.stockAlloy.q.push([res, rej, a])); };
          window.stockAlloy.q = [];
          await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "/rig/alloy.min.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
          window.stockAlloy("configure", { datastreamId: "23190fa7-9e6b-4250-b87b-abcdc8ebc297", orgId: "908936ED5D35CC220A495CD4@AdobeOrg", defaultConsent: "in", debugEnabled: false, ...config });
          window.stockAlloy("sendEvent", { xdm: { eventType: pv } }).catch(() => {});
          const info = await window.stockAlloy("getLibraryInfo");
          return JSON.parse(JSON.stringify(info.libraryInfo.configs));
        }, { config, pv: PV });
        await page.waitForTimeout(1500);
        return { configs };
      },
    });
    const chamber = await replayFixture(browser, "s1-base", {
      event: null, bootOptions: config, extraHosts: [HOST], respond: hold("chamber"),
      run: async (page) => {
        await page.waitForFunction(() => window.__handle, null, { timeout: 30000 });
        const configs = await page.evaluate(async (pv) => {
          const h = window.__handle;
          h.sendEvent({ xdm: { eventType: pv } }).catch(() => {});
          const info = await h.command("getLibraryInfo");
          return JSON.parse(JSON.stringify(info.libraryInfo.configs));
        }, PV);
        await page.waitForTimeout(1500);
        return { configs };
      },
    });
    return { stock: stock.results.run, chamber: chamber.results.run, asked };
  };
  const interactsOf = (r, arm) => r.asked.filter((x) => x.arm === arm && /\/v\d+\/interact/.test(new URL(x.url).pathname));

  it("071-100 SR-25.1 a custom edgeDomain is the host of every Edge request, on stock and on the chamber (with thirdPartyCookiesEnabled: false, as stock otherwise sends its first request to adobedc.demdex.net)", async () => {
    const r = await heldRun({ edgeDomain: HOST, thirdPartyCookiesEnabled: false });
    // SR-25.1: the stock recording keeps the configured domain and records stock's request at that host; the chamber's request goes to the same URL.
    expect(recorded("edge-domain-default").lib.edgeDomain).toBe("edge.adobedc.net");
    expect(recorded("edge-domain-custom").lib.edgeDomain).toBe(HOST);
    expect(r.stock.configs.edgeDomain).toBe(HOST);
    expect(r.chamber.configs.edgeDomain).toBe(HOST);
    const stockInteracts = interactsOf(r, "stock");
    const chamberInteracts = interactsOf(r, "chamber");
    expect(stockInteracts.length).toBeGreaterThan(0);
    // SR-25.1 anchor: every stock interact goes to the configured host.
    expect(stockInteracts.map((x) => new URL(x.url).host)).toEqual(stockInteracts.map(() => HOST));
    expect(chamberInteracts.map((x) => new URL(x.url).host)).toEqual(stockInteracts.map(() => HOST));
    expect(chamberInteracts.map((x) => new URL(x.url).pathname)).toEqual(stockInteracts.map((x) => new URL(x.url).pathname));
    const rec = recordedRequests("edge-domain-custom-interact");
    expect(rec.length).toBeGreaterThan(0);
    expect(stockInteracts.map((x) => new URL(x.url).host + new URL(x.url).pathname)).toEqual(rec.map((x) => new URL(x.url).host + new URL(x.url).pathname));
    for (const x of r.asked) expect(new URL(x.url).host).not.toBe("edge.adobedc.net");
  }, T);
});
