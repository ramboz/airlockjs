/**
 * EDS boot adapter (spec 004-02 AC2, 004-03 AC4) — wires the airlock GA4 runtime
 * into an Adobe Edge Delivery Services page's LAZY phase (AD-8: analytics is lazy).
 *
 * This module is the esbuild ENTRY POINT (`npm run build` / build.mjs): it imports
 * the runtime SOURCE directly (`core/airlock.js`), so bundling it pulls the whole
 * runtime into one self-contained module. The build emits it INTO the testbed's
 * served tree as `probes/eds-testbed/scripts/airlock/eds.js` with the worker as its
 * SIBLING `chamber.worker.js` — so the runtime's `new Worker(new
 * URL("./chamber.worker.js", import.meta.url), { type: "module" })` resolves to a
 * same-origin FILE url under the 004-01 CSP verdict (never `blob:`/`data:`).
 * `scripts.js#loadLazy` imports the emitted `/scripts/airlock/eds.js`, i.e. AFTER
 * `body.appear`.
 *
 * Identity ctx (004-03): sourced HOST-SIDE on the main thread — `client_id` from
 * the `_ga` cookie (generated + persisted in GA1 format when absent), `session_id`
 * from `_ga_<stream>` (per-page fallback when absent) — via the mediated cookie
 * accessor (capability.d.ts shape). ONLY the minimal `{ clientId, sessionId }`
 * snapshot crosses into the runtime (ADR-0003); the raw cookie string never leaves
 * this adapter and the chamber stays cookie-free. Boot is therefore ASYNC.
 *
 * Interaction wiring (004-04): boot installs the UC-2 capture listeners
 * (`wireInteractions`) — a non-navigating CTA → steady-state `push` (worker cycle),
 * and the outbound-link / closing-`page_view` unload-critical `pushCritical` fast
 * path (ADR-0004). Boot still does NOT auto-capture a page_view, and the collect
 * endpoint stays the placeholder (no live GA4 measurement_id/api_secret ships here).
 *
 * Exposure wiring (005-01): boot also installs the UC-1 above-the-fold exposure
 * capture (`wireExposure`) — read the applied `body[data-experiment]`/`[data-variant]`
 * durable state at lazy boot and `push` a single `experiment_impression`, plus a live
 * `aem:experimentation` listener for a post-boot experiment (deduped). Decisioning
 * stays `aem-experimentation`'s; the airlock only reports the exposure.
 */
import { createAirlock, MAX_HELD_BEACONS } from "../../core/airlock.js";
import { createWrappedSdkHost, pickContained } from "../../core/wrapped-sdk-host.js";
import { ALLOY_CONSENT_OPT_OUT, ALLOY_CONSENT_EDGE, carriesPersonalizationQuery } from "../../connectors/alloy/connector.js";
import { shapeAlloyConsent, storedAlloyConsentIn } from "../../connectors/alloy/consent.js";
import { hostOf } from "../../core/config-integrity.js";
import { resolveConsent } from "../../core/consent.js";
import { resolveOnetrustBootConsent, subscribeOnetrustConsentChanges } from "../../drivers/consent/onetrust.js";
import { ALLOY_DEFAULT_CONTEXT, ALLOY_INTERACT_ENDPOINT, ALLOY_KNOWN_HANDLE_TYPES, allowlistForEdgeDomain, stockEndpointsForBasePath, alloyCookieNames, alloyCookiePurposes, alloyStorageGrant, alloyClickDataKey, ALLOY_EVENTS, ALLOY_EGRESS_PURPOSES } from "../../connectors/alloy/connector.js";
// spec 014-03: GA4-MP's declared vocabulary — its SOT manifest home (imported, not mirrored; see the
// retired mirror-const note below). Only the vocab consts are imported (esbuild tree-shakes the factory).
import { GA4_EVENTS, GA4_EGRESS_PURPOSES } from "../../connectors/ga4/connector.js";
import { collectStockContext, stockContextFingerprint, STOCK_CONTEXT_MESSAGE } from "../../core/stock-context.js";
import { DEFAULT_DENYLIST, resolveDenylist } from "../../core/payload-governance.js";
import { scopeSeedCookies, resolveCookieGrant } from "../../core/cookie-scope.js";
import { resolveStorageGrant, scopeSeedStorage } from "../../core/storage-scope.js";
import { getCookieValue } from "../../core/cookie-parse.js";
import { htmlOfDecision } from "../../connectors/alloy/decisions.js";
import { createPropositionExposureReporter, PROPOSITION_EXPOSURE_EVENT } from "./decisions-exposure.js";
import { VIEW_SCOPE, firstDuplicateScope } from "./placements.js";
import { createHostCommandEntry } from "./host-command.js";
import { relayDebugLog } from "./debug-log.js";
import { REDIRECT_DISPLAY_WAIT_MS, createPropositionRenderer, createViewCache, createDeliveryTracker, isViewProposition, selectsRedirect, redirectOnly, displayNotificationXdm, applyPrehidingStyle } from "./personalization-render.js";
import { installLinkClickCollection } from "./link-click.js";
import { createChamberLinkFilter } from "./chamber-link-filter.js";
import { withConfigFunctionText } from "./before-event-send.js";
import { sourceGa4Ctx, writeGa4SessionState } from "../../connectors/ga4/cookies.js";
import { shapeMpConsent } from "../../connectors/ga4/consent.js";
import { GA4_GTAG_COLLECT_ENDPOINT, GA4_GTAG_EVENTS, GA4_GTAG_EGRESS_PURPOSES } from "../../connectors/ga4/gtag.js";
import { coalesceGa4 } from "../../connectors/ga4/coalesce.js";
import {
  createGoogleAdsRemap,
  GOOGLE_ADS_CCM_COLLECT_ENDPOINT,
  GOOGLE_ADS_EVENTS,
  GOOGLE_ADS_EGRESS_PURPOSES,
} from "../../connectors/google-ads/connector.js";
import { sourceGoogleAdsCtx } from "../../connectors/google-ads/cookies.js";
import {
  createFloodlightRemap,
  FLOODLIGHT_CCM_COLLECT_ENDPOINT,
  FLOODLIGHT_ACTIVITY_ENDPOINT,
  deriveActivityCeilingEndpoint,
  FLOODLIGHT_EVENTS,
  FLOODLIGHT_EGRESS_PURPOSES,
} from "../../connectors/floodlight/connector.js";
import { createMetaPixelConfig, META_EGRESS_PURPOSES } from "../../connectors/pixel/vendors/meta.js";
import { createLinkedInInsightConfig, LINKEDIN_EGRESS_PURPOSES } from "../../connectors/pixel/vendors/linkedin.js";
import { createBingUetConfig, BING_EGRESS_PURPOSES } from "../../connectors/pixel/vendors/bing.js";
import { createCookieCapability } from "./cookies.js";
import { createExposureReporter } from "./exposure.js";
import { createBlockInstrumenter } from "./blocks.js";
import { startCwvCapture } from "../../connectors/helix-rum/cwv-capture.js";
import { rumUrl, resolveWeight } from "../../connectors/helix-rum/map.js";
import { DEFAULT_COLLECT_BASE_URL, HELIX_RUM_EVENTS, HELIX_RUM_EGRESS_PURPOSES } from "../../connectors/helix-rum/connector.js";
// 030-02: the REAL web-vitals/attribution subscribers — the production wiring the DONE
// 022-04 slice deferred (cwv-capture.js is DI'd). Import is side-effect-free (web-vitals
// registers observers only when onLCP/onCLS/onINP are CALLED), so it is safe at module
// load; `bootHelixRum` accepts overrides so tests inject stubs (no PerformanceObserver).
import { onLCP, onCLS, onINP } from "web-vitals/attribution";

/** Placeholder collect endpoint — the live GA4 MP URL (measurement_id/api_secret)
 *  is deferred; no real GA4 credentials ship in this slice. */
const DEFAULT_ENDPOINTS = ["https://www.google-analytics.com/mp/collect"];

// GA4's egress `purposes.egress` (`GA4_EGRESS_PURPOSES`) is now IMPORTED from its connector-module
// manifest home (`connectors/ga4/connector.js`, the SAME frozen reference the manifest declares) —
// retiring the prior hand-maintained mirror (refinement-todo § manifest-const mirror-drift). GA4 is
// analytics-only, governed by the single Consent Mode `analytics_storage` purpose (ADR-0007).

/**
 * spec 026-01 AC6 — re-exported here (its home is
 * `connectors/pixel/vendors/meta.js`) so a caller wiring the SAME
 * `egressPurposes` -> `createAirlock` pattern GA4's imported constant documents
 * can import both from this one adapter module. `bootMetaPixel` below wires
 * it into its own `createAirlock` call the same way `bootEdsAnalytics` wires
 * `GA4_EGRESS_PURPOSES`.
 *
 * spec 026-02 AC1/AC2 — `LINKEDIN_EGRESS_PURPOSES`/`BING_EGRESS_PURPOSES` are
 * re-exported the SAME way (their homes are `connectors/pixel/vendors/
 * linkedin.js` / `connectors/pixel/vendors/bing.js`); `bootLinkedInInsight`/
 * `bootBingUet` below wire them into their own `createAirlock` calls the SAME
 * `consent ? … : []` back-compat gate `bootMetaPixel` uses.
 */
export { META_EGRESS_PURPOSES, LINKEDIN_EGRESS_PURPOSES, BING_EGRESS_PURPOSES };
export { createAlloyCommandBridge, consentToVector, classifyAdobeConsent } from "./alloy-bridge.js";
import { chamberConfigBootError, pageClickData, shouldProcessEventError, debugEnabledError, assertNoPageFunctions, resolvePageOptions } from "./chamber-config.js";
import { classifyAdobeConsent, isEdgeConsent, identityMapRejected, wireIdentityMap } from "./alloy-bridge.js";

/**
 * The DISTINCT GA4 event names the UC-2 interaction wiring emits (slice 004-04).
 * Distinct so the push()-XOR-pushCritical() caller rule holds by construction
 * (ADR-0004): each logical event has exactly one sender, so the runtime never
 * double-counts one interaction across the two egress paths.
 */
export const UC2_EVENTS = {
  engage: "cta_engage", // AC1: non-navigating CTA → steady-state worker cycle (push)
  outbound: "outbound_click", // AC2: navigating anchor leaving the page → fast path (pushCritical)
  closing: "page_view", // AC2: closing beacon on pagehide → fast path (pushCritical)
};

/** The current page origin, derived from `loc.href` (no dependency on `loc.origin`). */
function pageOrigin(loc) {
  try {
    return new URL(loc.href).origin;
  } catch {
    return null;
  }
}

/**
 * Does activating this anchor navigate the page AWAY — off-origin, or the testbed's
 * `/signup` outbound CTA? Same-origin in-page links are NOT unload-critical (they
 * do not tear the page down before a worker round-trip could complete), so they are
 * deliberately not routed through the fast path.
 * @param {{ href?: string }} anchor a resolved anchor (its `.href` is absolute in the DOM).
 * @param {{ href: string }} loc the current location.
 */
function navigatesAway(anchor, loc) {
  const href = anchor && anchor.href;
  if (typeof href !== "string" || href.length === 0) return false;
  let url;
  try {
    url = new URL(href, loc.href);
  } catch {
    return false;
  }
  // Only http(s) navigations tear the page down before an async worker round-trip
  // could finish; mailto:/tel:/javascript:/blob: etc. do not, so they must not pay a
  // synchronous unload-critical map or emit a spurious `outbound_click` (craft
  // review 004-04).
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const origin = pageOrigin(loc);
  if (origin && url.origin !== origin) return true; // off-origin outbound
  return url.pathname === "/signup"; // the testbed's known outbound CTA
}

/**
 * Would this click actually navigate the CURRENT page away? A modified click
 * (cmd/ctrl/shift/alt), a `target=_blank`, a `download` anchor, or an
 * already-`defaultPrevented` click (e.g. an SPA router took it) all open elsewhere
 * or are handled — none tears the current page down, so none loses an async beacon
 * and none should take the synchronous fast path (craft review 004-04).
 */
function opensElsewhere(e, anchor) {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return true;
  if (!anchor) return false;
  if (anchor.target === "_blank") return true;
  return typeof anchor.hasAttribute === "function" && anchor.hasAttribute("download");
}

/**
 * Wire the UC-2 interaction → GA4 beacon paths on an EDS page (slice 004-04,
 * AC1+AC2). The adapter owns BOTH senders, so the push()-XOR-pushCritical() rule
 * holds by construction (ADR-0004) — each event NAME has exactly one sender:
 *
 *   - AC1 (steady state, worker cycle): a delegated click on the NON-navigating
 *     `#cta-engage` CTA → `push({ event: "cta_engage", … })`. Non-navigating, so
 *     the worker round-trip completes while the page is still alive.
 *   - AC2 (unload fast path): a delegated click on a navigating anchor (off-origin
 *     or `/signup`) → `pushCritical({ event: "outbound_click", … })`; and a
 *     `pagehide` → `pushCritical({ event: "page_view", page_location: <current> })`.
 *     `page_location` is read AT CALL TIME (the current URL), not the boot value —
 *     ADR-0004's unload-critical-beacon-carries-current-page-state obligation.
 *
 * Guarded + idempotent-ish: a no-op off a real page (node/SSR) and never wires the
 * same document twice, matching bootEdsAnalytics's once-per-page note.
 *
 * @param {{ push: Function, pushCritical: Function }} handle the airlock write surface.
 * @param {{ doc?: Document, win?: Window, loc?: Location }} [io] injectable DOM handles (test seam).
 */
/**
 * The cookie write-back sink body (bug 010, owner decision A). A secure context writes `withAttrs` (the safe form plus the
 * allowlisted server SameSite/Secure) when present; any other context writes the safe form. Never throws.
 * @param {string} reconciled
 * @param {string} [withAttrs]
 * @param {{ cookie: string }|undefined} [doc]
 * @param {boolean} [secureCtx]
 */
export function writeBackCookie(reconciled, withAttrs, doc = typeof document === "undefined" ? undefined : document, secureCtx = typeof isSecureContext !== "undefined" && isSecureContext === true) {
  try {
    if (!doc) return;
    doc.cookie = secureCtx && typeof withAttrs === "string" ? withAttrs : reconciled;
  } catch (e) { /* jar self-guards */ }
}

export function wireInteractions(handle, io = {}) {
  const doc = io.doc || (typeof document !== "undefined" ? document : undefined);
  const win = io.win || (typeof window !== "undefined" ? window : undefined);
  const loc = io.loc || (typeof location !== "undefined" ? location : undefined);
  if (!doc || !win || !loc || typeof doc.addEventListener !== "function") return;
  if (doc.__airlockWired) return; // never double-wire a document (idempotent-ish)
  doc.__airlockWired = true;

  // One delegated document-click listener owns both click paths (mutually exclusive
  // targets): the non-navigating CTA (push) and a navigating outbound anchor
  // (pushCritical). Delegation survives the lazy-phase decoration of the section.
  doc.addEventListener("click", (e) => {
    const t = e && e.target;
    if (!t || typeof t.closest !== "function") return;
    const engage = t.closest("#cta-engage");
    if (engage) {
      // AC1: non-navigating engagement → steady-state worker cycle (push).
      const label = String(engage.textContent || "").trim().slice(0, 100);
      handle.push({ event: UC2_EVENTS.engage, link_text: label, page_location: loc.href });
      return;
    }
    const anchor = t.closest("a[href]");
    if (anchor && !opensElsewhere(e, anchor) && navigatesAway(anchor, loc)) {
      // AC2: outbound navigation leaving the page → unload-critical fast path.
      handle.pushCritical({
        event: UC2_EVENTS.outbound,
        link_url: anchor.href,
        page_location: loc.href,
      });
    }
  });

  // AC2 closing beacon: read location.href NOW (the current page), not boot-time.
  win.addEventListener("pagehide", () => {
    handle.pushCritical({ event: UC2_EVENTS.closing, page_location: loc.href });
  });
}

/**
 * Wire the UC-1 above-the-fold exposure capture on an EDS page (slice 005-01, AC1+AC2).
 * Decisioning stays `aem-experimentation`'s (the local decision-source driver,
 * Clarification Q4); the airlock only REPORTS the exposure:
 *
 *   - AC1 (eager page-level): read the durable `body[data-experiment]`/`[data-variant]`
 *     state (set in the eager window before `appear`, which the lazy boot would miss
 *     as an event) and `push({ event: "experiment_impression", experiment_id,
 *     variant_id })`.
 *   - AC2 (post-boot): a live `aem:experimentation` listener reports an experiment
 *     applied AFTER boot, de-duplicated against the boot read via ONE shared `seen` Set.
 *
 * Exposure takes the steady-state `push()` (worker cycle) — analytics is lazy (AD-8),
 * the exposure already HAPPENED pre-paint (no-flicker), reporting it a few ms later is
 * the analytics-is-lazy contract, not a correctness gap (spec 005 Assumptions).
 *
 * Guarded like wireInteractions: a no-op off a real page (node/SSR — no `document` or
 * no `addEventListener`), null-safe inside (missing body/dataset/detail → no-op), and
 * double-wire-guarded (`doc.__airlockExposureWired`) — a second boot must NOT
 * re-report the eager exposure (a fresh `seen` Set) or stack a second listener, which
 * would double-count the impression (the measurement-critical count — review 005-01).
 *
 * @param {{ push: Function }} handle the airlock write surface.
 * @param {{ doc?: Document }} [io] injectable DOM handle (test seam).
 */
export function wireExposure(handle, io = {}) {
  const doc = io.doc || (typeof document !== "undefined" ? document : undefined);
  if (!doc || typeof doc.addEventListener !== "function") return;
  if (doc.__airlockExposureWired) return; // never double-report/double-listen
  doc.__airlockExposureWired = true;

  const reporter = createExposureReporter(handle, { seen: new Set() });
  reporter.reportFromBody(doc); // AC1: eager page-level exposure from durable body state
  doc.addEventListener("aem:experimentation", (e) =>
    reporter.onAemExperimentation(e && e.detail),
  ); // AC2: post-boot exposure, deduped against the boot read
}

/**
 * Wire the UC-3 block-decoration instrumentation on an EDS page (slice 006-01). At
 * boot, discover the EDS-decorated blocks WITHIN `<main>`, associate each block's
 * `{ block_name }` in a WeakMap (never a `data-track-*` attribute), and register each
 * for a single `view_block` GA4 report the first time it is >=50% in view
 * (IntersectionObserver, threshold 0.5), then unobserve it (once per block).
 *
 * Discovery is scoped to `main` DELIBERATELY (frame-critique 006-01, load-bearing):
 * `loadHeader`/`loadFooter` also `decorateBlock` the header/footer CHROME (in
 * `<body> > header/footer`, outside `main`), so an unscoped sweep would instrument the
 * always-present chrome and fire spurious `view_block` beacons for it. A block in
 * `<header>` is not a descendant of `main`, so it is never discovered or observed.
 *
 * A block view is analytics-lazy (the block already rendered) — it takes the
 * steady-state `push()` (worker cycle), not the unload fast path.
 *
 * Guarded like wireExposure: a no-op off a real page (no `document`), when there is no
 * `IntersectionObserver`, or when the page has no `<main>` (chrome-only) — and
 * double-wire-guarded (`doc.__airlockBlocksWired`) so a second boot never stacks a
 * second observer that would double-count a block view.
 *
 * @param {{ push: Function }} handle the airlock write surface.
 * @param {{ doc?: Document, win?: Window }} [io] injectable DOM handles (test seam).
 */
export function wireBlocks(handle, io = {}) {
  const doc = io.doc || (typeof document !== "undefined" ? document : undefined);
  const win = io.win || (typeof window !== "undefined" ? window : undefined);
  if (!doc || typeof doc.querySelector !== "function") return; // no DOM -> no-op
  if (doc.__airlockBlocksWired) return; // never double-wire a document
  const IntersectionObserverCtor = win && win.IntersectionObserver;
  if (typeof IntersectionObserverCtor !== "function") return; // no IntersectionObserver -> no-op
  const main = doc.querySelector("main");
  if (!main) return; // no <main> (chrome-only page) -> no-op
  doc.__airlockBlocksWired = true;

  // Default observerFactory = the REAL window.IntersectionObserver (unit tests inject
  // a fake via io.win). createBlockInstrumenter owns the threshold-0.5 opts.
  const observerFactory = (cb, opts) => new IntersectionObserverCtor(cb, opts);
  createBlockInstrumenter(handle, { observerFactory }).instrument(main);
}

/**
 * The hoisted `window.airlock` lifecycle (spec 032-01 AC4, preserving 021-01's
 * no-leak invariant). Installs `handle` as the page singleton, **disposing whatever
 * prior instance held the slot FIRST** (its Worker + unload listeners) — so a
 * re-boot never stacks a second Worker or a second unload-listener set.
 *
 * FACTORED OUT of the per-connector boot logic ON PURPOSE (frame-critique): if only
 * `bootGa4Core` took the slot, a multi-connector `boot(config)` would leave
 * `window.airlock` GA4-only and **leak the pixel/rum Worker on dispose/re-boot**.
 * So this lifecycle is owned by exactly two places — the back-compat
 * `bootEdsAnalytics` wrapper (single GA4 instance) and the `boot(config)` composite
 * (the whole config) — and NEVER by the shared core or a per-connector boot, so
 * there is no double-ownership / double-dispose.
 *
 * `dispose()` is idempotent + null-safe (021-01 AC1), so disposing whatever is
 * present is safe; a first boot (no prior `window.airlock`) skips it. No-op off a
 * real page (no `window`), returning the handle unchanged.
 *
 * @template T
 * @param {T} handle the freshly-booted handle to install + return.
 * @returns {T}
 */
function installOnWindow(handle) {
  if (typeof window === "undefined") return handle;
  if (window.airlock && typeof window.airlock.dispose === "function") window.airlock.dispose();
  window.airlock = handle;
  return handle;
}

/**
 * The shared GA4 boot core (spec 032-01) — everything `bootEdsAnalytics` does
 * EXCEPT taking the `window.airlock` slot (that lifecycle is hoisted to
 * `installOnWindow`). Reused VERBATIM by the config-driven `ga4` entry so its rich
 * wiring — host-side `_ga` sourcing, the pre-`createAirlock` consent fold, and the
 * UC-1/2/3 capture listeners — cannot drift from the per-function boot
 * (frame-critique: reuse the boot logic, hoist only the lifecycle).
 *
 * @param {object} [opts]
 * @param {object}   [opts.ctx]            explicit ctx override for `mapToMp` (skips
 *                                         cookie sourcing — rig/test escape hatch).
 * @param {Record<string, string>} [opts.consent] host-supplied ADR-0007 consent
 *                                         vector (core/consent.js's shape, e.g.
 *                                         `{ ad_user_data: "denied" }`). Folded
 *                                         into `ctx.consent` (GA4 MP-shaped)
 *                                         BEFORE `createAirlock` runs — the
 *                                         017-01 pre-construction ordering
 *                                         (load-bearing, see the fold comment
 *                                         below). Also resolves `analytics_storage`
 *                                         (017-02, ADR-0007 ②), threaded into
 *                                         `sourceGa4Ctx` as `storageGranted` —
 *                                         see that computation below.
 * @param {{ groupPurposeMap: Record<string, string[]>, activeGroups?: string, onetrust?: object, win?: object }} [opts.onetrust]
 *                                         spec 047-01 (ADR-0026): wire the OneTrust
 *                                         consent-input driver. When set, the boot
 *                                         DERIVES the `consent` vector from OneTrust's
 *                                         own resolved surface (`OnetrustActiveGroups`,
 *                                         read off `window`) + the host
 *                                         `groupPurposeMap`, instead of `opts.consent`.
 *                                         `activeGroups` overrides the live read (test/
 *                                         pre-read seam). Absent -> byte-unchanged.
 *                                         spec 047-02: the SAME `opts.onetrust` ALSO
 *                                         wires a subscription to OneTrust's
 *                                         consent-CHANGE signal (`OnConsentChanged` /
 *                                         `OptanonWrapper`) — on a mid-session change
 *                                         this boot's own `handle.setConsent` is called
 *                                         with the re-mapped vector (the "OneTrust-accept
 *                                         flow": a grant flushes 045-held beacons). The
 *                                         optional `onetrust`/`win` sub-fields are test
 *                                         seams for THAT subscription only (default the
 *                                         real OneTrust global / the real host global —
 *                                         the boot-time READ above always uses the real
 *                                         host global regardless); the subscription
 *                                         itself is idempotent + null-safe
 *                                         (`drivers/consent/onetrust.js`), so an absent
 *                                         live OneTrust never throws.
 * @param {string[]} [opts.endpoints]      per-tracker collect URLs.
 * @param {number}   [opts.trackers]       tracker count (defaults to endpoints.length).
 * @param {false}    [opts.consentHold]  067-02 (ADR-0062 exception a): only the exact value
 *                                         `false` turns off the default consent hold for this connector
 *                                         (it then sends without waiting for consent, with a one-time
 *                                         `warn`). Anything else keeps the hold on.
 * @param {boolean}  [opts.consentStrict]  spec 017-03 AC3 (ADR-0007 point ③): declare a
 *                                         strict/no-processing regime — an un-granted
 *                                         `analytics_storage` purpose DROPS the beacon
 *                                         (no hold, no send) instead of holding it.
 *                                         Only takes effect when `opts.consent` is also
 *                                         wired (see the `egressPurposes` gating below).
 * @param {string[]} [opts.payloadDenylist] spec 019-01 (ADR-0012): host-declared
 *                                         sensitive-field names / dotted paths, threaded
 *                                         straight through to `createAirlock` (parallel to
 *                                         `endpoints`/`consent`/`egressPurposes`, and
 *                                         INDEPENDENT of `consent` — a host may govern the
 *                                         payload without wiring consent at all). Merged
 *                                         with a conservative built-in default INSIDE
 *                                         `createAirlock`, gated on this option being
 *                                         non-empty: an unset/empty list is the identity —
 *                                         every current rig/testbed boot is byte-unchanged
 *                                         (back-compat, AC6).
 * @param {(record: object) => void} [opts.onDiagnostic] spec 028: the enforcement-inspector
 *                                         diagnostic sink (e.g. `createInspectorCollector().onDiagnostic`),
 *                                         threaded to `createAirlock` so a PROD-booted instance's
 *                                         held/dropped/stripped decisions are observable. Absent ->
 *                                         createAirlock's console default (back-compat).
 * @returns {Promise<{ push: Function, pushCritical: Function, setConsent: Function, getState: Function, flushNow: Function, stats: Function, dispose: Function }>}
 *   a handle over the airlock's public write/read surface (the `window.airlock`
 *   lifecycle is the caller's — `bootEdsAnalytics` / `boot`, via `installOnWindow`).
 *   `setConsent` (spec 017-03 AC2) merges a consent-vector update mid-session and
 *   flushes any beacon the update just granted. `dispose` (spec 021-01 AC1) tears
 *   this instance's Worker + unload listeners down; idempotent + null-safe.
 */
