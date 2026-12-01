// Adobe-path measurement (spec 064-15 AC2, docs/releases/adobe-compatibility.md section 4).
// Three arms on equivalent input, offline, in desktop Chromium:
//   none    - the page with no martech
//   stock   - the pinned aem-martech with the pinned stock Alloy 2.31.1 on the main thread
//   chamber - the same pinned aem-martech with the command wrapper over the real chamber
// The edge answers are the recorded s10-base answers, delayed by a fixed SYNTHETIC latency (the same in
// both martech arms). No network leaves the machine except the hash-verified fetch of the pinned code.
// Bands are the repo's existing generic ones (rig/lh-core.mjs TIGHT_BAND, INP_BAND_MS in rig/cwv-budget.mjs).
// They are reused, not approved for the Adobe path: spec 057 has no approved Adobe numeric band.
//
// Usage: node rig/adobe-path-budget.mjs   env: ADOBE_PATH_N (default 5), ADOBE_PATH_DELAY_MS (default 100)
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { attachQueueShim } from "./alloy-queue-shim.mjs";
import { ensureAlloyBundle, loadFixture, replayFixture } from "./adobe-b1-replay.mjs";
import { ensureMartechAsset } from "./adobe-b5-martech.mjs";
import { TIGHT_BAND } from "./lh-core.mjs";

export const SCHEMA = "airlock.adobe-path-budget.v1";
const ORG = "908936ED5D35CC220A495CD4@AdobeOrg";
const DATASTREAM = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";
const SCOPE = "airlock.readiness.2e2319c8";
const LINK = "web.webinteraction.linkClicks";
const SHIM = "window.__attachAlloyBridge();";
const AIRLOCK_BOOT = { consent: {}, context: ["web", "device", "environment"], edgeDomain: "edge.adobedc.net", thirdPartyCookiesEnabled: false };
export const INP_BAND_MS = 30;
export const ARMS = ["none", "stock", "chamber"];
export const METRICS = ["tbt_ms", "inp_ms", "lcp_ms", "cls", "journey_ms", "first_edge_ms"];
export const LAB_LIMITS = [
  "One desktop Chromium on one machine, no CPU or network throttling, so values are lab-relative, not field data.",
  "The edge answers are recorded s10-base answers plus a fixed SYNTHETIC latency, identical in both martech arms; real edge latency is not measured.",
  "The journey is the S10 POC page's call sequence (init, consent, propositionFetch, page view, one data layer link event). The recorded answers carry no offer, so host rendering cost is not measured here.",
  "TBT sums main-thread long tasks over the whole run, load included, so it is not a Lighthouse TBT. Worker time is off the main thread and is not counted.",
  "INP is a single trusted click sent while the journey runs, read from event timing (8 ms resolution), so it is an INP proxy for one interaction.",
  "The bands are reused generic bands, not approved Adobe-path bands (spec 057 is a draft with none).",
];

