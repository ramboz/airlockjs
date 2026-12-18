// 071-63: local recording of stock Alloy in-page outputs (console lines, thrown messages, validator errors).
// The pinned stock bundle runs in real Chromium with boot:false and a network guard: every request is served from
// this process (the page and the bundle) or aborted and counted, every WebSocket is closed and counted, and the
// recording fails unless the outbound count is zero. No Edge, vendor or other host is ever contacted.
// 071-75 adds a third scenario set (SCENARIOS_75, fixture local-recording-071-75.json) with a page-side wire stub; see the comment there.
// 071-83 adds a fourth set (SCENARIOS_83, fixture local-recording-071-83.json): hook writes that need no page global.
// 071-84 adds a fifth set (SCENARIOS_84, fixture local-recording-071-84.json) for SR-22.3 only.
// 071-87 adds a sixth (SCENARIOS_87, fixture local-recording-071-87.json; the custom-path interact is recorded as a request only, never answered).
// 071-100 adds a seventh (SCENARIOS_100, fixture local-recording-071-100.json; the custom edgeDomain interact is recorded as a request only, held by host and never answered).
// 071-104 adds an eighth (SCENARIOS_104, fixture local-recording-071-104.json): one held-request scenario per click-collection key; keyScenario is reusable.
// 071-111 adds a ninth (SCENARIOS_111, fixture local-recording-071-111.json): a throwing link filter, request held; records what stock logs and what reaches the page.
// 071-105 adds a tenth (SCENARIOS_105, fixture local-recording-071-105.json): held-request scenarios for prehidingStyle and targetMigrationEnabled.
// 072-03 adds an eleventh (SCENARIOS_72, fixture local-recording-072-03.json): stock `applyPropositions` over dom-action propositions held in the page, request held.
// 071-65 adds a second scenario set (SCENARIOS_65) with its own fixture; the 071-63 set and fixture are unchanged.
//   AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/adobe-local-recording.mjs                       # write the 071-63 fixture
//   AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/adobe-local-recording.mjs --slice=071-65        # write the 071-65 fixture
//   AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/adobe-local-recording.mjs --slice=071-65 --print   # dry run, print only
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { ALLOY_SHA256, ALLOY_VERSION, ensureAlloyBundle } from "./adobe-b1-replay.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FIXTURE = "test/fixtures/adobe-capture/local-recording-071-63.json";
export const FIXTURE_65 = "test/fixtures/adobe-capture/local-recording-071-65.json";
export const FIXTURE_75 = "test/fixtures/adobe-capture/local-recording-071-75.json";
export const FIXTURE_83 = "test/fixtures/adobe-capture/local-recording-071-83.json";
export const FIXTURE_84 = "test/fixtures/adobe-capture/local-recording-071-84.json";
export const FIXTURE_87 = "test/fixtures/adobe-capture/local-recording-071-87.json";
export const FIXTURE_100 = "test/fixtures/adobe-capture/local-recording-071-100.json";
export const FIXTURE_104 = "test/fixtures/adobe-capture/local-recording-071-104.json";
export const FIXTURE_111 = "test/fixtures/adobe-capture/local-recording-071-111.json";
export const FIXTURE_105 = "test/fixtures/adobe-capture/local-recording-071-105.json";
export const FIXTURE_72 = "test/fixtures/adobe-capture/local-recording-072-03.json";
const HARNESS = "rig/adobe-local-recording.mjs";
const ORIGIN = "https://local-recording.test";
const DS = "23190fa7-9e6b-4250-b87b-abcdc8ebc297";
const ORG = "DEADBEEFDEADBEEFDEADBEEF@AdobeOrg";
const BASE = { datastreamId: DS, orgId: ORG, defaultConsent: "in" };

const LAUNCH_ARGS = [
  "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings",
  "--disable-domain-reliability", "--disable-default-apps",
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
];

/**
 * Each scenario runs in a fresh page against a fresh stock instance named "alloy" (the instance name the chamber
 * also uses). `a` queues a stock command, `settle` reports ok / err / pending, `mark` writes a console marker.
 * None of them may start a network request: the harness would count it and fail.
 */
