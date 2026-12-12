// Row data for the Adobe compatibility report (spec 064-15). One entry per row of the frozen
// spec 064 inventory (section 2.1 commands, 2.2 area rows, 2.3 field rules, 5 states, 6.1 datastream
// rows). Class comes from the inventory (spec 064 sections 2.1, 2.2, with the 064-19 amendment); `status` and `result` are the recorded outcome in slices
// 064-17..22 and the later closures. Nothing here is a new measurement. `rig/adobe-compat-report.mjs`
// validates and renders it.
//
// status:
//   compared-clean  recorded real-tag corpus replayed through the real chamber, no unexplained difference
//   differential    proven against stock Alloy 2.31.1 in a differential test, not against recorded vendor traffic
//   recorded        captured in the corpus, not replayed through the chamber
//   source-derived  read from the pinned Alloy 2.31.1 source or bundle, no recording
//   synthetic       in-memory inputs built for the check (labelled SYNTHETIC)
//   incompatible    does not work through the airlock in v1.0
//   gap             known gap, outside v1.0
//   live-only       needs a live vendor resource, not checked here
//   not-claimed     no row-specific comparison recorded; no claim made
// `asserts` (compared-clean rows only) lists [test file, title or assertion fragment] pairs; the checker
// requires every fragment to appear in the named test file, so a row is tied to what a test asserts, not
// to a fixture name appearing in the file.
// `fixtures` holds repo-relative files under test/fixtures/adobe-capture; `labels` holds the reason
// where there is no fixture. `tests` holds the repo-relative tests that back a compared-clean row.

const B1 = "test/adobe-b1-replay.test.js";
const B2 = "test/adobe-b2-egress.test.js";
const B3 = "test/adobe-b3-commands.test.js";
const B5 = "test/adobe-b5-martech.test.js";
const fx = (...n) => n.map((x) => `test/fixtures/adobe-capture/${x}.json`);

const row = (id, name, cls, status, result, o = {}) => ({
  id, name, class: cls, status, result, fixtures: o.fixtures ?? [], labels: o.labels ?? [], tests: o.tests ?? [],
});

export const COMMANDS = [
  row("C-01", "configure", "mediated", "compared-clean",
    "S1 (and its viewport, locale, timezone, referrer, edge-domain variants), S2 and S5 compare clean through the chamber with real host values.",
    { fixtures: fx("s1-base", "s2-base", "s5-fresh"), tests: [B1] }),
  row("C-02", "setDebug", "worker-native", "not-claimed",
    "No wire field and no row-specific comparison is recorded. Nothing is claimed beyond the command being in the matrix.",
    { labels: ["none: no wire effect, no fixture"] }),
  row("C-03", "sendEvent", "mediated (chamber-native; egress mediated by the seal)", "compared-clean",
    "S3 base and repeat compare clean (custom XDM, mergeId). The wrapper matches stock for the hook argument and result (064-31).",
    { fixtures: fx("s3-base", "s3-repeat"), tests: [B2, B3] }),
  row("C-04", "applyResponse", "worker-native; site-callable through handle.command (064-26)", "differential",
    "View cache (064-28) and first push (064-29) match stock in differentials. Edge cases of the first push are in C-10.",
    { fixtures: fx("s4-active-base"), labels: ["differential against stock Alloy 2.31.1"] }),
  row("C-05", "getIdentity", "mediated (chamber-native; egress mediated by the seal); site-callable through handle.command (064-26)", "compared-clean",
    "S5 fresh and returning compare clean.", { fixtures: fx("s5-fresh", "s5-returning"), tests: [B3] }),
  row("C-06", "appendIdentityToUrl", "worker-native; site-callable through handle.command (064-26)", "compared-clean",
    "S5 compares clean: adobe_mc carries TS, MCMID (the ECID) and MCORGID, with no network after the acquire.",
    { fixtures: fx("s5-fresh", "s5-returning"), tests: [B3] }),
  row("C-07", "getLibraryInfo", "worker-native; site-callable through handle.command (064-26)", "compared-clean",
    "Reports version 2.31.1 on the S3 replay, with no request of its own.", { fixtures: fx("s3-base"), tests: [B3] }),
  row("C-08", "setConsent", "mediated (chamber-native; egress mediated by the seal)", "compared-clean",
    "S6 out, in and pending-then-in compare clean. The set-consent body and host match stock (064-30). Opt-out forwarding was settled by 068-02, 064-33 and 064-34.",
    { fixtures: fx("s6-in", "s6-out", "s6-pending-in"), tests: [B2, B3] }),
  row("C-09", "createEventMergeId", "worker-native; site-callable through handle.command (064-26)", "compared-clean",
    "Returns a UUID and sends nothing. It has no fixture of its own and is checked on the S3 replay (the UUID shape only).",
    { fixtures: fx("s3-base"), tests: [B3] }),
  row("C-10", "applyPropositions", "host-side", "differential",
    "Rendering, prehiding and link-click collection are built and proven against stock in differentials (064-20, 064-23 to 064-25, 064-28, 064-29, 064-32). This is not full parity. A notification-shaped push does not deliver its decisions to the page, the default web://host/ surface differs in the query, and three smaller gaps are carried (see the residuals).",
    { fixtures: fx("s4-base", "s4-active-base"), labels: ["differential against stock Alloy 2.31.1"] }),
  row("C-11", "evaluateRulesets", "worker-native; rig-only (ADR-0063, not in the handle.command allowlist)", "differential",
    "Runs a rule set against a host-supplied context in the rig. It is not site-callable.",
    { labels: ["differential, rig command; no recorded fixture"] }),
  row("C-12", "subscribeRulesetItems", "worker-native; callback mediated as data through decisions", "differential",
    "Rule-set items reach the page as data. The function-valued callback does not cross the airlock.",
    { labels: ["differential against stock Alloy 2.31.1"] }),
  row("C-13", "createMediaSession", "incompatible until proven", "incompatible",
    "Rejects as unconfigured: bootAlloy has no streamingMedia option. getPlayerDetails is incompatible as a function.",
    { labels: ["source-derived", "test/adobe-b6-surface.test.js"] }),
  row("C-14", "sendMediaEvent", "incompatible until proven", "incompatible",
    "Same unconfigured rejection. The /va request is not on the allowlist and would be held.",
    { labels: ["source-derived", "test/adobe-b6-surface.test.js"] }),
  row("C-15", "getMediaAnalyticsTracker", "incompatible until proven", "incompatible",
    "Legacy bridge over the same streamingMedia config; rejects as unconfigured.",
    { labels: ["source-derived", "test/adobe-b6-surface.test.js"] }),
  row("C-16", "sendPushSubscription", "incompatible until proven", "incompatible",
    "Needs a separate service-worker build and a page-registered worker that alloy.min.js does not contain.",
    { labels: ["source-derived", "test/adobe-b6-surface.test.js"] }),
  row("C-17", "sendConversationEvent", "incompatible until proven", "incompatible",
    "POSTs /brand-concierge/conversations, which is not allowlisted: held at the seal. onStreamResponse is incompatible as a function.",
    { labels: ["source-derived", "test/adobe-b6-surface.test.js"] }),
];