async function bootGa4Core(opts = {}) {
  const {
    ctx: providedCtx,
    consent: providedConsent,
    onetrust,
    consentStrict = false,
    consentHold,
    endpoints = DEFAULT_ENDPOINTS,
    trackers = endpoints.length,
    payloadDenylist,
    payloadDenylistOverride,
    onDiagnostic,
  } = opts;

  // spec 047-01 AC3: when the host wires the OneTrust consent-input driver
  // (`opts.onetrust = { groupPurposeMap }`), derive the ADR-0007 consent vector from
  // OneTrust's OWN resolved-consent surface at boot (`OnetrustActiveGroups`, via the
  // driver's injected read off `window`) and feed it as the `consent` vector the
  // EXISTING seam consumes — NO change to any seal codepath (the pre-construction
  // fold + `egressPurposes` gating below are untouched; the driver only PRODUCES the
  // vector). `window` is injected here (the adapter has DOM access; the driver stays
  // ambient-global-free). Guarded / back-compat: a boot that does NOT pass `onetrust`
  // uses the explicit `consent` (byte-unchanged). An absent/unresolved OneTrust
  // yields an empty `{}` vector (every purpose pending) — still TRUTHY, so
  // `egressPurposes` engages and the seal HOLDS every ad/analytics beacon
  // (fail-to-pending, AC4), never fail-to-send.
  // Resolved ONCE, reused below by spec 047-02's change-subscription wiring
  // (after `handle` exists) — so the boot-time read and the change
  // subscription can never disagree on which global they'd read a live
  // OneTrust off.
  const globalWin = typeof window !== "undefined" ? window : undefined;
  const consent = onetrust ? resolveOnetrustBootConsent({ ...onetrust, win: globalWin }) : providedConsent;

  // 017-02 AC1 (ADR-0007 point ②): resolve `analytics_storage` BEFORE identity
  // sourcing, threaded INTO sourceGa4Ctx — not gated here (the `_ga` read+write
  // live inside that function, downstream of the adapter). Back-compat default
  // TRUE: no consent vector wired at all -> the legacy always-persist behavior
  // (004-03, unaffected). A PROVIDED vector enforces per-purpose: analytics_storage
  // unset resolves to "pending" (core/consent.js's fail-to-pending default), which
  // is NOT "granted" -> same non-persisted/ephemeral branch as an explicit denial.
  const storageGranted = consent ? resolveConsent(consent, "analytics_storage") === "granted" : true;

  // 004-03 host-side sourcing: read (or generate + persist) the `_ga` identity via
  // the mediated accessor; hand the runtime ONLY the minimal snapshot (ADR-0003).
  // `document.cookie` is passed solely for `_ga_<stream>` discovery and never
  // enters the ctx. `storageGranted` (017-02) gates the read+write INSIDE
  // sourceGa4Ctx: not granted -> a fresh ephemeral client_id/session_id,
  // ignoring any persisted `_ga` / `_ga_<stream>` already in the jar.
  const ctx =
    providedCtx ??
    (await sourceGa4Ctx({
      cookies: createCookieCapability(document),
      cookieString: document.cookie,
      storageGranted,
    }));

  // 017-01 AC2/AC4 consent fold — PRE-createAirlock, load-bearing (frame-critique
  // ordering, not incidental): `core/airlock.js` hands the worker a
  // structured-clone SNAPSHOT of `ctx` at `init` (`postMessage({type:"init", …,
  // ctx})`), while the sync unload fast path (`core/egress.js`) closes over a
  // LIVE REFERENCE to this same `ctx`. Folding consent in HERE — before
  // `createAirlock({ ctx })` runs — is what makes BOTH the worker's frozen clone
  // and the sync path's live reference carry it (the two `mapToMp(event, ctx)`
  // call sites, AC4). A post-construction consent-update handle method reaching
  // only the live `ctx` reference (never the already-cloned worker `ctx`) is
  // deliberately NOT this slice's seam (that's the mid-session-RESHAPE-update
  // follow-up, AC6/refinement-todo — it needs a worker ctx re-send). NOTE: 017-03
  // later adds its OWN `setConsent` to the returned handle below — a DIFFERENT
  // mechanism (the seal's dispatch gate, not the mapper reshape this paragraph is
  // about); a flushed beacon still carries whatever reshape was folded in HERE,
  // at boot (a named residual — docs/refinement-todo.md).
  //
  // Non-mutating (spreads into a new object) and only adds the `consent` key
  // when there is something to add: no `consent` opt, or a vector with no
  // data-use purpose signaled, leaves `ctx` untouched, so `map.js`'s
  // `if (ctx.consent)` guard keeps omitting `body.consent` — back-compat, an
  // unset-consent host sees a byte-identical mapped body to before this slice.
  const shapedConsent = consent ? shapeMpConsent(consent) : undefined;
  const ctxWithConsent = shapedConsent ? { ...ctx, consent: shapedConsent } : ctx;

  // workFactor is a synthetic per-tracker cost knob for the rigs that call
  // createAirlock DIRECTLY; production is always 0 (OQ12 prune — arch review 004-04).
  // No ring-tail-priority events here: every unload-critical beacon (outbound_click,
  // page_view) goes via pushCritical, which bypasses the ring, so `unloadCritical`
  // (the ring-tail sort) stays the core default (empty).
  //
  // 067-02: `egressPurposes` is passed unconditionally. With no consent input the seal
  // holds every beacon until consent is granted (and warns once); `consentHold: false`
  // is the per-connector opt-out (core/airlock.js).
  const airlock = createAirlock({
    trackers,
    workFactor: 0,
    endpoints,
    ctx: ctxWithConsent,
    consent,
    egressPurposes: GA4_EGRESS_PURPOSES,
    consentHold,
    consentStrict,
    payloadDenylist,
    payloadDenylistOverride,
    // spec 028: thread the inspector's diagnostic sink so a PROD-booted instance's
    // enforcement decisions (held/dropped/stripped) are observable — without it the
    // 028 inspector is blind to production boots (docs/inbox.md, 2026-09-03). Absent
    // -> createAirlock falls back to its console default (back-compat).
    onDiagnostic,
  });

  // ADR-0028: the OneTrust change-subscription's teardown (assigned in the
  // `if (onetrust)` block below), folded into `dispose()` so a re-boot tears down this
  // instance's subscription too (no re-boot strand — refinement-todo § 047 re-boot unsubscribe).
  let unsubscribeOnetrust = null;
  const handle = {
    push: (evt) => airlock.push(evt),
    pushCritical: (evt) => airlock.pushCritical(evt),
    setConsent: (v) => airlock.setConsent(v), // 017-03 AC2: mid-session grant -> flushes held beacons
    getState: (path) => airlock.getState(path), // whole projection or dotted-path read (push-api.md)
    flushNow: () => airlock.flushNow(), // force-drain the ring to the worker (deterministic teardown/test)
    stats: () => airlock.stats(),
    dispose: () => {
      if (unsubscribeOnetrust) unsubscribeOnetrust(); // ADR-0028: tear down the OneTrust subscription first
      airlock.dispose(); // 021-01 AC1: tear down this instance's Worker + unload listeners
    },
  };

  // spec 047-02 AC1/AC2: when the host wires the OneTrust consent-input driver
  // (`opts.onetrust`), ALSO subscribe to OneTrust's consent-CHANGE signal (the
  // "OneTrust-accept flow"): on a mid-session change, `subscribeOnetrustConsentChanges`
  // re-reads OneTrust's resolved surface, re-maps it through the SAME 047-01 contract
  // (`onetrust.groupPurposeMap`), and calls THIS handle's own `setConsent` (immediately
  // above) — so a grant flushes 045-held beacons and a denial updates the vector for
  // future beacons, entirely through the EXISTING seal machinery; no new seam, no
  // egress here. `onetrust.onetrust`/`onetrust.win` are optional test seams (default
  // the real OneTrust global / the real host global resolved once above as
  // `globalWin`); the subscription is itself idempotent + null-safe, so an absent live
  // OneTrust, or a re-boot re-wiring the same one, never throws or double-subscribes.
  // Guarded / back-compat: a boot that does NOT pass `onetrust` at all subscribes to
  // nothing (byte-unchanged).
  if (onetrust) {
    unsubscribeOnetrust = subscribeOnetrustConsentChanges({
      onetrust: onetrust.onetrust ?? (globalWin && globalWin.OneTrust),
      win: onetrust.win ?? globalWin,
      groupPurposeMap: onetrust.groupPurposeMap,
      onChange: (vector) => handle.setConsent(vector),
    });
  }

  // 004-04 AC1+AC2: capture real interactions on the EDS page. Guarded + idempotent
  // (a no-op off a real page — e.g. the node unit env — and never double-wires), so
  // it is safe to call unconditionally at boot. The adapter owns both senders here,
  // so the push()-XOR-pushCritical() rule holds by construction (ADR-0004).
  wireInteractions(handle);

  // 005-01 AC1+AC2: report the applied above-the-fold experiment exposure (read from
  // the durable body dataset at boot + a live aem:experimentation listener, deduped).
  wireExposure(handle);

  // 006-01: instrument the decorated blocks WITHIN <main> — WeakMap-associate each and
  // fire one view_block on first >=50% view (chrome outside main is excluded). Guarded
  // + idempotent, so it is safe to call unconditionally at boot.
  wireBlocks(handle);

  return handle;
}

/**
 * Boot the airlock GA4 analytics runtime for an EDS page and install it as the page
 * singleton `window.airlock` (spec 004-02/03/04). Back-compat public entry (the
 * testbed + rigs depend on this exact behavior): delegates the GA4 boot to the
 * shared `bootGa4Core` and adds only the `window.airlock` lifecycle — an idempotent
 * re-boot disposes the prior instance first (021-01 AC2), so a second boot never
 * stacks a second Worker or a second unload-listener set. See `bootGa4Core` for the
 * `opts` contract and the returned handle's surface. (The multi-connector
 * `boot(config)` composite owns `window.airlock` the SAME way — via `installOnWindow`
 * — so ownership is never split between the core and its callers.)
 *
 * @param {object} [opts] — see `bootGa4Core`.
 * @returns {Promise<{ push, pushCritical, setConsent, getState, flushNow, stats, dispose }>}
 */
export async function bootEdsAnalytics(opts = {}) {
  return installOnWindow(await bootGa4Core(opts));
}

/**
 * Boot the GA4 gtag-protocol connector for an EDS page (spec 041-01 AC4) — the
 * boot-happy-path skeleton: a container's own GA4 tag beacon (`/g/collect`,
 * authed by `tid` + origin, no `api_secret`), reproduced off-thread through
 * the governed gtag chamber (`connectors/ga4/gtag.js`'s now-`Connector`
 * `createGa4GtagConnector`, hosted by `core/ga4-gtag-chamber.worker.js`).
 *
 * Mirrors `bootGa4Core`'s ctx-sourcing structure: `analytics_storage` is
 * resolved BEFORE identity sourcing (017-02), then `ctx` is sourced host-side
 * via the SAME `sourceGa4Ctx` the MP path uses (`bootGa4Core:382,390-396`) —
 * identical `{ clientId, sessionId }` snapshot, no raw cookie material
 * crosses (ADR-0003). Endpoint ceiling is `/g/collect`
 * (`GA4_GTAG_COLLECT_ENDPOINT`), NOT the MP `DEFAULT_ENDPOINTS`.
 *
 * ENRICHED by 041-02 (this slice): BEFORE `createAirlock`, when the host has
 * configured `opts.streamCookieName`, `bootGa4Gtag` calls `writeGa4SessionState`
 * (`connectors/ga4/cookies.js`) — the `_ga_<stream>` read-modify-write session
 * writer (039-03) — and threads its return onto `ctx` on TWO destinations: the
 * returned `sessionId` OVERRIDES the pre-write `sid` `sourceGa4Ctx` sourced
 * above (frame-critique correction — the write is authoritative once it
 * advances the transition, so `sid` and `sct` on the emitted beacon come from
 * the SAME post-write transition), and the rest (`sct`/`seg`/`_fv`/`_ss`/
 * `_nsi`) lands on `ctx.sessionState` (`gtag.js`'s `appendSessionState`
 * projects it verbatim). `writeGa4SessionState` returns `null` when
 * `analytics_storage` is not granted (no cookie write, no session-state, and
 * `ctx.sessionId` stays `sourceGa4Ctx`'s pre-write value — 039-03 back-compat).
 * An absent `streamCookieName` skips this entirely (back-compat: the writer
 * needs a concrete, stable cookie name — it cannot scan like `sourceGa4Ctx`'s
 * read-only `findGaStreamCookie` — and a caller that hasn't configured one yet
 * sees byte-identical pre-041-02 behavior), as does an explicit `opts.ctx`
 * override (the SAME rig/test escape hatch `sourceGa4Ctx`'s own bypass above
 * uses — no document access at all). 041-02 also folds the RAW ADR-0007
 * consent vector into `ctx.consent` (+ `ctx.consentDefault` from host config)
 * — NOT `shapeMpConsent`'s MP-shaped output (that shape has no `ad_storage`/
 * `analytics_storage` fields at all; gtag's `encodeGcs`/`encodeGcd` need the
 * raw vector directly) — so a resolved consent vector now reaches `gcs`
 * (+ `gcd` for a denied-all default, 039-05).
 *
 * STILL DELIBERATELY MINIMAL relative to `bootGa4Core` otherwise: no
 * `pushCritical` on the returned handle and no
 * `wireInteractions`/`wireExposure`/`wireBlocks` capture wiring — mirroring
 * `bootPixelConnector`'s own minimal-analytics-boot rationale.
 *
 * Historical note (RESOLVED by spec 042-01): omitting `pushCritical` was once
 * ALSO a mis-map guard — a worker-mapped GET-egress connector had no
 * main-thread critical mapper, so `pushCritical`/the unload flush would reach
 * the UNCONDITIONALLY-constructed GA4-MP `critical` dispatcher (`core/egress.js`'s
 * default `mapToMp`) and MP-mis-map the beacon (a JSON POST to a GET-only
 * `/g/collect`), and the ring tail was DROPPED at teardown (gated on the old
 * `workerMappedGetEgress` boolean). Spec 042-01 CLOSED that: `core/airlock.js`
 * now wires `requestMapper: createGa4GtagConnector(connectorConfig).handle` into
 * `core/egress.js`'s critical dispatcher for `ga4-gtag`, so the unload ring tail
 * (and a raw `createAirlock({connector:"ga4-gtag"})` caller's `pushCritical`)
 * flushes CORRECTLY as a `/g/collect` GET; the drop-gate is retired (042-02
 * removed the boolean once pixel was wired too). This boot still omits
 * `pushCritical` + capture wiring as a SCOPE choice (a minimal analytics boot),
 * not because of any remaining mis-map risk.
 *
 * @param {object} [opts]
 * @param {object}   [opts.ctx]            explicit ctx override (skips cookie
 *                                         sourcing — rig/test escape hatch,
 *                                         mirrors `bootGa4Core`).
 * @param {string}   [opts.measurementId]  the GA4 measurement id (`tid`).
 * @param {Record<string, string>} [opts.consent] host-supplied ADR-0007
 *                                         consent vector, gating
 *                                         `analytics_storage` exactly like
 *                                         `bootGa4Core`'s own gate. 041-02:
 *                                         also folded VERBATIM (the raw
 *                                         vector, never `shapeMpConsent`'s
 *                                         output) into `ctx.consent`, so
 *                                         gtag's `encodeGcs`/`encodeGcd` can
 *                                         resolve `ad_storage`/
 *                                         `analytics_storage` — fields
 *                                         `shapeMpConsent`'s MP shape never
 *                                         carries.
 * @param {Record<string, string>} [opts.consentDefault] 041-02/039-05:
 *                                         host-supplied ADR-0007 vector
 *                                         describing the container's
 *                                         DECLARED Consent-Mode default
 *                                         (`gtag('consent','default',…)`) —
 *                                         folded into `ctx.consentDefault`,
 *                                         gating `gcd` to the live-grounded
 *                                         denied-all deployment (see
 *                                         `gtag.js`'s `isDeniedAllDefault`).
 * @param {string}   [opts.streamCookieName] 041-02: the concrete
 *                                         `_ga_<STREAM>` cookie name (host
 *                                         config — `writeGa4SessionState`
 *                                         needs a stable, known name; it
 *                                         cannot scan like `sourceGa4Ctx`'s
 *                                         read-only `findGaStreamCookie`).
 *                                         Absent -> the session-state write
 *                                         is skipped entirely (back-compat).
 * @param {false}    [opts.consentHold]  067-02 (ADR-0062 exception a): only the exact value
 *                                         `false` turns off the default consent hold for this connector
 *                                         (it then sends without waiting for consent, with a one-time
 *                                         `warn`). Anything else keeps the hold on.
 * @param {boolean}  [opts.consentStrict]  spec 017-03 AC3 — a strict/
 *                                         no-processing regime.
 * @param {string[]} [opts.payloadDenylist] spec 019-01 (ADR-0012) — threaded
 *                                         straight through to `createAirlock`,
 *                                         merged with the always-on built-in
 *                                         default inside it.
 * @param {string}   [opts.endpoint]       gtag collect-endpoint override (e.g.
 *                                         a regional GA4 collect endpoint).
 *                                         Defaults to
 *                                         `GA4_GTAG_COLLECT_ENDPOINT`. Threaded
 *                                         into BOTH the connector config (so
 *                                         the emitted beacon targets it) and
 *                                         the `endpoints` ceiling (so the
 *                                         override is actually allowed to
 *                                         egress there) — mirrors the `ga4`/
 *                                         pixel boots' own endpoint-override
 *                                         handling.
 * @returns {Promise<{ push: Function, setConsent: Function, getState: Function, flushNow: Function, stats: Function, dispose: Function }>}
 */
export async function bootGa4Gtag(opts = {}) {
  const {
    ctx: providedCtx,
    measurementId,
    consent,
    consentDefault,
    consentStrict = false,
    consentHold,
    payloadDenylist,
    payloadDenylistOverride,
    streamCookieName,
    endpoint = GA4_GTAG_COLLECT_ENDPOINT,
    onDiagnostic,
  } = opts;

  // 017-02 (ADR-0007 point ②): resolve analytics_storage BEFORE identity
  // sourcing — exactly bootGa4Core's own gate (see that function's doc
  // comment for the full back-compat rationale).
  const storageGranted = consent ? resolveConsent(consent, "analytics_storage") === "granted" : true;

  // Host-side sourcing: the SAME sourceGa4Ctx the MP path uses
  // (bootGa4Core:390-396) — only the minimal { clientId, sessionId }
  // snapshot crosses into the runtime (ADR-0003).
  // One cookie capability for BOTH host-side cookie ops below (sourceGa4Ctx read
  // + writeGa4SessionState write) — `null` when `providedCtx` is set so the
  // escape hatch touches `document` ZERO times (rig/test seam, 041-01).
  const cookies = providedCtx ? null : createCookieCapability(document);
  const ctx =
    providedCtx ??
    (await sourceGa4Ctx({
      cookies,
      cookieString: document.cookie,
      storageGranted,
    }));

  // 041-02 AC1: session-state + sid reconciliation — BEFORE createAirlock.
  // Skipped entirely on the SAME `opts.ctx` override escape hatch
  // `sourceGa4Ctx` bypasses above (no document access at all — the rig/test
  // seam 041-01 already established), or when the host has not configured a
  // `streamCookieName` (writeGa4SessionState needs a concrete, stable cookie
  // name every cycle — it cannot scan like sourceGa4Ctx's read-only
  // findGaStreamCookie — so an unconfigured caller sees byte-identical
  // pre-041-02 behavior). `writeGa4SessionState` itself owns the
  // analytics_storage gate (returns `null`, no read/no write, when
  // `storageGranted` is false) — see its own doc comment.
  let ctxWithSessionState = ctx;
  if (!providedCtx && streamCookieName) {
    const sessionWrite = await writeGa4SessionState({
      streamCookieName,
      cookies,
      storageGranted,
    });
    if (sessionWrite) {
      const { sessionId, ...sessionState } = sessionWrite;
      // The write is AUTHORITATIVE once it advances the transition
      // (frame-critique correction): OVERRIDE sourceGa4Ctx's pre-write sid
      // so `sid` and `sct` on the emitted beacon come from the SAME
      // post-write transition — never a stale sid paired with an advanced
      // sct. Unconditional on this granted path (a no-op on continuation,
      // corrective on new-session, harmless+consistent on first-visit).
      ctxWithSessionState = { ...ctx, sessionId, sessionState };
    }
    // sessionWrite === null (analytics_storage not granted): no override, no
    // session-state — ctx.sessionId stays sourceGa4Ctx's pre-write value
    // (039-03 back-compat).
  }

  // 041-02 AC2: Consent-Mode carriage — the RAW ADR-0007 vector (NOT
  // shapeMpConsent's MP-shaped output; gtag's encodeGcs/encodeGcd read
  // ad_storage/analytics_storage directly, fields that MP shape never
  // carries). Absent `consent` → no vector to resolve → BOTH `gcs` and `gcd`
  // omitted. Absent `consentDefault` (with a present `consent` vector) does
  // NOT omit `gcd`: `isDeniedAllDefault(undefined)` is true (039-05's
  // live-grounded denied-all default), so `gcd` IS emitted — only `gcs`
  // depends purely on the vector. Back-compat with a caller that wires neither
  // holds because the omission is driven by an absent `consent`, not
  // `consentDefault`.
  const ctxWithConsent = { ...ctxWithSessionState, consent, consentDefault };

  const airlock = createAirlock({
    connector: "ga4-gtag",
    connectorConfig: { measurementId, ctx: ctxWithConsent, endpoint },
    endpoints: [endpoint],
    ctx: ctxWithConsent,
    consent,
    egressPurposes: GA4_GTAG_EGRESS_PURPOSES,
    consentHold,
    consentStrict,
    payloadDenylist,
    payloadDenylistOverride,
    // 041-03: wire the 040-03/040-05 GA4 batching strategy onto the 040-02 core
    // coalescing seam — a same-context cycle of >=2 /g/collect GETs now
    // egresses as gtag's own batched-POST convention (split when oversized),
    // matching the container tag this connector reproduces. `coalesceGa4` is
    // GA4-specific and DEFAULT-OFF everywhere else (no other `createAirlock`
    // caller in this file passes `coalesce` — the pixel/RUM/MP paths are
    // byte-unchanged; Alloy boots via `core/wrapped-sdk-host.js`, not
    // `createAirlock`, so it is trivially unaffected); governance (seal +
    // endpoint ceiling) is unaffected — it already runs on every input AND
    // every coalesced output (040-02 AC1).
    coalesce: coalesceGa4,
    onDiagnostic, // spec 028: inspector diagnostic sink pass-through (see bootGa4Core)
  });

  return {
    push: (evt) => airlock.push(evt),
    setConsent: (v) => airlock.setConsent(v),
    getState: (path) => airlock.getState(path),
    flushNow: () => airlock.flushNow(),
    stats: () => airlock.stats(),
    dispose: () => airlock.dispose(),
  };
}

// Google Ads' egress `purposes.egress` (`GOOGLE_ADS_EGRESS_PURPOSES`, `["ad_storage"]`) is now
// IMPORTED from its connector-module manifest home (`connectors/google-ads/connector.js`, the SAME
// frozen reference the manifest declares) — retiring the prior hand-maintained mirror.

/**
 * Boot the Google Ads (AW) page-load connector for an EDS page (spec 048-01) — the
 * SECOND worker-chamber-hosted gtag-family boot (mirroring `bootGa4Gtag`'s own
 * chamber-hosting structure, spec 041-01/02, verbatim for the hosting axis), PLUS the
 * seal's `holdOnDenied`/`remap` trio (045-01) `bootGa4Gtag` never wires — the FIRST
 * adapter boot to thread hold+remap+cookie-reader through a REAL chamber (AC2). Closes
 * the 044-01 §A2 "real boot wiring in adapters/eds is the deferred edge" gap named in
 * `test/google-ads-seal.test.js`'s own header.
 *
 * Host-side ctx sourcing mirrors `sourceGa4Ctx`'s own discipline: `sourceGoogleAdsCtx`
 * (`connectors/google-ads/cookies.js`) reads `_gcl_au`→`auid` (ad_storage-gated,
 * read-when-present/never-minted, §A5) + inbound click ids from the landing URL, and
 * only the minimal `{auid?, gclid?, wbraid?, gbraid?}` snapshot crosses into
 * `connectorConfig.ctx` (ADR-0003) — the chamber itself never touches cookies/DOM.
 * `ad_storage` (not `analytics_storage`) gates BOTH the `_gcl_au` read AND the seal's
 * `holdOnDenied` egress gate — the SAME purpose governs both, mirroring bootGa4Gtag's
 * own analytics_storage dual-use (017-02).
 *
 * @param {object} [opts]
 * @param {object} [opts.ctx] explicit ctx override (skips cookie/URL sourcing — rig/test
 *   escape hatch, mirrors bootGa4Gtag; touches `document` ZERO times).
 * @param {string} opts.conversionId the AW conversion id (`tid`, e.g. "AW-1234567890").
 * @param {Record<string,string>} [opts.consent] ADR-0007 consent vector.
 * @param {Record<string,string>} [opts.consentDefault] the declared Consent-Mode default
 *   vector — folded into `ctx.consentDefault` (gcd's scope gate), mirrors bootGa4Gtag.
 * @param {false}    [opts.consentHold]  067-02 (ADR-0062 exception a): only the exact value
 *                                         `false` turns off the default consent hold for this connector
 *                                         (it then sends without waiting for consent, with a one-time
 *                                         `warn`). Anything else keeps the hold on.
 * @param {boolean}  [opts.consentStrict] spec 017-03 AC3 — a strict/no-processing regime.
 * @param {string[]} [opts.payloadDenylist] spec 019-01 (ADR-0012).
 * @param {string}   [opts.endpoint] ccm/collect endpoint override. Defaults to
 *   `GOOGLE_ADS_CCM_COLLECT_ENDPOINT`. Threaded into the connector config, the endpoint
 *   ceiling, AND the remap (so a held beacon's grant-flush re-maps to the SAME override
 *   the ceiling allows — an endpoint override that the remap forgot would otherwise HOLD
 *   forever at the ceiling on every flush).
 * @param {(record: object) => void} [opts.onDiagnostic] spec 028 inspector sink.
 * @returns {Promise<{push,pushCritical,setConsent,getState,flushNow,stats,dispose}>}
 */
export async function bootGoogleAds(opts = {}) {
  const {
    ctx: providedCtx,
    conversionId,
    consent,
    consentDefault,
    consentStrict = false,
    consentHold,
    payloadDenylist,
    payloadDenylistOverride,
    endpoint = GOOGLE_ADS_CCM_COLLECT_ENDPOINT,
    onDiagnostic,
  } = opts;

  // ad_storage (not analytics_storage) gates the _gcl_au read — mirrors bootGa4Gtag's
  // analytics_storage gate (017-02), but for g-ads' own governing purpose (§A5).
  const adStorageGranted = consent ? resolveConsent(consent, "ad_storage") === "granted" : true;

  // Host-side sourcing: mirrors bootGa4Gtag's sourceGa4Ctx call. `??` short-circuits, so
  // `document` is touched ZERO times when `providedCtx` is set (the same rig/test escape
  // hatch bootGa4Gtag's own `opts.ctx` override provides).
  const ctx =
    providedCtx ??
    sourceGoogleAdsCtx({
      cookieString: typeof document !== "undefined" ? document.cookie : "",
      landingUrl: typeof document !== "undefined" && document.location ? document.location.href : "",
      adStorageGranted,
    });

  const ctxWithConsent = { ...ctx, consent, consentDefault };

  const airlock = createAirlock({
    connector: "google-ads",
    connectorConfig: { conversionId, ctx: ctxWithConsent, endpoint },
    endpoints: [endpoint],
    ctx: ctxWithConsent,
    consent,
    egressPurposes: GOOGLE_ADS_EGRESS_PURPOSES,
    consentHold,
    consentStrict,
    // 045-01/044-02 (ADR-0023 Option E): g-ads OPTS IN to hold-on-denied — grounded on
    // R-009 §(b) (the container HELD the AW family under reject-all). Unconditional:
    // inert only when the hold is off (`consentHold: false`, no consent), since the
    // seal's hold/gate logic is gated on `egressPurposes.length` in core/airlock.js.
    holdOnDenied: true,
    // The connector's held→grant-flush re-mapper (045-01, test/google-ads-seal.test.js).
    // A fresh `readCookieString` closure re-reads `document.cookie` on EVERY call (never
    // cached) — the load-bearing re-source-at-flush-time behavior AC4 proves. `consentDefault`
    // MUST be threaded here too (fix round, 2026-09-14): `createGoogleAdsRemap` re-encodes
    // `gcd` via the SAME `encodeGcd(consent, consentDefault)` the steady-state path uses
    // (connectors/google-ads/connector.js) — an omitted `consentDefault` here would make a
    // flushed beacon fall back to the absent-default (implicit denied-all) `gcd` scope gate
    // instead of the host's ACTUAL declared default, diverging from the steady-state beacon's
    // own `gcd` whenever that declared default isn't denied-all.
    remap: createGoogleAdsRemap({
      conversionId,
      endpoint,
      consentDefault,
      readCookieString: () => (typeof document !== "undefined" ? document.cookie : ""),
    }),
    payloadDenylist,
    payloadDenylistOverride,
    onDiagnostic,
  });

  return {
    push: (evt) => airlock.push(evt),
    pushCritical: (evt) => airlock.pushCritical(evt),
    setConsent: (v) => airlock.setConsent(v),
    getState: (path) => airlock.getState(path),
    flushNow: () => airlock.flushNow(),
    stats: () => airlock.stats(),
    dispose: () => airlock.dispose(),
  };
}

// Floodlight's egress `purposes.egress` (`FLOODLIGHT_EGRESS_PURPOSES`, `["ad_storage"]`) is now
// IMPORTED from its connector-module manifest home (`connectors/floodlight/connector.js`, the SAME
// frozen reference the manifest declares) — retiring the prior hand-maintained mirror.

/**
 * Boot the Floodlight (DC) page-load connector for an EDS page (spec 048-02) — reuses the
 * ad-connector chamber+boot pattern `bootGoogleAds` (048-01) established, PLUS the DC-specific
 * two-origin endpoint ceiling: BOTH the fixed `ccm/collect` beacon (046-01) and the `;`-delimited
 * `activity` beacon (046-02) are hosted by the SAME chamber/connector — `createFloodlightConnector`'s
 * own `handle()` fans one `page_view` out to both beacon forms whenever the Floodlight-native activity
 * identity (`src`) is configured.
 *
 * Host-side ctx sourcing REUSES `sourceGoogleAdsCtx` (`connectors/google-ads/cookies.js`) VERBATIM —
 * mirrors `bootGoogleAds`'s own sourcing exactly (§A4: DC's `auid`/`auiddc` IS the SAME `_gcl_au`-
 * derived value AW's own `sourceGoogleAdsCtx` already sources, no separate Floodlight reader). `ad_storage`
 * (not `analytics_storage`) gates BOTH the `_gcl_au` read AND the seal's `holdOnDenied` egress gate.
 *
 * THE TWO-ELEMENT ENDPOINT CEILING (AC2, frame-critique 2026-09-14): unlike `bootGoogleAds`'s
 * single-origin `endpoints:[ccm]` (Google Ads has only ONE beacon form), Floodlight is TWO-origin.
 * When `opts.src` is set (`hasActivityIdentity`), `endpoints` becomes `[endpoint, activityCeiling]`
 * where `activityCeiling` is built via the SAME `deriveActivityCeilingEndpoint` (`core/path-matrix.js`
 * join) `createFloodlightConnector`'s own manifest ceiling uses — REUSED directly, never rebuilt
 * inline, so the two can never silently drift apart (the connector's own doc comment names this
 * footgun: a naive single-element `endpoints:[ccm]` would fail-closed-HOLD the activity beacon FOREVER,
 * even under granted consent, because `core/endpoint-ceiling.js` would see it as off-ceiling).
 *
 * THE `type` FIELD RENAME (AC3, load-bearing wire-collision fix): the Floodlight-native activity tag is
 * named `type` on `createFloodlightConnector`'s own config (spec 046, unchanged) — but `boot(config)`
 * reserves `type` EXCLUSIVELY as the connector-kind discriminant (`{type:"floodlight", …}`), and
 * `core/airlock.js`'s chamber init message ALSO uses `type` as its own discriminant
 * (`{type:"init", …}`). Either collision would silently clobber one of the two `type` values
 * (object-literal last-key-wins). So this boot's OWN opt is named `opts.activityType` — translated to
 * the connector's `type` config field right here, at the ONE place both shapes meet — never `type`
 * itself, at either the `bootFloodlight(opts)` or `{type:"floodlight", …}` config-entry surface.
 *
 * @param {object} [opts]
 * @param {object} [opts.ctx] explicit ctx override (skips cookie/URL sourcing — rig/test escape
 *   hatch, mirrors bootGoogleAds/bootGa4Gtag). Touches `document` ZERO times.
 * @param {string} opts.conversionId the DC conversion id (`tid`, e.g. "DC-1234567890").
 * @param {string} [opts.src] the Floodlight-native activity identity — its mere PRESENCE gates
 *   whether the `;`-matrix activity beacon/endpoint exist at all (mirrors the connector's own gate).
 * @param {string} [opts.activityType] the Floodlight-native activity `type` tag (see the rename note
 *   above) — forwarded to the connector's own `type` config field.
 * @param {string} [opts.cat] the Floodlight-native activity `cat` tag.
 * @param {Record<string,string>} [opts.consent] ADR-0007 consent vector.
 * @param {Record<string,string>} [opts.consentDefault] the declared Consent-Mode default vector —
 *   folded into `ctx.consentDefault` (gcd's scope gate), mirrors bootGoogleAds.
 * @param {false}    [opts.consentHold]  067-02 (ADR-0062 exception a): only the exact value
 *                                         `false` turns off the default consent hold for this connector
 *                                         (it then sends without waiting for consent, with a one-time
 *                                         `warn`). Anything else keeps the hold on.
 * @param {boolean}  [opts.consentStrict] spec 017-03 AC3 — a strict/no-processing regime.
 * @param {string[]} [opts.payloadDenylist] spec 019-01 (ADR-0012).
 * @param {string}   [opts.endpoint] ccm/collect endpoint override. Defaults to
 *   `FLOODLIGHT_CCM_COLLECT_ENDPOINT`. Threaded into the connector config, the endpoint ceiling, AND
 *   the remap (mirrors bootGoogleAds's own endpoint-override discipline).
 * @param {string}   [opts.activityEndpoint] activity endpoint override. Defaults to
 *   `FLOODLIGHT_ACTIVITY_ENDPOINT`. Threaded the SAME way as `endpoint`.
 * @param {(record: object) => void} [opts.onDiagnostic] spec 028 inspector sink.
 * @returns {Promise<{push,pushCritical,setConsent,getState,flushNow,stats,dispose}>}
 */