export const SCENARIOS = {
  "debug-on-off": {
    rows: ["SR-02.1"],
    run: async (a, settle, mark, cfg) => {
      const out = {};
      out.configure = await settle(a("configure", cfg));
      mark("before-setDebug");
      out.on = await settle(a("setDebug", { enabled: true }));
      mark("debug-on");
      out.libOn = await settle(a("getLibraryInfo")).then((r) => ({ debugEnabled: r.ok && r.ok.libraryInfo.configs.debugEnabled }));
      out.off = await settle(a("setDebug", { enabled: false }));
      mark("debug-off");
      out.libOff = await settle(a("getLibraryInfo")).then((r) => ({ debugEnabled: r.ok && r.ok.libraryInfo.configs.debugEnabled }));
      return out;
    },
  },
  "debug-config": {
    rows: ["SR-02.2"],
    run: async (a, settle, mark, cfg) => {
      const out = {};
      mark("before-configure");
      out.configure = await settle(a("configure", { ...cfg, debugEnabled: true }));
      mark("after-configure");
      out.lib = await settle(a("getLibraryInfo")).then((r) => ({ debugEnabled: r.ok && r.ok.libraryInfo.configs.debugEnabled }));
      return out;
    },
  },
  "configure-twice": {
    rows: ["E-01"],
    run: async (a, settle, mark, cfg) => ({ first: await settle(a("configure", cfg)), second: await settle(a("configure", cfg)) }),
  },
  "command-before-configure": {
    rows: ["E-02"],
    run: async (a, settle) => ({ getLibraryInfo: await settle(a("getLibraryInfo")), sendEvent: await settle(a("sendEvent", {})) }),
  },
  "unknown-command": {
    rows: ["E-03"],
    run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", cfg)), unknown: await settle(a("bogus")) }),
  },
  "validators": {
    rows: ["E-04.1", "E-04.2", "E-04.3", "E-04.4", "E-04.5", "E-04.6", "E-04.7", "E-04.8", "E-41"],
    run: async (a, settle, mark, cfg) => {
      const out = { configure: await settle(a("configure", cfg)) };
      out.required = await settle(a("applyResponse", {}));
      out.unknownField = await settle(a("applyResponse", { responseBody: { handle: [] }, foo: 1 }));
      out.objectOf = await settle(a("applyResponse", { responseBody: "x" }));
      out.arrayOf = await settle(a("applyResponse", { responseBody: { handle: [1] } }));
      out.defaultLink = await settle(a("getIdentity", { namespaces: "x" }));
      out.sendEventLink = await settle(a("sendEvent", { type: 5 }));
      out.applyResponseLink = await settle(a("applyResponse", {}));
      return out;
    },
  },
  "config-errors": {
    rows: ["E-06.1"],
    run: async (a, settle, mark, cfg) => {
      // A missing orgId; the other config failures each run in their own fresh page below.
      return { missingOrg: await settle(a("configure", { datastreamId: cfg.datastreamId })), then: await settle(a("getLibraryInfo")) };
    },
  },
  "config-missing-datastream": { rows: ["E-06.1"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { orgId: cfg.orgId })) }) },
  "config-wrong-type": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, orgId: 5 })) }) },
  "config-bad-edge-domain": { rows: ["E-06.4"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, edgeDomain: "bad domain!" })) }) },
  "config-bad-enum": { rows: ["E-06.6"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, defaultConsent: "maybe" })) }) },
  "config-combined": { rows: ["E-06.9"], run: async (a, settle) => ({ configure: await settle(a("configure", { orgId: 5, edgeDomain: "bad domain!", defaultConsent: "maybe" })) }) },
  "config-unique": {
    rows: ["E-06.2"],
    run: async (a, settle, mark, cfg) => {
      const b = window.alloyB;
      return b ? { first: await settle(a("configure", cfg)), second: await settle(b("configure", cfg)) } : { noSecondInstance: true };
    },
  },
  "edge-config-id": {
    rows: ["E-05"],
    run: async (a, settle, mark, cfg) => ({
      alias: await settle(a("configure", { edgeConfigId: cfg.datastreamId, orgId: cfg.orgId, defaultConsent: "in" })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ datastreamId: r.ok && r.ok.libraryInfo.configs.datastreamId, edgeConfigId: r.ok && r.ok.libraryInfo.configs.edgeConfigId })),
    }),
  },
  "edge-config-id-conflict": {
    rows: ["E-05"],
    run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, edgeConfigId: "11111111-1111-1111-1111-111111111111" })) }),
  },
  "failed-configure-pending": {
    rows: ["E-07"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { datastreamId: cfg.datastreamId })),
      getLibraryInfo: await settle(a("getLibraryInfo"), 800),
      applyResponse: await settle(a("applyResponse", {}), 800),
    }),
  },
  "third-party-cookies-off": {
    rows: ["E-10"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, thirdPartyCookiesEnabled: false })),
      core: await settle(a("getIdentity", { namespaces: ["CORE"] })),
    }),
  },
  "component-error-prefix": {
    rows: ["E-42"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", cfg)),
      createMediaSession: await settle(a("createMediaSession", { playerId: "p" })),
    }),
  },
};

/**
 * 071-65 (REC-2). Same rules as above: no scenario may start a network request. Consent states are reached only
 * through the configuration (defaultConsent pending / out) or a stored consent cookie, never through a setConsent
 * request. The two sendEvent scenarios that run under consent in stop at the hook, before any request. Scenario
 * bodies are serialized into the page, so they use literals only. A stored consent cookie scenario (SR-27.2) was tried
 * and dropped: stock then attempted an identity request, so it cannot be recorded with zero outbound requests.
 */