export const FUNCTIONS = [
  row("F-01", "onBeforeEventSend", "incompatible as a function", "source-derived",
    "Cannot cross the airlock. The site shapes xdm before push. The connector reports an unsupported-callback diagnostic (064-19). The wrapper hook sees the same xdm as stock (064-31, ADR-0065).", { labels: ["source-derived", "test/adobe-b3-commands.test.js"] }),
  row("F-02", "clickCollection.filterClickProperties", "incompatible as a function", "source-derived",
    "Click collection is a main-thread concern. Reported as unsupported-callback.", { labels: ["source-derived"] }),
  row("F-03", "onBeforeLinkClickSend", "incompatible as a function", "source-derived",
    "Same as filterClickProperties. The deprecation text names filterClickDetails; the validator key is filterClickProperties.", { labels: ["source-derived"] }),
  row("F-04", "subscribeRulesetItems.callback", "mediated as data", "differential",
    "Items are delivered through the decisions data path.", { labels: ["differential against stock Alloy 2.31.1"] }),
  row("F-05", "createMediaSession.getPlayerDetails", "incompatible as a function", "incompatible",
    "Media is incompatible in v1.0.", { labels: ["source-derived"] }),
  row("F-06", "sendConversationEvent.onStreamResponse", "incompatible as a function", "incompatible",
    "The seal bridges whole responses, not incremental chunks.", { labels: ["source-derived"] }),
];