export async function bootFloodlight(opts = {}) {
  const {
    ctx: providedCtx,
    conversionId,
    src,
    activityType,
    cat,
    consent,
    consentDefault,
    consentStrict = false,
    consentHold,
    payloadDenylist,
    payloadDenylistOverride,
    endpoint = FLOODLIGHT_CCM_COLLECT_ENDPOINT,
    activityEndpoint = FLOODLIGHT_ACTIVITY_ENDPOINT,
    onDiagnostic,
  } = opts;

  // ad_storage (not analytics_storage) gates the _gcl_au read — mirrors bootGoogleAds' own gate.
  const adStorageGranted = consent ? resolveConsent(consent, "ad_storage") === "granted" : true;

  // Host-side sourcing: REUSES sourceGoogleAdsCtx verbatim (§A4 — DC's auid/auiddc IS the SAME
  // _gcl_au-derived value). `??` short-circuits, so `document` is touched ZERO times when
  // `providedCtx` is set (the same rig/test escape hatch bootGoogleAds's own `opts.ctx` provides).
  const ctx =
    providedCtx ??
    sourceGoogleAdsCtx({
      cookieString: typeof document !== "undefined" ? document.cookie : "",
      landingUrl: typeof document !== "undefined" && document.location ? document.location.href : "",
      adStorageGranted,
    });

  const ctxWithConsent = { ...ctx, consent, consentDefault };

  // AC3: `activityType` -> the connector's own `type` config field, right here (see the doc
  // comment's "type FIELD RENAME" note) — the ONE place the boot-surface name and the connector's
  // native field name meet.
  const connectorConfig = { conversionId, src, type: activityType, cat, ctx: ctxWithConsent, endpoint, activityEndpoint };

  // AC2: the activity form is opt-in on `src`'s mere presence — mirrors the connector's own
  // `hasActivityIdentity` gate (connectors/floodlight/connector.js) exactly (null treated as absent).
  const hasActivityIdentity = src !== undefined && src !== null;
  const endpoints = hasActivityIdentity
    ? [endpoint, deriveActivityCeilingEndpoint({ src, activityEndpoint })]
    : [endpoint];

  const airlock = createAirlock({
    connector: "floodlight",
    connectorConfig,
    endpoints,
    ctx: ctxWithConsent,
    consent,
    egressPurposes: FLOODLIGHT_EGRESS_PURPOSES,
    consentHold,
    consentStrict,
    // 045-01 (ADR-0023 Option E): DC OPTS IN to hold-on-denied — grounded on R-009 §(b) (the container
    // held the WHOLE DC family under reject-all, "none — fully held"), mirrors bootGoogleAds/044-02.
    holdOnDenied: true,
    // The connector's KEY-AWARE held->grant-flush re-mapper (046-03/ADR-0024) — dispatches on the
    // seal's third `remap` argument (`remapKey: "ccm"`/`"activity"`) to rebuild the correct wire form
    // per beacon. `consentDefault` threaded too (mirrors bootGoogleAds' own fix-round correction) so a
    // held->flushed beacon's `gcd` matches a steady-state granted beacon's, for BOTH forms.
    remap: createFloodlightRemap({
      conversionId,
      src,
      type: activityType,
      cat,
      endpoint,
      activityEndpoint,
      consentDefault,
      readCookieString: () => (typeof document !== "undefined" ? document.cookie : ""),
    }),
    payloadDenylist,
    payloadDenylistOverride,
    onDiagnostic,
  });

  return {
    push: (evt) => airlock.push(evt),
    pushCritical: (evt) => airlock.pushCritical(evt),
    setConsent: (v) => airlock.setConsent(v),
    getState: (path) => airlock.getState(path),
    flushNow: () => airlock.flushNow(),
    stats: () => airlock.stats(),
    dispose: () => airlock.dispose(),
  };
}

/**
 * The pixel-vendor dispatch table (spec 032-01 AC2) — the ONE place the three
 * near-identical pixel boots differ: a vendor config factory + that vendor's egress
 * purposes. `createXxxConfig` + `*_EGRESS_PURPOSES` were always the seed of a
 * config-driven model; collapsing them here replaces three copy-pasted boot bodies
 * with one parameterized path. `bootMetaPixel`/`bootLinkedInInsight`/`bootBingUet`
 * are now thin delegating wrappers over `bootPixelConnector`, and the config-driven
 * `{type:"pixel", vendor}` entry dispatches through the SAME table — so the two
 * paths cannot drift (proven byte-for-byte in test/eds-boot-config-equivalence.test.js).
 */
const PIXEL_VENDORS = {
  // 026-04: `advancedMatching: true` marks the vendors whose connector supports
  // hashed `ud[...]` advanced matching — bootPixelConnector then sources
  // `external_id` host-side and exposes `setIdentity` for that vendor. Meta is
  // the grounded case; linkedin/bing stay identity-free (no flag -> byte-identical).
  meta: { createConfig: createMetaPixelConfig, egressPurposes: META_EGRESS_PURPOSES, advancedMatching: true },
  linkedin: { createConfig: createLinkedInInsightConfig, egressPurposes: LINKEDIN_EGRESS_PURPOSES },
  bing: { createConfig: createBingUetConfig, egressPurposes: BING_EGRESS_PURPOSES },
};

/**
 * The single parameterized pixel boot (spec 032-01 AC2) the three per-vendor
 * functions AND the config `{type:"pixel"}` entry all route through. Identical to
 * the pre-032 per-vendor bodies: build the vendor connector config from its
 * id/endpoint opts, then feed the SAME `createAirlock({connector:"pixel", …})` seam
 * with the vendor's egress purposes under the established `consent ? … : []`
 * back-compat gate (see `bootGa4Core`'s own gate rationale — an unconditional wire
 * would silently hold every beacon forever on a caller that never wires consent).
 * No `pushCritical` on the returned handle and no `window` slot: a pixel instance
 * wires no main-thread critical mapper (026-01 AC10) and takes no page singleton.
 *
 * @param {"meta"|"linkedin"|"bing"} vendor a key of `PIXEL_VENDORS`.
 * @param {object} [opts] `{ …vendorIds, endpoint?, consent?, consentStrict?, payloadDenylist? }`.
 * @returns {{ push: Function, setConsent: Function, getState: Function, flushNow: Function, stats: Function, dispose: Function }}
 */
function bootPixelConnector(vendor, opts = {}) {
  const entry = PIXEL_VENDORS[vendor];
  if (!entry) {
    throw new Error(`airlock: unknown pixel vendor "${vendor}" (expected one of ${Object.keys(PIXEL_VENDORS).join(", ")})`);
  }
  // Pull governance + the 026-04 advanced-matching opts out; whatever remains is
  // the vendor's own id/endpoint bag, which its `createConfig` destructures
  // (ignoring extras) — byte-matching the per-vendor boots' explicit
  // `createXxxConfig({ …ids, endpoint })` calls.
  // NOTE: `onDiagnostic` MUST be destructured out explicitly — otherwise `...ids`
  // swallows it into the vendor id-bag (createConfig ignores extras), and it would
  // never reach createAirlock. spec 028: inspector diagnostic sink (see bootGa4Core).
  const { consent, consentStrict = false, consentHold, payloadDenylist, payloadDenylistOverride, externalId, externalIdCookie, onDiagnostic, ...ids } = opts;

  // 026-04 (ADR-0022): advanced-matching `external_id` sourcing — META only
  // (gated on `entry.advancedMatching`; linkedin/bing stay identity-free, byte-
  // unchanged). Host-side like GA4's `_ga`: an explicit `externalId` wins; else
  // read the configured first-party cookie SYNCHRONOUSLY (read-only — never mints
  // an ad id; a no-op off a real page). Absent -> no `advancedMatching`, so the
  // connectorConfig is byte-identical to the pre-026-04 default (back-compat, and
  // the config-driven boot path stays equivalent since it too passes no externalId).
  const resolvedExternalId = entry.advancedMatching
    ? externalId != null && externalId !== ""
      ? String(externalId)
      : externalIdCookie
        ? getCookieValue(typeof document !== "undefined" ? document.cookie : "", externalIdCookie)
        : undefined
    : undefined;
  const connectorConfig = entry.createConfig(
    resolvedExternalId != null && resolvedExternalId !== "" ? { ...ids, externalId: resolvedExternalId } : ids,
  );

  // Host-owned ceiling (ADR-0006): declared INDEPENDENTLY of the connector's own
  // advisory manifest.endpoints — a compromised/misconfigured connector config
  // cannot widen its own egress.
  const airlock = createAirlock({
    trackers: 1,
    workFactor: 0,
    endpoints: [connectorConfig.endpoint],
    ctx: {}, // no host-sourced ctx crosses into a pixel instance (026-01 scope); advanced-matching identity rides the dedicated channel, not ctx
    connector: "pixel",
    connectorConfig,
    consent,
    egressPurposes: entry.egressPurposes,
    consentHold,
    consentStrict,
    payloadDenylist,
    payloadDenylistOverride,
    onDiagnostic, // spec 028: inspector diagnostic sink pass-through (see bootGa4Core)
  });

  const handle = {
    push: (evt) => airlock.push(evt),
    setConsent: (v) => airlock.setConsent(v),
    getState: (path) => airlock.getState(path),
    flushNow: () => airlock.flushNow(),
    stats: () => airlock.stats(),
    dispose: () => airlock.dispose(),
  };
  // 026-04: expose `setIdentity` ONLY for advanced-matching-capable vendors (meta)
  // — the host feeds raw PII (em/ph/…) on the dedicated identity channel after
  // boot; the chamber hashes it and the closing/unload beacon carries `ud[...]`.
  // Absent for linkedin/bing (their handle surface stays byte-identical).
  if (entry.advancedMatching) handle.setIdentity = (raw) => airlock.setIdentity(raw);
  return handle;
}

/**
 * Boot a Meta Pixel connector instance for an EDS page (spec 026-01 AC6) —
 * the adapter's Meta wiring, mirroring `bootEdsAnalytics`'s GA4 pattern:
 * a vendor config fixture (`createMetaPixelConfig`) feeds the SAME
 * `createAirlock` seam through the connector-selection option
 * (`connector: "pixel"`), with `META_EGRESS_PURPOSES` wired into
 * `egressPurposes` unconditionally (067-02): the seal holds until consent is
 * given, and `consentHold: false` opts out.
 *
 * Deliberately MINIMAL relative to `bootEdsAnalytics` (026-01's scope is the
 * connector + core seams + the seal bindings, not a full UC-2-style
 * interaction-capture wiring for Meta — a real site's `push()` calls into
 * this handle are the caller's own event-vocabulary decision, spec 026-01's
 * "Identity honesty" scope note): no cookie-sourced `ctx` (this connector
 * reads none, by design — AC8/AC9), no `wireInteractions`/`wireExposure`/
 * `wireBlocks`, and no `window` global slot (a caller decides where to keep
 * the handle; unlike `window.airlock`, there is no established convention
 * for a second, vendor-specific instance yet).
 *
 * `pushCritical` is deliberately NOT exposed on the returned handle — a scope
 * choice (a minimal pixel boot, like `bootGa4Gtag`), NOT a mis-map guard. Spec
 * 042-02 wired `requestMapper: createPixelConnector(connectorConfig).handle`
 * into `core/airlock.js`'s critical dispatcher for `pixel`, so a pixel instance
 * now DOES wire the unload path (`visibilitychange`/`pagehide`) and its ring
 * tail flushes CORRECTLY as a `/tr` GET at teardown (and a raw
 * `createAirlock({connector:"pixel"})` caller's `pushCritical` GET-maps too) —
 * the historical drop-at-teardown / GA4-`mapToMp`-mis-map posture (026-01 AC10)
 * is retired. This boot simply omits `pushCritical` from its convenience surface.
 *
 * @param {object} [opts]
 * @param {string} [opts.pixelId]           the Meta pixel id (defaults to a
 *                                          clearly-synthetic placeholder —
 *                                          NO live identifier ships here).
 * @param {string} [opts.endpoint]          override for Meta's `/tr` endpoint
 *                                          (test/rig escape hatch).
 * @param {Record<string, string>} [opts.consent] host-supplied ADR-0007
 *                                          consent vector, folded into
 *                                          `egressPurposes` exactly like
 *                                          `bootEdsAnalytics`'s own gate.
 * @param {boolean} [opts.consentStrict]    spec 017-03 AC3 — a strict/
 *                                          no-processing regime.
 * @param {string[]} [opts.payloadDenylist] spec 019-01 (ADR-0012) — threaded
 *                                          straight through to `createAirlock`,
 *                                          merged with the always-on built-in
 *                                          default inside it.
 * @returns {Promise<{ push: Function, setConsent: Function, getState: Function, flushNow: Function, stats: Function, dispose: Function }>}
 */
export async function bootMetaPixel(opts = {}) {
  return bootPixelConnector("meta", opts); // spec 032-01 AC2: delegates to the collapsed pixel path
}

/**
 * Boot a LinkedIn Insight connector instance for an EDS page (spec 026-02
 * AC1) — mirrors `bootMetaPixel`'s own adapter pattern verbatim (see that
 * function's doc comment above for the full "why minimal relative to
 * `bootEdsAnalytics`" rationale, identical here): a vendor config fixture
 * (`createLinkedInInsightConfig`) feeds the SAME `createAirlock`
 * connector-selection option (`connector: "pixel"`), with
 * `LINKEDIN_EGRESS_PURPOSES` wired into `egressPurposes` behind the SAME
 * `consent ? … : []` back-compat gate `bootMetaPixel` uses for
 * `META_EGRESS_PURPOSES`. `pushCritical` is likewise NOT exposed on the
 * returned handle, for the SAME reason `bootMetaPixel`'s doc comment states
 * (no main-thread critical mapper for a pixel connector — a mis-map, not a
 * beacon).
 *
 * @param {object} [opts]
 * @param {string} [opts.partnerId]         the LinkedIn partner id (defaults
 *                                          to a clearly-synthetic placeholder
 *                                          — NO live identifier ships here).
 * @param {string} [opts.conversionId]      the LinkedIn conversion id for the
 *                                          `lead` event (defaults to a
 *                                          clearly-synthetic placeholder).
 * @param {string} [opts.endpoint]          override for LinkedIn's
 *                                          `/collect` endpoint (test/rig
 *                                          escape hatch).
 * @param {Record<string, string>} [opts.consent] host-supplied ADR-0007
 *                                          consent vector, folded into
 *                                          `egressPurposes` exactly like
 *                                          `bootMetaPixel`'s own gate.
 * @param {boolean} [opts.consentStrict]    spec 017-03 AC3 — a strict/
 *                                          no-processing regime.
 * @param {string[]} [opts.payloadDenylist] spec 019-01 (ADR-0012) — threaded
 *                                          straight through to `createAirlock`,
 *                                          merged with the always-on built-in
 *                                          default inside it.
 * @returns {Promise<{ push: Function, setConsent: Function, getState: Function, flushNow: Function, stats: Function, dispose: Function }>}
 */
export async function bootLinkedInInsight(opts = {}) {
  return bootPixelConnector("linkedin", opts); // spec 032-01 AC2: delegates to the collapsed pixel path
}

/**
 * Boot a Bing UET connector instance for an EDS page (spec 026-02 AC2) —
 * mirrors `bootLinkedInInsight`/`bootMetaPixel`'s own adapter pattern
 * verbatim: a vendor config fixture (`createBingUetConfig`) feeds the SAME
 * `createAirlock` connector-selection option (`connector: "pixel"`), with
 * `BING_EGRESS_PURPOSES` wired into `egressPurposes` behind the SAME
 * `consent ? … : []` back-compat gate. `pushCritical` is likewise NOT
 * exposed on the returned handle, for the SAME reason `bootMetaPixel`'s doc
 * comment states.
 *
 * @param {object} [opts]
 * @param {string} [opts.tagId]             the Bing UET tag id (defaults to
 *                                          a clearly-synthetic placeholder —
 *                                          NO live identifier ships here).
 * @param {string} [opts.endpoint]          override for Bing's `/action/0`
 *                                          endpoint (test/rig escape hatch).
 * @param {Record<string, string>} [opts.consent] host-supplied ADR-0007
 *                                          consent vector, folded into
 *                                          `egressPurposes` exactly like
 *                                          `bootMetaPixel`'s own gate.
 * @param {boolean} [opts.consentStrict]    spec 017-03 AC3 — a strict/
 *                                          no-processing regime.
 * @param {string[]} [opts.payloadDenylist] spec 019-01 (ADR-0012) — threaded
 *                                          straight through to `createAirlock`,
 *                                          merged with the always-on built-in
 *                                          default inside it.
 * @returns {Promise<{ push: Function, setConsent: Function, getState: Function, flushNow: Function, stats: Function, dispose: Function }>}
 */
export async function bootBingUet(opts = {}) {
  return bootPixelConnector("bing", opts); // spec 032-01 AC2: delegates to the collapsed pixel path
}

/**
 * Boot airlock as the page's GOVERNED RUM authority (spec 030-02) — *"airlock
 * replaces your RUM tag: off-thread, governed, already measuring."* Emits the
 * core RUM checkpoints (`top`/`error`/`cwv`, incl. INP at page-hide via 030-01's
 * connector-generic unload dispatcher), confined to `ot.aem.live`, **NOT**
 * consent-gated (RUM's governance class, spec 022).
 *
 * SAMPLING is minted ONCE here on the MAIN thread (`{weight, id, isSelected}`)
 * and passed to (a) the worker connector (via `connectorConfig`, so the chamber
 * maps the SAME id/weight) and (b) the endpoint ceiling + the unload mapper — so
 * main and worker agree byte-for-byte (the 030-01/030-02 endpoint-ceiling
 * coupling the frame-critique flagged). An UNSELECTED page emits nothing
 * (sampleRUM parity).
 *
 * SCOPED replace: covers `top`/`error`/`cwv` only — NOT the enhancer's
 * interaction/lifecycle checkpoints (deferred — spec 030 § honest bounds); a real
 * production cutover is gated on the creds-gated live `ot.aem.live` wire-shape
 * check (030-04). `web-vitals/attribution` subscribers are DI'd (overridable) so
 * this boots headlessly in tests.
 *
 * @param {object} [opts]
 * @param {string} [opts.collectBaseURL] RUM collector base (default `ot.aem.live`)
 * @param {string} [opts.rate]           a sampleRUM rate name (on/high/medium/low/off)
 * @param {number} [opts.weight]         a raw sampling weight (wins over `rate`)
 * @param {string} [opts.referer]        host-sourced page ref (default `document.referrer`)
 * @param {Record<string,string>} [opts.consent] consent vector; only a denied measurement entry affects RUM (granted by default)
 * @param {boolean} [opts.consentStrict] strict regime: drops RUM if measurement is explicitly denied
 * @param {boolean} [opts.forceSelect]   test seam: force `isSelected` past the random gate
 * @param {Function} [opts.onLCP] [opts.onCLS] [opts.onINP] web-vitals subscriber overrides (tests inject stubs)
 * @returns {{ push, pushCritical, setConsent, getState, flushNow, stats, dispose, sampled: boolean }}
 */
export function bootHelixRum(opts = {}) {
  const {
    collectBaseURL = DEFAULT_COLLECT_BASE_URL,
    rate,
    weight: weightOverride,
    referer = (typeof document !== "undefined" && document.referrer) || "",
    forceSelect,
    consent,
    consentStrict,
    onLCP: onLCPImpl = onLCP,
    onCLS: onCLSImpl = onCLS,
    onINP: onINPImpl = onINP,
    onDiagnostic,
  } = opts;

  // Mint the per-page sampling ONCE on the MAIN thread — the worker connector, the
  // endpoint ceiling, and the unload dispatcher (mapToRum) all use THESE values.
  const weight = resolveWeight({ rate, weight: weightOverride });
  const id = crypto.randomUUID().slice(-9);
  const isSelected = forceSelect !== undefined ? !!forceSelect : weight > 0 && Math.random() * weight < 1;
  const endpoint = rumUrl(collectBaseURL, weight);

  // Unselected page-load: emit NOTHING (sampleRUM parity — an unsampled page fires no beacon).
  if (!isSelected) {
    const noop = () => {};
    return { push: noop, pushCritical: noop, setConsent: noop, getState: () => undefined, flushNow: noop, stats: () => ({}), dispose: noop, sampled: false };
  }

  const ctx = { referer };
  const airlock = createAirlock({
    connector: "helix-rum",
    // The worker connector gets the SAME sampling (id/weight/isSelected) so its
    // steady-state beacons match; `sampling` also drives the main-thread unload
    // mapper (mapToRum) via core/airlock.js's 030-01 criticalMapper selection.
    connectorConfig: { collectBaseURL, weight, id, isSelected: true, ctx, sampling: { weight, id } },
    endpoints: [endpoint], // host-owned ceiling (ADR-0006) — byte-matches the connector's endpoint
    ctx,
    // 067-11: the measurement purpose is granted by default (no consent input -> sends, as stock EDS does);
    // an explicit `denied` holds the beacon at the seal. Still confined to `ot.aem.live`.
    egressPurposes: HELIX_RUM_EGRESS_PURPOSES,
    holdOnDenied: true,
    consent,
    consentStrict,
    trackers: 1,
    onDiagnostic, // spec 028: inspector diagnostic sink pass-through (see bootGa4Core)
  });

  const push = (evt) => airlock.push(evt);

  // Capture wiring — the one-call-site changes 022-01/02/04 deferred to "a production adapter".
  push({ event: "top" }); // page-view on load
  if (typeof addEventListener === "function") {
    addEventListener("error", (e) => push({ event: "error", source: e && e.filename, target: e && e.message }));
    addEventListener("unhandledrejection", (e) => push({ event: "error", source: "unhandledrejection", target: e && String(e.reason) }));
    addEventListener("securitypolicyviolation", (e) => push({ event: "error", source: e && e.blockedURI, target: e && e.violatedDirective }));
  }
  startCwvCapture({ push, onLCP: onLCPImpl, onCLS: onCLSImpl, onINP: onINPImpl }); // LCP/CLS/INP (incl. INP at page-hide)

  return {
    push,
    pushCritical: (evt) => airlock.pushCritical(evt),
    setConsent: (v) => airlock.setConsent(v),
    getState: (p) => airlock.getState(p),
    flushNow: () => airlock.flushNow(),
    stats: () => airlock.stats(),
    dispose: () => airlock.dispose(),
    sampled: true,
  };
}

// alloy's `manifest.events` (`ALLOY_EVENTS`, the one Analytics pageView) and egress `purposes.egress`
// (`ALLOY_EGRESS_PURPOSES`, `["analytics_storage", "personalization"]`) are now IMPORTED from its
// connector-module manifest home (`connectors/alloy/connector.js`, the SAME frozen references the
// manifest declares — mirroring that module's own `ALLOY_COOKIE_NAMES` SOT discipline, 035-01 AC3),
// retiring the prior hand-maintained mirrors. `ALLOY_EGRESS_PURPOSES` is threaded into the wrapped-SDK
// host's TRUSTED strict seam gate (spec 020-02: a denied OR pending governing purpose is DROPPED — alloy
// carries no body-consent field); `ALLOY_EVENTS` gates the composite fan-out so only `page_view` reaches
// the Edge interact.

/**
 * Console-backed diagnostic sink for bootAlloy's DECISIONS path (spec 033-03) —
 * mirrors core/wrapped-sdk-host.js's `consoleDiagnostic` so a dropped decision /
 * exposure is OBSERVABLE (never silent) even when a caller injects no `onDiagnostic`.
 * A caller (test/rig) may inject `opts.onDiagnostic` to intercept the same records.
 */
function decisionDiagnostic(record) {
  const fn = record.level === "error" ? console.error : console.warn;
  fn("airlock:", record);
}

/**
 * Derive the personalization scope set the connector requests on the interact (spec
 * 034-02) from the declared `placements[].scope` plus any handed-off reserved scopes
 * (the fallback for a standalone `bootAlloy` given only `reservedPlacements`), deduped
 * + order-preserving (placements first). EMPTY when no personalization is configured →
 * `bootAlloy` omits `decisionScopes` and alloy keeps its `__view__` default (byte-
 * unchanged, 033-02/033-03). Duplicate scopes are rejected upstream (validateConnectorEntry).
 *
 * @param {Array<{ scope?: unknown }> | undefined} placements the alloy entry's placements.
 * @param {Record<string, unknown>} reserved the handed-off reserved map (scope-keyed).
 * @returns {string[]}
 */
function deriveDecisionScopes(placements, reserved) {
  const fromPlacements = Array.isArray(placements) ? placements.map((p) => p && p.scope) : [];
  const fromReserved = reserved && typeof reserved === "object" ? Object.keys(reserved) : [];
  const out = [];
  const seen = new Set();
  for (const s of [...fromPlacements, ...fromReserved]) {
    if (typeof s === "string" && s && !seen.has(s)) { seen.add(s); out.push(s); }
  }
  return out;
}

/** Per event: whether a render was attempted for each view proposition (by lower-cased view name), for `onDecisions` (064-28). */
function noteAttempts(ctx, rendered) {
  if (!ctx) return;
  ctx.attempts = ctx.attempts || new Map();
  for (const p of rendered || []) {
    if (!isViewProposition(p)) continue;
    const key = p.scope.toLowerCase();
    ctx.attempts.set(key, ctx.attempts.get(key) || p.renderAttempted === true);
  }
}

// 071-19: the ruleset-items half of a decisions message, run first by `deliverBody` on every boot (071-20).
function deliverRulesetEntries(decisions, held, { personalization, diagnose }) {
  const rulesetBatch = (decisions || []).filter((d) => d && d.channel === "ruleset-items");
  if (rulesetBatch.some((d) => d.content === undefined)) {
    // An undefined proposition can never be a valid emission: reject the batch before the replay cache or any subscriber sees it.
    diagnose({ level: "warn", kind: "decisions", disposition: "dropped", reason: "a ruleset-items entry carried no content; the batch was not delivered to subscribers" });
  } else if (rulesetBatch.length) Object.assign(held, personalization.rulesetItems(rulesetBatch.filter((d) => d.content !== null).map((d) => d.content)));
}

/**
 * Wire alloy's decisions-as-data delivery (spec 033-03) onto `caps.decisions` — the sink
 * the wrapped-SDK host calls with the chamber's `{type:"decisions"}` payload. Called by
 * `bootAlloy` on every boot. When personalization is CONFIGURED (a `placements` entry,
 * handed-off `reservedPlacements` or `onDecisions`) it fills, renders and reports exposure; on
 * an analytics-only boot (071-20) it runs data-only (no reserved handles, never renders) so
 * the real decisions still reach the `sendEvent` result. Extracted to module
 * scope so bootAlloy's body stays flat + this delivery logic reads as one unit.
 *
 * Per decision (spec 034-02: the connector delivers ALL returned scopes —
 * `extractDecisions(result,{scope:null})` — the worker touches NO DOM): match it to its
 * EAGERLY-reserved box BY its arbitrary `decision.scope` (handed off via `reserved`, keyed
 * by scope), fill through the awaited reserveSpace handle (the 018 sanitizer boundary —
 * never a raw write), then report a `proposition_display` exposure through the COMPOSITE. A
 * scope with no reserved box (e.g. a real-alloy auto-added `__view__`) is dropped+diagnosed.
 *
 * INVARIANT (the flicker fix, AC2/AC3): NEVER lazily reserve as a fallback — this module
 * imports no DOM capability, so a post-paint reserve is structurally impossible; a decision
 * with no handed-off handle / no match / no html is DROPPED + diagnosed, never thrown (the
 * reserved box's own prehide-timeout backstop still reveals it).
 *
 * @param {{ caps: object, reserved: Record<string, Promise<{fill:Function}>>, diagnose: (r:object)=>void, compositeEmit?: { accepts?: Function, emit?: Function } }} args
 *   `compositeEmit` (034-03 AC2): the DEFERRED composite-emit ref `boot()` populates AFTER
 *   `createComposite` (bootAlloy runs first, so it is empty at wire time and read LAZILY at
 *   report time). Bound to THE composite this alloy booted under — the exposure routes through
 *   it, not the mutable `window.airlock` global (fixing the reachable re-boot misroute). Absent
 *   on a standalone bootAlloy (never wired into a composite) -> the exposure is dropped+diagnosed.
 */