export const SCENARIOS_65 = {
  "wrong-type-boolean": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, thirdPartyCookiesEnabled: "yes" })) }) },
  "wrong-type-callback": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, onBeforeEventSend: 5 })) }) },
  "wrong-type-regexp": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, downloadLinkQualifier: 5 })) }) },
  "wrong-type-array": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, context: "web" })) }) },
  "wrong-type-integer": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, streamingMedia: { channel: "c", playerName: "p", mainPingInterval: 12.5 } })) }) },
  "wrong-type-number": { rows: ["E-06.3"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, streamingMedia: { channel: "c", playerName: "p", mainPingInterval: "x" } })) }) },
  "config-all-problems": {
    rows: ["E-06.9"],
    run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { datastreamId: cfg.datastreamId, orgId: 5, context: ["bogus"] })) }),
  },
  "default-consent-enum": {
    rows: ["E-06.6"],
    run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, defaultConsent: "maybe" })) }),
  },
  "append-identity-pending": {
    rows: ["E-19.2"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, defaultConsent: "pending", debugEnabled: true })),
      appendIdentityToUrl: await settle(a("appendIdentityToUrl", { url: "https://example.com/landing" })),
    }),
  },
  "append-identity-default-out": {
    rows: ["E-19.3"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, defaultConsent: "out" })),
      appendIdentityToUrl: await settle(a("appendIdentityToUrl", { url: "https://example.com/landing" })),
    }),
  },
  "default-out-send": {
    rows: ["E-18"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, defaultConsent: "out" })),
      sendEvent: await settle(a("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } })),
    }),
  },
  "merge-id": {
    rows: ["SR-13"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", cfg)),
      first: await settle(a("createEventMergeId")),
      second: await settle(a("createEventMergeId")),
    }),
  },
  "click-filter-config": {
    rows: ["SR-22.3"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, clickCollectionEnabled: true, clickCollection: { filterClickProperties: (p) => p } })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ clickCollectionEnabled: r.ok && r.ok.libraryInfo.configs.clickCollectionEnabled })),
    }),
  },
  "global-config-overrides": {
    rows: ["SR-35.3"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, edgeConfigOverrides: { unknownKey: { nested: true }, another: 1 } })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ edgeConfigOverrides: r.ok && r.ok.libraryInfo.configs.edgeConfigOverrides })),
    }),
  },
  "hook-throws": {
    rows: ["E-15"],
    run: async (a, settle, mark, cfg) => {
      let calls = 0;
      const out = {
        configure: await settle(a("configure", { ...cfg, onBeforeEventSend: () => { calls += 1; throw new Error("hook failed"); } })),
        sendEvent: await settle(a("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } })),
      };
      out.hookCalls = calls;
      return out;
    },
  },
  "hook-returns-false": {
    rows: ["E-16"],
    run: async (a, settle, mark, cfg) => {
      let calls = 0;
      const out = {
        configure: await settle(a("configure", { ...cfg, onBeforeEventSend: () => { calls += 1; return false; } })),
        sendEvent: await settle(a("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } })),
      };
      out.hookCalls = calls;
      return out;
    },
  },
};

/**
 * 071-75 (retry rows). A scenario with `wire: true` sees `window.__wire`: the page's own `fetch` and `navigator.sendBeacon` are
 * replaced before stock loads by a stub that records the request URL and body in the page and returns a promise that never settles
 * (`sendBeacon` returns true). No request leaves the browser and no response is made up, so the outbound count stays zero; the
 * Route guard below still aborts and counts anything that reaches the network. Hooks and click filters are literals only.
 */
const WIRE_BODIES = "window.__wire.filter((w) => /\\/v1\\/(interact|collect)\\?/.test(w.url)).map((w) => JSON.parse(w.body))";
const wireRun = (body) => `async (a, settle, mark, cfg) => { const out = {}; let calls = 0; const seen = []; const bodies = () => ${WIRE_BODIES}; ${body} }`;
const SEND = 'a("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" }, data: { orig: 1 } })';
const hookScenario = (rows, hook) => ({
  rows, wire: true,
  run: wireRun(`out.configure = await settle(a("configure", { ...cfg, onBeforeEventSend: ${hook} })); out.sendEvent = await settle(${SEND}); out.hookCalls = calls; out.requests = bodies().length; out.event = (bodies()[0] || {}).events?.[0] || null; return out;`),
});
const clickScenario = (rows, { href, top = "", cc = "", legacy = "" }) => ({
  rows, wire: true,
  run: wireRun(`const link = document.createElement("a"); link.id = "lnk"; link.href = ${JSON.stringify(href)}; link.textContent = "Go"; document.body.appendChild(link); document.addEventListener("click", (e) => e.preventDefault());
    out.configure = await settle(a("configure", { ...cfg, clickCollectionEnabled: true${top ? `, ${top}` : ""}${cc ? `, clickCollection: { ${cc} }` : ""}${legacy ? `, onBeforeLinkClickSend: ${legacy}` : ""} }));
    link.click(); out.callsAfterDispatch = calls; await new Promise((r) => setTimeout(r, 500)); out.calls = calls; out.arg = seen[0] || null; out.requests = bodies().length; out.event = (bodies()[0] || {}).events?.[0] || null; return out;`),
});
const FILTER_ARG = "seen.push({ keys: Object.keys(p).sort(), linkName: p.linkName, linkType: p.linkType, linkUrl: p.linkUrl, linkRegion: p.linkRegion, element: p.clickedElement && p.clickedElement.id })";
const LEGACY_ARG = "seen.push({ keys: Object.keys(o).sort(), element: o.clickedElement && o.clickedElement.id, eventType: o.xdm && o.xdm.eventType, wi: o.xdm && o.xdm.web && o.xdm.web.webInteraction && { name: o.xdm.web.webInteraction.name, type: o.xdm.web.webInteraction.type, URL: o.xdm.web.webInteraction.URL }, dataKeys: o.data ? Object.keys(o.data) : null })";
const EXT = "https://external.example/exit";
const INT = "https://local-recording.test/internal";
/** The page-side hook and click-filter sources, exported so the Airlock replay (test/adobe-071-75-row-replays.test.js) runs the same text. */
export const HOOKS_75 = {
  "hook-mutates-xdm-data": { rows: ["SR-21.1", "SR-21.3"], src: '(c) => { calls += 1; c.xdm.web.webPageDetails.name = "hook-page"; c.xdm.custom = { flag: "x" }; c.data.fromHook = 1; }' },
  "hook-reassigns-xdm-data": { rows: ["SR-21.1", "SR-21.3"], src: '(c) => { calls += 1; c.xdm = { eventType: "hook.event", reassigned: true }; c.data = { reassigned: 2 }; }' },
  "hook-empties-xdm": { rows: ["SR-21.2"], src: "(c) => { calls += 1; c.xdm = {}; }" },
  "hook-returns-true": { rows: ["SR-21.4"], src: "(c) => { calls += 1; return true; }" },
  "hook-returns-undefined": { rows: ["SR-21.4"], src: "(c) => { calls += 1; }" },
  "hook-returns-zero": { rows: ["SR-21.4"], src: "(c) => { calls += 1; return 0; }" },
};
export const CLICKS_75 = {
  "modern-filter-false": { rows: ["SR-22.1"], href: EXT, cc: `filterClickDetails: (p) => { calls += 1; ${FILTER_ARG}; return false; }` },
  "modern-filter-promise-false": { rows: ["SR-22.1"], href: EXT, cc: `filterClickDetails: (p) => { calls += 1; ${FILTER_ARG}; return Promise.resolve(false); }` },
  "modern-filter-keeps": { rows: ["SR-22.1"], href: EXT, cc: `filterClickDetails: (p) => { calls += 1; ${FILTER_ARG}; }` },
  "modern-filter-mutates": { rows: ["SR-22.2"], href: EXT, cc: `filterClickDetails: (p) => { calls += 1; ${FILTER_ARG}; p.linkName = "renamed"; p.linkRegion = "region-x"; }` },
  "legacy-filter-keeps": { rows: ["SR-23.1"], href: EXT, legacy: `(o) => { calls += 1; ${LEGACY_ARG}; }` },
  "legacy-filter-false": { rows: ["SR-23.2"], href: EXT, legacy: `(o) => { calls += 1; ${LEGACY_ARG}; return false; }` },
  "legacy-filter-mutates": { rows: ["SR-23.3"], href: EXT, legacy: `(o) => { calls += 1; ${LEGACY_ARG}; o.xdm.web.webInteraction.name = "legacy-renamed"; o.data.extra = 1; }` },
  "grouping-internal-no-filter": { rows: ["SR-23.4"], href: INT, cc: "eventGroupingEnabled: true" },
  "grouping-internal-legacy": { rows: ["SR-23.4"], href: INT, cc: "eventGroupingEnabled: true", legacy: `(o) => { calls += 1; ${LEGACY_ARG}; }` },
  "grouping-internal-modern": { rows: ["SR-23.4"], href: INT, cc: `eventGroupingEnabled: true, filterClickDetails: (p) => { calls += 1; ${FILTER_ARG}; }` },
  "grouping-internal-both": { rows: ["SR-23.4"], href: INT, cc: `eventGroupingEnabled: true, filterClickDetails: (p) => { calls += 1; ${FILTER_ARG}; }`, legacy: `(o) => { calls += 100; ${LEGACY_ARG}; }` },
};
export const SCENARIOS_75 = {
  ...Object.fromEntries(Object.entries(HOOKS_75).map(([k, v]) => [k, hookScenario(v.rows, v.src)])),
  ...Object.fromEntries(Object.entries(CLICKS_75).map(([k, v]) => [k, clickScenario(v.rows, v)])),
};

/**
 * 071-83 (ADR-0074 hook in the chamber file). Same wire stub as 071-75. The hooks are literals; the Airlock replay
 * (test/adobe-071-83-chamber-hook.test.js) serves the same source text from the chamber config file.
 */
export const HOOKS_83 = {
  "hook-writes-adobe-uncreated": { rows: ["E-15"], src: '(c) => { calls += 1; c.data.__adobe.analytics.pageName = "from-hook"; }' },
  "hook-creates-adobe-first": { rows: ["SR-21.3"], src: '(c) => { calls += 1; c.data.__adobe = c.data.__adobe || {}; c.data.__adobe.analytics = { pageName: "from-hook" }; }' },
  "hook-deletes-implementation-details": { rows: ["SR-21.1"], src: "(c) => { calls += 1; delete c.xdm.implementationDetails; c.xdm.custom = 1; }" },
};
export const SCENARIOS_83 = Object.fromEntries(Object.entries(HOOKS_83).map(([k, v]) => [k, hookScenario(v.rows, v.src)]));

/**
 * 071-84 (SR-22.3, owner grant batch 2): `clickCollection.filterClickProperties` is a validator-only key in the pinned bundle (FT-3).
 * These two scenarios record what stock does with a function there when a link is clicked: whether it is called, and what is sent.
 */
export const CLICKS_84 = {
  "properties-filter-edits": { rows: ["SR-22.3"], href: EXT, cc: `filterClickProperties: (p) => { calls += 1; ${FILTER_ARG}; p.linkName = "props-renamed"; }` },
  "properties-filter-drops": { rows: ["SR-22.3"], href: EXT, cc: `filterClickProperties: (p) => { calls += 1; ${FILTER_ARG}; return false; }` },
};
export const SCENARIOS_84 = Object.fromEntries(Object.entries(CLICKS_84).map(([k, v]) => [k, clickScenario(v.rows, v)]));

/**
 * 071-87 (ADR-0074 D3, owner grant batch 2). Same rules: no scenario may start a network request. Records the stock outputs for a
 * non-default `edgeBasePath` (SR-25.2: what stock keeps and rejects) and for a configuration-level `edgeConfigOverrides` (SR-35.3). The
 * request URL a custom base path produces cannot be recorded here (zero outbound); the held-request arm of
 * test/adobe-071-87-edge-base-path.test.js compares the one scenario that records a request (held, never answered).
 */
export const SCENARIOS_87 = {
  "base-path-default": {
    rows: ["SR-25.2"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", cfg)),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ edgeBasePath: r.ok && r.ok.libraryInfo.configs.edgeBasePath })),
    }),
  },
  "base-path-custom": {
    rows: ["SR-25.2"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, edgeBasePath: "custom-ee" })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ edgeBasePath: r.ok && r.ok.libraryInfo.configs.edgeBasePath })),
    }),
  },
  // The one scenario with a request: stock's own interact is held by the route and never answered, so only the request is recorded (no response is invented).
  "base-path-custom-interact": {
    rows: ["SR-25.2"],
    hold: { pathPrefix: "/custom-ee/" },
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, edgeBasePath: "custom-ee", debugEnabled: false }), 2000),
      send: await settle(a("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } }), 2500),
    }),
  },
  // null is unset for stock: configure succeeds and the library reports the default "ee". No request is made.
  "base-path-null": {
    rows: ["SR-25.2"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, edgeBasePath: null })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ edgeBasePath: r.ok && r.ok.libraryInfo.configs.edgeBasePath })),
    }),
  },
  "base-path-empty": { rows: ["SR-25.2"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, edgeBasePath: "" })) }) },
  "base-path-non-string": { rows: ["SR-25.2"], run: async (a, settle, mark, cfg) => ({ configure: await settle(a("configure", { ...cfg, edgeBasePath: 5 })) }) },
  "config-overrides": {
    rows: ["SR-35.3"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, edgeConfigOverrides: { unknownKey: { nested: true }, another: 1 } })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ edgeConfigOverrides: r.ok && r.ok.libraryInfo.configs.edgeConfigOverrides })),
    }),
  },
};