export const AREAS = [
  row("A-01", "Network", "mediated", "compared-clean",
    "interact, collect, set-consent and identity/acquire compare clean across S0, S3, S5, S6, S8 and S11. Both the adobedc.demdex.net first call and the edge.adobedc.net calls are covered.",
    { fixtures: fx("s0-headless", "s3-base", "s5-fresh", "s6-in", "s11-s1"), tests: [B2] }),
  row("A-02", "Transport", "mediated", "compared-clean",
    "Fetch init (cache, credentials, referrerPolicy, keepalive) is whitelisted and carried; sendBeacon routes as a keepalive POST through the seal. Pixel, script and iframe loads are tagged pixel-not-bridged, script-not-bridged and iframe-not-bridged and do not run. Carried: Blob type (C3), SCRIPT/IFRAME over-report (C4), C5, C7, C8.",
    { fixtures: fx("s0-headless", "s3-base"), tests: [B2] }),
  row("A-03", "Response handling", "worker-native", "compared-clean",
    "The corpus handle types replay with no unknown-handle diagnostic. Four of the eight consumed types appear in the corpus. The other four are source-derived or incompatible (see the handle rows).",
    { fixtures: fx("s1-base", "s9-05"), tests: [B2] }),
  row("A-04", "Storage", "mediated", "compared-clean",
    "Cookie before-state reaches the chamber as real host values: the S2 meta.state.entries equal the recorded kndctr_ cookies (064-17). localStorage and sessionStorage have no row-specific assertion in this report. The consent-retry/storage residual is carried by 064-35 and stays open.",
    { fixtures: fx("s2-base", "s5-returning"), tests: [B1, B3] }),
  row("A-05", "Identity", "mixed", "compared-clean",
    "ECID mint on a fresh profile and reuse on a returning one compare clean (S1, S2, S5). Third-party ID sync was recorded once (S9-05) and its identity:exchange handle replays through the chamber.",
    { fixtures: fx("s2-base", "s5-fresh", "s9-05"), tests: [B1, B2, B3] }),
  row("A-06", "Consent", "mediated", "compared-clean",
    "defaultConsent, in, out and pending compare clean (S6). The hold at the seal is a deliberate exception (D8).",
    { fixtures: fx("s6-in", "s6-out", "s6-pending-in"), tests: [B3] }),
  row("A-07", "Context", "mediated", "compared-clean",
    "Default context is the stock web, device, environment, placeContext set, fed from real host values. Client hints are not collected (carried).",
    { fixtures: fx("s1-base", "s1-viewport", "s1-locale", "s1-timezone", "s1-referrer"), tests: [B1] }),
  row("A-08", "Personalization", "host-side", "differential",
    "Not full parity for Personalization. Closed: SPA view cache (064-23), redirect display (064-24), interact notification (064-25), applyResponse view cache (064-28), first push (064-29). Open: see the residuals.",
    { fixtures: fx("s4-base", "s4-active-base"), labels: ["differential against stock Alloy 2.31.1"] }),
  row("A-09", "Lifecycle", "mixed", "differential",
    "Page view and link-click collection are built as differentials. SPA-view lifecycle is not full parity (see A-08). S7 SPA and link-click inputs replay through the chamber (064-19).",
    { fixtures: fx("s7-base", "s7-repeat"), tests: [B3] }),
  row("A-10", "Errors", "worker-native", "compared-clean",
    "Blocked network and non-200 (S8) compare clean.", { fixtures: fx("s8-blocked", "s8-non200"), tests: [B2] }),
  row("A-11", "Launch and aem-martech", "host-side (verdict: wrapper inside ADR-0063)", "differential",
    "The recorded S10 set-consent and interact bodies replay through the wrapper and the test-only shim against stock. The two collects have no capture: their bodies are a SYNTHETIC differential against stock. The row is not compared-clean for that reason. The Launch extension bridge is live-only.",
    { fixtures: fx("s10-base"), tests: [B5], labels: ["SYNTHETIC collect bodies", "live-only Launch bridge"] }),
  row("A-12", "Components outside the default surface", "incompatible or live-only", "incompatible",
    "Media, Push, BrandConcierge streaming and Advertising are incompatible in v1.0. Audience activation pixels are live-only (tagged pixel-not-bridged). ActivityCollector config is incompatible as configured. The BrandConcierge bc_session_id cookie is covered by the cookie scope and unused.",
    { labels: ["source-derived", "test/adobe-b6-surface.test.js"] }),
  row("A-13", "Debug", "mixed", "synthetic",
    "The Assurance request side (adobeAepValidationToken) is checked with SYNTHETIC page inputs built in memory from s1-base with fake values. The Assurance session itself is live-only.",
    { fixtures: fx("s1-base"), labels: ["SYNTHETIC page inputs", "live-only Assurance session"] }),
];