/** The S10 POC page's call sequence, mirrored from test/adobe-b5-martech.test.js `journey` (granted case). */
const journey = (page) => page.evaluate(async ({ orgId, datastreamId, scope, link, pageUrl }) => {
  const t0 = performance.now();
  const m = await (0, eval)('import("/martech/index.js")');
  m.initMartech({
    orgId, datastreamId, edgeDomain: "edge.adobedc.net", defaultConsent: "pending", debugEnabled: false, thirdPartyCookiesEnabled: false,
    idMigrationEnabled: false, targetMigrationEnabled: false, clickCollectionEnabled: false, autoCollectPropositionInteractions: { AJO: "never", TGT: "never" },
  }, {
    analytics: true, personalization: true, performanceOptimized: true, personalizationTimeout: 1000, trackPageView: false, dataLayer: true,
    includeDataLayerState: false, launchUrls: [], alloyInstanceName: "alloy", dataLayerInstanceName: "adobeDataLayer", decisionScopes: [scope],
    shouldProcessEvent: (payload) => payload && payload.event === link,
  });
  await m.updateUserConsent({ collect: true, personalize: true, marketing: false, share: false });
  await m.sendEvent({
    type: "decisioning.propositionFetch", renderDecisions: false, decisionScopes: [scope], personalization: { defaultPersonalizationEnabled: false, sendDisplayEvent: false },
    xdm: { web: { webPageDetails: { name: "airlock-stock-v1", URL: pageUrl } } },
  });
  await m.sendAnalyticsEvent({ eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock-stock-v1", URL: pageUrl, pageViews: { value: 1 } } } },
    { __adobe: { analytics: { pageName: "airlock-stock-v1", pageURL: pageUrl } } }, {});
  await m.martechLazy();
  m.pushEventToDataLayer(link, { web: { webInteraction: { name: "airlock-stock-link", type: "other", linkClicks: { value: 1 } } } },
    { __adobe: { analytics: { linkType: "o", linkName: "airlock-stock-link" } } }, {});
  const edge = () => performance.getEntriesByType("resource").filter((e) => /edge\.adobedc\.net|demdex/.test(e.name));
  const deadline = Date.now() + 8000;
  while (edge().length < 4 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  return { journey_ms: performance.now() - t0, edge_calls: edge().length };
}, { orgId: ORG, datastreamId: DATASTREAM, scope: SCOPE, link: LINK, pageUrl: "https://main--aem-eds-airlock-poc--adobe-rnd.aem.page/?airlock-stock=v1&case=no-offer" });

const OBSERVE = () => {
  const o = { long: [], shifts: 0, lcp: 0, events: [] };
  const watch = (type, fn, extra = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch { /* unsupported entry type */ } };
  watch("longtask", (e) => o.long.push(e.duration));
  watch("layout-shift", (e) => { if (!e.hadRecentInput) o.shifts += e.value; });
  watch("largest-contentful-paint", (e) => { o.lcp = e.startTime; });
  watch("event", (e) => { if (e.interactionId > 0) o.events.push(e.duration); }, { durationThreshold: 16 });
  window.__obs = o;
};
const COLLECT = () => {
  const o = window.__obs;
  const edge = performance.getEntriesByType("resource").filter((e) => /edge\.adobedc\.net|demdex/.test(e.name)).map((e) => e.startTime);
  return {
    tbt_ms: o.long.reduce((s, d) => s + Math.max(0, d - 50), 0),
    inp_ms: o.events.length ? Math.max(...o.events) : 0,
    lcp_ms: o.lcp,
    cls: o.shifts,
    first_edge_ms: edge.length ? Math.min(...edge) : null,
    long_tasks: o.long.length,
  };
};

const BODY = '<main><h1>Airlock Adobe-path measurement page</h1><p>Equivalent content in every arm.</p><button id="act" style="padding:12px">Interact</button></main>';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Run one arm once: observers on, the journey (martech arms) and one trusted click in flight together. */
async function runArm(browser, arm, serve, delayMs) {
  let metrics;
  const withJourney = arm !== "none";
  await replayFixture(browser, "s10-base", {
    event: null, skipSteps: true, boot: arm === "chamber", bootOptions: arm === "chamber" ? AIRLOCK_BOOT : {}, serve, bodyHtml: BODY,
    respond: async () => { await sleep(delayMs); return null; },
    run: async (page) => {
      await page.evaluate(OBSERVE);
      if (arm === "chamber") await page.evaluate(([src]) => {
        const attach = (0, eval)(`(${src})`);
        window.__attachAlloyBridge = () => attach(globalThis.AirlockEds.createAlloyCommandBridge(window.__handle, { onDiagnostic: () => {} }), window, "alloy");
      }, [attachQueueShim.toString()]);
      const running = withJourney ? journey(page) : Promise.resolve({ journey_ms: 0, edge_calls: 0 });
      await sleep(60);
      await page.click("#act");
      const j = await running;
      await sleep(400);
      metrics = { ...(await page.evaluate(COLLECT)), journey_ms: j.journey_ms, edge_calls: j.edge_calls };
      return metrics;
    },
  });
  return metrics;
}

export const median = (xs) => {
  const s = [...xs].filter((x) => x !== null).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (x) => (x === null ? null : Math.round(x * 1000) / 1000);

/** The reused bands, with the metric each applies to; the rest are reported, not budgeted. */
export const BANDS = { tbt_ms: { band: TIGHT_BAND.tbtMs, kind: "delta<=" }, cls: { band: TIGHT_BAND.clsAbs, kind: "abs<=" }, inp_ms: { band: INP_BAND_MS, kind: "abs<=" } };

export function summarise(samples) {
  const median_ = {};
  for (const arm of ARMS) median_[arm] = Object.fromEntries(METRICS.map((m) => [m, round(median(samples[arm][m]))]));
  const delta = (a, b) => Object.fromEntries(METRICS.map((m) => [m, median_[a][m] === null || median_[b][m] === null ? null : round(median_[a][m] - median_[b][m])]));
  const deltas = { "stock-none": delta("stock", "none"), "chamber-none": delta("chamber", "none"), "chamber-stock": delta("chamber", "stock") };
  const bandResult = {};
  for (const [pair, d] of Object.entries(deltas)) {
    bandResult[pair] = Object.fromEntries(Object.entries(BANDS).map(([m, { band, kind }]) => [m, kind === "delta<=" ? d[m] <= band : Math.abs(d[m]) <= band]));
  }
  return { median: median_, deltas, bandResult };
}

async function main() {
  const n = Number(process.env.ADOBE_PATH_N || 5);
  const delayMs = Number(process.env.ADOBE_PATH_DELAY_MS || 100);
  const [index, acdl, alloy] = await Promise.all([ensureMartechAsset("index.js"), ensureMartechAsset("acdl.min.js"), ensureAlloyBundle()]);
  await loadFixture("s10-base");
  const serve = {
    none: {},
    stock: { "/martech/index.js": index, "/martech/acdl.min.js": acdl, "/martech/alloy.min.js": alloy.toString("utf8") },
    chamber: { "/martech/index.js": index, "/martech/acdl.min.js": acdl, "/martech/alloy.min.js": SHIM },
  };
  const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
  const browser = await chromium.launch();
  const samples = Object.fromEntries(ARMS.map((a) => [a, Object.fromEntries(METRICS.map((m) => [m, []]))]));
  const errors = [];
  try {
    await runArm(browser, "none", serve.none, delayMs); // warm-up, discarded
    for (let i = 0; i < n; i++) {
      for (const arm of ARMS) { // interleaved so drift hits every arm alike
        try {
          const r = await runArm(browser, arm, serve[arm], delayMs);
          for (const m of METRICS) samples[arm][m].push(r[m]);
        } catch (e) { errors.push(`${arm}#${i}: ${e.message}`); }
      }
    }
  } finally { await browser.close(); }
  const counts = ARMS.map((a) => samples[a].tbt_ms.length);
  const out = {
    schema: SCHEMA,
    commit: git("rev-parse", "HEAD"),
    tree: git("rev-parse", "HEAD^{tree}"),
    dirty: git("status", "--porcelain").length > 0,
    date: new Date().toISOString(),
    n,
    sample_counts: Object.fromEntries(ARMS.map((a, i) => [a, counts[i]])),
    delay_ms: delayMs,
    delay_label: "SYNTHETIC edge latency added to the recorded s10-base answers, identical in both martech arms",
    fixture: "s10-base",
    pinned: { alloy: "2.31.1", martech_commit: "1aa3dee3c4791636efa9ad2994342f861c8e149b" },
    bands: { tbt_ms: TIGHT_BAND.tbtMs, cls: TIGHT_BAND.clsAbs, inp_ms: INP_BAND_MS, status: "reused generic bands, not approved for the Adobe path" },
    samples,
    ...summarise(samples),
    errors,
    limits: LAB_LIMITS,
  };
  console.log(JSON.stringify(out, null, 2));
  process.exit(errors.length || counts.some((c) => c !== n) ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(2); });