const isPageWideScope = (scope) => typeof scope === "string" && (scope === "__view__" || (scope.startsWith("web://") && !scope.includes("#")));
function wireAlloyDecisions({ caps, reserved, diagnose, compositeEmit, renderer, personalization, renderDecisions = true, unconfigured = false, viewCache, getContext = () => null }) {
  const exposureReporter = createPropositionExposureReporter(
    {
      // The exposure routes through the WIRED composite-emit ref (034-03 AC2/AC3) — `{ accepts,
      // emit }` bound by boot() to THE composite this alloy booted under, NOT the mutable
      // window.airlock global (which a mid-session re-boot swaps — the reachable misroute this
      // fixes). The ref is deferred (populated after createComposite), so this closure reads it
      // LAZILY at report time. GATE via accepts("proposition_display") — the unambiguous
      // analytics-["*"]-sink signal (034-03 AC1, replacing 033-03's push count-return):
      //   - no ref / un-populated ref (a standalone bootAlloy, never wired) -> drop + diagnose;
      //   - ref present but accepts()===false (alloy-only boot, no ["*"] sink) -> drop + diagnose;
      //   - else emit() -> the composite fans the exposure to GA4 (["*"], captures); alloy's own
      //     ["page_view"] handle IGNORES it (no second interact / no proposition loop).
      // Either drop is never a throw: the DISPLAY already happened (fill); only exposure
      // TELEMETRY needs an analytics connector in the same boot(config) (documented, AC3).
      push: (evt) => {
        const ref = compositeEmit;
        if (!ref || typeof ref.accepts !== "function" || typeof ref.emit !== "function") {
          diagnose({ level: "warn", kind: "decisions", disposition: "exposure-dropped", reason: "no analytics sink for the proposition_display exposure (no wired composite-emit ref — a standalone bootAlloy)", scope: evt && evt.scope });
          return;
        }
        if (!ref.accepts(PROPOSITION_EXPOSURE_EVENT)) {
          diagnose({ level: "warn", kind: "decisions", disposition: "exposure-dropped", reason: "no analytics ['*'] sink accepted the proposition_display exposure (alloy-only boot) — the display works; exposure telemetry needs an analytics connector in the same boot(config)", scope: evt && evt.scope });
          return;
        }
        ref.emit(evt);
      },
    },
    { seen: new Set() },
  );
  const deliverBody = async (decisions, held) => {
    const displayed = [];
    const sink = [];
    const rendered = new Set();
    // 064-23: the event in flight decides whether this answer renders (stock's per-call `renderDecisions`) and
    // which view it names; outside an event the boot default applies.
    const ctx = getContext();
    const render = ctx ? ctx.render : renderDecisions !== false;
    // Stock renders only the redirect when the answer has one (`onlyRenderThis`); a redirect already under way blocks the rest too.
    // 071-21: an unconfigured boot has no placements, so a per-call render covers only page-wide propositions (stock's `__view__` scope or a web:// page scope without a fragment); named scopes stay data.
    const currentView = ctx && ctx.viewName ? ctx.viewName.toLowerCase() : undefined;
    const renderable = (d) => !unconfigured || isPageWideScope(d && d.scope) || (!!currentView && isViewProposition(d && d.content) && String(d.scope).toLowerCase() === currentView);
    // 071-23: stock only considers page-wide and current-view propositions for the redirect, page-wide first
    // (createFetchDataHandler.js:82-87, createProcessPropositions.js:163-178); a named-scope or other-view redirect never wins, on any boot.
    const redirectEligible = (d) => isPageWideScope(d && d.scope) || (!!currentView && isViewProposition(d && d.content) && String(d.scope).toLowerCase() === currentView);
    const redirectCandidates = (decisions || []).filter((d) => d && d.content && renderable(d) && redirectEligible(d) && selectsRedirect(d.content));
    const redirectDecision = render ? redirectCandidates.find((d) => isPageWideScope(d.scope)) || redirectCandidates[0] : undefined;
    // 064-20 M3 / 071-11: ruleset items arrive as data; one emission fans out once, grouped, to the site's main-thread subscribers.
    // A null-content entry is the connector's empty-emission marker (071-13): marker-only is the emission [], and a marker beside real entries is ignored.
    deliverRulesetEntries(decisions, held, { personalization, diagnose });
    for (const decision of decisions || []) {
      const scope = decision && decision.scope;
      if (decision && decision.channel === "ruleset-items") continue;
      if (decision && decision.content) sink.push(decision.content);
      if (render && !renderable(decision)) continue;
      if (render && (redirectDecision ? decision !== redirectDecision : renderer.isRedirecting())) continue;
      const handlePromise = scope != null ? reserved[scope] : undefined;
      // 064-23: a view-scoped proposition goes to the view cache; only the view the event names is rendered (below).
      if (!handlePromise && decision && isViewProposition(decision.content)) continue; // cached from the response; rendered only for the named view
      // 071-28: a direct call without an explicit `renderDecisions:true` makes no reserved fill and no exposure (the decision already reached onDecisions).
      if (ctx && ctx.direct && !ctx.render) continue;
      // 071-40: a selected current-view redirect on a reserved scope renders alone (stock onlyRenderThis): no fill, no exposure; the view loop below is what navigates.
      if (handlePromise && decision === redirectDecision && !isPageWideScope(scope)) continue;
      // 071-33: a selected page-wide redirect renders alone (stock onlyRenderThis), so it never fills the box its html item would.
      if (!handlePromise || !htmlOfDecision(decision) || (decision === redirectDecision && isPageWideScope(scope))) {
        // `renderDecisions:false` (stock default): the site gets the propositions through onDecisions and renders them with applyPropositions.
        if (!render) continue;
        // 071-23: a non-eligible redirect stays data (stock createProcessPropositions.js:196-202), it never navigates.
        if (!redirectEligible(decision) && selectsRedirect(decision && decision.content)) continue;
        // 064-20: no reserved box to fill (or nothing html for it) -> the main-thread renderer
        // (default-content, dom-action, redirect).
        // 071-27: the selected redirect renders alone (a refused one is refused, and nothing else in its proposition renders).
        const selected = decision === redirectDecision;
        const out = await renderer.render([selected ? redirectOnly(decision.content) : decision && decision.content]);
        for (const q of out.propositions) if (q && q.renderAttempted) rendered.add(q.id);
        if (selected && !out.displayed.length && !out.redirected) continue;
        if (out.displayed.length) { displayed.push(...out.displayed); continue; }
        if (out.redirected) continue; // the redirect sends its own display notification and navigates
        if (handlePromise) {
          diagnose({ level: "warn", kind: "decisions", disposition: "dropped", reason: "the decision carried no renderable html-content-item (a JSON offer / redirect)", scope });
          continue;
        }
        if (unconfigured) continue; // 071-21: data-only boot, a page-wide offer nothing can show is not a wiring fault
        diagnose({ level: "warn", kind: "decisions", disposition: "dropped", reason: "no reserved placement for this scope — the eager reservePersonalization was skipped/mis-wired, or the scope is unconfigured (NOT lazily reserved — that would reintroduce the flicker AC2 fixes)", scope });
        continue;
      }
      let handle;
      try {
        handle = await handlePromise;
      } catch (e) {
        diagnose({ level: "warn", kind: "decisions", disposition: "dropped", reason: "the reserved placement handle rejected (selector matched nothing at reserve time) — the prehide-timeout backstop reveals the box", scope });
        continue;
      }
      const html = htmlOfDecision(decision);
      if (!html) {
        diagnose({ level: "warn", kind: "decisions", disposition: "dropped", reason: "the decision carried no renderable html-content-item (a JSON offer / redirect)", scope });
        continue;
      }
      handle.fill(html); // the pre-reserved box, filled via the 018 sanitizer boundary (never raw)
      if (decision.content) rendered.add(decision.content.id);
      exposureReporter.report(decision); // then the proposition_display exposure (AC4)
      // A reserved-box fill keeps its own proposition_display exposure; no Edge display notification (the recorded
      // S4 notification likewise omits the readiness proposition the airlock fills itself).
    }
    // The fetch answer renders the named view too (stock's first request); a warm cache was handled before the send.
    if (render && ctx && ctx.viewName && !ctx.warm && !ctx.viewHandled) {
      ctx.viewHandled = true;
      const latest = viewCache.getLatest(ctx.viewName);
      if (redirectDecision) {
        // 071-27: the selected redirect wins the whole answer; a page-wide one renders no view, a current-view one only itself.
        const winner = isPageWideScope(redirectDecision.scope) ? undefined : redirectDecision.content;
        for (const p of latest) {
          const out = winner && p.id === winner.id ? await renderer.render([redirectOnly(p)]) : { propositions: [{ ...p, renderAttempted: false }], displayed: [] };
          noteAttempts(ctx, out.propositions);
          displayed.push(...out.displayed);
        }
      } else {
        const out = await renderer.render(latest);
        noteAttempts(ctx, out.propositions);
        displayed.push(...out.displayed);
      }
    }
    // 064-28: stock's returned view propositions say whether a render was attempted; the sink's headless copies do too.
    const attempted = (ctx && ctx.attempts) || new Map();
    const viewAttempt = (p) => isViewProposition(p) && attempted.has(p.scope.toLowerCase());
    const marked = sink.map((p) => (viewAttempt(p) ? { ...p, renderAttempted: attempted.get(p.scope.toLowerCase()) } : p));
    // 069-01: what this event's sendEvent promise carries, built from the same deliveries (never from the chamber's word).
    if (ctx) ctx.collected = [...(ctx.collected || []), ...marked.map((p, i) => (viewAttempt(sink[i]) ? p : { ...p, renderAttempted: rendered.has(p.id) }))];
    personalization.decided(marked, displayed, ctx && ctx.render ? ctx.viewName : undefined, ctx);
  };
  // A page callback's live throw is surfaced as an unhandled rejection with the raw reason (stock createLifecycle.js:43), only after the
  // renderer, onDecisions and the display notification for this message have run, and even when a later step rejects.
  const deliver = async (decisions) => {
    const held = {};
    try {
      return await deliverBody(decisions, held);
    } finally {
      if (held.threw) Promise.reject(held.error);
    }
  };
  caps.decisions = {
    deliver: (decisions) => {
      const run = deliver(decisions);
      personalization.track(run);
      return run;
    },
  };
}

// The page's Storage objects, guarded: absent in node/SSR and the getter can throw (SecurityError).
function pageStorage() {
  const out = {};
  for (const area of ["localStorage", "sessionStorage"]) {
    try { out[area] = globalThis[area]; } catch (e) { out[area] = undefined; }
  }
  return out;
}

/**
 * The registrable domain the browser would accept a cookie for, found the way Alloy does: write a
 * probe cookie at each shorter host suffix and keep the first the real jar reads back. The chamber
 * has no public-suffix list, so it takes this answer instead of accepting every Domain attribute
 * (an `aem.page` write would otherwise "succeed" and Alloy would scope its state to a suffix the
 * browser rejects). Empty when there is no document.
 */