// Field rules (spec 064 section 2.3). The class is the inventory's.
export const FIELDS = [
  row("R-01", "URL template and action", "fixed", "compared-clean", "Compares clean on every replayed state.", { fixtures: fx("s1-base", "s3-base"), tests: [B1, B2] }),
  row("R-02", "interact vs collect", "input-derived", "differential", "interact for sendEvent matches the recording (S3). collect for the S10 collects has no capture and is a SYNTHETIC differential against stock.", { fixtures: fx("s3-base", "s10-base"), tests: [B2, B5], labels: ["SYNTHETIC collect bodies"] }),
  row("R-03", "requestId", "generated", "compared-clean", "UUID shape matches.", { fixtures: fx("s1-base"), tests: [B1] }),
  row("R-04", "Fetch init", "fixed", "compared-clean", "Carried by the bridge since 064-18.", { fixtures: fx("s3-base"), tests: [B2] }),
  row("R-05", "Content-Type", "fixed", "compared-clean", "text/plain; charset=UTF-8 matches.", { fixtures: fx("s3-base"), tests: [B2] }),
  row("R-06", "implementationDetails", "fixed", "compared-clean", "Version 2.31.1, name and environment match.", { fixtures: fx("s1-base"), tests: [B1] }),
  row("R-07", "timestamp", "generated", "compared-clean", "ISO shape matches.", { fixtures: fx("s1-base"), tests: [B1] }),
  row("R-08", "meta.state.cookiesEnabled", "fixed", "compared-clean", "Matches.", { fixtures: fx("s1-base"), tests: [B1] }),
  row("R-09", "meta.state.entries", "input-derived", "compared-clean", "Matches on the returning profile and with state.", { fixtures: fx("s2-base"), tests: [B1] }),
  row("R-10", "meta.queueTimeMillis", "generated", "compared-clean", "Shape matches; the value is volatile.", { fixtures: fx("s1-base"), tests: [B1] }),
  row("R-11", "query.identity.fetch", "fixed", "compared-clean", "Matches. 064-30 sets thirdPartyCookiesEnabled:false for the aem-martech path (S10).", { fixtures: fx("s1-base", "s10-base"), tests: [B1, B5] }),
  row("R-12", "ECID", "server-context-derived (fresh), input-derived (returning)", "compared-clean", "Minted by the first response; reused on a returning profile.", { fixtures: fx("s5-fresh", "s5-returning"), tests: [B3] }),
  row("R-13", "web.webPageDetails.URL", "input-derived", "compared-clean", "Real host value, no longer the shim.", { fixtures: fx("s1-base"), tests: [B1] }),
  row("R-14", "web.webReferrer.URL", "input-derived", "compared-clean", "Real host value; the referrer variant compares clean.", { fixtures: fx("s1-referrer"), tests: [B1] }),
  row("R-15", "environment.browserDetails.viewportWidth/Height", "input-derived", "compared-clean", "Real host value; the viewport variant compares clean.", { fixtures: fx("s1-viewport"), tests: [B1] }),
  row("R-16", "device.screenWidth/Height and orientation", "input-derived", "compared-clean", "Real host value.", { fixtures: fx("s1-viewport"), tests: [B1] }),
  row("R-17", "Client hints", "input-derived", "not-claimed", "High-entropy client hints are not collected. This is a carried gap, so no claim is made.", { fixtures: fx("s13-vpn-ch"), labels: ["carried gap"] }),
  row("R-18", "placeContext.localTime and localTimezoneOffset", "generated, input-derived", "compared-clean", "The timezone variant compares clean.", { fixtures: fx("s1-timezone"), tests: [B1] }),
  row("R-19", "Accept-Language", "browser-set", "not-claimed", "Set by the browser, not by Alloy or the chamber. The owner accepted the S12 header differences as capture setup.", { fixtures: fx("s1-locale", "s12-owner"), labels: ["browser-set"] }),
  row("R-20", "eventMergeId", "generated", "compared-clean", "UUID shape; the S3 mergeId round-trips.", { fixtures: fx("s3-base"), tests: [B3] }),
  row("R-21", "adobe_mc", "input-derived", "compared-clean", "Produced by appendIdentityToUrl in S5. Reading an inbound adobe_mc has no recording and is not claimed.", { fixtures: fx("s5-fresh"), tests: [B3] }),
  row("R-22", "adobeAepValidationToken", "input-derived", "synthetic", "Checked with SYNTHETIC page inputs only (064-22).", { labels: ["SYNTHETIC page inputs", "source-derived"] }),
  row("R-23", "Consent endpoint", "fixed", "compared-clean", "privacy/set-consent matches (S6, S10).", { fixtures: fx("s6-in", "s10-base"), tests: [B2, B5] }),
  row("R-24", "Identity endpoint", "fixed", "compared-clean", "identity/acquire matches (S5).", { fixtures: fx("s5-fresh"), tests: [B2, B3] }),
  row("R-25", "Apex probe cookie", "generated", "compared-clean", "The S2 replay carries the real host domain in meta.state.domain (064-17). The probe cookie has no wire field and no row-specific assertion.", { fixtures: fx("s2-base"), tests: [B1] }),
  row("R-26", "Caller-supplied fields", "caller-supplied", "compared-clean", "xdm, mergeId and decisionScopes reach the wire (S3, S4).", { fixtures: fx("s3-base", "s4-base"), tests: [B3] }),
  row("R-27", "x-adobe-edge header", "server-context-derived", "recorded", "Delivered to the chamber but not acted on (F2, carried).", { fixtures: fx("s1-base"), labels: ["carried F2"] }),
];