/**
 * 071-100 (SR-25.1, owner decision OD-1 = yes (a)). Same rules: no scenario may start a network request. Records the stock outputs for a
 * default and a custom `edgeDomain`, and holds the one interact request stock makes to the custom host (never answered, so nothing is
 * invented and nothing leaves the machine). Stock sends the first request (no ECID yet) to adobedc.demdex.net while third-party cookies are
 * enabled, so the held scenario sets thirdPartyCookiesEnabled:false: then stock uses the configured edgeDomain. test/adobe-071-100-edge-domain.test.js compares only that request URL's host and path.
 */
export const SCENARIOS_100 = {
  "edge-domain-default": {
    rows: ["SR-25.1"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", cfg)),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ edgeDomain: r.ok && r.ok.libraryInfo.configs.edgeDomain })),
    }),
  },
  "edge-domain-custom": {
    rows: ["SR-25.1"],
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, edgeDomain: "edge.example.test" })),
      lib: await settle(a("getLibraryInfo")).then((r) => ({ edgeDomain: r.ok && r.ok.libraryInfo.configs.edgeDomain })),
    }),
  },
  "edge-domain-custom-interact": {
    rows: ["SR-25.1"],
    hold: { host: "edge.example.test" },
    run: async (a, settle, mark, cfg) => ({
      configure: await settle(a("configure", { ...cfg, edgeDomain: "edge.example.test", thirdPartyCookiesEnabled: false, debugEnabled: false }), 2000),
      send: await settle(a("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews" } }), 2500),
    }),
  },
};