function probeApexDomain(granted) {
  if (Array.isArray(granted) && !granted.includes("com.adobe.alloy.getTld")) return "";
  if (typeof document === "undefined" || typeof location === "undefined" || !location.hostname) return "";
  const parts = location.hostname.split(".");
  const name = "com.adobe.alloy.getTld";
  for (let i = parts.length - 1; i >= 0; i--) {
    const candidate = parts.slice(i).join(".");
    try {
      document.cookie = `${name}=1; domain=${candidate}`;
      if (document.cookie.includes(`${name}=1`)) {
        document.cookie = `${name}=; domain=${candidate}; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
        return candidate;
      }
    } catch { /* try the next suffix */ }
  }
  return "";
}

// Stock Alloy 2.31.1 validates subscribeRulesetItems options with objectOf({ surfaces, schemas, callback }).noUnknownFields()
// (RulesEngine/createSubscribeRulesetItems.js) and wraps a failure as below (validateCommandOptions.js, injectHandleError.js).
const SUBSCRIBE_OPTION_KEYS = { surfaces: true, schemas: true, callback: true };
const stockOptionValue = (v) => JSON.stringify(v);
// Stock's string() is null-safe, so null and undefined elements pass; uniqueness compares string-coerced keys (utils/isUnique.js).
const isUniqueList = (values) => {
  const stored = Object.create(null);
  for (let i = 0; i < values.length; i += 1) {
    const item = values[i];
    if (item in stored) return false;
    stored[item] = true;
  }
  return true;
};
// Stock reads and copies the elements once (arrayOf), validates the copy, and checks uniqueness only when every element passed.
// Every throw (BigInt or circular values, throwing getters) propagates to the per-key catch like stock's.
const subscribeFilter = (key, value) => {
  if (value == null) return { errors: [], copy: value };
  if (!Array.isArray(value)) return { errors: [`'${key}': Expected an array, but got ${stockOptionValue(value)}.`], copy: null };
  const bad = [];
  // Stock's arrayOf validates each element inside value.map (the array's own method) and keeps the returned array.
  const copy = value.map((item, i) => {
    try {
      if (item != null && typeof item !== "string") bad.push(`'${key}[${i}]': Expected a string, but got ${stockOptionValue(item)}.`);
      return item;
    } catch (e) { bad.push(e.message); return undefined; }
  });
  if (bad.length) return { errors: bad, copy: null };
  if (copy != null && !isUniqueList(copy)) return { errors: [`'${key}': Expected array values to be unique, but got ${stockOptionValue(copy)}.`], copy: null };
  return { errors: [], copy };
};
// Stock's handleError prefix (utils/toError.js, updateErrorMessage.js): a non-Error becomes an Error, and a read-only message is left alone.
const toAlloyError = (v) => {
  const e = v instanceof Error ? v : new Error(v);
  try { e.message = `[alloy] ${e.message}`; } catch (_) { /* read-only message, e.g. DOMException */ }
  return e;
};
// Mirrors objectOf(...).noUnknownFields() inside validateCommandOptions: the caller prefixes the thrown Error with `[alloy] `.
function validateSubscribeRulesetOptions(options) {
  // Stock skips validation for null and then really destructures it inside run().
  if (options === null) (({ surfaces, schemas, callback }) => [surfaces, schemas, callback])(options);
  try {
    if (typeof options !== "object" || Array.isArray(options)) throw new Error(`'undefined': Expected an object, but got ${stockOptionValue(options)}.`);
    const errors = [];
    const validated = {};
    // The known-key read is outside the per-key try, as in stock; everything after it is inside.
    const read = (key, check) => {
      const value = options[key];
      try {
        const out = check(value);
        if (out !== undefined) validated[key] = out;
      } catch (e) { errors.push(e.message); }
    };
    for (const key of ["surfaces", "schemas"]) {
      read(key, (value) => {
        const { errors: found, copy } = subscribeFilter(key, value);
        if (found.length) throw new Error(found.join("\n"));
        return copy;
      });
    }
    read("callback", (value) => {
      if (value == null) throw new Error("'callback' is a required option");
      if (typeof value !== "function") throw new Error(`'callback': Expected a function, but got ${stockOptionValue(value)}.`);
      return value;
    });
    // Stock re-reads every own key missing from the validated copy (including a key that failed), then reports the errors.
    const keys = Object.keys(options);
    const reread = {};
    for (const k of keys) if (!Object.prototype.hasOwnProperty.call(validated, k)) reread[k] = options[k];
    if (errors.length) throw new Error(errors.join("\n"));
    // Stock looks keys up on a plain object, so inherited names such as `constructor` are not reported.
    const unknown = keys.filter((k) => !SUBSCRIBE_OPTION_KEYS[k]).map((k) => `'${k}': Unknown field.`);
    if (unknown.length) throw new Error(unknown.join("\n"));
    // A filter the validator dropped (own map returned undefined) is copied back from the raw re-read, as stock's objectOf does.
    const pick = (k) => { const v = k in validated ? validated[k] : reread[k]; return v instanceof Array ? v : null; };
    return { surfaces: pick("surfaces"), schemas: pick("schemas"), callback: validated.callback };
  } catch (e) {
    throw new Error(`Invalid subscribeRulesetItems command options:\n\t - ${e} For command documentation see: https://adobe.ly/3sHgQHb`, { cause: e });
  }
}

/**
 * Boot Adobe/alloy through the wrapped-SDK path (spec 033-02 — the analytics
 * vertical). Unlike the `createAirlock`-shaped boots (GA4/pixel/helix-rum), alloy is
 * hosted by `core/wrapped-sdk-host.js` over airlock's CLASSIC alloy chamber Worker,
 * which `importScripts` the ADOPTER-SUPPLIED stock `@adobe/alloy` bundle via
 * `bundleUrl` ([ADR-0016] — airlock does NOT ship it; same-origin byte-pinned
 * recommended, cross-origin supported). Two things the host does NOT provide, so
 * bootAlloy owns them (033-01 Finding): it **constructs + tears down the Worker**
 * (`dispose()` → `worker.terminate()`, honoring the 021-01 no-leak invariant), and it
 * **serializes `push`/`pushCritical` through the single-slot `driveEvent`** via a
 * sequential promise chain so two never overlap (the re-entry guard is respected) —
 * N page events in sequence, riding the 033-02 host extension (post-`configured`
 * `driveEvent` dispatches immediately, no hang on event #2).
 *
 * Consent threads through the TRUSTED strict seam gate (`egressPurposes` +
 * `egressVerdict(strict)`, gated on `consent` being wired — the established
 * back-compat gate); `payloadDenylist` threads the optional seam-side XDM strip. The
 * in-chamber `setConsent` DELEGATE is driven at boot from the same vector (the
 * chamber's boot glue: configure → setConsent → sendEvent) — defense-in-depth, never
 * the enforcement. Decisions-as-data (Target personalization delivery) is OUT of
 * scope → 033-03 (wired on every boot since 071-20).
 *
 * @param {object} [opts]
 * @param {string}   opts.bundleUrl        REQUIRED (ADR-0016) — the adopter-supplied
 *                                         stock alloy bundle URL the chamber loads.
 * @param {string}  [opts.datastreamId]    alloy `configure()` datastream id
 *                                         (`datastream`/`edgeConfigId` accepted as aliases).
 * @param {string}  [opts.orgId]           alloy `configure()` IMS org id.
 * @param {string[]} [opts.context]       alloy `configure()` context. Defaults to the stock list
 *                                         `[web, device, environment, placeContext]` (ADR-0062); a site
 *                                         narrows it. The listed groups are fed from the stock-context
 *                                         channel (067-07); `[]` collects nothing.
 * @param {boolean} [opts.minimalXdm]     opt into the 2-field pageView `xdm` instead of forwarding the
 *                                         event's own `xdm` (ADR-0062).
 * @param {Record<string,string>} [opts.consent] host consent vector (ADR-0007). With none wired, alloy
 *                                         holds (its own `defaultConsent:"pending"` queue) until a `setConsent`
 *                                         grant, and warns once (067-03).
 * @param {false}    [opts.consentHold]    067-03: only the exact value `false` turns the hold off (no consent
 *                                         vector wired); alloy then sends as stock does and warns once.
 * @param {string[]} [opts.payloadDenylist] optional seam-side XDM strip (020-02 AC3).
 * @param {string}   [opts.edgeDomain]     064-18: a first-party edge domain (bare host, `data.example.com`).
 *                                         Passed to alloy `configure`, and its `/ee/...` paths join the seam's
 *                                         endpoint ceiling and the tenant pin. Host-owned: the chamber cannot
 *                                         add a host.
 * @param {boolean}  [opts.clickCollectionEnabled] Bug 008: Alloy's `clickCollectionEnabled`, passed to `configure` unchanged
 *                                         and only when given; it also gates the main-thread link-click details.
 * @param {boolean|string[]} [opts.allowEdgeConfigOverrides] Bug 011 / ADR-0071: the HOST's opt-in to carry a page's per-event
 *                                         `edgeConfigOverrides` onto the Edge request (`meta.configOverrides`). `true` carries them as given;
 *                                         an array of strings carries only those top-level override keys (e.g. `"com_adobe_target"`).
 *                                         Absent (the default) the overrides are dropped with an `unsupported-option` diagnostic. Boot-only: no page
 *                                         call can set it.
 * @param {boolean}  [opts.thirdPartyCookiesEnabled] 064-30: Alloy's `thirdPartyCookiesEnabled`, passed to `configure`
 *                                         unchanged. While on (Alloy's default) Alloy sends identity-bearing requests
 *                                         (the set-consent among them) to `adobedc.demdex.net`; `false` keeps them on the
 *                                         edge domain. Both hosts are already in the endpoint ceiling; no allowlist change.
 * @param {string|URL} [opts.workerUrl]    test/rig seam: override the chamber Worker
 *                                         URL (default the built same-origin sibling).
 * @param {Record<string, Promise<{fill:Function}>>} [opts.reservedPlacements] spec 033-03:
 *                                         scope -> the EAGERLY-reserved box's handle promise,
 *                                         handed off from `reservePersonalization` (loadEager,
 *                                         pre-paint). `caps.decisions.deliver` awaits + fills
 *                                         these on rendering calls (a direct call with explicit `renderDecisions:true`),
 *                                         automatic capture and deliveries outside an event (071-28; deliveries answering a direct renderless notification also fall back to the boot default, residual B); a decision with NO handed-off handle is dropped
 *                                         + diagnosed (NEVER lazily reserved — the flicker
 *                                         invariant). Absent -> personalization is inert (the
 *                                         033-02 analytics path is byte-unchanged).
 * @param {(record: object) => void} [opts.onDiagnostic] spec 033-03: intercept the DECISIONS
 *                                         diagnostics (dropped decision / exposure); default a
 *                                         console-backed sink.
 * @param {Array}    [opts.placements]    The scopes it names are fetched on the first push only. An earlier `applyResponse` call spends them
 *                                         (stock declares no scopes, so the first push after it sends no personalization query unless it passes some), 064-32.
 * @param {boolean}  [opts.renderDecisions] 064-20: boot default for rendering delivered propositions on the main thread and
 *                                         sending their display notification. Default `true`. 071-28: on a configured boot a DIRECT
 *                                         `handle.sendEvent` / `push` / `pushCritical` (and composite fan-out) renders, fills reserved boxes and
 *                                         reports exposure ONLY with an explicit per-call `renderDecisions:true`, as stock does; omitted or
 *                                         `false` makes no DOM mutation (the propositions still reach `onDecisions`; use `applyPropositions` to render them).
 *                                         This option governs only automatic-capture enqueues (link click) and deliveries with no rendering
 *                                         event context (outside an event, or during a renderless notification), which still fill reserved
 *                                         boxes. The connector itself always sends `renderDecisions:false` to the chamber; rendering is host-side.
 * @param {(propositions: object[]) => void} [opts.onDecisions] 064-20: sink called with the propositions
 *                                         the chamber delivered through the `decisions` capability, before
 *                                         any rendering (a direct call without explicit `renderDecisions:true` also skips reserved fill and exposure, 071-28). Data only; a throw is diagnosed (`sink-threw`).
 * @returns {Promise<{ push: Function, pushCritical: Function, setConsent: Function, getState: Function, stats: Function, dispose: Function, applyPropositions: Function, subscribeRulesetItems: Function, command: Function }>}
 */
export async function bootAlloy(pageOpts = {}) {
  // ADR-0074: refuse the removed and callback options first, then fold the page `chamberConfig` into the options (mode 6 conflicts throw here).
  if (pageOpts.shouldProcessEvent !== undefined) throw shouldProcessEventError();
  assertNoPageFunctions(pageOpts);
  // 071-85 (ADR-0074 D1): debugging is a chamber-file setting; a page value is refused rather than ignored.
  if (pageOpts.debugEnabled !== undefined) throw debugEnabledError();
  const { options: opts, environment: chamberEnvironment } = resolvePageOptions(pageOpts);
  const { bundleUrl, datastreamId, orgId, datastream, edgeConfigId, consent, consentHold, minimalXdm, payloadDenylist, payloadDenylistOverride, cookieGrantNarrowing, storageGrantNarrowing, workerUrl, reservedPlacements, compositeEmit, edgeDomain, thirdPartyCookiesEnabled, targetMigrationEnabled, personalizationStorageEnabled, clickCollectionEnabled, allowEdgeConfigOverrides, defaultConsent, edgeConfigOverrides } = opts;
  // Stock treats a null `edgeBasePath` as unset (the library reports "ee"), so it is dropped here rather than rejected.
  const edgeBasePath = opts.edgeBasePath ?? undefined;

  const context = Array.isArray(opts.context) ? opts.context : ALLOY_DEFAULT_CONTEXT;

  // ADR-0016 prerequisite — fail LOUD here too (validateConnectorEntry also checks it
  // on the config path) so a direct bootAlloy caller gets an actionable error rather
  // than a downstream chamber fatal{phase:"load"}.
  if (typeof bundleUrl !== "string" || bundleUrl.length === 0) {
    throw new Error("airlock bootAlloy: `bundleUrl` is required (the adopter-supplied stock @adobe/alloy bundle URL — ADR-0016)");
  }

  // The datastream id (aka Edge config id) is REQUIRED: alloy can't `configure()` without
  // it, AND it is the config-integrity pin's `pinnedTenant` (the `configId` the honest Edge
  // interact carries — 013-03). Fail LOUD rather than boot an un-pinnable chamber that would
  // hold every interact (an incomplete pin) or mis-configure alloy.
  const resolvedDatastreamId = datastreamId ?? datastream ?? edgeConfigId;
  // 064-18: validate the first-party edge domain at boot (throws on a non-host value).
  // 064-30 (ADR-0064 point 7): Alloy's own `thirdPartyCookiesEnabled`, mirrored as a host option.
  if (thirdPartyCookiesEnabled !== undefined && typeof thirdPartyCookiesEnabled !== "boolean") {
    throw new Error("airlock bootAlloy: `thirdPartyCookiesEnabled` must be a boolean");
  }
  // 071-117 (SR-29.2): the mbox/mboxEdgeCluster cookies are granted only when `targetMigrationEnabled === true`; otherwise the stock set, by reference.
  const cookieNames = alloyCookieNames(targetMigrationEnabled);
  // 071-86 (ADR-0074 D2): the page's `defaultConsent`. "out" holds until the consent manager grants (the worker never resets it to
  // "pending"); "in" is refused, because a grant belongs to the consent manager; anything else is stock's own enum error.
  if (defaultConsent === "in") {
    throw new Error('airlock bootAlloy: defaultConsent "in" is refused: a grant is given only by the consent manager, so boot with "out" or "pending" and grant through setConsent');
  }
  if (defaultConsent === "out" && consentHold === false && !consent) {
    throw new Error('airlock bootAlloy: defaultConsent "out" cannot be lifted with `consentHold: false` and no `consent`: no grant could reach the chamber, so wire the consent manager (pass `consent` or drop `consentHold: false`)');
  }
  if (defaultConsent !== undefined && defaultConsent !== "out" && defaultConsent !== "pending") {
    throw new Error(`[alloy] Resolve these configuration problems:\n\t - 'defaultConsent': Expected one of these values: ["in","out","pending"], but got ${JSON.stringify(defaultConsent)}.\nFor configuration documentation see: https://adobe.ly/3sHh553`);
  }
  // Bug 008: Alloy's own `clickCollectionEnabled`, passed to `configure` as given (the main-thread listener below reads it too).
  if (clickCollectionEnabled !== undefined && typeof clickCollectionEnabled !== "boolean") {
    throw new Error("airlock bootAlloy: `clickCollectionEnabled` must be a boolean");
  }
  // Bug 011 / ADR-0071: host-only opt-in for per-event `edgeConfigOverrides`: `true`, or an array of top-level override keys.
  if (allowEdgeConfigOverrides !== undefined && allowEdgeConfigOverrides !== true && !(Array.isArray(allowEdgeConfigOverrides) && allowEdgeConfigOverrides.every((k) => typeof k === "string"))) {
    throw new Error("airlock bootAlloy: `allowEdgeConfigOverrides` must be `true` or an array of override key strings");
  }
  // 071-87 (ADR-0074 D3): `edgeBasePath` is page data and shapes the egress ceiling, so it is checked like stock first (a non-empty string), then
  // held to one safe path segment: anything else would let a value widen the allowed destinations.
  if (edgeBasePath !== undefined) {
    if (typeof edgeBasePath !== "string") throw new Error(`[alloy] Resolve these configuration problems:\n\t - Error: 'edgeBasePath': Expected a string, but got ${JSON.stringify(edgeBasePath)}.\nFor configuration documentation see: https://adobe.ly/3sHh553`);
    if (edgeBasePath === "") throw new Error('[alloy] Resolve these configuration problems:\n\t - Error: \'edgeBasePath\': Expected a non-empty string, but got "".\nFor configuration documentation see: https://adobe.ly/3sHh553');
    if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(edgeBasePath)) throw new Error(`airlock bootAlloy: edgeBasePath must be one path segment of letters, digits, "-", "_" or ".", got ${JSON.stringify(edgeBasePath)}`);
  }
  const basePath = edgeBasePath === undefined ? "ee" : edgeBasePath;
  const edgeDomainHost = edgeDomain == null ? null : (allowlistForEdgeDomain(edgeDomain), String(edgeDomain).trim().toLowerCase());
  if (typeof resolvedDatastreamId !== "string" || resolvedDatastreamId.length === 0) {
    throw new Error("airlock bootAlloy: a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page");
  }

  // bootAlloy OWNS the Worker. Classic worker (NO { type: "module" }): the chamber
  // `importScripts` the stock bundle (033-02 AC1's TT-policy'd load). The default
  // resolves to the same-origin sibling emitted next to eds.js (004-01 / build.mjs
  // asserts it); `workerUrl` is the rig/test override. The literal `new Worker(new
  // URL("./alloy-chamber.worker.js", import.meta.url))` is load-bearing for the build
  // assertion (build.mjs scans for it) — keep it verbatim in the else branch.
  // Spec 072-08: a page may start the chamber worker at first parse with the head snippet (`prestart.snippet.js`), so its
  // own fetches overlap the page's. The snippet's one-shot `claim` hands that worker over only for the exact `workerUrl`
  // it was started with; nothing else is adopted, and everything after construction is unchanged.
  const prestart = typeof window !== "undefined" ? window.__airlockPrestart : undefined;
  let chamberHref = "";
  try { chamberHref = workerUrl ? new URL(workerUrl, location.href).href : new URL("./alloy-chamber.worker.js", import.meta.url).href; } catch (e) { /* no adoption */ }
  const early = chamberHref && prestart && typeof prestart.claim === "function" ? prestart.claim(String(chamberHref)) : null;
  const worker = early
    || (workerUrl
      ? new Worker(workerUrl)
      : new Worker(new URL("./alloy-chamber.worker.js", import.meta.url)));

  // The chamber transport the host drives. `addEventListener` (not the single-slot
  // `onmessage`) so a future decisions listener (033-03) can coexist independently.
  relayDebugLog(worker);
  const chamber = {
    postMessage: (msg) => worker.postMessage(msg),
    onMessage: (cb) => worker.addEventListener("message", (e) => cb(e.data)),
  };

  // A LIVE consent ref the host reads inside its strict seam gate — so `setConsent`
  // (below) updates enforcement by mutating this same object. 067-03 (ADR-0062 exception
  // a): with no consent input the ref starts EMPTY (every purpose pending), so the chamber
  // configures alloy's own `defaultConsent:"pending"` queue and nothing is sent until a
  // grant. Only `consentHold: false` (and no `consent` vector) leaves it `null`: no hold,
  // the gate is off and alloy sends as stock does.
  const consentHoldOff = consentHold === false;
  const consentRef = consent ? { ...consent } : consentHoldOff ? null : {};
  let consentInputWired = Boolean(consent);
  // Replaced when the click listener is installed; until then (or without a document) it is inert.
  let chamberLinkFilter = null;
  let uninstallClicks = Object.assign(() => {}, { recall: (e) => ({ event: e }), restore: () => false, clear() {} });
  let noInputWarned = false;
  const warnDiagnostic = typeof opts.onDiagnostic === "function" ? opts.onDiagnostic : decisionDiagnostic;
  if (consentHoldOff && !consent) {
    warnDiagnostic({
      level: "warn",
      kind: "consent",
      disposition: "hold-off",
      reason: "consentHold: false — the consent hold is off for this connector; it sends without waiting for consent",
    });
  }

  // The vector half of a consent update (also the whole of `handle.setConsent`): (a) the seam's live ref,
  // (b) the chamber message that drives Alloy's own setConsent.
  const applyVector = (v) => {
    if (!consentRef || !v) return;
    consentInputWired = true;
    Object.assign(consentRef, v);
    if (resolveConsent(consentRef, "analytics_storage") !== "granted") uninstallClicks.clear();
    // 071-53: a page-side refusal outranks any Edge answer still in flight; the registrations stay (hashes, outstanding()) but can no longer grant.
    if (consentRef.analytics_storage === "denied") {
      consentEpoch += 1;
      for (const x of edgeRegs) x.stale = true;
    }
    addOptOutGeneration();
    host.setConsent(consentRef);
  };

  // ADR-0070 (TCF / Adobe 1.0 consent, vector boots): the Edge's own consent state decides. Registered arrays
  // (oldest first) are the requests the seal lets out while pending; the mirror follows stock's per
  // `standard.version` last-sent hashes (updated at call time, rolled back to the last saved on failure).
  let edgeRegs = [];
  let consentEpoch = 0;
  let sentHashes = new Map();
  const savedHashes = new Map();
  const entryHashes = (array) => new Map(array.filter((c) => c && typeof c === "object").map((c) => [`${c.standard}.${c.version}`, canon(c)]));
  const syncEdgeRegs = () => host.expectEdgeConsent(edgeRegs.map((x) => x.array));
  const rollbackEdgeHashes = () => { sentHashes = new Map(savedHashes); };
  // A failed exempt request leaves no verdict: consent stays pending and events held (ADR-0070 residual) unless stock's own retry or a later changed call re-sends.
  const edgeRequestFailed = (req, why) => {
    if (!req.edgeConsent) return;
    rollbackEdgeHashes();
    warnDiagnostic({ level: "warn", kind: "consent", disposition: "consent-request-failed", reason: `the TCF / Adobe 1.0 consent request failed (${why}) — consent stays pending and events stay held until stock retries or the page makes a changed call` });
  };
  const readEdgeVerdict = (parsed) => {
    for (const h of Array.isArray(parsed && parsed.handle) ? parsed.handle : []) {
      if (!h || h.type !== "state:store" || !Array.isArray(h.payload)) continue;
      for (const e of h.payload) {
        const m = e && typeof e.key === "string" && /^kndctr_.+_consent$/.test(e.key) && typeof e.value === "string" ? /(?:^|;)general=(in|out)(?:;|$)/.exec(e.value) : null;
        if (m) return m[1];
      }
    }
    return null;
  };
  // Seal-only: mutate the live ref and re-run parked requests; the chamber is never messaged, so Alloy sends no second set-consent.
  const applyEdgeVerdict = (reg, verdict) => {
    if (!consentRef) return;
    if (verdict === "in") {
      if (reg.stale || reg.epoch !== consentEpoch) {
        warnDiagnostic({ level: "warn", kind: "consent", disposition: "consent-verdict-ignored", reason: "the Edge answered in after the page refused consent — the refusal stands" });
        return;
      }
      consentRef.analytics_storage = "granted";
      if (reg.vector && reg.vector.personalization) consentRef.personalization = reg.vector.personalization;
    } else {
      consentRef.analytics_storage = "denied";
      consentRef.personalization = "denied";
      uninstallClicks.clear();
      addOptOutGeneration();
    }
    host.reconsider();
  };
  // The exempt response: the verdict (only from the latest registration's answer) is applied first, then only the consent
  // cookie entry is relayed, whatever the verdict, so the stripped request's fresh ECID never replaces the visitor's.
  const relayConsentOnly = (rawBody) => {
    let parsed;
    try { parsed = JSON.parse(rawBody); } catch { return rawBody; }
    if (!parsed || !Array.isArray(parsed.handle)) return rawBody;
    const handle = parsed.handle
      .filter((h) => !(h && h.type === "identity:result"))
      .map((h) => (h && h.type === "state:store" && Array.isArray(h.payload) ? { ...h, payload: h.payload.filter((e) => e && typeof e.key === "string" && /^kndctr_.+_consent$/.test(e.key)) } : h));
    return JSON.stringify({ ...parsed, handle });
  };
  const finishEdgeResponse = (req, rawBody) => {
    let sentConsent;
    try { sentConsent = JSON.parse(req.body).consent; } catch { sentConsent = undefined; }
    const at = edgeRegs.findIndex((x) => x.key === canon(sentConsent));
    let parsed;
    try { parsed = JSON.parse(rawBody); } catch { parsed = null; }
    if (at >= 0) {
      const reg = edgeRegs[at];
      for (const [k, h] of entryHashes(reg.array)) savedHashes.set(k, h);
      const latest = at === edgeRegs.length - 1;
      edgeRegs = edgeRegs.slice(at + 1);
      syncEdgeRegs();
      if (latest) {
        const verdict = readEdgeVerdict(parsed);
        if (verdict) applyEdgeVerdict(reg, verdict);
        else warnDiagnostic({ level: "warn", kind: "consent", disposition: "consent-verdict-missing", reason: "the Edge answered without a consent cookie entry — consent stays pending, events stay held" });
      }
    }
    return relayConsentOnly(rawBody);
  };

  const caps = {
    egress: {
      // The ADR-0010 capability's orchestrator-side implementation: the REAL
      // main-thread fetch (ADR-0004). The host runs the endpoint/consent/config
      // gates BEFORE calling this, so a held interact never reaches the network.
      // 064-34: the host's own timeout answered the chamber while this request was still pending, so Alloy saw a failure
      // and may resend: restore the generation now (once; a late failure of the same request then restores nothing).
      onTimeout(req) { restoreOnTimeout.get(req)?.(); },
      async dispatch(req) {
        const matchedGeneration = retireOptOutGenerations(req.body);
        let restored = false;
        const restoreOnce = () => { if (restored) return; restored = true; restoreAfterFailure(matchedGeneration); };
        if (matchedGeneration) restoreOnTimeout.set(req, restoreOnce);
        const watch = redirectWatches.size ? [...redirectWatches].find((w) => w.matches(req.body)) : undefined;
        if (watch) redirectWatches.delete(watch);
        // 064-18 (AC1/AC3): the seam-sanitized transport init (cache / credentials / referrerPolicy /
        // keepalive) is applied, and every response header the page can read is handed back
        // (`x-adobe-edge` and `Retry-After` drive Alloy's edge-cluster state and retry delay).
        let res;
        try {
          const sent = fetch(req.url, { method: req.method || "POST", headers: req.headers || {}, body: req.body, ...(req.init || {}) });
          // The display's own watch resolves at issue only for a keepalive request, which the browser may finish after the navigation; any other waits for its answer (bounded by the renderer's timer). No claim that a started plain request survives the navigation.
          if (watch && req.init && req.init.keepalive === true) watch.issued();
          res = await sent;
          if (watch) watch.issued();
        } catch (e) {
          if (watch) watch.failed(e);
          restoreOnce();
          edgeRequestFailed(req, "the request threw");
          throw e;
        }
        // Any rejection after the answer (body read, headers, view cache) is also a failure Alloy never stores.
        try {
          if (res.ok === false) { restoreOnce(); edgeRequestFailed(req, `HTTP ${res.status}`); }
          if (watch && res.ok === false) watch.failed(new Error(`HTTP ${res.status}`));
          const body = typeof res.text === "function" ? await res.text() : "";
          const headers = {};
          if (res.headers && typeof res.headers.forEach === "function") res.headers.forEach((v, k) => { headers[k] = v; });
          if (!headers["content-type"]) headers["content-type"] = "application/json";
          if (res.ok !== false) cacheViewPropositions(req.body, body);
          // Whatever the status, only the consent entry leaves an exempt response; only an OK one is a verdict.
          if (req.edgeConsent) return { status: res.status, statusText: res.statusText, headers, body: res.ok !== false ? finishEdgeResponse(req, body) : relayConsentOnly(body) };
          return { status: res.status, statusText: res.statusText, headers, body };
        } catch (e) {
          restoreOnce();
          edgeRequestFailed(req, "the request threw");
          throw e;
        }
      },
    },
    cookies: {
      // The chamber's async cookie write-back (the server-assigned ECID). `reconciled` is the plain-http-safe form
      // (Domain/Secure/SameSite dropped); `withAttrs` adds only the allowlisted server-given SameSite/Secure
      // (bug 010, owner decision A). The form is chosen up front by isSecureContext: a non-secure origin always
      // gets the safe form, so an updated value or an opt-out is never skipped by a rejected attribute write.
      reconcile: (reconciled, withAttrs) => writeBackCookie(reconciled, withAttrs),
    },
    storage: {
      // 067-12: the chamber's storage write-back, already filtered by the host seam against the
      // grant. A null value is a removal. The page Storage self-guards (quota, SecurityError).
      reconcile: (area, key, value) => {
        try {
          const store = pageStorage()[area];
          if (!store) return;
          if (value === null) store.removeItem(key); else store.setItem(key, value);
        } catch (e) { /* storage self-guards */ }
      },
    },
  };

  // 033-03: decisions-as-data delivery (Target personalization) — wired onto caps.decisions
  // by wireAlloyDecisions (see its docstring for the fill + exposure + never-lazily-reserve
  // invariant); data-only (071-20) when personalization is not configured (see below).
  const diagnose = typeof opts.onDiagnostic === "function" ? opts.onDiagnostic : decisionDiagnostic;
  const reserved = reservedPlacements && typeof reservedPlacements === "object" ? reservedPlacements : {};
  // Personalization is CONFIGURED when the alloy entry declared `placements`, reserve handles were
  // handed off, or `onDecisions` was supplied. Configured boots render, fill and report exposure on rendering calls (explicit per-call `renderDecisions:true`), automatic capture and out-of-event deliveries (071-28). Residual B: deliveries answering a direct renderless notification (no event context) fall back to the boot default.
  // 071-20 (supersedes 033-03 arch #3): an analytics-only boot also wires caps.decisions, data-only
  // (no reserved handles, never renders, no per-decision diagnostics), so the real decisions reach
  // the `sendEvent` result as stock's do. Rendering there is an owner Open decision (gap-register).
  // The mis-wire case (placements CONFIGURED but the eager reserve skipped) still drops+diagnoses (AC3) when the call renders.
  const personalizationConfigured =
    (Array.isArray(opts.placements) && opts.placements.length > 0) || Object.keys(reserved).length > 0 || typeof opts.onDecisions === "function";
  // 064-20 (B4): the host-side personalization surface. Rendering, prehiding and click collection run on
  // the main thread (ADR-0014); every notification they produce goes through the same mediated `enqueue`.
  // 064-24: a redirect proposition's display notification (documentUnloading) goes out before it navigates;
  // `redirectWatches` sees it leave through the main-thread dispatch below.
  const redirectWatches = new Set();
  let redirectDisplay = () => Promise.resolve({ sent: false, reason: "not wired" });
  const renderer = createPropositionRenderer({ diagnose, redirectDisplay: (displayed) => redirectDisplay(displayed), navigationGate: () => navigationGate(), redirectTimeoutMs: opts.redirectDisplayTimeoutMs, autoCollectPropositionInteractions: opts.autoCollectPropositionInteractions });
  // 064-23: the SPA view cache and the event in flight (events run one at a time through the pump below).
  const viewCache = createViewCache();
  let currentEvent = null;
  // 071-32: display propositions a direct `sendDisplayEvent:false` call held back; the next direct `includeRenderedPropositions:true` event carries them once.
  let heldDisplays = [];
  const displayKey = (p) => `${p && p.id}|${p && p.scope}`;
  const holdDisplayed = (displayed) => {
    const keys = new Set(displayed.map(displayKey));
    heldDisplays = [...heldDisplays.filter((p) => !keys.has(displayKey(p))), ...displayed];
  };
  // 071-18: the in-flight event's `activation:pull` payloads (stock's `destinations`), folded as data before any render path.
  let destSlot = null;
  // The Edge answer carries every view's propositions, but the chamber's Alloy hands back only the page-wide
  // and current-view ones; the main thread reads the rest here, off the response it already relays.
  const viewPropositionsOf = (handles) => {
    const found = [];
    for (const h of Array.isArray(handles) ? handles : []) {
      if (h && h.type === "personalization:decisions" && Array.isArray(h.payload)) found.push(...h.payload.filter(isViewProposition));
    }
    return found;
  };
  const cacheViewPropositions = (requestBody, responseBody) => {
    try {
      const asked = JSON.parse(requestBody);
      if (!(asked && asked.events && asked.events.some((ev) => ev && ev.query && ev.query.personalization))) return;
      viewCache.store(viewPropositionsOf(JSON.parse(responseBody).handle));
    } catch (e) { /* not a personalization exchange */ }
  };
  // 064-28: stock's `applyResponse` runs the personalization `onBeforeEvent`, so an applied response warms the view cache
  // (and initializes it, even with nothing view-scoped in it) exactly as a fetched one does.
  // 064-29: it merges into the cache but is not the "latest" fetched storage a named view is answered from.
  const cacheAppliedResponse = (responseBody) => {
    viewCache.store(viewPropositionsOf(responseBody && responseBody.handle), { fetched: false });
  };
  // Bug 009: `onBeforeLinkClickSend` runs on the main thread (link-click.js), so the chamber's `getLibraryInfo` reports Alloy's default
  // for it; report the page's function as stock does. A boot-option `onBeforeEventSend` is never forwarded (warned above), so it is
  // not reported; the bridge reports the one set through `alloy("configure")`. Nested `filterClickDetails` is not a stock top-level entry.
  const withPageFunctionConfigs = (result) => withConfigFunctionText(result, { onBeforeLinkClickSend: opts.onBeforeLinkClickSend });
  const commands = createHostCommandEntry({ worker, renderer, onApplyResponse: cacheAppliedResponse, diagnose });
  // 064-29: stock runs its commands in call order, so a push enqueued while an `applyResponse` is still in flight waits for it.
  const applyInFlight = new Set();
  let appliesIssued = 0;
  const rulesetSubscribers = new Set();
  // 071-13: the latest ruleset emission of THIS handle (null until the first), replayed once to each later subscriber; terminal on dispose.
  let rulesetLatest = null;
  let rulesetDisposed = false;
  // 071-15: stock's `collectEvent(type, propositions)`, one per handle. It rides the same queue, seal and consent hold as `sendEvent`.
  const COLLECT_TYPES = ["display", "interact", "trigger", "dismiss", "suppressDisplay"];
  const collectSeen = new Set();
  const collectEvent = (type, propositions = []) => {
    if (!COLLECT_TYPES.includes(type) || !Array.isArray(propositions)) return Promise.resolve();
    const inCall = new Set();
    const meta = [];
    // Stock's forEach destructures every present element (a null one throws synchronously, a hole is skipped) and keys with join, so undefined, null and "" share a key.
    propositions.forEach(({ id, scope, scopeDetails }) => {
      const key = [type, id].join("-");
      const dupCall = inCall.has(key);
      const dupSession = collectSeen.has(key);
      inCall.add(key);
      collectSeen.add(key);
      if (dupCall || (dupSession && type !== "interact" && type !== "dismiss")) return;
      meta.push({ id, scope, scopeDetails });
    });
    if (!meta.length) return Promise.resolve();
    if (disposed) return Promise.resolve({});
    return sendOne({
      xdm: {
        eventType: `decisioning.proposition${type[0].toUpperCase()}${type.slice(1)}`,
        _experience: { decisioning: { propositions: meta, propositionEventType: { [type]: 1 } } },
      },
      documentUnloading: true,
    }, { page: true });
  };
  const callRulesetSubscriber = (sub, propositions) => {
    const matched = [];
    for (const proposition of propositions) {
      const items = (proposition.items || []).filter((i) => !sub.schemas || sub.schemas.includes(i.schema));
      if (!items.length || (sub.surfaces && !sub.surfaces.includes(proposition.scope))) continue;
      matched.push({ ...proposition, items });
    }
    // A zero-survivor call is intentional (071-12): stock calls the callback with an empty list.
    try { sub.callback({ propositions: matched }, collectEvent); } catch (e) {
      let reason;
      try { reason = String(e && e.message || e); } catch (_) { reason = "a subscriber threw a value that cannot be stringified"; }
      diagnose({ level: "warn", kind: "decisions", disposition: "sink-threw", reason });
      return { threw: true, error: e };
    }
    return { threw: false };
  };
  const deliveries = createDeliveryTracker();
  // 064-32 (ADR-0066): a redirect navigates after its display is sent. A push the page makes right after awaiting the apply is on its way
  // through the worker, and stock has already put its request on the wire, so the navigation waits for each such entry to settle. An entry
  // retires on its own settlement only: the chamber's result or fatal (which follow the requests the event reserved on the bridge), a consent-ring
  // drop, or dispose. No request is credited to an entry. An entry that never settles (a fetch the core parked for consent, a lost result)
  // is released by the cap below, with no egress and no synthetic response.
  const pendingIssue = new Set();
  const NAVIGATION_GATE_MS = 250;
  const navigationGate = () => new Promise((resolve) => {
    setTimeout(() => {
      if (!pendingIssue.size) { resolve(); return; }
      const done = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(done, NAVIGATION_GATE_MS);
      Promise.all([...pendingIssue].map((e) => e.issued)).then(done);
    }, 0);
  });
  let notifyDisplayed = () => {};
  const personalization = {
    track: (run) => { deliveries.track(run); },
    decided: (propositions, displayed, viewName, ctx) => {
      if (typeof opts.onDecisions === "function" && propositions.length) {
        try { opts.onDecisions(propositions); } catch (e) { let reason;
      try { reason = String(e && e.message || e); } catch (_) { reason = "a subscriber threw a value that cannot be stringified"; }
      diagnose({ level: "warn", kind: "decisions", disposition: "sink-threw", reason }); }
      }
      if (displayed.length) { if (ctx && ctx.holdDisplay) holdDisplayed(displayed); else notifyDisplayed(displayed, viewName); }
    },
    rulesetItems: (propositions) => {
      if (rulesetDisposed) return { threw: false };
      rulesetLatest = [...propositions];
      // A snapshot of the ACTIVE subscribers: one removed mid-pass is still called once, one added mid-pass waits for its own deferred replay.
      for (const sub of [...rulesetSubscribers]) {
        if (rulesetDisposed) return { threw: false };
        // Stock's emit has no catch: a throw skips the later subscribers of this emission and is handed back to be surfaced.
        const result = callRulesetSubscriber(sub, propositions);
        if (result.threw) return result;
      }
      return { threw: false };
    },
  };
  wireAlloyDecisions({ caps, reserved: personalizationConfigured ? reserved : {}, diagnose, compositeEmit, renderer, personalization, renderDecisions: personalizationConfigured ? opts.renderDecisions : false, unconfigured: !personalizationConfigured, viewCache, getContext: () => currentEvent });
  // 071-18: `destinations` entries are result data, never decisions: fold them into the event's slot synchronously and
  // hand everything else to the decisions sink (071-20: wired on every boot; data-only when personalization is unconfigured).
  {
    const decisionsSink = caps.decisions;
    const isDestination = (e) => !!e && typeof e === "object" && e.channel === "destinations";
    caps.decisions = {
      deliver: (entries) => {
        // Unconfigured boots ignore a non-array payload so it never reaches deliverBody (deliverRulesetEntries would throw); configured boots keep the base routing (a tracked, handled rejection).
        if (!Array.isArray(entries)) return personalizationConfigured ? decisionsSink.deliver(entries) : undefined;
        const rest = [];
        for (const e of entries) {
          if (!isDestination(e)) rest.push(e);
          else if (destSlot) destSlot.items.push(e.content);
        }
        if (!rest.length) return Promise.resolve();
        return decisionsSink.deliver(rest);
      },
    };
  }
  // Stock prehiding (071-116): hide when a rendering event is sent (not at boot), reveal after the first response (or on failure / backstop).
  let removePrehiding = null;
  let prehidingTimer = null;
  const beginPrehiding = () => {
    if (removePrehiding || typeof document === "undefined") return;
    removePrehiding = applyPrehidingStyle(document, opts.prehidingStyle);
    if (typeof opts.prehidingStyle === "string" && opts.prehidingStyle) {
      prehidingTimer = setTimeout(endPrehiding, Number.isFinite(opts.prehidingTimeoutMs) ? opts.prehidingTimeoutMs : 3000);
    }
  };
  const endPrehiding = () => {
    if (prehidingTimer) { clearTimeout(prehidingTimer); prehidingTimer = null; }
    if (removePrehiding) { removePrehiding(); removePrehiding = null; }
  };

  // 064-27: the stock storage set for this org (consent-hash keys carry the org id).
  const stockStorage = alloyStorageGrant(orgId, { personalizationStorageEnabled });
  // 071-10: the click collector's own opt-in key. The chamber grant, seed and write-back never see it, so it is split out of the narrowing.
  const clickKey = opts.clickCollection && opts.clickCollection.sessionStorageEnabled === true && opts.clickCollection.eventGroupingEnabled === true ? alloyClickDataKey(orgId) : null;
  let chamberNarrowing = storageGrantNarrowing;
  let clickGranted = !!clickKey;
  if (clickKey && storageGrantNarrowing && typeof storageGrantNarrowing === "object" && Array.isArray(storageGrantNarrowing.sessionStorage)) {
    clickGranted = storageGrantNarrowing.sessionStorage.includes(clickKey);
    chamberNarrowing = { ...storageGrantNarrowing, sessionStorage: storageGrantNarrowing.sessionStorage.filter((k) => k !== clickKey) };
  }
  const host = createWrappedSdkHost({
    chamber,
    caps,
    // spec 028: thread the inspector's diagnostic sink onto THIS seam — critically,
    // config-integrity emits from createWrappedSdkHost ALONE (collector.js's three-seam
    // note), so an alloy boot that only wired createAirlock would leave the inspector
    // blind to re-tenant holds. Pass `opts.onDiagnostic` DIRECTLY, not the `diagnose`
    // wrapper above (which defaults to decisionDiagnostic): absent -> the host keeps its
    // own console fallback, so back-compat is byte-exact.
    onDiagnostic: opts.onDiagnostic,
    // ADR-0011 / spec 015 — the TRUSTED config-integrity TENANT pin. A cross-origin/untrusted
    // adopter bundle (ADR-0016) can re-`configure` alloy or craft its own interact fetch to an
    // ATTACKER's Adobe org; the seam pins the tenant to the host-owned datastream (`configId` on
    // adobedc.demdex.net — the live Edge routes by it, 013-03) and HOLDS (fail-closed) any
    // re-tenant. The pin is chamber-immutable (built here, on main), not chamber-supplied.
    configIntegrity: {
      pinnedHost: hostOf(ALLOY_INTERACT_ENDPOINT),
      // 064-18: the same tenant pin on the Adobe edge domain and, when set, the first-party edge domain.
      extraHosts: ["edge.adobedc.net", ...(edgeDomainHost ? [edgeDomainHost] : [])],
      tenantKey: "configId",
      pinnedTenant: resolvedDatastreamId,
      disposition: "hold",
    },
    // ADR-0006 / spec 016 — the host-owned endpoint CEILING. Since 064-18 it is the stock Edge and
    // demdex endpoints (incl. the location-hint path) plus the first-party edge domain, when set; any
    // other destination is HELD and surfaced. ID-sync image loads (cm/dd and dpm /ibs: both admitted, the latter via the ADR-0068 {id} entry) go through the seam.
    endpointCeiling: [...stockEndpointsForBasePath(basePath), ...(edgeDomainHost ? allowlistForEdgeDomain(edgeDomainHost, basePath) : [])],
    knownHandleTypes: ALLOY_KNOWN_HANDLE_TYPES,
    consent: consentRef,
    // 020-02: the TRUSTED strict seam gate; 067-03: on unless the hold is explicitly off.
    egressPurposes: consentRef ? ALLOY_EGRESS_PURPOSES : [],
    consentHold,
    flushOnGrant: true,
    consentOptOut: ALLOY_CONSENT_OPT_OUT,
    consentEdge: ALLOY_CONSENT_EDGE,
    payloadDenylist,
    payloadDenylistOverride,
    // spec 035-01 AC2/AC3 — the WRITE-side name-scope + validation gate, wired to
    // the SAME ALLOY_COOKIE_NAMES the READ-side seed filter uses (above) — one
    // source of truth, both enforcement seams.
    grantedCookieNames: cookieNames,
    // 067-05: the default grant IS the stock set above; a site may narrow it (never widen),
    // and a denied storage purpose blocks the write-back of the cookies it governs.
    cookieGrantNarrowing,
    cookiePurposes: alloyCookiePurposes(targetMigrationEnabled),
    // 067-12: the storage twin: stock set by area (064-27), opt-in narrowing,
    // and the storage-purpose write denial.
    grantedStorage: stockStorage.names,
    storageGrantNarrowing: chamberNarrowing,
    storagePurposes: stockStorage.purposes,
  });

  // spec 034-02: derive the decision scope set the connector requests on the interact
  // from the declared `placements[].scope` (+ any handed-off reserved scopes, for a
  // standalone bootAlloy given only reservedPlacements), deduped + order-preserving.
  // EMPTY → the interact carries NO `decisionScopes` (alloy's `__view__` default,
  // byte-unchanged, 033-02/033-03). The host maps each returned decision back to its box
  // by scope (wireAlloyDecisions.deliver).
  const decisionScopes = deriveDecisionScopes(opts.placements, reserved);

  // Boot the chamber: the adopter-supplied bundleUrl + the alloy config + the consent
  // vector (the chamber's in-chamber setConsent delegate reads it). The seed cookie is
  // this origin's jar (guarded — a node/SSR boot has no document), SCOPED (spec 035-01
  // AC1, ADR-0006 default-deny) to ONLY alloy's declared ALLOY_COOKIE_NAMES BEFORE it
  // crosses into the untrusted chamber — so createSyncCookieCache is seeded with
  // nothing the connector didn't declare, and a chamber read can never surface a
  // foreign cookie (closes the live whole-jar READ leak).
  const config = structuredClone( { datastreamId: resolvedDatastreamId, orgId, context, ...(edgeDomainHost ? { edgeDomain: edgeDomainHost } : {}), ...(edgeBasePath !== undefined ? { edgeBasePath } : {}), ...(defaultConsent !== undefined ? { defaultConsent } : {}), ...(typeof thirdPartyCookiesEnabled === "boolean" ? { thirdPartyCookiesEnabled } : {}), ...(targetMigrationEnabled === true ? { targetMigrationEnabled } : {}), ...(personalizationStorageEnabled === true ? { personalizationStorageEnabled } : {}), ...(typeof clickCollectionEnabled === "boolean" ? { clickCollectionEnabled } : {}), ...(typeof opts.downloadLinkQualifier === "string" ? { downloadLinkQualifier: opts.downloadLinkQualifier } : {}), ...pageClickData(opts.clickCollection), ...(minimalXdm ? { minimalXdm: true } : {}), ...(decisionScopes.length ? { decisionScopes } : {}) });
  // ADR-0074: the page values exactly as set, for the file-vs-page equality check (the config above carries the normalised edgeDomain).
  const pageRaw = {
    ...(edgeDomain == null ? {} : { edgeDomain: String(edgeDomain) }),
    ...(edgeBasePath !== undefined ? { edgeBasePath } : {}),
    ...(edgeConfigOverrides !== undefined ? { edgeConfigOverrides } : {}),
  };
  const rawSeedCookie = (typeof document !== "undefined" && document.cookie) || "";
  const seedCookie = scopeSeedCookies(rawSeedCookie, resolveCookieGrant(cookieNames, cookieGrantNarrowing).names);
  // 067-08 (ADR-0062 point 2): feed Alloy's listed `context` groups from the stock-context
  // channel. Collected here at boot (before `init`, so the chamber has it before `configure`)
  // and again, deduped, ahead of each queued event, inside the queue and never in a capture
  // handler (ADR-0002). The credentials denylist (and `payloadDenylist`) governs it.
  const stockGroups = context;
  const stockOverride = resolveDenylist(payloadDenylistOverride);
  const stockBuiltin = stockOverride.overridden ? stockOverride.list : DEFAULT_DENYLIST;
  let stockFingerprint = null;
  const sendStockContext = () => {
    // `web` is always collected for the host identity the cookie scope needs; when the site did not
    // list it, only those four fields cross, never the URL or title. The referrer crosses too, but
    // only when the site listed `oneTimeAnalyticsReferrer` (SR-30.6).
    const withHost = stockGroups.includes("web") ? stockGroups : [...stockGroups, "web"];
    const collected = collectStockContext({ groups: withHost, denylist: payloadDenylist, builtin: stockBuiltin });
    if (!stockGroups.includes("web") && collected.web) {
      const keep = ["origin", "protocol", "host", "hostname", ...(stockGroups.includes("oneTimeAnalyticsReferrer") ? ["referrer"] : [])];
      collected.web = Object.fromEntries(keep.filter((k) => k in collected.web).map((k) => [k, collected.web[k]]));
    }
    if (!Object.values(collected).some((r) => r && Object.keys(r).length)) return;
    const fp = stockContextFingerprint(collected);
    if (fp === stockFingerprint) return;
    stockFingerprint = fp;
    worker.postMessage({ type: STOCK_CONTEXT_MESSAGE, context: collected });
  };
  sendStockContext();
  // 067-12: the storage seed crosses the same way, ONLY when a storage grant is in force; a boot
  // that declares none posts the exact init message it always did.
  const storageGrant = resolveStorageGrant(stockStorage.names, chamberNarrowing);
  const storageSeed = storageGrant.active ? scopeSeedStorage(pageStorage(), storageGrant.areas) : null;
  // OD-C57-8 (ADR-0070): the consent-hash keys the chamber persists (Adobe 2.0 and 1.0, OD-C57-7) are seeded back at boot, so a returning
  // visitor's identical repeat of an Adobe 1.0-only setConsent resolves `{}` like stock's stored-hash check instead of resetting the seal to
  // pending with no Edge answer to come. Stock clears its hash store without both its identity and consent cookies, so the seed holds only with them.
  const storedConsentHashes = new Map();
  // Stock's gate also parses the stored consent: it needs a `general` entry (`general=in|out`), not just a cookie.
  if (storageSeed && /(?:^|;\s*)kndctr_[^=;]+_identity=/.test(seedCookie || "") && /(?:^|;\s*)kndctr_[^=;]+_consent=(?:[^;]*?&)?general=(?:in|out)(?:&|;|$)/.test(seedCookie || "")) {
    for (const [name, value] of Object.entries(storageSeed.localStorage)) {
      const m = /\.consentHashes\.(.+)$/.exec(name);
      if (m) storedConsentHashes.set(m[1], value);
    }
  }
  // Stock's hash of one consent entry: FNV-1a (32-bit, lowercase hex) over the key-sorted JSON of the entry without `standard` and `version`.
  const stockConsentHash = (c) => {
    const { standard: _s, version: _v, ...rest } = c;
    let t = 2166136261;
    for (const b of new TextEncoder().encode(canon(rest))) { t ^= b; t = Math.imul(t, 16777619); }
    return (t >>> 0).toString(16).padStart(8, "0");
  };
  // OD-C57-9 (allowlist, review v3 B3): an entry is an explicit grant only as Adobe 1.0 `general: "in"` or Adobe 2.0 whose every `val` is "y".
  const isExplicitGrant = (c) => {
    if (!c || typeof c !== "object" || !c.value || typeof c.value !== "object") return false;
    if (c.standard === "Adobe" && c.version === "1.0") return c.value.general === "in";
    if (c.standard === "Adobe" && c.version === "2.0") {
      const vals = Object.values(c.value);
      return vals.length > 0 && vals.every((v) => v && v.val === "y");
    }
    return false;
  };
  const adoptStoredHashes = (array) => {
    // The saved hashes and cookies are chamber-writable, so they only ever skip a call made wholly of explicit grants. Any other entry
    // (a refusal, pending, another standard) sends the whole call down the normal path to the seal, adopting nothing.
    if (!Array.isArray(array) || !array.every(isExplicitGrant)) return;
    for (const c of array) {
      const k = `${c.standard}.${c.version}`;
      if (sentHashes.has(k) || storedConsentHashes.get(k) !== stockConsentHash(c)) continue;
      sentHashes.set(k, canon(c));
      savedHashes.set(k, canon(c));
    }
  };
  // 068-03: the consent value Alloy's refusal request carries on the wire, registered so the
  // host forwards an opt-out only when it matches.
  // 064-33: while a page object is posted to the chamber, it is registered too (the vector-shaped consent
  // stays registered for the chamber's one retry after Alloy rejects the object).
  // 064-34: each update adds a generation instead of replacing the last, so a request still in flight for an
  // update a newer one superseded keeps its registration. Every value is one the page itself gave, and the host
  // forwards an opt-out only while consent is denied, so a stale value cannot widen what leaves.
  // Lifetime is request-correlated: Alloy runs setConsent through a serialized task queue and sends a request only
  // when the consent differs from the last one it stored, so a request leaving means its update is settled (an object
  // Alloy rejects sends none; the chamber's vector retry is then the request). When a request leaves, the oldest
  // generation holding its value and every older one are consumed, so a value already sent is held when replayed.
  // A page that gives the same update twice in a row adds no generation, even after the first was consumed
  // (Alloy sends no request for it). Alloy stores a consent only once its request succeeds, so when a request fails
  // (network error, non-ok answer, or any throw reading the answer) the generation it consumed is put back: Alloy's own fallback to its other host
  // and the page's identical repeat both send the same consent again and match it. A failed request for an older
  // update restores only its own generation and leaves a newer one untouched; the host's own timeout (core 068-04, `caps.egress.onTimeout`) restores it the same way, once per request. No timer of ours, no cap;
  // only updates whose request never left linger, and the next request matching a later generation clears them.
  // A value no update produced is in no generation, so it is held as before.
  let pageConsentObject = null;
  let optOutGenerations = [];
  let lastUpdateKey = null; // survives consumption: Alloy stores the last consent it sent and sends nothing for a repeat
  // 071-52 (ADR-0062 amendment): the page-validated identity maps (wire form, oldest first) registered beside a generation's page object.
  // A same-consent repeat appends to the generation `lastUpdateKey` last produced, even once it was consumed: a failed request restores that very
  // object, and stock then sends the later map's queued task.
  const genMaps = new WeakMap();
  let lastGeneration = null;
  let pendingIdentityMap = null;
  const registerOptOutConsent = () => {
    const values = [];
    const companions = [];
    for (const g of optOutGenerations) {
      const maps = genMaps.get(g) || [];
      g.forEach((v, i) => { values.push(v); companions.push(i === 0 && g.length === 2 && maps.length ? { identityMap: maps } : null); });
    }
    host.expectOptOutConsent(values, companions);
  };
  // Key-order-free, like the host's own comparison, so a re-serialised value still matches.
  const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const addOptOutGeneration = () => {
    const values = consentRef ? [...(pageConsentObject ? [pageConsentObject] : []), shapeAlloyConsent(consentRef).consent] : [];
    const key = canon(values);
    const map = pendingIdentityMap;
    pendingIdentityMap = null;
    if (key === lastUpdateKey) {
      if (map && lastGeneration) {
        const maps = genMaps.get(lastGeneration) || [];
        if (!maps.some((x) => canon(x) === canon(map))) maps.push(map);
        genMaps.set(lastGeneration, maps);
        if (optOutGenerations.includes(lastGeneration)) registerOptOutConsent();
      }
      return;
    }
    lastUpdateKey = key;
    lastGeneration = values;
    genMaps.set(values, map ? [map] : []);
    optOutGenerations.push(values);
    registerOptOutConsent();
  };
  const retireOptOutGenerations = (body) => {
    if (!optOutGenerations.length || typeof body !== "string") return null;
    let sent;
    let sentMap;
    try { const parsed = JSON.parse(body); sent = parsed.consent; sentMap = parsed.identityMap; } catch { return null; }
    if (sent === undefined) return null;
    const want = canon(sent);
    const matching = [];
    optOutGenerations.forEach((g, i) => { if (g.some((v) => canon(v) === want)) matching.push(i); });
    if (!matching.length) return null;
    // The seal forwards the maximal (ties: newest) registered map the request's map contains; retire the generation that holds it, so an
    // Alloy-added ECID on the wire still pairs. With no such map, the oldest holder of the value, as before.
    let at = matching[0];
    if (sentMap && typeof sentMap === "object") {
      const entries = matching.flatMap((i) => (genMaps.get(optOutGenerations[i]) || []).map((m) => ({ i, m })));
      const chosen = pickContained(entries.map((e) => e.m), sentMap);
      if (chosen !== undefined) at = entries.filter((e) => e.m === chosen).pop().i;
    }
    const matched = optOutGenerations[at];
    optOutGenerations = optOutGenerations.slice(at + 1);
    registerOptOutConsent();
    return matched;
  };
  // The request failed, so Alloy stored nothing and sends the same consent again: put its generation back (oldest, by identity).
  const restoreAfterFailure = (matched) => {
    if (!matched || optOutGenerations.includes(matched)) return;
    optOutGenerations.unshift(matched);
    registerOptOutConsent();
  };
  const restoreOnTimeout = new WeakMap(); // request object -> its one-shot restore, for the host's timeout hook
  // Bug 011 / ADR-0071: the per-event `edgeConfigOverrides` that may cross, under the host's `allowEdgeConfigOverrides` only. A page cannot reach this
  // setting; everything not allowed is dropped and diagnosed (`unsupported-option`).
  const allowedEdgeConfigOverrides = (given, scope = "per-event") => {
    if (given === undefined || given === null) return undefined;
    const isObj = typeof given === "object" && !Array.isArray(given);
    const keys = isObj ? Object.keys(given) : [];
    if (!keys.length) return undefined;
    const allowed = allowEdgeConfigOverrides === true ? keys : Array.isArray(allowEdgeConfigOverrides) ? keys.filter((k) => allowEdgeConfigOverrides.includes(k)) : [];
    const dropped = keys.filter((k) => !allowed.includes(k));
    if (dropped.length) diagnose({ level: "warn", kind: "unsupported-option", option: "edgeConfigOverrides", reason: allowEdgeConfigOverrides === undefined ? `${scope} config overrides are host-owned: set the boot option allowEdgeConfigOverrides to carry them` : `${scope} config override keys not in the host's allowEdgeConfigOverrides were not carried: ${dropped.join(", ")}`, keys: dropped });
    if (!allowed.length) return undefined;
    const out = {};
    for (const k of allowed) {
      const v = given[k];
      // Stock omits an undefined value; a value that cannot be serialised is diagnosed, never thrown (it would strand the send).
      if (v === undefined) continue;
      let cloned;
      try { const text = JSON.stringify(v); cloned = text === undefined ? undefined : JSON.parse(text); } catch (_) { cloned = undefined; }
      if (cloned === undefined) { diagnose({ level: "warn", kind: "unsupported-option", option: "edgeConfigOverrides", reason: `the ${scope} config override "${k}" is not serialisable and was not carried`, keys: [k] }); continue; }
      Object.defineProperty(out, k, { value: cloned, enumerable: true, writable: true, configurable: true });
    }
    return Object.keys(out).length ? out : undefined;
  };

  // 071-87 (ADR-0074 D3, ADR-0071): the configuration-level `edgeConfigOverrides` comes from page data only and is vetted like the per-event ones.
  const carriedConfigOverrides = allowedEdgeConfigOverrides(edgeConfigOverrides, "configuration-level");
  if (carriedConfigOverrides) config.edgeConfigOverrides = carriedConfigOverrides;
  addOptOutGeneration();
  const apex = probeApexDomain(resolveCookieGrant(cookieNames, cookieGrantNarrowing).narrowed ? resolveCookieGrant(cookieNames, cookieGrantNarrowing).names : null);
  host.init({ cookie: seedCookie, config, ...(Object.keys(pageRaw).length ? { pageRaw } : {}), ...(chamberEnvironment !== undefined ? { environment: chamberEnvironment } : {}), bundleUrl, consent: consentRef, ...(apex ? { apex } : {}), ...(storageSeed ? { storage: storageSeed } : {}) });
  // 071-94 (SR-27.2, ADR-0007 amendment, owner decision): with no page consent vector, a stored Alloy consent cookie
  // of `general=in` for the configured org opens the seam, as it does stock. Applied after `host.init` so the chamber still boots with the unchanged vector (seal-only, like an Edge verdict: Alloy sends no set-consent). Only `in` is read; everything else waits.
  if (consentRef && !consent && typeof document !== "undefined" && storedAlloyConsentIn(document.cookie, orgId)) {
    consentRef.analytics_storage = "granted";
    consentRef.personalization = "granted";
    consentInputWired = true;
  }

  // Serialize push/pushCritical through the single-slot driveEvent: events run one at a time
  // (the re-entry guard at wrapped-sdk-host.js is respected — one page event per host round-trip).
  // While consent is not granted the first event waits inside alloy's own pending queue, so the
  // rest wait here; that wait is bounded by 02's `MAX_HELD_BEACONS` (oldest waiting event dropped,
  // `disposition: "dropped"`). A granted consent is never capped.
  const waiting = [];
  let running = false;
  /** Per-event personalization context (064-23): the view it names, whether it renders, and the cache state when it started. */
  const eventContext = (event, cacheWarm, origin, coldQuery = false) => {
    if (isRenderlessNotification(event) && !coldQuery) return null;
    const prm = (event && event.params) || {};
    const xdm = prm.xdm || {};
    const name = xdm.web && xdm.web.webPageDetails && xdm.web.webPageDetails.viewName;
    const direct = origin === "direct";
    const click = origin === "click";
    return {
      viewName: typeof name === "string" && name ? name : undefined,
      // 071-28: a direct call renders (and fills reserved boxes) only on an explicit per-call `true`; automatic capture keeps the boot default.
      direct,
      click,
      render: direct ? prm.renderDecisions === true : typeof prm.renderDecisions === "boolean" ? prm.renderDecisions : opts.renderDecisions !== false,
      // A push that carries a personalization query fetches, and stock answers its named view from that fetch alone (064-29).
      warm: cacheWarm && !carriesQuery(prm),
      fetches: viewCache.fetchCount(),
      viewHandled: false,
      // 071-32: strict booleans on the call's own `personalization`; automatic capture never holds or attaches.
      holdDisplay: direct && !!prm.personalization && typeof prm.personalization === "object" && prm.personalization.sendDisplayEvent === false,
      attachHeld: direct && !!prm.personalization && typeof prm.personalization === "object" && prm.personalization.includeRenderedPropositions === true,
    };
  };
  /** Would stock's `sendEvent` for these params send a personalization query on a warm cache? The same rule the chamber applies (064-32). */
  const carriesQuery = carriesPersonalizationQuery;
  const withViewDisplay = async (event, viewName) => {
    const out = await renderer.render(viewCache.get(viewName));
    noteAttempts(currentEvent, out.propositions);
    if (currentEvent) currentEvent.warmResult = out.propositions;
    // A cached redirect leaves the page, so stock never sends the event that named the view (only the redirect's display).
    if (out.redirected) return null;
    if (!out.displayed.length) return event;
    if (currentEvent && currentEvent.holdDisplay) { holdDisplayed(out.displayed); return event; }
    return foldDisplayed(event, out.displayed);
  };
  /** Folds display propositions into the event's xdm (display = 1), skipping any already there by id and scope. */
  const foldDisplayed = (event, displayed) => {
    const xdm = event.params.xdm ? { ...event.params.xdm } : {};
    const have = (xdm._experience && xdm._experience.decisioning) || {};
    const present = new Set((have.propositions || []).map(displayKey));
    xdm._experience = { ...(xdm._experience || {}), decisioning: { ...have, propositions: [...(have.propositions || []), ...displayed.filter((p) => !present.has(displayKey(p)))], propositionEventType: { ...(have.propositionEventType || {}), display: 1 } } };
    return { ...event, params: { ...event.params, xdm } };
  };
  /** After an event settles: an answer that carried no decisions still gets the named view's display; a page view warms the cache. */
  const finishEvent = async (ctx) => {
    if (!ctx) return;
    if (ctx.render && ctx.viewName && !ctx.warm && !ctx.viewHandled && viewCache.fetchCount() > ctx.fetches) {
      const out = await renderer.render(viewCache.getLatest(ctx.viewName));
      ctx.collected = [...(ctx.collected || []), ...out.propositions];
      if (out.displayed.length) { if (ctx.holdDisplay) holdDisplayed(out.displayed); else notifyDisplayed(out.displayed, ctx.viewName); }
    }
  };
  /** 069-01: stock's sendEvent value for one settled event, from what its deliveries and the view cache produced on this thread. */
  const sendResult = (ctx, slot) => {
    const destinations = [...(slot ? slot.items : [])];
    if (!ctx) return { propositions: [], decisions: [], destinations };
    const seen = new Set();
    let list = [...(ctx.warmResult || []), ...(ctx.collected || [])];
    if (ctx.warm && ctx.viewName && !ctx.render) list = [...list, ...viewCache.get(ctx.viewName).map((p) => ({ ...p, renderAttempted: false }))];
    const propositions = list.filter((p) => { if (!p.id) return false; const k = `${p.id}|${p.scope}`; if (seen.has(k)) return false; seen.add(k); return true; });
    const decisions = propositions.filter((p) => p.renderAttempted === false).map(({ renderAttempted: _r, ...rest }) => rest);
    return { propositions, decisions, destinations };
  };
  const consentOpen = () => resolveConsent(consentRef, "analytics_storage") === "granted";
  /** Tells the connector (in the chamber) the host view cache is warm, so it adds no declared scopes: stock sends none for a call that passes none (064-29). */
  const withCacheHint = (event, cacheWarm, cacheCold = false, pageColdNotification = false) => {
    if (!event) return event;
    // Strip first: a page-supplied flag must never reach the connector, even on an event the host classes as a notification.
    const { viewCacheWarm: _ignored, viewCacheCold: _ignoredCold, ...params } = event.params || {};
    // 071-37: only a page-called display notification on a cold cache is marked, so stock's default query is sent for it.
    if (isNotificationDescriptor(event)) return pageColdNotification ? { ...event, params: { ...params, viewCacheCold: true } } : { ...event, params };
    return { ...event, params: cacheWarm ? { ...params, viewCacheWarm: true } : cacheCold ? { ...params, viewCacheCold: true } : params };
  };
  let wake = null;
  // 064-32: stock runs commands in call order, so a push is warm only for what was applied before it was called (or fetched by an earlier push);
  // an apply issued after it was queued must not warm it, even if that apply finishes first.
  // `calledWarm` is a function of the call's own history: the cache was initialized when it was called, or an apply that was in flight then has since succeeded. A failed apply warms nothing.
  const cacheWarmFor = (calledWarm) => (!!(calledWarm && calledWarm()) && viewCache.isInitialized()) || viewCache.fetchCount() > 0;
  // An apply issued after this call warmed the chamber's Alloy cache, but stock runs this call first, on a cold cache: the connector is told to query as that cold cache does.
  // 071-25: unless an earlier call's request already started the chamber Alloy's cache (stock sets `cacheUpdateCreatedAtLeastOnce` before the request, so a failed one still counts).
  const cacheColdFor = (warm, appliedAfterCall) => !warm && !cacheStartedByCall && !!(appliedAfterCall && appliedAfterCall());
  // 071-25: stock createComponent.js:58-85 starts the cache for any call whose request asks for personalization (`createViewCacheManager.js:51` sets the flag before the request), failed or not; authoring mode (:58-64) sends `enabled:false` and never does.
  // Read-only observation of the chamber's own request, before the seal; it can only suppress a cold hint, never warm the cache. A request seen with no page event running (a display, or none) is ignored.
  let cacheStartedByCall = false;
  let runningCall = null;
  const onChamberRequest = (e) => {
    const m = e && e.data;
    if (m && m.type === "intercepted-fetch" && runningCall) runningCall.requested = true;
    if (!m || m.type !== "intercepted-fetch" || !runningCall || typeof m.body !== "string") return;
    try {
      const asked = JSON.parse(m.body);
      if (asked && Array.isArray(asked.events) && asked.events.some((ev) => ev && ev.query && ev.query.personalization && typeof ev.query.personalization === "object" && ev.query.personalization.enabled !== false)) cacheStartedByCall = true;
    } catch (err) { /* not a personalization request */ }
  };
  const runEntry = async (entry) => {
    const { event, resolve, reject, gate, onSettled, calledWarm, appliedAfterCall, origin, clickToken, pageRec, pageCall, noApplyAtCall } = entry;
    const outerCall = runningCall;
    runningCall = entry.display ? null : entry;
    try { await runEntryBody({ event, resolve, reject, gate, onSettled, calledWarm, appliedAfterCall, origin, clickToken, pageRec, pageCall, noApplyAtCall }); } finally {
      runningCall = outerCall;
      if (entry.markIssued) entry.markIssued();
    }
  };
  // 071-90 E-17: Edge requests that really left the seal (a held or parked one is not counted); the consent call's own request is not an event's.
  const edgeSends = () => host.getState().mainDispatch.requests.filter((r) => !/\/privacy\/set-consent/.test(r.url)).length;
  const runEntryBody = async ({ event, resolve, reject, gate, onSettled, calledWarm, appliedAfterCall, origin, clickToken, pageRec, pageCall, noApplyAtCall }) => {
    if (gate) await drainDisplaysUntil(gate);
    const outerSlot = destSlot;
    const slot = { items: [] };
    destSlot = slot;
    const warm = cacheWarmFor(calledWarm);
    // 071-37/071-49: a page-called display notification on a cold cache makes stock's default query; its answer is collected, and rendered per the call's `renderDecisions`, like any event's.
    const coldNotification = !!pageCall && !!noApplyAtCall && isRenderlessNotification(event) && !warm && !cacheStartedByCall;
    const coldQuery = coldNotification && !(event.params && event.params.personalization && event.params.personalization.defaultPersonalizationEnabled === false);
    const notification = isRenderlessNotification(event) && !coldQuery;
    if (personalizationConfigured) currentEvent = eventContext(event, warm, origin, coldQuery);
    else {
      // 071-20: data-only context so the answer's decisions are collected; never renders and never reads the view cache.
      // 071-21: only an explicit per-call `renderDecisions:true` renders here; omitted, false and the boot option stay data-only.
      // 071-22: the real `warm` still applies so a warm view event returns the cached view as data (stock createViewChangeHandler.js:46-49).
      const explicit = !!event && !!event.params && event.params.renderDecisions === true;
      const base = eventContext(event, warm, origin, coldQuery);
      currentEvent = base ? (explicit ? base : { ...base, render: false }) : null;
    }
    const ctx = currentEvent;
    const self = runningCall;
    const sendsBefore = edgeSends();
    let attached = [];
    let failure;
    let driven;
    try {
      // Stock hides only inside a personalization fetch: a warm cache sends no request, an automatic link click (origin "click") never hides, and a page-set refusal skips the hide (stock showContainers).
      if (!notification && ctx && ctx.render && !ctx.warm && !ctx.click && !(consentRef && consentRef.analytics_storage === "denied")) beginPrehiding();
      sendStockContext();
      // 071-32: only what was held before this call is attached; a display this call holds joins the store afterwards.
      if (ctx && ctx.attachHeld) { attached = heldDisplays; heldDisplays = []; }
      let toSend = withCacheHint(event, warm, cacheColdFor(warm, appliedAfterCall), coldNotification);
      // A warm view cache answers a push naming a view without a request: render it and fold its display
      // notification into this event, as stock does.
      if (ctx && ctx.warm && ctx.viewName && ctx.render) toSend = await withViewDisplay(toSend, ctx.viewName);
      if (toSend && attached.length) toSend = foldDisplayed(toSend, attached);
      driven = toSend ? await host.driveEvent(toSend) : undefined;
      // 071-36 (ADR-0069): Alloy rejected the call's options, so stock never consumed the click; give it back (refused if anything moved since the take).
      const verdictRejected = !!(driven && driven.summary && driven.summary.validationRejected === true && Array.isArray(driven.summary.dropped) && driven.summary.dropped.length > 0);
      if (clickToken && verdictRejected) uninstallClicks.restore(clickToken);
      // 071-38: stock stores the page name only after validation, so a rejected call's name goes away; a validated one is final. Runs before the page's promise settles.
      if (pageRec && driven) { if (verdictRejected) rejectPageName(pageRec); else acceptPageName(pageRec); }
      resolve(driven);
    } catch (e) {
      failure = e;
      reject(e);
    } finally {
      // 071-38: a call with no verdict (a throw, nothing sent) keeps its name, but its record stops pinning the older chain; a no-op after a verdict.
      if (pageRec) acceptPageName(pageRec);
      // 071-32: held displays go back when nothing was sent for this call (rejected, dropped, or a redirect); once a request left they are spent.
      if (attached.length && !(self && self.requested) && (failure || !driven || (driven.summary && Array.isArray(driven.summary.dropped) && driven.summary.dropped.length))) { const now = new Set(heldDisplays.map(displayKey)); heldDisplays = [...attached.filter((p) => !now.has(displayKey(p))), ...heldDisplays]; }
      // The page's sendEvent promise must settle even when finishing the event throws.
      try {
        if (!notification) { await settleDeliveries(ctx); await finishEvent(ctx); endPrehiding(); }
      } catch (e) {
        // Rethrowing would end the pump and park every later event; the failure goes to the page's promise and a diagnostic.
        failure = failure || e;
        warnDiagnostic({ level: "warn", kind: "settle-failed", reason: `finishing an event failed (${String((e && e.message) || e)})` });
      } finally {
        currentEvent = null;
        destSlot = outerSlot;
        if (onSettled) onSettled(failure, driven, ctx, slot, edgeSends() > sendsBefore);
      }
    }
  };
  // Wait for the event's deliveries. A redirect display is tracked as a delivery (064-29) and queued behind this
  // event, so while waiting the pump sends any display queued at the front itself, or the wait could never end.
  const settleDeliveries = (ctx) => drainDisplaysUntil(deliveries.settled(), ctx);
  // Waits for `promise`, sending any front-queued display meanwhile: a display queued by a command (applyResponse)
  // that the head entry is gated on must not wait behind that gate (064-29).
  const drainDisplaysUntil = async (promise, ctx) => {
    let done = false;
    const all = promise.then(() => { done = true; });
    while (!done) {
      if (waiting.length && waiting[0].display) {
        await runEntry(waiting.shift());
        currentEvent = ctx || null;
        continue;
      }
      await Promise.race([all, new Promise((r) => { wake = r; })]);
      wake = null;
    }
  };
  const pump = async () => {
    if (running) return;
    running = true;
    while (waiting.length) await runEntry(waiting.shift());
    running = false;
  };
  // Stock Alloy remembers the last page name (`webPageDetails.name`) and reuses it as the link-click `activitymap.page`.
  // 071-38: one record per named call, linked newest-last. A rejected record is unlinked; a validated one cuts the older chain.
  let pageNameHead = null;
  const rejectPageName = (rec) => {
    if (rec.next) rec.next.prev = rec.prev;
    if (rec.prev) rec.prev.next = rec.next;
    if (pageNameHead === rec) pageNameHead = rec.prev;
    rec.prev = null;
    rec.next = null;
  };
  const acceptPageName = (rec) => {
    if (rec.prev) rec.prev.next = null;
    rec.prev = null;
  };
  const warnNoConsentInput = () => {
    if (consentRef && !consentInputWired && !noInputWarned) {
      noInputWarned = true;
      warnDiagnostic({
        level: "warn",
        kind: "consent",
        disposition: "held",
        purpose: ALLOY_EGRESS_PURPOSES.join(","),
        reason: "no consent input wired — events are held until consent is granted; pass `consent` or call setConsent (consentHold: false turns the hold off)",
      });
    }
  };
  // The name a call carries for the page record and the grouped click (a link-click event never takes either).
  const pageNameOf = (prm) => {
    const nm = prm && ((prm.xdm && prm.xdm.web && prm.xdm.web.webPageDetails && prm.xdm.web.webPageDetails.name) || prm.page_title);
    return nm && !(prm.xdm && /^web\.webinteraction\./.test(prm.xdm.eventType || "")) ? nm : undefined;
  };
  const enqueue = (event, { front = false, onDrop, onSettled, origin, pageCall = false } = {}) => {
    let clickToken;
    let pageRec;
    const prm = event && event.params;
    const nm = pageNameOf(prm);
    if (nm) {
      pageRec = { name: nm, prev: pageNameHead, next: null };
      if (pageNameHead) pageNameHead.next = pageRec;
      pageNameHead = pageRec;
      // 071-08: the grouped click link (if any) joins this named event once, before it enters the consent-held queue.
      const recalled = uninstallClicks.recall(event);
      event = recalled.event;
      clickToken = recalled.token;
    }
    warnNoConsentInput();
    const run = new Promise((resolve, reject) => {
      const applies = [...applyInFlight];
      const initializedAtCall = viewCache.isInitialized();
      const appliesAtCall = appliesIssued;
      const gated = !front && (!isNotificationDescriptor(event) || carriesQuery(event.params)) && applies.length;
      const entry = {
        event, resolve, reject, display: front, onDrop, onSettled, origin, clickToken, pageRec, pageCall,
        noApplyAtCall: applies.length === 0,
        calledWarm: () => initializedAtCall || applies.some((a) => a.ok),
        // Decided from the call order alone: an apply issued after this call has warmed the chamber's Alloy cache, but stock runs this push first, cold.
        appliedAfterCall: () => appliesIssued > appliesAtCall,
        gate: gated ? Promise.all(applies.map((a) => a.warmed)) : null,
      };
      if (!front) {
        entry.issued = new Promise((r) => { entry.markIssued = r; });
        pendingIssue.add(entry);
        entry.issued.then(() => pendingIssue.delete(entry));
      }
      if (front) waiting.unshift(entry); else waiting.push(entry);
      if (wake) wake();
      if (consentRef && !consentOpen()) {
        while (waiting.length > MAX_HELD_BEACONS) {
          // A redirect display (always at the front) is kept: the oldest held event goes instead (064-29); with only displays held, the oldest display.
          const at = waiting.findIndex((w) => !w.display);
          const dropped = waiting.splice(at < 0 ? waiting.length - 1 : at, 1)[0];
          dropped.resolve(undefined);
          if (dropped.markIssued) dropped.markIssued();
          if (dropped.pageRec) acceptPageName(dropped.pageRec);
          if (typeof dropped.onDrop === "function") dropped.onDrop();
          warnDiagnostic({
            level: "warn",
            kind: "consent",
            disposition: "dropped",
            purpose: ALLOY_EGRESS_PURPOSES.join(","),
            reason: `consent hold ring full (cap ${MAX_HELD_BEACONS}) — oldest held event dropped`,
          });
        }
      }
    });
    // Attach a handler so a per-event fatal is never an unhandled rejection (push discards it).
    run.catch(() => {});
    pump();
    return run;
  };
  // A merged click event is classed with the notifications (its eventType is the interact's), as it renders nothing of its own.
  // 064-32: a notification-shaped push that passes scopes, surfaces or an explicit default is a personalization query; stock treats it as any
  // other event, so its answer renders and reaches the page (the display/interact notifications without a query stay as they are).
  const isRenderlessNotification = (d) => isNotificationDescriptor(d) && !carriesQuery(d.params);
  const isNotificationDescriptor = (d) => !!(d && d.params && d.params.xdm && typeof d.params.xdm.eventType === "string" && /^decisioning\.proposition(Display|Interact|Dismiss|Trigger|SuppressDisplay)$/.test(d.params.xdm.eventType));
  // Map a composite site event `{ event: name, ...fields }` to the chamber descriptor
  // `{ type: name, params: fields }`: routeBatch requires a string `type`, and the
  // alloy connector's `toXdm` reads `params.page_location`/`params.page_title`.
  // `datasetId` is a `sendEvent`-only option (the owner-approved carry): generic pushes never forward it; `sendOne` adds it back.
  const toDescriptor = (evt) => {
    const { event, datasetId: _datasetId, edgeConfigOverrides: _overrides, ...params } = evt || {};
    return { type: event, params };
  };
  const sendRedirectDisplay = (displayed) => new Promise((resolve) => {
    const ids = displayed.map((d) => JSON.stringify(d.id));
    let issued = false;
    const watch = {
      matches: (body) => typeof body === "string" && body.includes("decisioning.propositionDisplay") && ids.every((id) => body.includes(id)),
      issued: () => { issued = true; resolve({ sent: true }); },
      // A failure after the request left (the page is already navigating) is diagnosed, never retried.
      failed: (e) => {
        if (!issued) resolve({ sent: false, reason: String((e && e.message) || e) });
        else diagnose({ level: "warn", kind: "decisions", disposition: "redirect-display-failed", reason: `the redirect display notification failed after it was sent (${(e && e.message) || e})`, scope: displayed[0] && displayed[0].scope });
      },
    };
    redirectWatches.add(watch);
    // A display that never leaves (held at the seal, dropped) must not leave its watch behind.
    // The request is issued after its event settles, so only this timer (not the event) may retire the watch.
    setTimeout(() => redirectWatches.delete(watch), 60000);
    const run = enqueue({ type: "page_view", params: { xdm: displayNotificationXdm(displayed), documentUnloading: true } }, {
      front: true,
      // A display the consent ring drops never leaves: settle the caller now rather than leaving it to the renderer's timer.
      onDrop: () => { redirectWatches.delete(watch); resolve({ sent: false, reason: "dropped by the consent hold ring" }); },
    });
    run.catch((e) => resolve({ sent: false, reason: String((e && e.message) || e) }));
    // Queued ahead of every waiting page event, so the pump (one event at a time) sends it before any of them.
  });
  // 064-29: the display's send is part of the delivery that started the redirect, so `track` waits until it has been issued.
  redirectDisplay = (displayed) => {
    const sent = sendRedirectDisplay(displayed);
    // Bounded like the renderer's own wait, so a display that never matches its watch cannot stall the pump.
    deliveries.track(new Promise((resolve) => {
      const timer = setTimeout(resolve, opts.redirectDisplayTimeoutMs ?? REDIRECT_DISPLAY_WAIT_MS);
      sent.then(() => { clearTimeout(timer); resolve(); });
    }));
    return sent;
  };
  notifyDisplayed = (displayed, viewName) => { enqueue({ type: "page_view", params: { xdm: displayNotificationXdm(displayed, viewName) } }); };
  // Stock attaches its click listener whatever `clickCollectionEnabled` says; the flag only drops the link details, not the proposition interact.
  chamberLinkFilter = worker && typeof worker.postMessage === "function" ? createChamberLinkFilter({ worker }) : null;
  if (chamberLinkFilter) chamberLinkFilter.engage();
  uninstallClicks = typeof document !== "undefined"
    ? installLinkClickCollection({
      document,
      enqueue: (evt) => { enqueue(toDescriptor(evt), { origin: "click" }); },
      linkClicksEnabled: opts.clickCollectionEnabled !== false,
      config: { clickCollection: opts.clickCollection, downloadLinkQualifier: opts.downloadLinkQualifier, onBeforeLinkClickSend: opts.onBeforeLinkClickSend },
      onDiagnostic: typeof opts.onDiagnostic === "function" ? opts.onDiagnostic : decisionDiagnostic,
      collectInteraction: renderer.collectInteraction,
      getPageName: () => (pageNameHead ? pageNameHead.name : undefined),
      consentOpen: () => !consentRef || consentOpen(),
      persist: clickGranted ? { key: clickKey, allowed: () => !consentRef || consentOpen() } : null,
      chamberFilter: chamberLinkFilter,
    })
    : Object.assign(() => {}, { recall: (e) => ({ event: e }), restore: () => false, clear() {} });

  let disposed = false;
  const CONSENT_OUTCOME_TIMEOUT_MS = 10000;
  let consentCallId = 0;
  const consentOutcomes = new Map();
  // The chamber's answer is untrusted data: it can only settle the page's promise for a call id still waiting; it never touches the consent ref or the seal.
  // Also the chamber-request observer's host: a second worker listener would change the listener count that 069-01 AC5 pins at dispose.
  const onConsentOutcome = (e) => {
    onChamberRequest(e);
    const m = e && e.data;
    if (chamberLinkFilter) chamberLinkFilter.accept(m);
    if (!m || m.type !== "consent-outcome" || typeof m.id !== "number") return;
    const o = consentOutcomes.get(m.id);
    if (!o) return;
    consentOutcomes.delete(m.id);
    clearTimeout(o.timer);
    if (m.ok === true) o.resolve({}); else o.reject(new Error(typeof m.message === "string" ? m.message : "Alloy rejected setConsent"));
  };
  if (worker && typeof worker.addEventListener === "function") worker.addEventListener("message", onConsentOutcome);
  const pendingSends = new Set();
  /** A promise for one event's settled result: an event the ring drops, or one pending at dispose, resolves `{}`. */
  const sendOne = (options, { page = false } = {}) => new Promise((resolve, reject) => {
    const send = { done: () => { pendingSends.delete(send); resolve({}); } };
    pendingSends.add(send);
    const finish = (fn) => { if (!pendingSends.delete(send)) return; fn(); };
    const prm = options && typeof options === "object" && !Array.isArray(options) ? options : {};
    const descriptor = toDescriptor({ event: "page_view", ...prm });
    if (prm.datasetId !== undefined) descriptor.params.datasetId = prm.datasetId;
    const carriedOverrides = allowedEdgeConfigOverrides(prm.edgeConfigOverrides);
    if (carriedOverrides) descriptor.params.edgeConfigOverrides = carriedOverrides;
    enqueue(descriptor, {
      origin: "direct",
      pageCall: page,
      onDrop: () => finish(() => resolve({})),
      onSettled: (failure, driven, ctx, slot, sent) => finish(() => {
        try {
          const dropped = driven && driven.summary && Array.isArray(driven.summary.dropped) ? driven.summary.dropped : [];
          if (failure) reject(new Error(String((failure && failure.message) || failure)));
          else if (dropped.length) reject(new Error(String(dropped[0].reason || "sendEvent was dropped")));
          // 071-90 E-17: stock resolves `{}` for a send that never left because consent is out.
          else if (!sent && consentRef && !consentOpen()) resolve({});
          else resolve(sendResult(ctx, slot));
        } catch (e) { reject(new Error(String((e && e.message) || e))); }
      }),
    });
  });
  const handle = {
    /**
     * 069-01: stock `sendEvent` — the same queue, order, seal and consent hold as `push`; resolves with the interact
     * result `{ propositions, decisions, destinations }` once the event's deliveries settle. The propositions are collected
     * on the main thread from what the event delivered (so `renderAttempted` is the host's). Without personalization
     * configured (`placements`, `reservedPlacements` or `onDecisions`) they are data only: nothing renders (071-20). On a configured boot (071-28) the call likewise renders, fills reserved boxes and reports exposure only with an explicit `renderDecisions:true`; omitted or `false` makes no DOM mutation, and the answer still reaches `onDecisions`.
     * `destinations` (stock's `activation:pull` payloads) never need it.
     */
    sendEvent: (options) => (disposed ? Promise.resolve({}) : sendOne(options, { page: true })),
    /**
     * 071-48: the bridge dropped a named call because the page's `onBeforeEventSend` returned false or threw. Stock recalls the
     * saved click before it runs the hook, so the click is spent even though nothing is sent; the bridge calls this to do the same.
     */
    consumeClick: (xdm) => {
      const params = { xdm };
      if (!disposed && pageNameOf(params)) uninstallClicks.recall({ type: "page_view", params });
    },
    /**
     * 064-20: stock `applyPropositions` — render propositions the site holds (returned by a prior
     * response / `onDecisions`) on the main thread. Like stock it sends NO notification of its own; the
     * site reports them with `push` (stock folds them into the next event only on request).
     */
    applyPropositions: async ({ propositions, metadata, viewName } = {}) => {
      // 069-01: `viewName` adds that view's cached propositions (stock does the same, but only alongside non-empty
      // `propositions`: alone it is rejected by stock's validator). An unknown view renders nothing and sends nothing.
      if (typeof viewName === "string") {
        if (disposed) return {};
        const cached = viewCache.has(viewName) ? viewCache.get(viewName) : [];
        if (propositions === undefined && !cached.length) return { propositions: [] };
        const both = await renderer.render([...(propositions || []), ...cached], { metadata });
        return { propositions: both.propositions };
      }
      const out = await renderer.render(propositions, { metadata });
      return { propositions: out.propositions };
    },
    /**
     * 064-26 (ADR-0063): the host command entry. Runs one of `getIdentity`, `appendIdentityToUrl`, `applyResponse`,
     * `getLibraryInfo`, `createEventMergeId` in the Alloy chamber and resolves with the stock result (plain data).
     * Options must be plain data (no functions). Any other name rejects with a plain Error. A caller sees an Alloy `TypeError` as a plain Error with the original name on `alloyName`. `applyResponse` renders
     * its propositions on the main thread only when called with `renderDecisions: true`, as stock.
     * @param {string} name
     * @param {object} [options]
     * @returns {Promise<unknown>}
     */
    command: (name, options) => {
      // getIdentity is the one command that can park under the hold: say why, once, as `push` does.
      if (name === "getIdentity") warnNoConsentInput();
      // 071-119 (SR-35.2, ADR-0071, OD-9): a per-call `edgeConfigOverrides` on getIdentity crosses only under the host's `allowEdgeConfigOverrides`, as setConsent's does.
      if (name === "getIdentity" && options && typeof options === "object" && !Array.isArray(options) && "edgeConfigOverrides" in options) {
        const { edgeConfigOverrides: given, ...rest } = options;
        const carried = allowedEdgeConfigOverrides(given, "per-call getIdentity");
        options = carried ? { ...rest, edgeConfigOverrides: carried } : rest;
      }
      if (name === "getLibraryInfo") return commands.command(name, options).then(withPageFunctionConfigs);
      if (name !== "applyResponse") return commands.command(name, options);
      // `warmed` settles once the chamber answered and the view cache holds the response (or the apply failed). A push called after this
      // apply waits for that, not for the render: stock runs the push without waiting for a redirect display, which follows it (064-32).
      const apply = { ok: false, warmed: null };
      let markWarmed;
      apply.warmed = new Promise((r) => { markWarmed = r; });
      // A command refused by validation is neither counted nor awaited by a later push: stock rejects it without running anything.
      const accepted = () => { appliesIssued += 1; applyInFlight.add(apply); };
      const run = commands.command(name, options, { accepted, warmed: (stored) => { if (stored !== false) apply.ok = true; markWarmed(); } });
      run.then(() => {}, () => {}).then(() => { markWarmed(); applyInFlight.delete(apply); });
      return run;
    },
    /** 064-20 M3: ruleset items arrive as data through `decisions`; returns the unsubscribe. */
    subscribeRulesetItems: (options = {}) => {
      const sub = { surfaces: null, schemas: null, callback: null, cancelled: false };
      const unsubscribe = () => { sub.cancelled = true; rulesetSubscribers.delete(sub); };
      // Stock validates and registers inside a promise chain (configure, then the command), so validation and activation are deferred a
      // microtask and every failure rejects. Activation and the one replay of the latest emission happen together in that job, before the
      // promise resolves; an unsubscribe or dispose before it cancels both.
      return Promise.resolve().then(() => {
        try {
          const valid = validateSubscribeRulesetOptions(options);
          Object.assign(sub, valid);
          if (!sub.cancelled && !rulesetDisposed) {
            rulesetSubscribers.add(sub);
            // Stock adds the subscription, then replays: a replay throw rejects the command and the subscription stays.
            if (rulesetLatest) {
              const replay = callRulesetSubscriber(sub, rulesetLatest);
              if (replay.threw) throw replay.error;
            }
          }
        } catch (e) { throw toAlloyError(e); }
        return { unsubscribe };
      });
    },
    push: (evt) => { enqueue(toDescriptor(evt), { origin: "direct" }); },
    // alloy's interact is a synchronous vendor round-trip (not a sync sendBeacon), so
    // pushCritical rides the SAME queued driveEvent — best-effort on unload; a true
    // unload fast path for the wrapped-SDK interact is a named follow-on.
    pushCritical: (evt) => { enqueue(toDescriptor(evt), { origin: "direct" }); },
    // spec 045-02 (ADR-0023): a mid-session consent update does BOTH halves, so a
    // grant that releases a pending hold is honored end-to-end:
    //   (a) mutate the TRUSTED seam's LIVE consent ref (the object the host reads
    //       per-interact) — so the flushed interact AND the set-consent request pass
    //       the strict seam gate (they are granted then), and the 034-01 strip re-derives;
    //   (b) drive alloy's OWN setConsent in the chamber (host.setConsent -> the
    //       {type:"setConsent"} message) — alloy natively FLUSHES its
    //       defaultConsent:"pending" queue (grounded: rig/alloy-consent-pending.mjs).
    // Gated on `consentRef`: only a `consentHold: false` boot with no consent vector has none,
    // leaves the gate off and posts NO chamber message.
    setConsent: (v) => {
      if (v) pageConsentObject = null; // applyVector ignores a falsy vector, so the registration stays as it was
      applyVector(v);
    },
    // 064-30 (ADR-0064): the page's Adobe 2.0 object. ONE synchronous call: post the object to the chamber first
    // (it waits there for the very next vector message), then apply the vector DERIVED FROM THE SAME OBJECT, which
    // updates the seam's ref and posts the vector message. The object is never a seal signal: only the vector is.
    setAdobeConsent: (consent, opts) => {
      // A caller that ignores the promise (the old fire-and-forget use) must not raise an unhandled rejection.
      const refuse = (message) => { const p = Promise.reject(new Error(message)); p.catch(() => {}); return p; };
      if (disposed) return refuse("airlock: the handle is disposed");
      // 071-52 (D9): a malformed identityMap refuses in every boot mode, before anything is posted or applied (the chamber's vector retry would apply consent).
      const rawMap = opts && typeof opts === "object" ? opts.identityMap : undefined;
      let mapBad;
      try { mapBad = identityMapRejected(rawMap); } catch { mapBad = true; }
      if (mapBad) return refuse("airlock: setConsent identityMap is not a valid identity map");
      // 071-101 (SR-12.4, ADR-0071): a per-call `edgeConfigOverrides` crosses only under the host's `allowEdgeConfigOverrides`; otherwise it is dropped and diagnosed.
      const carriedOverrides = allowedEdgeConfigOverrides(opts && typeof opts === "object" ? opts.edgeConfigOverrides : undefined, "per-call setConsent");
      let pageMap = null;
      if (rawMap !== undefined && rawMap !== null) { try { pageMap = JSON.parse(JSON.stringify(rawMap)); } catch { return refuse("airlock: setConsent identityMap could not be copied"); } }
      // No consent vector in this boot: nothing to apply and no Alloy call to wait for.
      if (!consentRef) return Promise.resolve({});
      let r = classifyAdobeConsent(consent);
      if ((r.kind === "edge" || r.kind === "send") && r.vector && r.vector.analytics_storage === "denied" && isEdgeConsent(r.consent)) {
        // [.., Adobe 2.0 n, ..] beside a TCF / Adobe 1.0 entry: the refusal decides at once (deny-early); the Edge's answer cannot grant it,
        // so every earlier registration is dropped (its stale `in` must not widen the refusal).
        for (const [k, h] of entryHashes(r.consent)) { sentHashes.set(k, h); savedHashes.set(k, h); }
        edgeRegs = [];
        syncEdgeRegs();
        r = { kind: "send", vector: r.vector, consent: r.consent };
      }
      // 071-52 (D4/D6): a map rides only an Adobe 2.0 object call; a TCF / Adobe 1.0-bearing call and the vector fallback carry none.
      let wireMap = null;
      const dropMap = (why) => {
        if (pageMap && wireIdentityMap(pageMap)) warnDiagnostic({ level: "warn", kind: "consent-identity-dropped", reason: why });
      };
      const awaitOutcome = () => {
        const waitId = (consentCallId += 1);
        const o = new Promise((resolve, reject) => {
          const timer = setTimeout(() => { consentOutcomes.delete(waitId); reject(new Error(`the Alloy chamber did not answer setConsent within ${CONSENT_OUTCOME_TIMEOUT_MS} ms`)); }, CONSENT_OUTCOME_TIMEOUT_MS);
          consentOutcomes.set(waitId, { resolve, reject, timer });
        });
        o.catch(() => {});
        return { waitId, o };
      };
      if (r.kind === "edge") {
        // Stock sends only when some per-`standard.version` hash differs (also from the last saved one, so a rollback can only add a reset).
        adoptStoredHashes(r.consent);
        const hashes = entryHashes(r.consent);
        // A last-saved difference is no reset while an outstanding registration already carries that very hash (an identical repeat in flight).
        const outstanding = (k, h) => edgeRegs.some((x) => entryHashes(x.array).get(k) === h);
        if (![...hashes].some(([k, h]) => sentHashes.get(k) !== h || (savedHashes.get(k) !== h && !outstanding(k, h)))) return Promise.resolve({});
        const { waitId, o } = awaitOutcome();
        const reg = { array: r.consent, key: canon(r.consent), vector: r.vector, epoch: consentEpoch, stale: false };
        const before = new Map(sentHashes);
        for (const [k, h] of hashes) sentHashes.set(k, h);
        // A dead earlier registration with the same value (its request failed) must not shadow this one in finishEdgeResponse.
        edgeRegs = edgeRegs.filter((x) => x.key !== reg.key);
        edgeRegs.push(reg);
        syncEdgeRegs();
        dropMap("the identity map is not sent with a TCF / Adobe 1.0 consent call");
        try { worker.postMessage({ type: "adobeConsent", id: waitId, consent: r.consent, ...(carriedOverrides ? { edgeConfigOverrides: carriedOverrides } : {}) }); } catch (e) {
          edgeRegs = edgeRegs.filter((x) => x !== reg);
          syncEdgeRegs();
          sentHashes = before;
          const od = consentOutcomes.get(waitId); consentOutcomes.delete(waitId); if (od) clearTimeout(od.timer);
          return refuse(`the consent object could not be posted (${e && e.message})`);
        }
        pageConsentObject = r.consent;
        consentInputWired = true;
        // The reset: pending until the Edge answers. One pending vector message (no applyVector: no clear(), no opt-out generation).
        consentRef.analytics_storage = "pending";
        if (r.vector && r.vector.personalization) consentRef.personalization = "pending";
        host.setConsent(consentRef);
        return o;
      }
      if (r.kind === "none") {
        warnDiagnostic({ level: "warn", kind: "unsupported-consent", reason: "setAdobeConsent carried no Adobe collect/personalize value; nothing was applied" });
        return refuse("setAdobeConsent carried no Adobe collect/personalize value");
      }
      // Only a call whose object is posted has an Alloy outcome to wait for; the vector-shaped fallback (ADR-0064 point 5) drives a different Alloy call than stock's and settles on return.
      let id = null;
      let outcome = Promise.resolve({});
      if (r.kind === "send") {
        id = (consentCallId += 1);
        const waitId = id;
        outcome = new Promise((resolve, reject) => {
          const timer = setTimeout(() => { consentOutcomes.delete(waitId); reject(new Error(`the Alloy chamber did not answer setConsent within ${CONSENT_OUTCOME_TIMEOUT_MS} ms`)); }, CONSENT_OUTCOME_TIMEOUT_MS);
          consentOutcomes.set(waitId, { resolve, reject, timer });
        });
        outcome.catch(() => {});
      }
      let sent = false;
      const carry = r.kind === "send" && !isEdgeConsent(r.consent);
      if (r.kind === "send") {
        if (carry) wireMap = wireIdentityMap(pageMap);
        else dropMap("the identity map is not sent with a TCF / Adobe 1.0 consent call");
        try { worker.postMessage({ type: "adobeConsent", id, consent: r.consent, ...(carry && pageMap ? { identityMap: pageMap } : {}), ...(carriedOverrides ? { edgeConfigOverrides: carriedOverrides } : {}) }); sent = true; } catch (e) { r.reason = `the consent object could not be posted (${e && e.message})`; }
      }
      if (!sent) {
        wireMap = null;
        if (carry || r.kind !== "send") dropMap("the vector-shaped fallback carries no identity map");
        warnDiagnostic({ level: "warn", kind: "consent-object-fallback", reason: `${r.reason}; the chamber drives Alloy's setConsent from the consent vector instead` });
        if (id !== null) { const o = consentOutcomes.get(id); consentOutcomes.delete(id); if (o) { clearTimeout(o.timer); o.resolve({}); } }
      }
      pageConsentObject = sent ? r.consent : null;
      pendingIdentityMap = sent ? wireMap : null;
      try { applyVector(r.vector); } finally { pendingIdentityMap = null; }
      return outcome;
    },
    getState: () => ({ ...host.getState(), sdkConfig: structuredClone(config) }),
    stats: () => host.getState(),
    dispose: () => {
      if (disposed) return; // idempotent (021-01 AC1)
      disposed = true;
      rulesetDisposed = true;
      rulesetSubscribers.clear();
      rulesetLatest = null;
      for (const e of [...pendingIssue]) if (e.markIssued) e.markIssued();
      for (const send of [...pendingSends]) send.done();
      for (const [id, o] of [...consentOutcomes]) { clearTimeout(o.timer); consentOutcomes.delete(id); o.reject(new Error("airlock: the handle was disposed before Alloy answered setConsent")); }
      if (worker && typeof worker.removeEventListener === "function") worker.removeEventListener("message", onConsentOutcome);
      commands.dispose();
      host.dispose(); // parked consent holds have no later decision to flush to (068-01)
      uninstallClicks();
      endPrehiding();
      if (worker && typeof worker.terminate === "function") worker.terminate();
    },
  };
  // ADR-0074 (owner decision A): boot awaits the chamber's config phase, so a missing, throwing or invalid chamber
  // config file rejects here, with nothing sent, instead of surfacing on the first command.
  // A worker that never starts (404, CSP block, parse error) posts no phase, so its error event settles the gate too. No timeout.
  const workerFailed = new Promise((_, reject) => {
    const fail = (e) => {
      // The worker never started, so the config file was never read: no config-file wording, whatever the error name.
      const reason = (e && (e.message || (e.error && e.error.message))) || "";
      reject({ workerStart: Object.assign(new Error(`airlock bootAlloy: the alloy chamber worker failed to start${reason ? ` (${reason})` : ""}`), { code: "chamber-worker-start" }) });
    };
    if (typeof worker.addEventListener === "function") {
      worker.addEventListener("error", fail);
      worker.addEventListener("messageerror", fail);
    }
  });
  workerFailed.catch(() => {});
  try {
    await Promise.race([host.configSettled, workerFailed]);
  } catch (err) {
    handle.dispose();
    throw (err && err.workerStart) || chamberConfigBootError(err && err.detail);
  }
  return handle;
}

/**
 * Does a connector's declared event vocabulary accept this event name? `["*"]` is
 * the analytics CATCH-ALL sentinel (GA4's `manifest.events`); otherwise the name
 * must be in the declared list. Used to GATE the composite fan-out (below).
 */
const acceptsEvent = (events, name) => events.includes("*") || events.includes(name);

/**
 * The COMPOSITE handle (spec 032-01 AC4) — the unified public surface `boot(config)`
 * returns and installs on `window.airlock`, wrapping every booted connector's handle
 * together with that connector's declared event vocabulary (`manifest.events`).
 *
 * FAN-OUT SEMANTICS (the pinned decision — the arch reviewer's checkpoint):
 *   - `push(evt)` / `pushCritical(evt)` FAN OUT, but GATED by each connector's
 *     declared `manifest.events`: an event is delivered to a connector ONLY IF its
 *     vocabulary is `["*"]` (GA4 — the analytics catch-all, receives everything) OR
 *     explicitly lists `evt.event` (a pixel: its `eventMap` keys; helix-rum: its RUM
 *     checkpoints `top`/`error`/`cwv`). This is the dataLayer-style model — the site
 *     pushes ONE semantic event and each configured tag that DECLARES it reacts —
 *     and the gate is load-bearing: helix-rum's `mapToRum` turns ANY event.type into
 *     an `ot.aem.live` checkpoint, so WITHOUT the gate an arbitrary site event would
 *     LEAK to the RUM collector as a spurious checkpoint. `pushCritical` additionally
 *     fans only to connectors that EXPOSE it (a pixel handle does not — 026-01 AC10).
 *   - `setConsent(v)` / `dispose()` / `flushNow()` are LIFECYCLE (not event delivery),
 *     so they FAN OUT to EVERY connector unconditionally: `setConsent` reaches every
 *     consent-governed connector (helix-rum's is a harmless no-op — `egressPurposes:[]`),
 *     closing the governance hole a GA4-only handle would leave; `dispose` tears down
 *     EVERY Worker + listener set, so the 021-01 no-leak invariant holds across the
 *     WHOLE config, not just GA4.
 *   - `getState()` / `stats()` READ from the FIRST booted connector (config order):
 *     a composite read has no single answer, so this slice delegates to the
 *     declared-first connector (a deliberate terminal choice — per-connector read
 *     namespacing would be a follow-up only if a real need surfaces). CAVEAT: reads
 *     track connector[0], and return `undefined`/`{}` if connector[0] is, e.g., an
 *     unselected helix-rum (its handle's `getState` is a no-op). For a single-connector
 *     config (e.g. ga4-only) this makes the composite behave exactly like the
 *     standalone handle.
 *
 * CAPTURE BOUNDARY (honest): a connector's BUILT-IN capture (GA4's
 * `wireInteractions`/`wireExposure`/`wireBlocks`; helix-rum's own `top`/`error`/`cwv`
 * capture inside `bootHelixRum`) stays wired to ITS OWN handle — the composite gate
 * applies ONLY to site-initiated `composite.push()`, never to a connector's internal
 * capture. So the composite neither invents cross-connector capture nor suppresses a
 * connector's own.
 *
 * @param {Array<{ handle: object, events: string[] }>} connectors per-connector
 *   handles + their declared `manifest.events`, in config order.
 */
function createComposite(connectors) {
  return {
    // push/pushCritical FAN OUT (void — the public write-surface contract 032-01 established),
    // gated by each connector's declared vocabulary. (033-03 briefly overloaded these to RETURN
    // the fan-out count for the exposure sink's alloy-only detection; 034-03 AC1 reverted that in
    // favor of a scoped `accepts(name)` predicate — 037-01's 1.0 API pin (ADR-0017) then removed
    // `accepts` from the INSTALLED handle entirely (an internal fan-out detail, not part of the
    // frozen `window.airlock` surface, which is exactly `{ push, pushCritical, setConsent,
    // getState, flushNow, stats, dispose }`). `boot()` rebinds the alloy exposure reporter's
    // `compositeEmit.accepts` to a LOCAL predicate over `booted` instead — see `boot()` below.)
    push: (evt) => {
      const name = evt && evt.event;
      for (const c of connectors) if (acceptsEvent(c.events, name)) c.handle.push(evt);
    },
    pushCritical: (evt) => {
      const name = evt && evt.event;
      for (const c of connectors) {
        if (typeof c.handle.pushCritical === "function" && acceptsEvent(c.events, name)) c.handle.pushCritical(evt);
      }
    },
    setConsent: (v) => { for (const c of connectors) if (typeof c.handle.setConsent === "function") c.handle.setConsent(v); },
    getState: (path) => (connectors.length ? connectors[0].handle.getState(path) : undefined),
    flushNow: () => { for (const c of connectors) if (typeof c.handle.flushNow === "function") c.handle.flushNow(); },
    stats: () => (connectors.length ? connectors[0].handle.stats() : {}),
    dispose: () => { for (const c of connectors) if (typeof c.handle.dispose === "function") c.handle.dispose(); },
  };
}

// The composite fan-out gate's per-connector `events` vocabularies are now IMPORTED from each
// connector module's own manifest home (`*_EVENTS`, the SAME frozen reference the manifest declares) —
// GA4 `GA4_EVENTS`, ga4-gtag `GA4_GTAG_EVENTS`, helix-rum `HELIX_RUM_EVENTS`, google-ads `GOOGLE_ADS_EVENTS`,
// floodlight `FLOODLIGHT_EVENTS`, alloy `ALLOY_EVENTS` — retiring the prior hand-maintained mirror consts
// (refinement-todo § manifest-const mirror-drift). The pixel path already derives its vocabulary from
// the SAME vendor config factory its worker manifest uses (no mirror), so it needs no import here.

/**
 * The connector `type`s `boot(config)` can dispatch (spec 032-02 AC2/AC3, 033-02 AC3,
 * 041-04 AC1, 048-01 AC3, 048-02 AC3). The discriminated union's tags — GA4 (MP), **ga4-gtag**
 * (041-04: the gtag-protocol GA4 connector, `bootGa4Gtag` — a container's own GA4 tag
 * beacon reproduced off-thread), the three pixel vendors (nested under `pixel`),
 * helix-rum, (033-02) **alloy** — the analytics vertical: alloy's first-ever adapter
 * boot, hosted via `core/wrapped-sdk-host.js` + `bootAlloy` (adopter-supplied
 * `bundleUrl`, ADR-0016) — (048-01) **google-ads**: the first ad-conversion
 * connector, `bootGoogleAds` — a container's AW ccm/collect page-load beacon reproduced
 * off-thread, consent-gated (`ad_storage`, `holdOnDenied`) — and (048-02) **floodlight**:
 * the second ad-conversion connector, `bootFloodlight` — a container's DC page-load beacon(s)
 * (ccm/collect ALWAYS, plus the `;`-matrix activity beacon when the Floodlight-native `src`
 * identity is configured) reproduced off-thread, same consent gating. Personalization /
 * decisions-as-data is the follow-on vertical (033-03); this entry covers the
 * Edge-interact analytics use.
 */
const KNOWN_CONNECTOR_TYPES = ["ga4", "ga4-gtag", "pixel", "helix-rum", "alloy", "google-ads", "floodlight"];

/**
 * The CLOSED set of top-level `boot(config)` fields — the exact keys `boot()` / `validateConfig`
 * destructure off `config` (`connectors` + the three governance fields + the `onetrust` governance
 * field, 048-03). The runtime's OWN enumeration of the config surface, the sibling of
 * `KNOWN_CONNECTOR_TYPES` for the top-level shape: `validateConfig` rejects any OTHER top-level key
 * loud + actionable and SURFACES this set in the error (same discipline as the unknown-connector-type
 * error), matching the pinned schema's top-level `additionalProperties: false`. The
 * `KNOWN_CONNECTOR_TYPES`↔schema cross-check has a top-level SIBLING that reads this set back OFF that
 * error text (`test/instrumentation-config-contract.test.js`) — so the schema/runtime governance-field
 * drift guard is now TWO-SIDED (a field added to `boot()`'s destructure + this const but forgotten in
 * the schema goes red; a schema property with no runtime field goes red too), no longer a
 * hand-maintained test-local list (048-03 arch-review residual, refinement-todo § Spec 048-03).
 */
const BOOT_CONFIG_TOP_LEVEL_FIELDS = ["connectors", "consent", "consentStrict", "payloadDenylist", "onetrust"];

/**
 * Each pixel vendor's REQUIRED id field (spec 032-02 AC2). Keys mirror `PIXEL_VENDORS`;
 * the config path REQUIRES the vendor's real id (a production authoring surface), unlike
 * the standalone `bootMetaPixel`/… boots which default to a synthetic placeholder for
 * rigs/tests (back-compat, unchanged).
 */
const PIXEL_REQUIRED_ID = { meta: "pixelId", linkedin: "partnerId", bing: "tagId" };

/**
 * Validate the config's TOP-LEVEL governance shape (spec 032-02 AC2) — loud + actionable,
 * BEFORE the connector loop, so a wrong-typed field never becomes a cryptic downstream
 * throw (`connectors is not iterable`) or a silently-mis-threaded governance value. This is
 * the hand-rolled RUNTIME validator: a documented SUBSET of `contracts/instrumentation-
 * config.schema.json` (the pinned reference, ajv-validated in the dev harness) — NO ajv in
 * the shipped bundle (a `build.mjs` assertion enforces it). Back-compat: `connectors` absent
 * stays a no-op boot (the schema requires it; the runtime tolerates its absence).
 */
function validateConfig(config) {
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("airlock boot(config): config must be an object");
  }
  const { connectors, consent, consentStrict, payloadDenylist, onetrust } = config;
  if (connectors !== undefined && !Array.isArray(connectors)) {
    throw new Error('airlock boot(config): "connectors" must be an array');
  }
  if (consent !== undefined && (consent === null || typeof consent !== "object" || Array.isArray(consent))) {
    throw new Error('airlock boot(config): "consent" must be an object (a purpose -> state map)');
  }
  if (consentStrict !== undefined && typeof consentStrict !== "boolean") {
    throw new Error('airlock boot(config): "consentStrict" must be a boolean');
  }
  if (payloadDenylist !== undefined && (!Array.isArray(payloadDenylist) || payloadDenylist.some((k) => typeof k !== "string"))) {
    throw new Error('airlock boot(config): "payloadDenylist" must be an array of strings');
  }
  // spec 048-03 fix round (arch + compliance nit): `onetrust` was the ONE top-level governance
  // field with NO shape check — unlike consent/consentStrict/payloadDenylist above, a malformed
  // config.onetrust (a string/array, or an object with a missing/wrong-typed groupPurposeMap)
  // would spread straight into `resolveOnetrustBootConsent` below with no loud rejection here,
  // inverting spec 032-02's own "loud + actionable" philosophy. Reject both failure shapes the
  // same way the fields above do — naming the exact offending (sub)field.
  if (onetrust !== undefined) {
    if (onetrust === null || typeof onetrust !== "object" || Array.isArray(onetrust)) {
      throw new Error('airlock boot(config): "onetrust" must be an object ({ groupPurposeMap, activeGroups? })');
    }
    const { groupPurposeMap } = onetrust;
    if (groupPurposeMap === undefined || groupPurposeMap === null || typeof groupPurposeMap !== "object" || Array.isArray(groupPurposeMap)) {
      throw new Error('airlock boot(config): "onetrust.groupPurposeMap" must be an object (a group id -> purpose[] map)');
    }
  }
  // 048-03 governance-field cross-check residual (refinement-todo § Spec 048-03): reject any UNKNOWN
  // top-level config key loud + actionable, SURFACING the closed set in the error (the same discipline
  // as the unknown-connector-type error above) — so the runtime OWNS its config-field enumeration and
  // the schema↔runtime governance-field drift guard can read it back off this error text (two-sided).
  // Matches the pinned schema's top-level `additionalProperties: false`, and turns a typo'd key
  // (`connetcors`, or an `opts`-arg field misplaced into `config`) into a clear error rather than a
  // silent no-op boot. Ordered LAST so a wrong-TYPED known field still reports its specific message.
  for (const key of Object.keys(config)) {
    if (!BOOT_CONFIG_TOP_LEVEL_FIELDS.includes(key)) {
      throw new Error(
        `airlock boot(config): unknown config field ${JSON.stringify(key)} — expected one of: ${BOOT_CONFIG_TOP_LEVEL_FIELDS.join(", ")}`,
      );
    }
  }
}