// Capture states (spec 064 section 5).
export const STATES = [
  row("S-00", "S0 positive control, native beacon", "control", "compared-clean", "Headed and headless compare clean.", { fixtures: fx("s0-headed", "s0-headless"), tests: [B2] }),
  row("S-01", "S1 page view, fresh (+ variants)", "page view", "compared-clean", "Base, repeats and the five variants compare clean. The first-party CNAME case (DS-29, DS-36 kind) was never recorded.", { fixtures: fx("s1-base", "s1-repeat-1", "s1-repeat-2", "s1-viewport", "s1-locale", "s1-timezone", "s1-referrer", "s1-edge-domain"), tests: [B1] }),
  row("S-02", "S2 page view, returning", "page view", "compared-clean", "Base and repeat compare clean.", { fixtures: fx("s2-base", "s2-repeat"), tests: [B1] }),
  row("S-03", "S3 sendEvent, custom XDM and mergeId", "sendEvent", "compared-clean", "Base and repeat compare clean.", { fixtures: fx("s3-base", "s3-repeat"), tests: [B3] }),
  row("S-04", "S4 decisionScopes and renderDecisions", "personalization", "differential", "No-decision and active shapes replay through the chamber. Rendering is proven by differentials, not full parity.", { fixtures: fx("s4-base", "s4-repeat", "s4-active-base", "s4-active-repeat"), tests: [B3] }),
  row("S-05", "S5 getIdentity and appendIdentityToUrl", "identity", "compared-clean", "Fresh and returning compare clean.", { fixtures: fx("s5-fresh", "s5-returning"), tests: [B3] }),
  row("S-06", "S6 setConsent out, in, pending then in", "consent", "compared-clean", "All three compare clean.", { fixtures: fx("s6-out", "s6-in", "s6-pending-in"), tests: [B3] }),
  row("S-07", "S7 link click and SPA view change", "lifecycle", "compared-clean", "Base and repeat replay clean. The S7 manifest records the post-pushState URL.", { fixtures: fx("s7-base", "s7-repeat"), tests: [B3] }),
  row("S-08", "S8 error shapes", "errors", "compared-clean", "Blocked network and non-200 compare clean.", { fixtures: fx("s8-blocked", "s8-non200"), tests: [B2] }),
  row("S-09", "S9 datastream config states (13 recordings)", "datastream", "recorded", "Recorded once per state (D12). Only S9-05 replays through the chamber. S9-07 and S9-08 were never recorded. See the datastream rows.", { fixtures: fx("s9-00", "s9-01", "s9-02", "s9-03", "s9-04", "s9-05", "s9-06", "s9-09", "s9-10", "s9-11", "s9-12") }),
  row("S-10", "S10 aem-martech POC site", "launch", "differential", "set-consent and interact replay from the recording. The two collects have no capture and are a SYNTHETIC differential against stock, so the row is not compared-clean.", { fixtures: fx("s10-base", "s10-repeat"), tests: [B5], labels: ["SYNTHETIC collect bodies"] }),
  row("S-11", "S11 second-day drift", "drift", "compared-clean", "The day-2 S1 and S3 replay through the chamber with the recorded transport and the x-adobe-edge header, and no unknown handle.", { fixtures: fx("s11-s1", "s11-s3"), tests: [B2] }),
  row("S-12", "S12 normal-browser reference", "reference", "recorded", "A partial input state (owner HAR, demdex interact call only). The owner accepted the differences as capture setup.", { fixtures: fx("s12-owner") }),
  row("S-13", "S13 egress response-field pair", "reference", "recorded", "No response-field differences between the US default and the CH VPN exits, recorded with the datastream at baseline.", { fixtures: fx("s13-default", "s13-vpn-ch") }),
];

const S9_ = (n) => fx(`s9-${n}`);
const NOEFF = "no effect (C)";
const ds = (n, name, disp, status, result, o = {}) => row(`DS-${String(n).padStart(2, "0")}`, name, disp, status, result, o);
const NOEFF_RESULT = "Flipped in the combined state S9-11. Recorded once, not replayed.";
const NOEFF_FIX = { fixtures: S9_("11") };