/**
 * 071-104 (SR-26.1 to SR-26.8, S-09; owner decision OD-3 = (b) / OD-4 = (a), sha256 e11d2cdb…). One held-request scenario per click-collection key.
 * Same rules as 071-75: the page's fetch and sendBeacon are stubbed before stock loads (requests are recorded in the page, never answered, never sent),
 * so the outbound count stays zero and no response is invented. A scenario is plain data: the links to create, the click-collection config to add,
 * and the ordered steps ({ click: id } or { send: true }). After each step the run records how many interact requests exist, the projected
 * link events they carry, and the click-activity keys in sessionStorage. Reusable by a later click slice: add a spec to CLICK_KEYS_104 (or a new set).
 */
export const keyScenario = (rows, spec) => ({
  rows, wire: true,
  run: `async (a, settle, mark, cfg) => {
    const spec = ${JSON.stringify(spec)};
    const out = { steps: [] };
    const bodies = () => ${WIRE_BODIES};
    const project = (e) => {
      const wi = e && e.xdm && e.xdm.web && e.xdm.web.webInteraction;
      const am = e && e.data && e.data.__adobe && e.data.__adobe.analytics && e.data.__adobe.analytics.contextData && e.data.__adobe.analytics.contextData.a && e.data.__adobe.analytics.contextData.a.activitymap;
      return { eventType: e && e.xdm && e.xdm.eventType, webInteraction: wi || null, activitymap: am ? { link: am.link, region: am.region } : null };
    };
    const stored = () => Object.keys(sessionStorage).filter((k) => /click/i.test(k)).sort().map((k) => ({ key: k, value: sessionStorage.getItem(k) }));
    const links = {};
    for (const l of spec.links) {
      const el = document.createElement("a");
      el.id = l.id; el.href = l.href; el.textContent = l.id;
      for (const [k, v] of Object.entries(l.attrs || {})) el.setAttribute(k, v);
      document.body.appendChild(el);
      links[l.id] = el;
    }
    document.addEventListener("click", (e) => e.preventDefault());
    out.configure = await settle(a("configure", { ...cfg, clickCollectionEnabled: true, ...(spec.config || {}) }));
    out.storedBefore = stored();
    for (const step of spec.steps) {
      if (step.click) links[step.click].click();
      else if (step.send) await settle(a("sendEvent", { xdm: { eventType: "web.webpagedetails.pageViews", web: { webPageDetails: { name: "next-page" } } } }));
      await new Promise((r) => setTimeout(r, 400));
      out.steps.push({ step, requests: bodies().length, events: bodies().map((b) => b.events.map(project)), stored: stored() });
    }
    return out;
  }`,
});
const L = (id, href, attrs) => ({ id, href, ...(attrs ? { attrs } : {}) });
const DL_PDF = `${INT}/report.pdf`;
const CLICK_KEYS_104_SPECS = {
  // SR-26.1
  "collection-on-external": { rows: ["SR-26.1"], links: [L("ext", EXT)], steps: [{ click: "ext" }] },
  "collection-off-external": { rows: ["SR-26.1"], config: { clickCollectionEnabled: false }, links: [L("ext", EXT)], steps: [{ click: "ext" }] },
  "collection-off-internal": { rows: ["SR-26.1"], config: { clickCollectionEnabled: false }, links: [L("int", INT)], steps: [{ click: "int" }] },
  // SR-26.2
  "internal-off": { rows: ["SR-26.2"], config: { clickCollection: { internalLinkEnabled: false } }, links: [L("int", INT), L("ext", EXT)], steps: [{ click: "int" }, { click: "ext" }] },
  "internal-on": { rows: ["SR-26.2"], config: { clickCollection: { internalLinkEnabled: true } }, links: [L("int", INT)], steps: [{ click: "int" }] },
  // SR-26.3
  "external-off": { rows: ["SR-26.3"], config: { clickCollection: { externalLinkEnabled: false } }, links: [L("ext", EXT), L("int", INT)], steps: [{ click: "ext" }, { click: "int" }] },
  "external-on": { rows: ["SR-26.3"], config: { clickCollection: { externalLinkEnabled: true } }, links: [L("ext", EXT)], steps: [{ click: "ext" }] },
  // SR-26.4
  "download-off": { rows: ["SR-26.4"], config: { clickCollection: { downloadLinkEnabled: false } }, links: [L("dl", DL_PDF), L("ext", EXT)], steps: [{ click: "dl" }, { click: "ext" }] },
  "download-on": { rows: ["SR-26.4"], config: { clickCollection: { downloadLinkEnabled: true } }, links: [L("dl", DL_PDF)], steps: [{ click: "dl" }] },
  // SR-26.5 grouping: an internal link is saved, not sent; the next page-view event carries it. Stock queues requests behind an unanswered one, so a scenario sends at most one.
  "grouping-off-internal": { rows: ["SR-26.5"], config: { clickCollection: { eventGroupingEnabled: false } }, links: [L("int", INT)], steps: [{ click: "int" }] },
  "grouping-on-internal": { rows: ["SR-26.5"], config: { clickCollection: { eventGroupingEnabled: true } }, links: [L("int", INT)], steps: [{ click: "int" }, { send: true }] },
  "grouping-on-external": { rows: ["SR-26.5"], config: { clickCollection: { eventGroupingEnabled: true } }, links: [L("ext", EXT)], steps: [{ click: "ext" }] },
  // SR-26.6 and S-09: sessionStorageEnabled keeps the saved click in sessionStorage; the next page-view event replaces it with the page name only.
  "storage-off": { rows: ["SR-26.6"], config: { clickCollection: { eventGroupingEnabled: true, sessionStorageEnabled: false } }, links: [L("int", INT)], steps: [{ click: "int" }, { send: true }] },
  "storage-on": { rows: ["SR-26.6", "S-09"], config: { clickCollection: { eventGroupingEnabled: true, sessionStorageEnabled: true } }, links: [L("int", INT)], steps: [{ click: "int" }, { send: true }] },
  // SR-26.7 qualifier
  "qualifier-default-download": { rows: ["SR-26.7"], links: [L("pdf", DL_PDF)], steps: [{ click: "pdf" }] },
  "qualifier-default-page": { rows: ["SR-26.7"], links: [L("html", `${INT}/page.html`)], steps: [{ click: "html" }] },
  "qualifier-custom-match": { rows: ["SR-26.7"], config: { downloadLinkQualifier: "\\.xyz$" }, links: [L("xyz", `${INT}/Data.XYZ?v=1#top`)], steps: [{ click: "xyz" }] },
  "qualifier-custom-replaces-default": { rows: ["SR-26.7"], config: { downloadLinkQualifier: "\\.xyz$" }, links: [L("pdf", DL_PDF)], steps: [{ click: "pdf" }] },
  // SR-26.8 download attribute; the qualifier is set so that it cannot match
  "download-attribute-named": { rows: ["SR-26.8"], config: { downloadLinkQualifier: "\\.nomatch$" }, links: [L("named", `${INT}/other.html`, { download: "saved.html" })], steps: [{ click: "named" }] },
  "download-attribute-empty": { rows: ["SR-26.8"], config: { downloadLinkQualifier: "\\.nomatch$" }, links: [L("empty", `${INT}/page.html`, { download: "" })], steps: [{ click: "empty" }] },
  "download-attribute-absent": { rows: ["SR-26.8"], config: { downloadLinkQualifier: "\\.nomatch$" }, links: [L("plain", `${INT}/page.html`)], steps: [{ click: "plain" }] },
};
export const CLICK_KEYS_104 = CLICK_KEYS_104_SPECS;
export const SCENARIOS_104 = Object.fromEntries(Object.entries(CLICK_KEYS_104_SPECS).map(([k, v]) => [k, keyScenario(v.rows, v)]));