/**
 * Validate ONE connector entry (spec 032-02 AC2) — the discriminated-union tag checks the
 * hand-rolled runtime validator owns: an unknown connector `type`, an unknown pixel `vendor`,
 * a missing required vendor id, and a representative wrong-typed field (helix-rum `weight`).
 * Every error NAMES the offending connector (by index) + field, never a silent no-op. A
 * documented SUBSET of the JSON Schema (the schema stays the fuller pinned reference).
 *
 * @param {object} entry a `config.connectors` entry.
 * @param {number} index its position (for an actionable, connector-scoped error message).
 */
function validateConnectorEntry(entry, index) {
  const at = `connectors[${index}]`;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error(`airlock boot(config): ${at} must be a connector object`);
  }
  const { type } = entry;
  if (!KNOWN_CONNECTOR_TYPES.includes(type)) {
    throw new Error(
      `airlock boot(config): ${at} has unknown connector type ${JSON.stringify(type)} — expected one of: ${KNOWN_CONNECTOR_TYPES.join(", ")}`,
    );
  }
  if (type === "pixel") {
    const idField = PIXEL_REQUIRED_ID[entry.vendor];
    if (!idField) {
      throw new Error(
        `airlock boot(config): ${at} (pixel) has unknown vendor ${JSON.stringify(entry.vendor)} — expected one of: ${Object.keys(PIXEL_REQUIRED_ID).join(", ")}`,
      );
    }
    if (typeof entry[idField] !== "string" || entry[idField].length === 0) {
      throw new Error(
        `airlock boot(config): ${at} (pixel/${entry.vendor}) is missing required id field ${JSON.stringify(idField)} (a non-empty string)`,
      );
    }
  }
  if (type === "ga4-gtag") {
    // 041-04 AC1: unlike "ga4" (whose measurement_id/api_secret live embedded in the MP
    // collect endpoint URL, not a config id), the gtag protocol's `tid` is an explicit
    // top-level field `bootGa4Gtag` requires — reject loud + actionable here (a documented
    // subset of the schema's `required`) rather than let a missing tid surface later as an
    // unauthenticated/malformed `/g/collect` beacon.
    if (typeof entry.measurementId !== "string" || entry.measurementId.length === 0) {
      throw new Error(
        `airlock boot(config): ${at} (ga4-gtag) is missing required field "measurementId" (a non-empty string — the GA4 measurement id, "tid")`,
      );
    }
  }
  if (type === "google-ads") {
    // 048-01 AC3 (A3): the AW conversion id is the connector's ONE required config id
    // (connectors/google-ads/connector.js's `conversionId` -> `tid`; cookies.js's
    // sourceGoogleAdsCtx needs no config-time id at all — it only reads cookie/URL
    // material host-side, read-when-present/never-minted, §A5). Reject loud +
    // actionable here, mirroring the ga4-gtag `measurementId` check.
    if (typeof entry.conversionId !== "string" || entry.conversionId.length === 0) {
      throw new Error(
        `airlock boot(config): ${at} (google-ads) is missing required field "conversionId" (a non-empty string — the AW conversion id, "tid")`,
      );
    }
  }
  if (type === "floodlight") {
    // 048-02 AC3 (A3): the DC conversion id is the connector's ONE required config id
    // (connectors/floodlight/connector.js's `conversionId` -> `tid`), mirroring the google-ads
    // `conversionId` check exactly. The activity-form fields (`src`/`activityType`/`cat`) stay
    // OPTIONAL — the activity beacon is opt-in on `src`'s mere presence (mirrors the connector's
    // own `hasActivityIdentity` gate), so a `src`-less entry is well-formed (byte-identical to a
    // 046-01-only boot).
    if (typeof entry.conversionId !== "string" || entry.conversionId.length === 0) {
      throw new Error(
        `airlock boot(config): ${at} (floodlight) is missing required field "conversionId" (a non-empty string — the DC conversion id, "tid")`,
      );
    }
  }
  if (type === "helix-rum" && "weight" in entry && typeof entry.weight !== "number") {
    throw new Error(`airlock boot(config): ${at} (helix-rum) field "weight" must be a number`);
  }
  if (type === "alloy") {
    if (typeof entry.bundleUrl !== "string" || entry.bundleUrl.length === 0) {
      // ADR-0016: the stock alloy SDK bundle is ADOPTER-SUPPLIED; without `bundleUrl`
      // the chamber has nothing to importScripts. Reject loud rather than boot a chamber
      // that would fatal{phase:"load"} (a documented subset of the JSON Schema's required).
      throw new Error(`airlock boot(config): ${at} (alloy) is missing required field "bundleUrl" (a non-empty string — the adopter-supplied stock @adobe/alloy bundle URL, ADR-0016)`);
    }
    const dsId = entry.datastreamId ?? entry.datastream ?? entry.edgeConfigId;
    if (typeof dsId !== "string" || dsId.length === 0) {
      // The datastream id is REQUIRED: alloy configure() needs it, AND it is the
      // config-integrity tenant pin (spec 015 / ADR-0011). Without it the seam can't pin
      // the tenant — a re-tenant attack (ADR-0016 untrusted bundle) could go unheld.
      throw new Error(`airlock boot(config): ${at} (alloy) is missing a datastream id — set "datastreamId" (or its "datastream"/"edgeConfigId" alias); alloy configure() + the config-integrity tenant pin both require it`);
    }
    // 033-03 AC5 + 034-02 AC3: personalization placements — N entries of ARBITRARY
    // scopes. The connector now carries the declared scopes on the interact
    // (`decisionScopes`, connectors/alloy/connector.js) so alloy fetches each, and the
    // host maps every returned decision to its box BY SCOPE. Each placement needs a
    // non-empty scope + selector + a finite minHeight >= 0 (schema parity: a NaN minHeight
    // makes reserveSpace reject and personalization silently no-op). DUPLICATE scopes are
    // REJECTED (below) — the scope-keyed reserved + deliver maps would collapse last-wins.
    if ("placements" in entry && entry.placements !== undefined) {
      if (!Array.isArray(entry.placements)) {
        throw new Error(`airlock boot(config): ${at} (alloy) field "placements" must be an array of { scope, selector, minHeight }`);
      }
      for (const p of entry.placements) {
        if (!p || typeof p !== "object" || Array.isArray(p)) {
          throw new Error(`airlock boot(config): ${at} (alloy) each placement must be an object { scope, selector, minHeight }`);
        }
        if (typeof p.scope !== "string" || p.scope.length === 0) {
          throw new Error(`airlock boot(config): ${at} (alloy) placement is missing required "scope" (a non-empty personalization scope string, e.g. "${VIEW_SCOPE}")`);
        }
        if (typeof p.selector !== "string" || p.selector.length === 0) {
          throw new Error(`airlock boot(config): ${at} (alloy) placement is missing required "selector" (a non-empty CSS selector string)`);
        }
        // Parity with the schema (`minHeight` required, number >= 0): reject a missing/
        // non-numeric minHeight LOUDLY here too — else `Number(minHeight)`->NaN makes
        // reserveSpace reject and personalization SILENTLY no-ops (a box that never fills).
        if (typeof p.minHeight !== "number" || !Number.isFinite(p.minHeight) || p.minHeight < 0) {
          throw new Error(`airlock boot(config): ${at} (alloy) placement has a missing/invalid "minHeight" (a finite number >= 0 — the box's reserved height in px, sized before paint)`);
        }
      }
      // 034-02 AC3: DUPLICATE scopes are REJECTED — both the eager reserved map
      // (reserve-personalization.js) and the host-side deliver map (wireAlloyDecisions,
      // keyed by scope) would silently collapse two same-scope placements last-wins.
      // Reject loud (connector-indexed) rather than drop one silently.
      const dup = firstDuplicateScope(entry.placements);
      if (dup) {
        throw new Error(`airlock boot(config): ${at} (alloy) has a duplicate placement scope ${JSON.stringify(dup)} — each scope may appear at most once (the scope→placement map is keyed by scope; a duplicate would collapse last-wins)`);
      }
    }
  }
}