export const DATASTREAM = [
  ds(1, "Analytics service", "S9-09", "recorded", "Analytics off recorded; the Analytics receipt is not wire-visible.", { fixtures: S9_("09") }),
  ds(2, "Analytics report suite ID", NOEFF, "live-only", "Downstream reporting is live-only (spec 4.9). The no-effect flip was recorded in S9-11 and is partial.", NOEFF_FIX),
  ds(3, "Analytics Visitor ID namespace", NOEFF, "recorded", NOEFF_RESULT, NOEFF_FIX),
  ds(4, "Analytics report suite overrides", NOEFF, "not-claimed", "S9-11 did not flip the override lists. Unverified.", NOEFF_FIX),
  ds(5, "Target service", "S9-10", "recorded", "Target off: the decisions handle vanished after about 61 s.", { fixtures: S9_("10") }),
  ds(6, "Target property token", "S9-02", "recorded", "Cleared: the airlock decision disappeared after about 61 s; restored in S9-03.", { fixtures: S9_("02") }),
  ds(7, "Target environment ID", "S9-01", "recorded", "Switched to another existing environment: no response change in 12 min.", { fixtures: S9_("01") }),
  ds(8, "Target Third Party ID namespace", NOEFF, "recorded", NOEFF_RESULT, NOEFF_FIX),
  ds(9, "Target property token overrides", NOEFF, "not-claimed", "S9-11 did not flip the override lists. Unverified.", NOEFF_FIX),
  ds(10, "Audience Manager service", "S9-03", "not-claimed", "Audience Manager was never on the datastream, so S9-03 restored Target only. Unverified.", { fixtures: S9_("03") }),
  ds(11, "Audience Manager cookie destinations", "S9-04", "recorded", "On, in one save with DS-10 and DS-12: no response change in 10 min.", { fixtures: S9_("04") }),
  ds(12, "Audience Manager URL destinations", "S9-04", "recorded", "On, in one save with DS-11: no response change in 10 min. URL destinations do not leave the chamber (IMG tagged pixel-not-bridged).", { fixtures: S9_("04"), labels: ["live-only effect"] }),
  ds(13, "Experience Platform service", "S9-07", "not-claimed", "S9-07 was skipped: no owned dataset or schema. Unverified.", { labels: ["no fixture: window skipped"] }),
  ds(14, "Experience Platform event datasets", "S9-07", "not-claimed", "S9-07 was skipped. Unverified.", { labels: ["no fixture: window skipped"] }),
  ds(15, "Experience Platform profile dataset", "S9-08", "not-claimed", "S9-08 was skipped. Unverified.", { labels: ["no fixture: window skipped"] }),
  ds(16, "Mapping schema and Data Prep rules", NOEFF, "not-claimed", "Data Prep was not flipped or read. Unverified.", NOEFF_FIX),
  ds(17, "Decision Management", "gap, live-only", "gap", "Needs an owned decision. Client side is decisionScopes in the interact body. Outside v1.0 (D11).", { labels: ["source-derived", "live-only"] }),
  ds(18, "Edge Segmentation", "gap, live-only", "gap", "Needs an owned segment. Outside v1.0 (D11).", { labels: ["source-derived", "live-only"] }),
  ds(19, "Personalization Destinations", "gap, live-only", "gap", "Needs an owned destination. Outside v1.0 (D11).", { labels: ["source-derived", "live-only"] }),
  ds(20, "Adobe Journey Optimizer", "gap, live-only", "gap", "Needs an owned campaign. Client side is personalization.surfaces in the interact body. Outside v1.0 (D11).", { labels: ["source-derived", "live-only"] }),
  ds(21, "Event dataset overrides", NOEFF, "not-claimed", "S9-11 did not flip the override lists. Unverified.", NOEFF_FIX),
  ds(22, "Adobe Advertising service", "gap, live-only", "gap", "Incompatible client side (B6). Outside v1.0 (D11).", { labels: ["source-derived", "live-only"] }),
  ds(23, "Event Forwarding service", NOEFF, "not-claimed", "No Launch property was provided; not flipped. Unverified.", NOEFF_FIX),
  ds(24, "Media Analytics", "gap, live-only", "gap", "Trigger is createMediaSession and /va; incompatible client side. Outside v1.0 (D11).", { labels: ["source-derived", "live-only"] }),
  ds(25, "Geo Lookup", NOEFF, "recorded", NOEFF_RESULT, NOEFF_FIX),
  ds(26, "Network Lookup", NOEFF, "recorded", NOEFF_RESULT, NOEFF_FIX),
  ds(27, "Device Lookup", NOEFF, "recorded", NOEFF_RESULT, NOEFF_FIX),
  ds(28, "IP Obfuscation", NOEFF, "recorded", "Strongest setting recorded in S9-11. The S13 egress check ran with it off and is not verified for it on.", NOEFF_FIX),
  ds(29, "First Party ID cookie", "S9-06", "not-claimed", "The FPID never reached the Edge: no first-party CNAME. Unverified.", { fixtures: S9_("06") }),
  ds(30, "Third Party ID Sync", "S9-05", "compared-clean", "An identity:exchange handle appeared after about 61 s, followed by ID-sync requests the chamber egress list must cover. Replays through the chamber.", { fixtures: S9_("05"), tests: [B2] }),
  ds(31, "Container ID overrides", NOEFF, "not-claimed", "S9-11 did not flip the override lists. Unverified.", NOEFF_FIX),
  ds(32, "Access Type", "S9-12", "recorded", "Authenticated only: the unauthenticated sendEvent failed as expected.", { fixtures: S9_("12") }),
  ds(33, "Bot detection rules", NOEFF, "not-claimed", "The rule used the referer header, which the page sets to its own URL, so it probably never fired. Unverified.", NOEFF_FIX),
  ds(34, "Dynamic datastream configuration rules", "gap, live-only", "gap", "Evaluated Edge-side; not read. Outside v1.0 (D11).", { labels: ["source-derived", "live-only"] }),
  ds(35, "Page-sent edgeConfigOverrides", "S9-00", "recorded", "The page sends enabled:false for Target and Analytics with no IDs. Recorded.", { fixtures: S9_("00") }),
  ds(36, "Edge domain (first-party CNAME or Adobe)", "S1 edge-domain variant", "compared-clean", "The Adobe-default variant compares clean (S1). A first-party CNAME was never recorded, so that case is not claimed.", { fixtures: fx("s1-edge-domain"), tests: [B1] }),
];

