// Adobe-path measurement (spec 064-15 AC2, docs/releases/adobe-compatibility.md section 4).
// Three arms on equivalent input, offline, in desktop Chromium:
//   none    - the page with no martech
//   stock   - the pinned aem-martech with the pinned stock Alloy 2.31.1 on the main thread
//   chamber - the same pinned aem-martech over the real chamber; its own onBeforeEventSend runs on the module-internal library bridge (LAB_LIMITS)
// The edge answers are the recorded s10-base answers, delayed by a fixed SYNTHETIC latency (the same in
// both martech arms), except the propositionFetch answer, which carries one SYNTHETIC offer (no capture has one)
// so the host's rendering cost is in the path. No network leaves the machine except the hash-verified fetch
// of the pinned code. The observers are installed in the document head, before boot, in every arm.
// Bands are the ones the checker reads from rig/cwv-budget.mjs. They are reused, not approved for the Adobe path.
//
// Usage: node rig/adobe-path-budget.mjs   env: ADOBE_PATH_N (default 5), ADOBE_PATH_DELAY_MS (default 100)
// Exit 1 if any sample is incomplete or invalid (rig/adobe-path-summary.mjs validateSamples).
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { attachQueueShim } from "./alloy-queue-shim.mjs";
import { ensureAlloyBundle, loadFixture, replayFixture } from "./adobe-b1-replay.mjs";
import { ensureMartechAsset } from "./adobe-b5-martech.mjs";
import { governing } from "./adobe-compat-report.mjs";
import { ARMS, INP_CEILING_MS, MIN_EDGE_CALLS, median, sourceIdentity, summarise, validateSamples } from "./adobe-path-summary.mjs";

export { ARMS, median, summarise };
export const SCHEMA = "airlock.adobe-path-budget.v2";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORG = "908936ED5D35CC220A495CD4@AdobeOrg";
const DATASTREAM = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";
const SCOPE = "airlock.readiness.2e2319c8";
const LINK = "web.webinteraction.linkClicks";
const SHIM = "window.__attachAlloyBridge();";
const AIRLOCK_BOOT = { consent: {}, context: ["web", "device", "environment"], edgeDomain: "edge.adobedc.net", thirdPartyCookiesEnabled: false };
const OFFER_MARK = "airlock-adobe-path-offer";
export const OFFER_LABEL = "SYNTHETIC offer: one dom-action setHtml proposition added to the propositionFetch answer, identical in both martech arms (the corpus has no recorded offer)";
export const LAB_LIMITS = [
  "The chamber arm installs stock aem-martech's own onBeforeEventSend on the module-internal library bridge. A production page cannot reach that bridge: the public wrapper still refuses stock aem-martech (ADR-0074 failure mode 4, 071-89). The hook runs on the main thread, as with Airlock's martech library. This arm is a lab measurement, not a supported deployment.",
  "One desktop Chromium on one machine, no CPU or network throttling, so values are lab-relative, not field data.",
  "The edge answers are recorded s10-base answers plus a fixed SYNTHETIC latency, identical in both martech arms; real edge latency is not measured. The one offer is SYNTHETIC.",
  "The journey is the S10 POC page's call sequence (init, consent, propositionFetch with one decision scope, page view, one data layer link event) and the render of the SYNTHETIC offer. Render time runs from the propositionFetch result to the offer text being in the page; stock applies the returned propositions with applyPropositions, the chamber renders its declared placement itself, so the two render mechanisms differ as the two paths do. Only one offer shape (setHtml) is rendered.",
  "Observers start in the document head before boot, so the chamber's startup (adapter and worker boot) is in TBT, LCP and CLS. Worker startup time itself is not timed separately, and Worker CPU is off the main thread and not counted.",
  "TBT sums main-thread long tasks over the whole run, load included, so it is not a Lighthouse TBT.",
  `INP is a proxy for one trusted click sent while the journey runs. Event timing does not report an interaction shorter than ${INP_CEILING_MS} ms (about 8 ms resolution above that), so a missing entry is censored below ${INP_CEILING_MS} ms, never zero. A censored arm is bounded by ${INP_CEILING_MS} ms and its delta cannot be resolved below that.`,
  `The edge call count is taken from the requests the page and its Worker start, counted in the harness; at least ${MIN_EDGE_CALLS} are required in every martech sample or the run fails.`,
  "The bands are reused from rig/cwv-budget.mjs, not approved Adobe-path bands (spec 057 is a draft with none).",
];