/**
 * Dispatch ONE config connector entry to its per-connector boot (spec 032-01
 * AC1/AC3), returning the connector's handle PAIRED WITH its declared
 * `manifest.events` (so the composite can GATE the fan-out — craft-review blocker).
 * Consent-governed connectors (ga4, pixels) receive the config's top-level
 * `governance` (`consent`/`consentStrict`/`payloadDenylist`) threaded into the SAME
 * per-connector gating the per-function boots use. **helix-rum is EXEMPT** (spec 022
 * governance class): it is booted from ONLY its own entry fields, so no top-level
 * consent/denylist can gate, strip, or force-async it (AC3 carve-out).
 *
 * The `events` vocabulary MIRRORS each connector's existing worker-side
 * `manifest.events`: GA4 `["*"]`, a pixel `Object.keys(eventMap)` (derived from the
 * SAME vendor config the worker manifest derives from — no drift), helix-rum its
 * checkpoints. This honors the connector's EXISTING declaration; config-declared
 * routing is a deferred follow-up, not this.
 *
 * spec 032-02 AC2: the entry is VALIDATED first (loud + actionable, naming the connector
 * by index) — a documented subset of the config JSON Schema — so an unknown type/vendor,
 * a missing required id, or a wrong-typed field rejects with a clear error rather than a
 * silent placeholder or a cryptic downstream throw.
 *
 * spec 048-03 AC2: a per-connector `onetrust` field on THIS entry is STRIPPED here — before
 * `rest` ever reaches a sub-boot — for every connector `type`, no exceptions. This is the ONE
 * chokepoint that makes `boot()`'s own composite-level OneTrust subscription (see `boot()`,
 * below) the SOLE subscriber TRUE BY CONSTRUCTION: without the strip, a config entry like
 * `{ type: "ga4", onetrust: {...} }` would flow through to `bootGa4Core`'s own 047-02
 * `if (onetrust)` gate, which registers a subscription of its OWN. Sub-boots run BEFORE
 * `createComposite` (the loop below), so that per-connector subscription would win the
 * driver's idempotency guard (`drivers/consent/onetrust.js` — first-writer-wins, keyed on
 * `win`/`onetrust` OBJECT IDENTITY, not on precedence) and the composite's LATER subscription
 * would silently no-op — stranding every OTHER connector's held beacons (they only ever
 * receive a consent update via the composite's own `setConsent` fan-out). Precedence is
 * therefore fixed BY CONSTRUCTION (strip + never-thread), not by the guard.
 *
 * @param {{ type: string }} entry a connector entry from `config.connectors`.
 * @param {{ consent?, consentStrict?, payloadDenylist? }} governance top-level governance.
 * @param {number} index the entry's position in `config.connectors` (for error messages).
 * @param {Record<string, Promise<object>>} [reservedPlacements] spec 033-03: the eager
 *   pre-paint reserve handles (scope -> handle promise) from `reservePersonalization`,
 *   threaded ONLY into alloy's `bootAlloy` (the sole connector with a personalization path).
 * @param {object} [compositeEmit] the deferred composite-emit ref (034-03).
 * @param {(record: object) => void} [onDiagnostic] spec 028: the page-level inspector
 *   diagnostic sink, threaded into EVERY sub-boot — including helix-rum (a diagnostic sink
 *   is orthogonal to the governance carve-out below) — so the composite's whole enforcement
 *   picture is observable from one collector.
 * @returns {Promise<{ handle: object, events: string[] }>} the handle + its declared vocabulary.
 */