/**
 * 071-111 (E-35, owner decision OD-3 = (b) / OD-4 = (a)). A link filter that throws: stock must log it and not reject. The filter source is plain
 * text so the Airlock arm serves the same text from the chamber config file. The page records unhandled rejections and errors; the harness
 * records the console. Held-request, zero outbound: no click request is expected, and none is answered.
 */
const THROW_MSG = "filter boom";
export const CLICKS_111 = {
  "modern-throws": { rows: ["E-35"], href: EXT, cc: `filterClickDetails: (p) => { calls += 1; throw new Error(${JSON.stringify(THROW_MSG)}); }` },
  "modern-throws-debug-off": { rows: ["E-35"], href: EXT, top: "debugEnabled: false", cc: `filterClickDetails: (p) => { calls += 1; throw new Error(${JSON.stringify(THROW_MSG)}); }` },
  "legacy-throws": { rows: ["E-35"], href: EXT, legacy: `(o) => { calls += 1; throw new Error(${JSON.stringify(THROW_MSG)}); }` },
};
const throwScenario = (rows, spec) => {
  const sc = clickScenario(rows, spec);
  return { ...sc, run: sc.run.replace("{ const out = {};", "{ const out = {}; out.pageRejections = []; window.addEventListener(\"unhandledrejection\", (e) => out.pageRejections.push(String(e.reason && e.reason.message || e.reason))); window.addEventListener(\"error\", (e) => out.pageRejections.push(String(e.message)));") };
};
export const SCENARIOS_111 = Object.fromEntries(Object.entries(CLICKS_111).map(([k, v]) => [k, throwScenario(v.rows, v)]));

/**
 * 071-105 (SR-29.1 prehidingStyle, SR-29.2 targetMigrationEnabled; owner decision OD-3 = (b) / OD-4 = (a), sha256 e11d2cdb…). Same rules as 071-104:
 * the page's fetch and sendBeacon are stubbed before stock loads, so a request is recorded in the page, never answered and never sent. A scenario is
 * plain data ({ config, cookies, event }); the run presets the cookies, configures, sends one event (it stays pending, held) and records the
 * prehiding style element before and while the request is pending, the request bodies and URLs, and the cookies on the page.
 * Reusable by a later personalization-keys slice.
 */
export const personalizationKeyScenario = (rows, spec) => ({
  rows, wire: true,
  run: `async (a, settle, mark, cfg) => {
    const spec = ${JSON.stringify(spec)};
    const out = {};
    const bodies = () => ${WIRE_BODIES};
    const wireUrls = () => window.__wire.filter((w) => /\\/v1\\/(interact|collect)\\?/.test(w.url)).map((w) => w.url.replace(/requestId=[^&]*/, "requestId=*"));
    const prehide = () => { const s = document.getElementById("alloy-prehiding"); return s ? { tag: s.tagName.toLowerCase(), parent: s.parentNode && s.parentNode.tagName.toLowerCase(), text: s.textContent } : null; };
    const cookies = () => Object.fromEntries(document.cookie.split("; ").filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));
    for (const c of spec.cookies || []) document.cookie = c;
    out.cookiesBefore = cookies();
    out.configure = await settle(a("configure", { ...cfg, ...(spec.config || {}) }));
    out.prehideAfterConfigure = prehide();
    out.sendEvent = await settle(a("sendEvent", spec.event || { xdm: { eventType: "web.webpagedetails.pageViews" } }), 1500);
    out.prehideWhilePending = prehide();
    out.requests = bodies().length;
    out.urls = wireUrls();
    out.meta = bodies().map((b) => b.meta || null);
    out.query = bodies().map((b) => b.events.map((e) => e.query || null));
    out.cookiesAfter = cookies();
    return out;
  }`,
});
const PREHIDE_CSS = "body { opacity: 0 !important }";
const PERSONALIZATION_KEYS_105 = {
  // SR-29.1: the style is applied while the personalization request is pending
  "prehiding-render-set": { rows: ["SR-29.1"], config: { prehidingStyle: PREHIDE_CSS }, event: { renderDecisions: true, xdm: { eventType: "web.webpagedetails.pageViews" } } },
  "prehiding-render-unset": { rows: ["SR-29.1"], event: { renderDecisions: true, xdm: { eventType: "web.webpagedetails.pageViews" } } },
  "prehiding-no-render-set": { rows: ["SR-29.1"], config: { prehidingStyle: PREHIDE_CSS }, event: { renderDecisions: false, xdm: { eventType: "web.webpagedetails.pageViews" } } },
  "prehiding-default-render-set": { rows: ["SR-29.1"], config: { prehidingStyle: PREHIDE_CSS } },
  // SR-29.2: Target migration reads the at.js cookies into the request
  "migration-off-cookies": { rows: ["SR-29.2"], cookies: ["mbox=session#abc123#1700000000; path=/", "mboxEdgeCluster=34; path=/"] },
  "migration-on-cookies": { rows: ["SR-29.2"], config: { targetMigrationEnabled: true }, cookies: ["mbox=session#abc123#1700000000; path=/", "mboxEdgeCluster=34; path=/"] },
  "migration-on-no-cookies": { rows: ["SR-29.2"], config: { targetMigrationEnabled: true } },
};
export const PERSONALIZATION_KEYS_105_SPECS = PERSONALIZATION_KEYS_105;
export const SCENARIOS_105 = Object.fromEntries(Object.entries(PERSONALIZATION_KEYS_105).map(([k, v]) => [k, personalizationKeyScenario(v.rows, v)]));