/** The S10 POC page's call sequence, mirrored from test/adobe-b5-martech.test.js `journey` (granted case), then one applyPropositions that renders the SYNTHETIC offer. */
const journey = (page) => page.evaluate(async ({ orgId, datastreamId, scope, link, pageUrl, mark }) => {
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
  const fetched = await m.sendEvent({
    type: "decisioning.propositionFetch", renderDecisions: false, decisionScopes: [scope], personalization: { defaultPersonalizationEnabled: false, sendDisplayEvent: false },
    xdm: { web: { webPageDetails: { name: "airlock-stock-v1", URL: pageUrl } } },
  });
  await m.sendAnalyticsEvent({ eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "airlock-stock-v1", URL: pageUrl, pageViews: { value: 1 } } } },
    { __adobe: { analytics: { pageName: "airlock-stock-v1", pageURL: pageUrl } } }, {});
  await m.martechLazy();
  m.pushEventToDataLayer(link, { web: { webInteraction: { name: "airlock-stock-link", type: "other", linkClicks: { value: 1 } } } },
    { __adobe: { analytics: { linkType: "o", linkName: "airlock-stock-link" } } }, {});
  const propositions = fetched && fetched.propositions;
  const target = document.querySelector("#offer");
  const r0 = performance.now();
  // Stock returns the propositions to the page, which applies them; the chamber arm renders its declared placement itself.
  if (Array.isArray(propositions) && propositions.length) await window.alloy("applyPropositions", { propositions });
  const deadline = r0 + 3000;
  while (!target.textContent.includes(mark) && performance.now() < deadline) await new Promise((r) => requestAnimationFrame(r));
  const rendered = target.textContent.includes(mark);
  return { journey_ms: performance.now() - t0, render_ms: performance.now() - r0, rendered };
}, { orgId: ORG, datastreamId: DATASTREAM, scope: SCOPE, link: LINK, mark: OFFER_MARK, pageUrl: "https://main--aem-eds-airlock-poc--adobe-rnd.aem.page/?airlock-stock=v1&case=no-offer" });

/** Installed in the document head before anything else runs, in every arm. */
const OBSERVE = () => {
  const o = { long: [], shifts: 0, lcp: 0, events: [], clicks: 0 };
  const watch = (type, fn, extra = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch { /* unsupported entry type */ } };
  watch("longtask", (e) => o.long.push(e.duration));
  watch("layout-shift", (e) => { if (!e.hadRecentInput) o.shifts += e.value; });
  watch("largest-contentful-paint", (e) => { o.lcp = e.startTime; });
  watch("event", (e) => { if (e.interactionId > 0) o.events.push(e.duration); }, { durationThreshold: 16 });
  addEventListener("click", (e) => { if (e.isTrusted) o.clicks += 1; }, true);
  window.__obs = o;
};
const COLLECT = () => {
  const o = window.__obs;
  return {
    tbt_ms: o.long.reduce((s, d) => s + Math.max(0, d - 50), 0),
    trusted_clicks: o.clicks,
    inp_state: o.events.length ? "observed" : "censored",
    inp_ms: o.events.length ? Math.max(...o.events) : null,
    lcp_ms: o.lcp,
    cls: o.shifts,
    long_tasks: o.long.length,
  };
};

const BODY = '<main><h1>Airlock Adobe-path measurement page</h1><p>Equivalent content in every arm.</p><div id="offer">default content</div><button id="act" style="padding:12px">Interact</button></main>';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OFFER = [{
  id: "ap-offer", scope: SCOPE, scopeDetails: { decisionProvider: "TGT", activity: { id: "act-ap-offer" } },
  items: [{ id: "i-ap-offer", schema: "https://ns.adobe.com/personalization/dom-action", data: { type: "setHtml", selector: "#offer", content: `<b>${OFFER_MARK}</b>` } }],
}];
/** A SYNTHETIC edge answer: CORS headers for the page origin and a fixed requestId, one decision payload. */
const offerAnswer = (req) => {
  const origin = req.headers().origin || "*";
  return {
    status: 200,
    headers: { "content-type": "application/json", "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" },
    body: JSON.stringify({ requestId: "00000000-0000-0000-0000-000000000070", handle: [{ type: "personalization:decisions", payload: OFFER, eventIndex: 0 }] }),
  };
};