async function bootConnector(entry, governance, index, reservedPlacements, compositeEmit, onDiagnostic) {
  validateConnectorEntry(entry, index);
  // 048-03 AC2: `onetrust` is discarded here (see the doc comment above) for EVERY
  // connector type — `_ignoredPerConnectorOnetrust` is deliberately unused.
  const { type, onetrust: _ignoredPerConnectorOnetrust, ...rest } = entry || {};
  switch (type) {
    case "ga4":
      return { handle: await bootGa4Core({ ...rest, ...governance, onDiagnostic }), events: GA4_EVENTS };
    case "ga4-gtag":
      // 041-04 AC2: consent-governed exactly like "ga4"/"pixel" — the top-level
      // governance (consent/consentStrict/payloadDenylist) is threaded straight into
      // bootGa4Gtag's own gate, with NO helix-rum-style exemption.
      return { handle: await bootGa4Gtag({ ...rest, ...governance, onDiagnostic }), events: GA4_GTAG_EVENTS };
    case "google-ads":
      // 048-01 AC3: consent-governed exactly like "ga4"/"ga4-gtag" — top-level
      // governance (consent/consentStrict/payloadDenylist) threaded straight into
      // bootGoogleAds's own gate, NO helix-rum-style exemption (the AW beacon is
      // ad-consent-governed by design, R-009 §(b)).
      return { handle: await bootGoogleAds({ ...rest, ...governance, onDiagnostic }), events: GOOGLE_ADS_EVENTS };
    case "floodlight":
      // 048-02 AC3: consent-governed exactly like "ga4"/"ga4-gtag"/"google-ads" — top-level
      // governance (consent/consentStrict/payloadDenylist) threaded straight into bootFloodlight's
      // own gate, NO helix-rum-style exemption (the DC beacon family is ad-consent-governed by
      // design, R-009 §(b): "none — fully held" under reject-all). `rest` already carries
      // `activityType` (not `type` — see bootFloodlight's own doc comment on the rename) since
      // `type` was stripped above as the CONNECTOR-KIND discriminant, so no further translation
      // is needed here.
      return { handle: await bootFloodlight({ ...rest, ...governance, onDiagnostic }), events: FLOODLIGHT_EVENTS };
    case "pixel": {
      const { vendor, ...ids } = rest;
      const handle = bootPixelConnector(vendor, { ...ids, ...governance, onDiagnostic });
      // Derive the pixel's vocabulary from the SAME vendor config factory its worker
      // manifest uses (`manifest.events = Object.keys(eventMap)`) — the eventMap keys
      // are id-independent, so this matches the chamber manifest exactly.
      const events = Object.keys(PIXEL_VENDORS[vendor].createConfig(ids).eventMap);
      return { handle, events };
    }
    case "helix-rum":
      // AC3 carve-out: booted from its OWN fields only, sync boot. Of the top-level
      // governance only `consent`/`consentStrict` are threaded (067-11): RUM declares the
      // granted-by-default measurement purpose, so a site's consent input can deny it.
      // No denylist. Its vocabulary is the RUM checkpoints only.
      // spec 028: `onDiagnostic` IS threaded even here — a diagnostic sink is orthogonal
      // to the governance carve-out (RUM still emits endpoint-ceiling/dropped records the
      // inspector should see); it defaults to the console fallback when absent.
      return { handle: bootHelixRum({ ...rest, consent: governance.consent, consentStrict: governance.consentStrict, onDiagnostic }), events: HELIX_RUM_EVENTS };
    case "alloy":
      // 033-02: the analytics vertical. alloy is consent-governed (NOT exempt like
      // helix-rum), so it receives the top-level governance (consent/consentStrict/
      // payloadDenylist) threaded into bootAlloy's strict seam gate — same as ga4/
      // pixels. Its vocabulary is the ONE Analytics pageView (["page_view"]), so the
      // composite fans only page_view to the Edge interact.
      // 033-03: the personalization vertical — the eagerly-reserved box handles
      // (reservedPlacements, from loadEager's reservePersonalization) are handed off HERE
      // so bootAlloy's caps.decisions.deliver fills them (never lazily re-reserving).
      return { handle: await bootAlloy({ ...rest, ...governance, reservedPlacements, compositeEmit, onDiagnostic }), events: ALLOY_EVENTS };
    default:
      // 032-02 owns full JSON-Schema validation with actionable errors; here we fail
      // LOUD rather than silently dropping an unknown connector.
      throw new Error(`airlock boot(config): unknown connector type ${JSON.stringify(type)}`);
  }
}

/**
 * The config-driven boot (spec 032-01 AC1) — *"a few lines + a rich JSON config"*.
 * Takes a project config declaring WHICH connectors (+ ids/endpoints) and the
 * top-level consent/payload governance, boots each declared connector through the
 * SAME per-connector boot logic the per-function boots use, and returns a COMPOSITE
 * handle (AC4) installed on `window.airlock` — its `dispose()`/`setConsent()` fan out
 * across the whole config, and a re-`boot()` disposes the ENTIRE prior composite
 * first (021-01 no-leak, now config-wide).
 *
 * The config SELECTS + PARAMETERIZES connectors; event CAPTURE stays built-in (GA4's
 * UC-1/2/3 wiring; `push()` for custom events) — declarative capture rules are a
 * stated out-of-scope follow-up (spec 032 scope). Config VALIDATION (loud, actionable
 * errors on a malformed config) is spec 032-02; this slice dispatches a well-formed
 * config and fails loud only on an unknown connector type.
 *
 * spec 033-03: `boot(config, { reservedPlacements })` — the loader hands off the
 * eager pre-paint personalization reserve handles (from `reservePersonalization` in
 * loadEager, BEFORE body.appear) so the lazy alloy boot FILLS the already-sized boxes
 * rather than reserving post-paint (the flicker invariant). Absent -> personalization is
 * inert; the analytics path (033-02) is byte-unchanged.
 *
 * spec 048-03: `config.onetrust = { groupPurposeMap, activeGroups?, onetrust?, win? }` — a
 * top-level GOVERNANCE field (sibling of `consent`/`consentStrict`/`payloadDenylist`, NOT an
 * `opts` field) promoting the OneTrust consent-input driver (spec 047) from a per-connector
 * `bootGa4Core` seam to the COMPOSITE. When present, it (a) derives the boot-time consent
 * vector via `resolveOnetrustBootConsent` (mirrors `bootGa4Core`'s own 047-01 fold exactly —
 * `win` always resolves to this function's `globalWin` for THAT read) and threads it as the
 * shared `governance.consent`, so every connector — ad + analytics — boots under the
 * OneTrust-derived vector; and (b) after `createComposite`, subscribes to OneTrust's
 * consent-CHANGE signal ONCE, fanning a change to every member via `composite.setConsent` —
 * so a mid-session accept flushes held Google Ads/Floodlight beacons end-to-end through the
 * REAL composite (the exact gap 047-02's own review flagged as proven-synthetic-only).
 * `boot()` never threads `config.onetrust` into any sub-boot (only the derived
 * `governance.consent` vector reaches one), and `bootConnector` strips any PER-CONNECTOR
 * `onetrust` from an entry before dispatch — so the composite is the SOLE OneTrust
 * subscriber TRUE BY CONSTRUCTION, not merely via the driver's first-writer-wins idempotency
 * guard (see `bootConnector`'s own doc comment — the frame-critique's load-bearing
 * correction). Absent `config.onetrust` -> byte-unchanged (no subscription, no derivation).
 *
 * @param {{ connectors?: Array<{ type: string }>, consent?: Record<string,string>, consentStrict?: boolean, payloadDenylist?: string[], onetrust?: { groupPurposeMap: Record<string, string[]>, activeGroups?: unknown, onetrust?: object, win?: object } }} [config]
 * @param {{ reservedPlacements?: Record<string, Promise<object>>, onDiagnostic?: (record: object) => void }} [opts]
 *   spec 033-03: the eager reserve handles (scope -> handle promise) handed off to alloy's
 *   bootAlloy. spec 028: `onDiagnostic` — a page-level inspector diagnostic sink fanned out to
 *   EVERY connector's seam (so one collector observes the whole composite's enforcement).
 * @returns {Promise<{ push, pushCritical, setConsent, getState, flushNow, stats, dispose }>}
 *   the composite handle (also set on `window.airlock`).
 */
export async function boot(config = {}, opts = {}) {
  // spec 032-02 AC2: validate the config's top-level shape BEFORE booting anything, so a
  // wrong-typed field rejects loud + actionable instead of becoming a cryptic downstream
  // throw. Per-connector validation happens inside bootConnector (naming the connector by
  // index), on the partial-boot-cleanup path so a bad LATER entry disposes earlier ones.
  validateConfig(config);
  const { connectors = [], consent, consentStrict, payloadDenylist, onetrust } = config;
  // spec 048-03 AC1: resolved ONCE, reused below by the composite's OWN change subscription
  // (after `createComposite`) — mirrors `bootGa4Core`'s own `globalWin` (047-01/047-02) so
  // the boot-time read and the change subscription can never disagree on which global they'd
  // read a live OneTrust off.
  const globalWin = typeof window !== "undefined" ? window : undefined;
  // `config.onetrust` present -> DERIVE the vector from OneTrust's own resolved surface (the
  // SAME `{ ...onetrust, win: globalWin }` shape `bootGa4Core` folds — `win` always resolves
  // to the real host global for this READ; `onetrust.win`/`onetrust.onetrust` are seams for
  // the CHANGE subscription only, wired below). Absent -> the explicit top-level `consent`,
  // byte-unchanged.
  //
  // PRECEDENCE (arch/craft fix-round nit, test-pinned in test/eds-boot-config-onetrust.test.js
  // AC1): this is a plain ternary, not a merge — when a host supplies BOTH `config.onetrust`
  // AND an explicit top-level `config.consent`, the DERIVED vector wins unconditionally and
  // `config.consent` is silently dropped for every connector (never folded in alongside it).
  // A host wiring both is presumed to intend OneTrust as authoritative (it supersedes the
  // pre-047 explicit-`consent` seam), so this is intentional, not an oversight.
  const derivedConsent = onetrust ? resolveOnetrustBootConsent({ ...onetrust, win: globalWin }) : consent;
  const governance = { consent: derivedConsent, consentStrict, payloadDenylist };
  // 033-03: the eager pre-paint reserve handles handed off from reservePersonalization.
  const reservedPlacements = opts && opts.reservedPlacements ? opts.reservedPlacements : undefined;
  // spec 028: the page-level inspector diagnostic sink, fanned out to every sub-boot's seam
  // (createAirlock / createWrappedSdkHost) via bootConnector so one collector sees the whole
  // composite. Absent -> each seam keeps its console default (back-compat).
  const onDiagnostic = opts && opts.onDiagnostic;
  // 034-03 AC2: the DEFERRED composite-emit ref. bootAlloy's exposure reporter closes over it
  // (read lazily at deliver-time) and routes proposition_display through it — bound BELOW to THE
  // composite this boot assembles, so a re-boot (installOnWindow swapping window.airlock) can't
  // misroute an in-flight exposure to a different composite. Created empty; populated after
  // createComposite (bootAlloy runs before the composite exists).
  const compositeEmit = { accepts: null, emit: null };
  const booted = [];
  try {
    for (let i = 0; i < connectors.length; i++) {
      // Sequential (config order) so `getState`/`stats` read the declared-first
      // connector deterministically and any boot side effects order predictably.
      booted.push(await bootConnector(connectors[i], governance, i, reservedPlacements, compositeEmit, onDiagnostic));
    }
  } catch (err) {
    // Partial-boot cleanup (craft-review nit): a later entry's throw (unknown
    // type/vendor) must NOT orphan the Workers of connectors that already booted —
    // that would regress the very 021-01 no-leak invariant AC4 establishes. Dispose
    // what we booted (idempotent + null-safe), then rethrow. `window.airlock` is
    // never touched on this path (installOnWindow below is unreached), so no broken
    // composite is installed.
    for (const c of booted) {
      if (c && c.handle && typeof c.handle.dispose === "function") c.handle.dispose();
    }
    throw err;
  }
  const composite = createComposite(booted);
  // spec 048-03 AC2: wire the OneTrust consent-CHANGE subscription ONCE, HERE — AFTER
  // `createComposite`, so `onChange` fans a change to EVERY member via
  // `createComposite.setConsent` (A-fanout — verified 2026-09-14, no new fan-out code
  // needed). Mirrors `bootGa4Core`'s own 047-02 subscription call shape exactly
  // (`onetrust.onetrust ?? globalWin.OneTrust`, `onetrust.win ?? globalWin`) so the two paths
  // cannot drift. Combined with `bootConnector`'s strip (no sub-boot ever receives
  // `onetrust`) and the fact that no sub-boot above was ever handed `config.onetrust` itself
  // (only the derived `governance.consent` vector), the composite is the SOLE subscriber
  // TRUE BY CONSTRUCTION — never merely by the driver's first-writer-wins idempotency guard
  // (A-precedence, frame-critique 2026-09-14). Guarded / back-compat: no `config.onetrust` ->
  // no subscription at all (AC5).
  if (onetrust) {
    const unsubscribeOnetrust = subscribeOnetrustConsentChanges({
      onetrust: onetrust.onetrust ?? (globalWin && globalWin.OneTrust),
      win: onetrust.win ?? globalWin,
      groupPurposeMap: onetrust.groupPurposeMap,
      onChange: (vector) => composite.setConsent(vector),
    });
    // ADR-0028: fold the driver's unsubscribe into composite.dispose so a re-boot
    // (installOnWindow disposes the prior composite) tears down its OneTrust subscription too.
    // Without this the prior subscription stayed installed and its permanent guard no-op'd every
    // re-boot's NEW subscription, stranding the live composite's held ad beacons (refinement-todo
    // § 048-03). The driver's compare-and-clear lets a later subscription on the same host objects
    // survive this teardown, so disposing the OLD composite never strands the NEW one.
    const baseDispose = composite.dispose;
    composite.dispose = () => {
      unsubscribeOnetrust();
      baseDispose();
    };
  }
  // 034-03 AC2: populate the deferred ref (bound to THIS composite) that bootAlloy's exposure
  // reporter closes over — accepts("proposition_display") gates the alloy-only drop, emit fans it
  // to an analytics ["*"] sink. Bound here (not via window.airlock) so a later re-boot can't
  // reroute this composite's alloy exposures to a replacement singleton.
  //
  // 037-01 AC3 (the 1.0 API pin, ADR-0017): a LOCAL predicate over `booted` (NOT
  // `composite.accepts` — removed from the installed handle so the frozen `window.airlock`
  // surface holds exactly `{ push, pushCritical, setConsent, getState, flushNow, stats,
  // dispose }`). Same semantics as the removed method (it iterated this exact `booted` array via
  // the same `acceptsEvent` helper), so this is a behavior-preserving rebind, not a new rule.
  compositeEmit.accepts = (name) => booted.some((c) => acceptsEvent(c.events, name));
  compositeEmit.emit = (evt) => composite.push(evt);
  return installOnWindow(composite);
}

export default bootEdsAnalytics;