/**
 * 072-03 (SR-05.1, .3, .4, .5, .17, .19 and SR-07): stock `applyPropositions` over caller-supplied dom-action propositions, rendered into a fixed
 * page. Same rules as 071-105: fetch and sendBeacon are stubbed before stock loads, so the display notification is recorded in the page, never
 * answered and never sent; no response is served or invented (the propositions are command arguments, not Adobe answers). A scenario is plain data
 * ({ body, propositions, applies, wait }); the run builds the page, applies the propositions `applies` times and records the DOM of every id in
 * `snap` after each apply, the settled result, and the request bodies. The image preload scenario holds its one image request (never answered).
 */
const DOM_ACTION = "https://ns.adobe.com/personalization/dom-action";
const proposition = (id, scope, items) => ({
  id, scope,
  scopeDetails: { decisionProvider: "TGT", activity: { id: "airlock-fixture-activity" }, experience: { id: "0" }, strategies: [{ algorithmID: "0", trafficType: "0" }], characteristics: { eventToken: "airlock-fixture-token" } },
  items: items.map(([itemId, type, selector, content]) => ({ id: itemId, schema: DOM_ACTION, data: { type, selector, content } })),
});
export const domActionScenario = (rows, spec) => ({
  rows, wire: true, ...(spec.hold ? { hold: spec.hold } : {}),
  run: `async (a, settle, mark, cfg) => {
    const spec = ${JSON.stringify(spec)};
    const out = { applies: [] };
    const bodies = () => ${WIRE_BODIES};
    document.body.innerHTML = spec.body;
    const snap = () => Object.fromEntries(spec.snap.map((id) => [id, document.getElementById(id) ? document.getElementById(id).outerHTML : null]));
    out.before = snap();
    out.configure = await settle(a("configure", cfg));
    for (let i = 0; i < spec.applies; i++) {
      if (spec.mutate && spec.mutate[i]) { const m = spec.mutate[i]; document.getElementById(m.id).insertAdjacentHTML("beforeend", m.html); }
      const r = await settle(a("applyPropositions", { propositions: spec.propositions }), spec.wait || 1500);
      out.applies.push({ result: r, after: snap() });
    }
    out.requests = bodies().length;
    out.notes = bodies().map((b) => b.events.map((e) => ({ eventType: e.xdm && e.xdm.eventType, propositionEventType: e.xdm && e.xdm._experience && e.xdm._experience.decisioning && e.xdm._experience.decisioning.propositionEventType, propositions: e.xdm && e.xdm._experience && e.xdm._experience.decisioning && e.xdm._experience.decisioning.propositions, query: e.query || null })));
    return out;
  }`,
});
const PAGE_72 = '<div id="hero"><p>old copy</p>loose text<span>old span</span></div><div id="plain"><b>old</b></div><div id="tagged" class="c"></div><img id="photo" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><div id="notimg">box</div>';
const SNAP_72 = ["hero", "plain", "tagged", "photo", "notimg"];
export const DOM_ACTIONS_72 = {
  "set-html": { rows: ["SR-05.1"], body: PAGE_72, snap: SNAP_72, applies: 1, propositions: [proposition("p-html", "airlock.fixture.html", [["i-html", "setHtml", "#hero", "<h2>New</h2><p>fresh copy</p>"]])] },
  "set-text": { rows: ["SR-05.3"], body: PAGE_72, snap: SNAP_72, applies: 1, propositions: [proposition("p-text", "airlock.fixture.text", [["i-text", "setText", "#plain", "Plain <b>text</b> only"]])] },
  "set-attribute": { rows: ["SR-05.4"], body: PAGE_72, snap: SNAP_72, applies: 1, propositions: [proposition("p-attr", "airlock.fixture.attr", [["i-attr", "setAttribute", "#tagged", { "data-variant": "b", title: "Variant B" }]])] },
  "set-image-source": { rows: ["SR-05.5"], body: PAGE_72, snap: SNAP_72, applies: 1, propositions: [proposition("p-img", "airlock.fixture.img", [["i-img", "setImageSource", "#photo", "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"], ["i-box", "setImageSource", "#notimg", "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"]])] },
  "reapply": { rows: ["SR-05.17"], body: PAGE_72, snap: SNAP_72, applies: 2, mutate: { 1: { id: "hero", html: "<i>added after first apply</i>" } }, propositions: [proposition("p-re", "airlock.fixture.reapply", [["i-re", "setHtml", "#hero", "<p>render</p>"]])] },
  "preload": { rows: ["SR-05.19"], body: PAGE_72, snap: SNAP_72, applies: 1, hold: { host: "images.example.invalid" }, wait: 1500, propositions: [proposition("p-pre", "airlock.fixture.preload", [["i-pre", "setHtml", "#hero", '<img src="https://images.example.invalid/hero.png" alt="hero">'], ])] },
};
export const SCENARIOS_72 = Object.fromEntries(Object.entries(DOM_ACTIONS_72).map(([k, v]) => [k, domActionScenario(v.rows, v)]));

export const SLICES = {
  "071-63": { scenarios: SCENARIOS, fixture: FIXTURE },
  "071-65": { scenarios: SCENARIOS_65, fixture: FIXTURE_65 },
  "071-75": { scenarios: SCENARIOS_75, fixture: FIXTURE_75 },
  "071-83": { scenarios: SCENARIOS_83, fixture: FIXTURE_83 },
  "071-84": { scenarios: SCENARIOS_84, fixture: FIXTURE_84 },
  "071-87": { scenarios: SCENARIOS_87, fixture: FIXTURE_87 },
  "071-100": { scenarios: SCENARIOS_100, fixture: FIXTURE_100 },
  "071-104": { scenarios: SCENARIOS_104, fixture: FIXTURE_104 },
  "071-111": { scenarios: SCENARIOS_111, fixture: FIXTURE_111 },
  "071-105": { scenarios: SCENARIOS_105, fixture: FIXTURE_105 },
  "072-03": { scenarios: SCENARIOS_72, fixture: FIXTURE_72 },
};