export const HANDLES = [
  row("H-01", "state:store", "consumed", "compared-clean", "Appears in S1; replays clean.", { fixtures: fx("s1-base"), tests: [B1] }),
  row("H-02", "identity:result", "consumed", "compared-clean", "Appears in S1 and S5; replays clean.", { fixtures: fx("s1-base", "s5-fresh"), tests: [B1] }),
  row("H-03", "identity:exchange", "consumed", "compared-clean", "Appears in S9-05; replays through the chamber.", { fixtures: fx("s9-05"), tests: [B2] }),
  row("H-04", "personalization:decisions", "consumed", "differential", "Appears in S4. The B3 replay asserts the request side only. Handling and rendering are proven in B4 differentials, which are not full parity.", { fixtures: fx("s4-active-base"), labels: ["differential against stock Alloy 2.31.1"] }),
  row("H-05", "activation:push", "consumed", "source-derived", "Not in the corpus. Cookie destinations are dropped as un-granted names unless kndctr_ prefixed; URL destinations tag pixel-not-bridged.", { labels: ["source-derived", "test/adobe-b6-surface.test.js"] }),
  row("H-06", "activation:pull", "consumed", "source-derived", "Not in the corpus. Edge Segmentation is DS-18.", { labels: ["source-derived"] }),
  row("H-07", "media-analytics:new-session", "consumed", "incompatible", "Media is incompatible in v1.0.", { labels: ["source-derived"] }),
  row("H-08", "brand-concierge:conversation", "consumed", "incompatible", "Needs /brand-concierge/conversations, which is not allowlisted.", { labels: ["source-derived"] }),
  row("H-09", "locationHint:result", "observed, ignored by Alloy", "recorded", "Observed in the corpus; Alloy ignores it.", { fixtures: fx("s1-base") }),
  row("H-10", "consent:preferences", "observed, ignored by Alloy", "recorded", "Observed in the corpus; Alloy ignores it.", { fixtures: fx("s6-in") }),
];

export const FAMILIES = [
  { key: "commands", title: "Commands (spec 2.1)", rows: COMMANDS, expect: 17 },
  { key: "functions", title: "Function-valued options (spec 2.1)", rows: FUNCTIONS, expect: 6 },
  { key: "areas", title: "Area rows (spec 2.2)", rows: AREAS, expect: 13 },
  { key: "handles", title: "Response handle types (spec 2.2, 6.5)", rows: HANDLES, expect: 10 },
  { key: "fields", title: "Field rules (spec 2.3)", rows: FIELDS, expect: 27 },
  { key: "states", title: "Capture states (spec 5)", rows: STATES, expect: 14 },
  { key: "datastream", title: "Datastream settings (spec 6.1)", rows: DATASTREAM, expect: 36 },
];