/** Run one arm once. The edge calls are counted in the harness, which also sees the chamber Worker's requests. */
async function runArm(browser, arm, serve, delayMs) {
  const withJourney = arm !== "none";
  const edge = { calls: 0, firstAt: null };
  let startedAt = null;
  let sample;
  await replayFixture(browser, "s10-base", {
    event: null, skipSteps: true, boot: arm === "chamber", bootOptions: arm === "chamber" ? { ...AIRLOCK_BOOT, placements: [{ scope: SCOPE, selector: "#offer", minHeight: 0 }] } : {}, serve, bodyHtml: BODY,
    headHtml: `<script>(${OBSERVE.toString()})()</script>`,
    respond: async (req) => {
      edge.calls += 1;
      if (edge.firstAt === null) edge.firstAt = Date.now();
      await sleep(delayMs);
      return req.method() === "POST" && /propositionFetch/.test(req.postData() || "") ? offerAnswer(req) : null;
    },
    run: async (page) => {
      if (arm === "chamber") await page.evaluate(([src]) => {
        const attach = (0, eval)(`(${src})`);
        // 071-96 (ADR-0074 mode 4): the public wrapper rejects any function in a configure call, so the stock library's own
        // configure({ onBeforeEventSend }) is installed the way the library installs its hook: on the module-internal library bridge
        // (exported to this rig bundle only, rig/adapter-entry.js). Every other command and option is that bridge's own; the public wrapper and the checks are untouched.
        const { createLibraryAlloyBridge } = globalThis.AirlockEds;
        const hooked = (handle) => {
          let inner = createLibraryAlloyBridge(handle, { onDiagnostic: () => {} });
          return (command, options) => {
            if (command === "configure" && options && typeof options.onBeforeEventSend === "function") {
              const { onBeforeEventSend, ...rest } = options;
              const counted = (payload) => { window.__hookCalls = (window.__hookCalls || 0) + 1; return onBeforeEventSend(payload); };
              inner = createLibraryAlloyBridge(handle, { onDiagnostic: () => {}, onBeforeEventSend: counted });
              return inner("configure", rest);
            }
            return inner(command, options);
          };
        };
        window.__attachAlloyBridge = () => attach(hooked(window.__handle), window, "alloy");
      }, [attachQueueShim.toString()]);
      let j = { journey_ms: null, render_ms: null, rendered: null };
      let error = null;
      startedAt = Date.now();
      const running = withJourney ? journey(page).catch((e) => { error = String(e.message).split("\n")[0]; return j; }) : Promise.resolve(j);
      await sleep(60);
      await page.click("#act");
      j = await running;
      const deadline = Date.now() + 8000;
      while (withJourney && !error && edge.calls < MIN_EDGE_CALLS && Date.now() < deadline) await sleep(50);
      if (withJourney && !error && edge.calls < MIN_EDGE_CALLS) error = `timeout: ${edge.calls} edge calls after 8 s`;
      await sleep(400);
      sample = {
        ...(await page.evaluate(COLLECT)),
        complete: withJourney ? !error && j.rendered === true : null,
        error,
        edge_calls: edge.calls,
        hook_calls: arm === "chamber" ? await page.evaluate(() => window.__hookCalls || 0) : null,
        journey_ms: j.journey_ms,
        first_edge_ms: edge.firstAt === null ? null : edge.firstAt - startedAt,
        render_ms: j.render_ms,
        rendered: j.rendered,
      };
      return sample;
    },
  });
  return sample;
}

async function main() {
  const n = Number(process.env.ADOBE_PATH_N || 5);
  const delayMs = Number(process.env.ADOBE_PATH_DELAY_MS || 100);
  const g = governing();
  const [index, acdl, alloy] = await Promise.all([ensureMartechAsset("index.js"), ensureMartechAsset("acdl.min.js"), ensureAlloyBundle()]);
  await loadFixture("s10-base");
  const serve = {
    none: {},
    stock: { "/martech/index.js": index, "/martech/acdl.min.js": acdl, "/martech/alloy.min.js": alloy.toString("utf8") },
    chamber: { "/martech/index.js": index, "/martech/acdl.min.js": acdl, "/martech/alloy.min.js": SHIM },
  };
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();
  const browser = await chromium.launch();
  const samples = Object.fromEntries(ARMS.map((a) => [a, []]));
  const errors = [];
  try {
    await runArm(browser, "none", serve.none, delayMs).catch(() => null); // warm-up, discarded
    for (let i = 0; i < n; i++) {
      for (const arm of ARMS) { // interleaved so drift hits every arm alike
        try { samples[arm].push(await runArm(browser, arm, serve[arm], delayMs)); } catch (e) { errors.push(`${arm}#${i}: ${e.message}`); }
      }
    }
  } finally { await browser.close(); }
  const rec = {
    schema: SCHEMA,
    commit: git("rev-parse", "HEAD"),
    tree: git("rev-parse", "HEAD^{tree}"),
    dirty: git("status", "--porcelain").length > 0,
    source_files: sourceIdentity(ROOT, "HEAD"),
    date: new Date().toISOString(),
    n,
    delay_ms: delayMs,
    delay_label: "SYNTHETIC edge latency added to the recorded s10-base answers, identical in both martech arms",
    offer_label: OFFER_LABEL,
    inp_ceiling_ms: INP_CEILING_MS,
    fixture: "s10-base",
    pinned: { alloy: "2.31.1", martech_commit: "1aa3dee3c4791636efa9ad2994342f861c8e149b" },
    bands: { tbt_ms: g.tbt, cls: g.cls, inp_ms: g.inp, status: "reused from rig/cwv-budget.mjs, not approved for the Adobe path" },
    samples,
    errors,
    limits: LAB_LIMITS,
  };
  const bad = ARMS.every((a) => samples[a].length) ? [] : ["an arm has no samples"];
  if (!bad.length) Object.assign(rec, summarise(samples, g));
  const invalid = [...bad, ...(bad.length ? [] : validateSamples(rec, g))];
  console.log(JSON.stringify(rec, null, 2));
  if (invalid.length) console.error(invalid.join("\n"));
  process.exit(errors.length || invalid.length ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(2); });