const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const sha256 = (v) => createHash("sha256").update(v).digest("hex");

async function runScenario(browser, bundle, scenario) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const outbound = [];
  if (scenario.wire) {
    await context.addInitScript(() => {
      window.__wire = [];
      window.fetch = (input, init) => { window.__wire.push({ url: String(input && input.url ? input.url : input), body: init && typeof init.body === "string" ? init.body : null }); return new Promise(() => {}); };
      navigator.sendBeacon = (url, body) => { window.__wire.push({ url: String(url), body: typeof body === "string" ? body : null }); return true; };
    });
  }
  const requested = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    // A scenario's hold records a request whose path starts with its prefix and never answers it: nothing leaves the machine, nothing is invented.
    if (scenario.hold && url.origin !== ORIGIN && (scenario.hold.host ? url.host === scenario.hold.host : url.pathname.startsWith(scenario.hold.pathPrefix))) {
      const req = route.request();
      requested.push({ method: req.method(), url: req.url(), request_body: req.postData() });
      return;
    }
    if (url.origin !== ORIGIN) { outbound.push(`${route.request().method()} ${route.request().url()}`); return route.abort("blockedbyclient"); }
    if (url.pathname.endsWith(".png")) return route.fulfill({ contentType: "image/png", body: PNG_1X1 });
    if (url.pathname === "/alloy.js") return route.fulfill({ contentType: "text/javascript", body: bundle });
    return route.fulfill({ contentType: "text/html", body: "<!doctype html><html><head><meta charset=\"utf-8\"><title>recording</title></head><body></body></html>" });
  });
  await context.routeWebSocket("**/*", (ws) => { outbound.push(`WS ${ws.url()}`); ws.close(); });
  const page = await context.newPage();
  const console_ = [];
  page.on("console", (m) => console_.push(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => console_.push(`pageerror: ${e.message}`));
  await page.goto(`${ORIGIN}/`);
  const result = await page.evaluate(async ({ src, cfg }) => {
    window.alloy = function () {
      const args = arguments;
      return new Promise((resolve, reject) => window.alloy.q.push([resolve, reject, args]));
    };
    window.alloy.q = [];
    window.__alloyNS = ["alloy", "alloyB"];
    window.alloyB = function () {
      const args = arguments;
      return new Promise((resolve, reject) => window.alloyB.q.push([resolve, reject, args]));
    };
    window.alloyB.q = [];
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/alloy.js"; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
    const settle = (p, ms = 500) => Promise.race([
      p.then((v) => ({ ok: v === undefined ? null : JSON.parse(JSON.stringify(v)) }), (e) => ({ err: String(e && e.message), name: e && e.name })),
      new Promise((r) => setTimeout(() => r({ pending: true }), ms)),
    ]);
    const mark = (s) => console.log(`[mark] ${s}`);
    return new Function("a", "settle", "mark", "cfg", `return (${src})(a, settle, mark, cfg)`)(window.alloy, settle, mark, cfg);
  }, { src: String(scenario.run), cfg: BASE });
  await context.close();
  return { rows: scenario.rows, result, console: console_.filter((l) => !/Failed to load resource/.test(l)), outbound, ...(requested.length ? { requested } : {}) };
}

export async function record({ print = false, slice = "071-63" } = {}) {
  const { scenarios: set, fixture: fixturePath } = SLICES[slice] || (() => { throw new Error(`local recording: unknown slice ${slice}`); })();
  const bundle = await ensureAlloyBundle();
  if (sha256(bundle) !== ALLOY_SHA256) throw new Error("local recording: the bundle is not the pinned stock build");
  const browser = await chromium.launch({ args: LAUNCH_ARGS });
  const scenarios = {};
  try {
    for (const [name, sc] of Object.entries(set)) scenarios[name] = await runScenario(browser, bundle, sc);
  } finally { await browser.close(); }
  const total = Object.values(scenarios).reduce((n, s) => n + s.outbound.length, 0);
  if (total !== 0 && !print) throw new Error(`local recording: ${total} outbound request(s) attempted: ${JSON.stringify(Object.values(scenarios).flatMap((s) => s.outbound))}`);
  if (print) return { outbound: total, scenarios };
  const status = execFileSync("git", ["status", "--porcelain", "--", HARNESS], { cwd: ROOT, encoding: "utf8" }).trim();
  if (status) throw new Error("local recording: commit the harness before recording so the provenance names a real commit");
  const harnessCommit = execFileSync("git", ["log", "-1", "--format=%H", "--", HARNESS], { cwd: ROOT, encoding: "utf8" }).trim();
  const fixture = {
    schema: "airlock.local-recording",
    // The acceptance checker (R55-7) anchors on capture.alloy_loads: here, the one pinned bundle every scenario loaded.
    capture: { alloy_loads: [{ name: `alloy-${ALLOY_VERSION}.min.js`, sha256: ALLOY_SHA256 }] },
    provenance: {
      slice,
      bundle: { name: `alloy-${ALLOY_VERSION}.min.js`, version: ALLOY_VERSION, sha256: ALLOY_SHA256 },
      harness: { file: HARNESS, commit: harnessCommit },
      recorded: new Date().toLocaleDateString("en-CA"),
      mode: "stock bundle, real Chromium, boot:false, instance name alloy",
      outbound_requests: total,
      zero_outbound_asserted: true,
    },
    scenarios,
  };
  writeFileSync(join(ROOT, fixturePath), `${JSON.stringify(fixture, null, 2)}\n`);
  return fixture;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const print = process.argv.includes("--print");
  const slice = (process.argv.find((x) => x.startsWith("--slice=")) || "--slice=071-63").slice("--slice=".length);
  const out = await record({ print, slice });
  if (print) console.log(JSON.stringify(out, null, 1));
  else console.log(`wrote ${SLICES[slice].fixture}`);
}