// Per-row evidence for compared-clean rows: [test file, fragment of the title or assertion that proves it].
const A = {
  b1eq: [B1, "the chamber's request equals the recorded stock request"],
  b1s2: [B1, "S2 returning feeds the recorded cookies into meta.state.entries"],
  b1s5f: [B1, "S5 fresh asks identity/acquire with the recorded body"],
  b1ctx: [B1, "a reduced `context` is the site's opt-in"],
  b1body: [B1, "diffBodies(sent.body, expected.request_body)"],
  b1rid: [B1, "requestIdValid"],
  b1dom: [B1, "expect(state.domain)"],
  b2tr: [B2, "the browser's request carries the recorded transport"],
  b2init: [B2, "expect(sent.init).toEqual({ cache: \"no-cache\""],
  b2ct: [B2, '"content-type", "accept-language"'],
  b2id: [B2, "identity/acquire on demdex (S5 fresh)"],
  b2con: [B2, "set-consent leaves on the recorded host and path"],
  b2blk: [B2, "blocked network: both hosts fail"],
  b2non: [B2, "non-200: the recorded 400"],
  b2bea: [B2, "a beacon on an allowed destination is bridged as a keepalive POST"],
  b2load: [B2, "load in the chamber is tagged with its reason"],
  b2hand: [B2, "the recorded corpus raises none"],
  b3clean: [B3, "the interact compares clean"],
  b3lib: [B3, "SR-14.1 getLibraryInfo reports the pinned build version"],
  b3mid: [B3, "createEventMergeId returns a UUID (format only)"],
  b3idf: [B3, "fresh: getIdentity and appendIdentityToUrl"],
  b3idr: [B3, "returning: nothing is sent, the stored ECID is the identity"],
  b3in: [B3, "s6-in: nothing leaves while pending"],
  b3out: [B3, "s6-out: queued events are dropped"],
  b3pen: [B3, "s6-pending-in: a three-second wait"],
  b3scope: [B3, "the first interact carries the scope"],
  b3s7: [B3, "the three interacts compare clean"],
  b5rec: [B5, "AC2 (recorded S10): the airlock run sends set-consent"],
  b5int: [B5, "the interact body is the recorded one"],
  b5con: [B5, "the set-consent body equals the recording"],
  b5syn: [B5, "AC2 (SYNTHETIC, no collect capture)"],
};
const S6 = [A.b3in, A.b3out, A.b3pen];
export const ASSERTS = {
  "C-01": [A.b1eq, A.b1s2, A.b1s5f],
  "C-03": [A.b2tr, A.b3clean],
  "C-05": [A.b3idf, A.b3idr],
  "C-06": [A.b3idf, A.b3idr],
  "C-07": [A.b3lib],
  "C-08": [...S6, A.b2con],
  "C-09": [A.b3mid],
  "A-01": [A.b2tr, A.b2id, A.b2con, A.b2blk],
  "A-02": [A.b2init, A.b2bea, A.b2load, A.b2tr],
  "A-03": [A.b2hand],
  "A-04": [A.b1s2, A.b3idr],
  "A-05": [A.b1s2, A.b3idf, A.b2hand],
  "A-06": S6,
  "A-07": [A.b1eq, A.b1ctx],
  "A-10": [A.b2blk, A.b2non],
  "H-01": [A.b1eq],
  "H-02": [A.b1eq, A.b1s5f],
  "H-03": [A.b2hand],
  "R-01": [A.b1eq, A.b2tr],
  "R-03": [A.b1rid],
  "R-04": [A.b2init],
  "R-05": [A.b2ct],
  "R-06": [A.b1body],
  "R-07": [A.b1body],
  "R-08": [A.b1body],
  "R-09": [A.b1s2],
  "R-10": [A.b1body],
  "R-11": [A.b1body, A.b5int],
  "R-12": [A.b3idf, A.b3idr],
  "R-13": [A.b1body],
  "R-14": [A.b1eq],
  "R-15": [A.b1eq],
  "R-16": [A.b1eq],
  "R-18": [A.b1eq],
  "R-20": [A.b3lib, A.b3mid, A.b3clean],
  "R-21": [A.b3idf],
  "R-23": [A.b2con, A.b5con],
  "R-24": [A.b2id, A.b3idf],
  "R-25": [A.b1dom],
  "R-26": [A.b3clean, A.b3scope],
  "S-00": [A.b2tr],
  "S-01": [A.b1eq],
  "S-02": [A.b1eq],
  "S-03": [A.b3clean],
  "S-05": [A.b3idf, A.b3idr],
  "S-06": S6,
  "S-07": [A.b3s7],
  "S-08": [A.b2blk, A.b2non],
  "S-11": [A.b2tr],
  "DS-30": [A.b2hand],
  "DS-36": [A.b1eq],
};

export const RESIDUALS = [
  "Notification-shaped push (064-32): the push does not deliver its decisions to the page.",
  "The default surface web://host/ appears in the query; the difference is unattributed and filtered in the test wire view.",
  "Awaited-apply ordering of the push request against navigation is a stock race and is not asserted. A bare decisionScopes: null renders the cache view where stock does not (cause unverified).",
  "Consent-retry/storage (064-35) and the getTld mirror stay open; B5/T9: a vendor retry after settlement is outside the bounded guarantee.",
  "T5r proves a pre-snapshot drop sends nothing and leaves no pending entry. A drop after a gate snapshot is not directly witnessed (owner-approved limit). T5p runs the real wrapped host and core with a hermetic Worker chamber side.",
  "The browser-oracle failure on the accepted 064-32 docs commit and the earlier failed B4 CI run are undiagnosed.",
  "Bug 007 residuals and the 064-24 redirect-order flake are carried by their own records.",
];
