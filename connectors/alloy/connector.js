import { extractDecisions, VIEW_SCOPE } from "./decisions.js";

/**
 * Alloy's default `context` list: the groups stock `@adobe/alloy@2.31.1` collects
 * (ADR-0062 point 2, spec 067-08). The chamber fills them from the 067-07 stock-context
 * channel. A site narrows the list with the `context` option; it never needs to widen it.
 */
export const ALLOY_DEFAULT_CONTEXT = Object.freeze(["web", "device", "environment", "placeContext"]);

/**
 * The one Adobe Edge host alloy is known to egress to — the `interact` endpoint,
 * observed by R-004 and the executed 012-01 chamber probe
 * (`https://adobedc.demdex.net/ee/v1/interact`). Declared as an ADVISORY endpoint
 * (ADR-0006 — the host-owned allow-list wins; a connector cannot widen it).
 *
 * A FLOOR, NOT A COMPLETE MAP for this wrapped-SDK CDP: alloy also fires
 * SERVER-DIRECTED ID-sync / demdex URLs the Edge *response* returns at runtime
 * (ADR-0006 kill-criterion / ADR-0008 / R-004 open question), which a static
 * up-front declaration cannot enumerate. That breadth is creds-gated to MVP3's
 * live-Alloy Risk-First probe — see slice-04 Findings (egress-breadth axis).
 */
export const ALLOY_INTERACT_ENDPOINT = "https://adobedc.demdex.net/ee/v1/interact";

/**
 * 064-18 (spec 064 s2.2 Network, ADR-0062): every destination stock Alloy 2.31.1 contacts
 * in the frozen capture (plus the hint-less `collect`, derived from the source: 064-24), as a seam endpoint ceiling. The Adobe domain serves the first page
 * view and `identity/acquire`; the edge domain serves everything after the location hint is
 * known, as `/ee/<hint>/v1/...` (`{hint}` is one path segment, see core/endpoint-ceiling.js),
 * plus the hint-less `privacy/set-consent` and, for a documentUnloading event sent before any hint is
 * known (064-24), the hint-less `collect`. A first-party edge domain adds the same paths on the
 * site's own host (`allowlistForEdgeDomain`), host-owned, never chamber-supplied. The recorded
 * `cm.everesttech.net/cm/dd` ID-sync GET (s9-05) and the dpm `/ibs:dpid=411&dpuuid={id}` one (typed id tail, ADR-0068) are also covered.
 */
export const ALLOY_STOCK_ENDPOINTS = Object.freeze([
  ALLOY_INTERACT_ENDPOINT,
  "https://adobedc.demdex.net/ee/v1/identity/acquire",
  "https://adobedc.demdex.net/ee/v1/privacy/set-consent",
  "https://edge.adobedc.net/ee/v1/interact",
  "https://edge.adobedc.net/ee/v1/collect",
  "https://edge.adobedc.net/ee/v1/privacy/set-consent",
  // 071-117 (SR-29.2): the t34 hint from the Target migration cookie rides the Adobe domain; interact only.
  "https://adobedc.demdex.net/ee/{hint}/v1/interact",
  "https://edge.adobedc.net/ee/{hint}/v1/interact",
  "https://edge.adobedc.net/ee/{hint}/v1/collect",
  "https://edge.adobedc.net/ee/{hint}/v1/identity/acquire",
  "https://edge.adobedc.net/ee/{hint}/v1/privacy/set-consent",
  // The recorded ID-sync GET (s9-05, ADR-0062 point 7): exact origin+path, the query is dropped by the matcher.
  "https://cm.everesttech.net/cm/dd",
  // The recorded dpm ID-sync GET (s9-05, ADR-0068): literal origin+prefix pinned, one typed `{id}` tail token.
  "https://dpm.demdex.net/ibs:dpid=411&dpuuid={id}",
]);

/** 071-87: an `edgeBasePath` is one path segment of letters, digits, "-", "_" or "." (it shapes the egress ceiling, so nothing wider is taken). */
export const isSafeEdgeBasePath = (v) => typeof v === "string" && /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(v);

/**
 * 071-87 (ADR-0074 D3): the stock endpoints on a non-default `edgeBasePath`. Every Edge and demdex path that starts with the default
 * `/ee/` moves to `/<base>/`; the ID-sync GETs do not use the base path and stay as they are. The default base returns the stock list.
 * @param {string} [edgeBasePath] one validated path segment (`bootAlloy` refuses anything else), default `ee`
 * @returns {string[]}
 */
export function stockEndpointsForBasePath(edgeBasePath = "ee") {
  return ALLOY_STOCK_ENDPOINTS.map((e) => e.replace(/^(https:\/\/[^/]+)\/ee\//, `$1/${edgeBasePath}/`));
}

/**
 * The same destination shapes on a site's first-party edge domain (`edgeDomain` config), on the default or a configured `edgeBasePath`.
 * @param {string} edgeDomain a bare host such as `data.example.com`
 * @param {string} [edgeBasePath] one validated path segment, default `ee`
 * @returns {string[]}
 */
export function allowlistForEdgeDomain(edgeDomain, edgeBasePath = "ee") {
  const host = String(edgeDomain || "").trim().toLowerCase();
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) {
    throw new TypeError("edgeDomain must be a bare host name (no scheme, path or port)");
  }
  return [
    `https://${host}/${edgeBasePath}/v1/interact`,
    `https://${host}/${edgeBasePath}/v1/identity/acquire`,
    `https://${host}/${edgeBasePath}/v1/collect`,
    `https://${host}/${edgeBasePath}/v1/privacy/set-consent`,
    `https://${host}/${edgeBasePath}/{hint}/v1/interact`,
    `https://${host}/${edgeBasePath}/{hint}/v1/collect`,
    `https://${host}/${edgeBasePath}/{hint}/v1/identity/acquire`,
    `https://${host}/${edgeBasePath}/{hint}/v1/privacy/set-consent`,
  ];
}

/**
 * 064-18 (spec 064 s2.2 Response handling, AC4): the `handle[].type` values the response
 * parser may see. The 8 the connector consumes are listed in s2.2; the two extras were
 * observed in the frozen corpus and are ignored by design (`locationHint:result` is read via
 * the cluster cookie, `consent:preferences` is the set-consent acknowledgement). A type
 * outside this list raises a visible `unknown-handle` diagnostic at the seam.
 */
export const ALLOY_CONSUMED_HANDLE_TYPES = Object.freeze([
  "state:store",
  "identity:result",
  "identity:exchange",
  "personalization:decisions",
  "activation:push",
  "activation:pull",
  "media-analytics:new-session",
  "brand-concierge:conversation",
]);
export const ALLOY_IGNORED_HANDLE_TYPES = Object.freeze(["locationHint:result", "consent:preferences"]);
export const ALLOY_KNOWN_HANDLE_TYPES = Object.freeze([...ALLOY_CONSUMED_HANDLE_TYPES, ...ALLOY_IGNORED_HANDLE_TYPES]);

/**
 * Alloy's declared cookie names — the SAME set the manifest's
 * `capabilities.cookies` (below) declares, hoisted to a static, module-level
 * export (spec 035-01 AC3) so it is ONE source of truth. Before this slice
 * the declared set lived ONLY inline in the manifest, which is instantiated
 * exclusively inside the worker (`createAlloyConnector`, used by
 * `alloy-chamber.worker.js`) — unreachable from the main thread. The
 * host-side enforcement seams (the READ boot-seed filter, `adapters/eds/index.js`'s
 * `bootAlloy`; the WRITE write-back scope, `core/wrapped-sdk-host.js`) both
 * import THIS export, so they can never drift from what the manifest actually
 * declares. Mirrors `ALLOY_INTERACT_ENDPOINT` immediately above.
 *
 * Mixed exact + PREFIX (R-004-grounded, no separate marker in
 * `CapabilityRequest.cookies: readonly string[]` — `contracts/capability.d.ts`):
 * `kndctr_`/`AMCV_` are prefixes (the real name carries a dynamic per-org/per-
 * property suffix); `com.adobe.alloy.getTld`/`demdex`/`s_ecid` are exact. The
 * ratified exact-vs-prefix convention (`core/cookie-scope.js`'s
 * `matchesGrantedName`) is: a trailing `_` is a prefix marker, everything else
 * is exact.
 */
export const ALLOY_COOKIE_NAMES = ["com.adobe.alloy.getTld", "kndctr_", "AMCV_", "demdex", "s_ecid"];

/**
 * Alloy's per-cookie consent purposes (ADR-0007 annotation), hoisted so the host-side
 * write-back seam (spec 067-05 AC4) and the manifest read ONE table. Keys are the
 * `ALLOY_COOKIE_NAMES` entries.
 */
export const ALLOY_COOKIE_PURPOSES = Object.freeze({
  // apex-domain probe cookie — functional infrastructure, no data use.
  "com.adobe.alloy.getTld": ["functional"],
  // Adobe Edge consent/identity + Visitor ECID — a SHARED identity serving
  // BOTH analytics and personalization (ADR-0007: one I/O, several purposes).
  "kndctr_": ["analytics_storage", "personalization"],
  "AMCV_": ["analytics_storage", "personalization"],
  // third-party Audience Manager sync — ad/identity (server-directed; MVP3).
  "demdex": ["ad_storage"],
  // Analytics ECID mirror.
  "s_ecid": ["analytics_storage"],
});

/**
 * Spec 071-117 (SR-29.2): the Target migration cookies, granted ONLY when `targetMigrationEnabled` is `true` (the stock
 * `mbox` cookie rides `meta.state.entries`; `mboxEdgeCluster` picks the `/ee/t34/` path hint). Exact names, no prefix.
 * The default grant above is untouched; `alloyCookieNames`/`alloyCookiePurposes` return it by reference unless the option is `true`.
 */
export const ALLOY_TARGET_MIGRATION_COOKIE_NAMES = Object.freeze(["mbox", "mboxEdgeCluster"]);
const ALLOY_TARGET_MIGRATION_COOKIE_PURPOSES = Object.freeze({ mbox: ["personalization"], mboxEdgeCluster: ["personalization"] });
const MIGRATION_NAMES = Object.freeze([...ALLOY_COOKIE_NAMES, ...ALLOY_TARGET_MIGRATION_COOKIE_NAMES]);
const MIGRATION_PURPOSES = Object.freeze({ ...ALLOY_COOKIE_PURPOSES, ...ALLOY_TARGET_MIGRATION_COOKIE_PURPOSES });
export const alloyCookieNames = (targetMigrationEnabled) => (targetMigrationEnabled === true ? MIGRATION_NAMES : ALLOY_COOKIE_NAMES);
export const alloyCookiePurposes = (targetMigrationEnabled) => (targetMigrationEnabled === true ? MIGRATION_PURPOSES : ALLOY_COOKIE_PURPOSES);

/**
 * Alloy's stock localStorage/sessionStorage set (spec 067-12, grounded by 064-27), shape
 * `{ localStorage?, sessionStorage? }` of exact keys. Stock Alloy 2.31.1 names every key
 * `com.adobe.alloy.` + a per-component namespace (`utils/injectStorage.js`), and the prefix rule
 * (a trailing `_`) cannot express keys that END in a version, so every entry is exact. What the
 * chamber's default configuration writes, and nothing else:
 *  - localStorage `validation.clientId`: the Assurance client id, created when `adb_validation_sessionid` is
 *    on the URL (`utils/request/createGetAssuranceValidationTokenParams.js`). Source-derived.
 *  - sessionStorage `instance.alloy.debug`: the debug flag, written when the `alloy_debug` URL parameter is
 *    present (`core/createLogController.js`; the bundle's default instance name is `alloy`). Source-derived.
 *  - the org-scoped localStorage consent hashes: see `alloyStorageGrant`.
 * Not granted because the stock default never writes them: `<org>clickData` (needs `clickCollection.sessionStorageEnabled`,
 * and clicks are collected on the main thread, never in the chamber) and `<org>.pushNotifications.*`
 * (push is incompatible, 064-22). `ALLOY_STORAGE_PURPOSES` is the matching
 * `{ [area]: { [entry]: purposes } }` table for the consent write denial. 071-130 (OD-C57-2): `<org>.decisioning.events` is
 * granted only by `alloyStorageGrant(org, { personalizationStorageEnabled: true })` (see there).
 */
const ALLOY_STORAGE_NAMESPACE = "com.adobe.alloy.";
const FUNCTIONAL = Object.freeze(["functional"]);
const DECISIONING_PURPOSES = Object.freeze(["personalization"]);
export const ALLOY_STORAGE_NAMES = Object.freeze({
  localStorage: Object.freeze([`${ALLOY_STORAGE_NAMESPACE}validation.clientId`]),
  sessionStorage: Object.freeze([`${ALLOY_STORAGE_NAMESPACE}instance.alloy.debug`]),
});
// Identifiers for tooling and consent bookkeeping, not analytics or personalization data: functional.
export const ALLOY_STORAGE_PURPOSES = Object.freeze({
  localStorage: Object.freeze({ [`${ALLOY_STORAGE_NAMESPACE}validation.clientId`]: FUNCTIONAL }),
  sessionStorage: Object.freeze({ [`${ALLOY_STORAGE_NAMESPACE}instance.alloy.debug`]: FUNCTIONAL }),
});

/**
 * The full stock storage grant for one org: `ALLOY_STORAGE_NAMES` plus the consent-hash keys
 * `com.adobe.alloy.<org>.consentHashes.Adobe.2.0` and `...Adobe.1.0` (org `@` becomes `_`, as stock's
 * `sanitizeOrgIdForCookieName`): stock writes one key per `standard.version` it sends, and the live capture (071-124) shows
 * Adobe 2.0 then Adobe 1.0 in one session (OD-C57-7, owner-decision-c57-ext-ods.md, sha256 1c783f6a…9851). Other standards (e.g. TCF) are not granted until a consent path sends them. Consent hashes are functional:
 * stock writes them under any consent state, they only record what was sent.
 * 071-130 (OD-C57-2): with `personalizationStorageEnabled === true` it also grants `com.adobe.alloy.<org>.decisioning.events`
 * (stock's rules-engine history, `personalization` purpose); otherwise that key is not granted.
 * @param {string} [orgId]
 * @param {{ personalizationStorageEnabled?: boolean }} [options]
 * @returns {{ names: object, purposes: object }}
 */
export function alloyStorageGrant(orgId, { personalizationStorageEnabled } = {}) {
  if (typeof orgId !== "string" || !orgId) return { names: ALLOY_STORAGE_NAMES, purposes: ALLOY_STORAGE_PURPOSES };
  const local = [...ALLOY_STORAGE_NAMES.localStorage, `${ALLOY_STORAGE_NAMESPACE}${orgId.replace("@", "_")}.consentHashes.Adobe.2.0`, `${ALLOY_STORAGE_NAMESPACE}${orgId.replace("@", "_")}.consentHashes.Adobe.1.0`];
  const decisioningKey = `${ALLOY_STORAGE_NAMESPACE}${orgId.replace("@", "_")}.decisioning.events`;
  if (personalizationStorageEnabled === true) local.push(decisioningKey);
  return {
    names: Object.freeze({ localStorage: Object.freeze(local), sessionStorage: ALLOY_STORAGE_NAMES.sessionStorage }),
    purposes: Object.freeze({
      localStorage: Object.freeze(Object.fromEntries(local.map((k) => [k, k === decisioningKey ? DECISIONING_PURPOSES : ALLOY_STORAGE_PURPOSES.localStorage[k] || FUNCTIONAL]))),
      sessionStorage: ALLOY_STORAGE_PURPOSES.sessionStorage,
    }),
  };
}

/**
 * 071-10: the opt-in click-data key, `com.adobe.alloy.` + orgId (unchanged, no separator) + `clickData`
 * (stock `injectStorage.js` + `constants/sessionDataKeys.js`). It is NOT in `alloyStorageGrant`: the main-thread click
 * collector (never the chamber) reads and writes it, and only with `clickCollection.sessionStorageEnabled`.
 * @param {string} [orgId]
 */
export const alloyClickDataKey = (orgId) => `${ALLOY_STORAGE_NAMESPACE}${typeof orgId === "string" ? orgId : ""}clickData`;
export const ALLOY_CLICKDATA_PURPOSES = Object.freeze(["analytics_storage"]);

/**
 * alloy's declared vocabulary — the SINGLE SOURCE OF TRUTH the manifest below AND the
 * `adapters/eds/index.js` boot/composite-fan-out consume (imported, not hand-mirrored), mirroring
 * `ALLOY_COOKIE_NAMES`'s own "SAME array reference so the two can never drift" discipline (035-01 AC3).
 * Frozen so the shared reference cannot be mutated by either consumer. `events` is the one Analytics
 * pageView the composite fans to alloy; `egressPurposes` is the analytics_storage+personalization pair
 * the seal gates on. Retiring the adapter's prior hand-maintained mirror consts.
 */
export const ALLOY_EVENTS = Object.freeze(["page_view"]);
export const ALLOY_EGRESS_PURPOSES = Object.freeze(["analytics_storage", "personalization"]);

/**
 * 068-02 (ADR-0062 amendment, owner decision 2026-11-20): the one request the seam forwards after an
 * explicit refusal, so Adobe records it. Alloy's `privacy/set-consent` with `collect: "n"`; only the
 * `consent` and `meta` body keys leave, so the ECID `query.identity.fetch` stock Alloy adds is removed.
 * Core reads this declaration and knows nothing about Alloy's request shape.
 */
export const ALLOY_CONSENT_OPT_OUT = Object.freeze({
  path: "/privacy/set-consent",
  // ADR-0070: "*" matches any array element, so a refusal beside a TCF entry is found at any position.
  match: Object.freeze({ path: Object.freeze(["consent", "*", "value", "collect", "val"]), equals: "n" }),
  forward: Object.freeze(["consent", "meta"]),
  // 071-52 (ADR-0062 amendment, owner decision H7): a top-level `identityMap` leaves only as the map the adapter registered from
  // the page's own validated `setConsent` call (the wire map must contain it; anything Alloy added beside it is dropped).
  forwardChecked: Object.freeze(["identityMap"]),
  // 071-53 (ADR-0062 amendment): stored `meta.state.entries` leave filtered to the consent cookie entry, as on the ADR-0070 request.
  filterEntries: Object.freeze({ path: Object.freeze(["meta", "state", "entries"]), keyPattern: "^kndctr_.+_consent$" }),
});

/**
 * ADR-0070 (owner decision 2026-12-11): the one pending request the seam forwards before the Edge has
 * answered — a TCF or Adobe 1.0 `privacy/set-consent` the adapter registered — so the Edge's own consent
 * state can decide. The ECID fetch query is dropped and `meta.state.entries` keeps only the consent cookie
 * entry, so no stored identity leaves with it; credentials are always omitted.
 */
export const ALLOY_CONSENT_EDGE = Object.freeze({
  path: "/privacy/set-consent",
  dropPaths: Object.freeze([Object.freeze(["query", "identity", "fetch"]), Object.freeze(["identityMap"])]),
  filterEntries: Object.freeze({ path: Object.freeze(["meta", "state", "entries"]), keyPattern: "^kndctr_.+_consent$" }),
});

/**
 * Alloy wrapped-SDK connector — spec 012-01.
 *
 * The wrapped-SDK archetype (contracts/connector.d.ts): a ConnectorFactory
 * `config -> { manifest, init, handle }`, hosted by createConnectorHost exactly
 * like the GA4 wire-protocol connector (AC1). Instantiated ONCE per chamber, so
 * alloy's own identity/session state persists across events (the host retains
 * the instance).
 *
 * Per R-004, the command mapping is:
 *   - init(caps) -> alloy `configure({ datastreamId, orgId, context })` (context defaults to
 *     ALLOY_DEFAULT_CONTEXT, the stock list, ADR-0062)
 *   - handle(event) -> alloy `sendEvent({ renderDecisions: false, xdm })`
 *
 * The alloy command function (R-004 base-code queue snippet:
 * `alloy(command, options) -> Promise`) is injected via `config.alloy`; in the
 * real chamber that is the `self.alloy` global the stock bundle installs, so the
 * connector stays free of any direct global/DOM/network reach (ADR-0001 /
 * capability.d.ts). alloy reads document.cookie synchronously through the
 * chamber's shim, which delegates to the granted `caps.cookies.sync` surface
 * (AC3) — the connector itself needs no capability to boot alloy, so `init`
 * accepts `caps` for contract conformance but does not consume it.
 *
 * WRAPPED-SDK EGRESS MODEL (contrast the wire-protocol GA4): `handle` returns
 * **[]** — alloy does NOT hand an `EgressRequest` back to the orchestrator.
 * Instead alloy issues its own worker-side `fetch` to `.../ee/v1/interact`, which
 * the chamber **intercepts** and routes into the orchestrator's main-thread
 * dispatch (ADR-0004); the minting-Edge response's ECID is written back to the
 * identity cookie (AC4). The chamber confines egress so that the mediated `fetch`
 * is the connector's only network path (AC5). The interception + confinement live
 * in the chamber (alloy-chamber.worker.js), not here — this connector stays free
 * of any direct global/DOM/network reach.
 *
 * DECISIONS-AS-DATA (spec 012-03, AC1/AC2; spec 034-02 multi-scope):
 * `sendEvent({ renderDecisions:false, decisionScopes })` fetches Target
 * personalization for EVERY configured scope from the Edge and returns it as DATA
 * (propositions) — the chamber has no DOM, so nothing is rendered here. `handle`
 * extracts ALL returned decisions from the alloy result and pushes them across the
 * boundary through the granted `caps.decisions.deliver` capability (the HOST maps
 * each to its reserved box BY SCOPE and applies it via `reserveSpace`). This
 * RECONCILES the deferred `decisions.fetch` pull sketch (capability.d.ts) with
 * alloy's actual push-from-`sendEvent`-response flow — additive, and a no-op when no
 * `decisions` capability is granted (GA4 / 012-01 / 012-02 paths, whose responses
 * carry no propositions, are unaffected).
 *
 * @param {Readonly<Record<string, unknown>>} [config] host-owned alloy config:
 *   `{ datastreamId, orgId, context?, minimalXdm?, alloy?, decisionScopes?, ...configureExtras }`.
 *   `context` narrows the stock list; `minimalXdm: true` opts into the 2-field pageView
 *   mapping instead of forwarding the site-supplied `xdm` (ADR-0062).
 *   `decisionScopes` (spec 034-02) is the declared personalization scope set (from
 *   `placements[].scope`); absent → alloy's `__view__` default.
 * @returns {import("../../contracts/connector").Connector}
 */
export function createAlloyConnector(config = {}) {
  const {
    datastreamId,
    orgId,
    context = ALLOY_DEFAULT_CONTEXT, // stock list (ADR-0062); a site narrows it, [] disables collection
    minimalXdm = false, // opt-in 2-field pageView mapping (was the only mapping before ADR-0062)
    alloy, // the injected command fn; defaults to the chamber's self.alloy global
    // spec 034-02: the personalization decision scopes the host declared (from
    // `placements[].scope`, derived by bootAlloy). Carried on the interact so alloy
    // fetches EVERY declared scope. `personalization.decisionScopes` is accepted +
    // merged too (alloy's own sendEvent merges both forms). Destructured OUT of
    // `configureExtras` so neither leaks into `configure` (they are sendEvent-only).
    decisionScopes,
    personalization,
    ...configureExtras // debugEnabled / edgeDomain / etc. pass through to configure
  } = config;

  // The merged, deduped scope set to request on the FIRST interact only (064-23: stock Alloy's
  // sendEvent carries `decisionScopes` once; later events ride its view cache and ask for none). EMPTY
  // when none are configured → the interact carries NO `decisionScopes` (alloy's `__view__` default,
  // byte-unchanged from 033-02/033-03).
  const configuredScopes = mergeDecisionScopes(decisionScopes, personalization);
  let scopesSent = false; // set once a scoped interact SUCCEEDS, so a failed first request does not lose the scopes

  // The granted capabilities, captured at init — `handle` delivers decisions
  // through `granted.decisions` (the push channel to the host). No capability
  // granted → decisions delivery is a no-op (GA4/012-01/012-02 unchanged).
  let granted = null;

  /** Resolve the alloy command fn (injected, else the chamber global). Throws a
   *  diagnosable error rather than a bare TypeError if the chamber is mis-wired. */
  function getAlloy() {
    const fn = typeof alloy === "function"
      ? alloy
      : (typeof globalThis !== "undefined" ? globalThis.alloy : undefined);
    if (typeof fn !== "function") {
      throw new Error(
        "alloy command function is unavailable in the chamber — the bundle did not install `self.alloy` (or none was injected via config.alloy)",
      );
    }
    return fn;
  }

  const manifest = {
    name: "airlock/alloy",
    // MVP2 proof scope: one Analytics pageView (R-004 / the slice's AC).
    events: ALLOY_EVENTS,
    // The projection fields the pageView XDM maps (ADR-0003 default-deny).
    reads: ["page_view.params.page_location", "page_view.params.page_title"],
    capabilities: {
      // alloy persists first-party identity + the getTld apex probe cookie
      // synchronously (R-004) -> it requests cookie access, served by the AC3
      // sync-read surface (caps.cookies.sync) via the chamber's document shim.
      // spec 035-01 AC3: declared FROM the module-level export above — the
      // SAME array reference — so this manifest and the host-side enforcement
      // seams can never drift apart.
      cookies: alloyCookieNames(configureExtras.targetMigrationEnabled),
      // it emits one interact request (captured in-chamber this slice).
      egress: true,
      // it returns Target personalization as data for the host to apply (012-03).
      decisions: true,
    },
    // 012-04 DECLARATION-SHAPE (declared, NOT enforced FROM HERE — the seal now EXISTS and
    // enforces (017-03/020-02/016-02), but reads the host-owned egressPurposes/endpointCeiling
    // wired in bootAlloy, NOT this manifest field; gating on the manifest itself is the tracked
    // "manifest mirror-drift" tightening, docs/inbox.md). ADVISORY endpoints (ADR-0006 — host
    // allow-list wins) — since 064-18 the stock Edge/demdex endpoints incl. the location-hint
    // path; the recorded cm/dd and dpm `/ibs:` ID-sync GETs are listed too (s9-05, ADR-0068).
    endpoints: [...ALLOY_STOCK_ENDPOINTS],
    // ADR-0007 consent-purpose annotation: tags each declared endpoint / cookie /
    // read (and egress overall) with the purpose(s) it serves, so a grant resolves
    // per declared I/O — not per connector. DISCLOSURE ONLY in MVP2; the grant
    // resolver that reads it is MVP3 (ADR-0006 §Staging). Values are declared INTENT
    // grounded in alloy's functions (Adobe Analytics events, Target personalization,
    // ECID identity) + ADR-0007's Consent-Mode-v2 starter taxonomy — not a legal audit.
    purposes: {
      // Analytics events + the Target personalization query ride the same interact.
      egress: ALLOY_EGRESS_PURPOSES,
      endpoints: Object.fromEntries(ALLOY_STOCK_ENDPOINTS.map((e) => [e, ["analytics_storage", "personalization"]])),
      cookies: alloyCookiePurposes(configureExtras.targetMigrationEnabled),
      reads: {
        "page_view.params.page_location": ["analytics_storage"],
        "page_view.params.page_title": ["analytics_storage"],
      },
    },
  };

  /**
   * Boot alloy: `configure` exactly once (createConnectorHost guarantees a
   * single call). alloy consumes the sync-cookie capability INDIRECTLY through
   * the chamber's document shim, so the connector body does not touch cookies;
   * `caps` is captured so `handle` can DELIVER decisions through
   * `caps.decisions` (012-03) — a no-op when that capability is not granted.
   * @param {import("../../contracts/capability").GrantedCapabilities} caps
   */
  async function init(caps) {
    granted = caps || null;
    await getAlloy()("configure", {
      datastreamId,
      orgId,
      context: [...(Array.isArray(context) ? context : ALLOY_DEFAULT_CONTEXT)],
      ...configureExtras,
    });
    // 064-20 M3: `subscribeRulesetItems.callback` is mediated as DATA — a function cannot cross the
    // airlock, so the chamber subscribes with its own callback and delivers the ruleset propositions
    // through the granted `decisions` capability; the main thread fans them out to the site's callback.
    if (granted && granted.decisions && typeof granted.decisions.deliver === "function") {
      try {
        await getAlloy()("subscribeRulesetItems", {
          callback: (result) => {
            if (!result || !Array.isArray(result.propositions)) return;
            const props = result.propositions;
            // An empty emission crosses as one null-content marker so the main thread can answer subscribers with [] (071-13).
            if (!props.length) { granted.decisions.deliver([{ scope: null, content: null, channel: "ruleset-items" }]); return; }
            // A null element is malformed, not the empty marker: it crosses as undefined content so the main thread rejects the batch.
            granted.decisions.deliver(props.map((p) => ({ scope: (p && p.scope) || null, content: p === null ? undefined : p, channel: "ruleset-items" })));
          },
        });
      } catch (e) { /* an alloy without subscribeRulesetItems: ruleset items stay un-mediated */ }
    }
  }

  /**
   * Map one event to an alloy `sendEvent`, then DELIVER the returned Target
   * decisions (headless, `renderDecisions:false`) to the host as DATA through the
   * granted `decisions` capability — the chamber never touches the DOM (AC2).
   * Returns [] — no orchestrator EgressRequest this slice (alloy's own interact
   * fetch rides the intercepted→main-dispatch path, see SCOPE above).
   * @param {import("../../contracts/connector").AirlockEvent} event
   * @returns {Promise<import("../../contracts/connector").EgressRequest[]>}
   */
  async function handle(event) {
    const options = {
      renderDecisions: false, // headless personalization: decisions as data (R-004)
      xdm: toXdm(event, minimalXdm),
    };
    // spec 034-02: carry the declared decision scopes on the interact so alloy fetches
    // EVERY configured scope (source-grounded: sendEvent accepts a top-level
    // `decisionScopes[]`, merged+deduped into the interact query; `renderDecisions:false`
    // does NOT gate the fetch). ABSENT scopes → no `decisionScopes` key → alloy's
    // `__view__` default, byte-unchanged (033-02/033-03).
    const eventData = event && event.params && event.params.data;
    if (eventData && typeof eventData === "object" && !Array.isArray(eventData)) options.data = eventData;
    // 064-24: stock `sendEvent({ documentUnloading: true })`: the request goes out as a keepalive beacon so it
    // survives the navigation that follows (a redirect proposition's display notification). Like stock, it is a
    // beacon only when the identity cookie exists; otherwise a plain fetch.
    if (event && event.params && event.params.documentUnloading === true) options.documentUnloading = true;
    // 071-39: a top-level `type`, `renderDecisions` or `documentUnloading` of the wrong type rides `params.invalidOptions` (bridge-set) and reaches Alloy as given so its
    // validation rejects the call. Site pushes can reach this key too, so a value is copied only if it is still non-conforming: the only outcome is a rejection.
    const invalid = event && event.params && event.params.invalidOptions;
    if (invalid && typeof invalid === "object" && !Array.isArray(invalid)) {
      const own = (k) => (Object.prototype.hasOwnProperty.call(invalid, k) ? invalid[k] : undefined);
      const t = own("type");
      if (t != null && typeof t !== "string") options.type = t;
      const rd = own("renderDecisions");
      if (rd != null && typeof rd !== "boolean") options.renderDecisions = rd;
      const du = own("documentUnloading");
      if (du != null && typeof du !== "boolean") options.documentUnloading = du;
    }
    // Stock `sendEvent({ datasetId })`: passed as given so the SDK's own validation and mapping apply (an empty string sends unmapped, a non-string rejects).
    if (event && event.params && event.params.datasetId !== undefined) options.datasetId = event.params.datasetId;
    const params = (event && event.params) || {};
    // Bug 011 / ADR-0071: the host-vetted per-event overrides (the main thread applies `allowEdgeConfigOverrides` before they reach the descriptor).
    if (params.edgeConfigOverrides && typeof params.edgeConfigOverrides === "object" && !Array.isArray(params.edgeConfigOverrides)) options.edgeConfigOverrides = params.edgeConfigOverrides;
    // 064-32: a notification-shaped push that passes scopes, surfaces or an explicit default is a personalization query, as in stock.
    const notification = isPropositionNotification(options.xdm) && !carriesPersonalizationQuery(params);
    let sendsScopes = false;
    if (notification) {
      // 064-20: a warm or internal display/interact notification is not a personalization query (recorded S4 2nd POST).
      // 071-37: the host marks a page-called notification on a cold cache (`viewCacheCold`); stock then sends the default query. An explicit page `false` wins.
      const pageDefault = params.personalization && typeof params.personalization === "object" ? params.personalization.defaultPersonalizationEnabled : undefined;
      options.personalization = { defaultPersonalizationEnabled: pageDefault !== false && params.viewCacheCold === true, sendDisplayEvent: false };
      // 071-26: the page's `decisionContext` goes to Alloy as given so its own validation rejects an invalid one, as stock does
      // (a valid one is unused without a query). Same object gate as `perCallPersonalization`.
      const pagePzn = params.personalization;
      if (pagePzn && typeof pagePzn === "object" && !Array.isArray(pagePzn) && pagePzn.decisionContext !== undefined) {
        options.personalization.decisionContext = pagePzn.decisionContext;
      }
      // 071-30: a non-boolean flag goes to Alloy as given so its validation rejects the call (stock `boolean()`); `null` is skipped.
      if (pagePzn && typeof pagePzn === "object" && !Array.isArray(pagePzn)) {
        for (const k of ["defaultPersonalizationEnabled", "sendDisplayEvent", "includeRenderedPropositions"]) if (pagePzn[k] != null && typeof pagePzn[k] !== "boolean") options.personalization[k] = pagePzn[k];
      }
    } else {
      // 064-21 / 064-32: stock `sendEvent` options the page passes per call (aem-martech's propositionFetch), as plain data:
      // `decisionScopes` (top-level and `personalization.decisionScopes`), `personalization.surfaces` and the booleans.
      // Scopes and surfaces go to Alloy as given, so an empty-string entry queries and an invalid one is rejected by Alloy's own validation, as stock does.
      let callPzn = perCallPersonalization(params.personalization);
      const pznScopes = params.personalization && typeof params.personalization === "object" ? params.personalization.decisionScopes : undefined;
      const calledNotification = isPropositionNotification(options.xdm);
      // 064-29: the host says its view cache is already warm (an applied response). Stock sends declared scopes only on a
      // call that passes them, so this call carries none of the configured ones, and they are spent.
      if (params.viewCacheWarm === true) scopesSent = true;
      // Well-formed scopes (distinct non-empty strings) are merged and deduped as before. A list with an empty, non-string or repeated entry goes to Alloy as given,
      // where an empty string queries and any other such entry is rejected, as in stock; `personalization.decisionScopes` then stays where the page put it.
      const clean = (list) => list == null || (Array.isArray(list) && list.every((x) => typeof x === "string" && x) && new Set(list).size === list.length);
      const rawScopes = !clean(params.decisionScopes) || !clean(pznScopes);
      // A malformed top-level list must not drop a well-formed `personalization.decisionScopes`: Alloy merges both.
      if (rawScopes && clean(pznScopes) && Array.isArray(pznScopes) && pznScopes.length) callPzn = { ...callPzn, decisionScopes: pznScopes };
      const callScopes = rawScopes ? [] : mergeDecisionScopes(params.decisionScopes, params.personalization);
      const bootScopes = configuredScopes.length && !scopesSent && !calledNotification ? configuredScopes : [];
      const merged = mergeDecisionScopes([...bootScopes, ...callScopes], null);
      if (rawScopes) {
        const top = Array.isArray(params.decisionScopes) ? params.decisionScopes : params.decisionScopes == null ? [] : null;
        if (top === null) options.decisionScopes = params.decisionScopes;
        else if (top.length || bootScopes.length) options.decisionScopes = [...top, ...bootScopes.filter((x) => !top.includes(x))];
      } else if (merged.length) {
        options.decisionScopes = merged;
      }
      // 064-32: the host says this call is cold in stock's call order although this chamber's Alloy cache was warmed by an apply that ran after it: ask for the default query stock's cold call sends, also when the call passes its own scopes. An explicit page boolean wins.
      if (params.viewCacheCold === true && !calledNotification && !(callPzn && callPzn.defaultPersonalizationEnabled !== undefined)) callPzn = { ...callPzn, defaultPersonalizationEnabled: true };
      if (callPzn) options.personalization = callPzn;
      // 071-29: a non-boolean `sendDisplayEvent` stays so Alloy rejects it, as stock does.
      if (calledNotification && (!options.personalization || options.personalization.sendDisplayEvent === undefined || typeof options.personalization.sendDisplayEvent === "boolean")) options.personalization = { ...options.personalization, sendDisplayEvent: false };
      if (bootScopes.length) {
        sendsScopes = true;
        // Live-Alloy caveat (the analogue of 034-01's split): on a cache-uninitialized
        // event real alloy's shouldRequestDefaultPersonalization() AUTO-ADDS `__view__`
        // even when only named scopes are configured — a spurious extra proposition. When
        // NO `__view__` scope is declared, suppress it so only the declared scopes are
        // fetched. (Not observable in the rig — the injected config.alloy bypasses this
        // real-alloy path — so it is documented as a live-Alloy caveat.)
        if (!configuredScopes.includes(VIEW_SCOPE)) options.personalization = { defaultPersonalizationEnabled: false, ...callPzn }; // an explicit page boolean still wins
      }
    }
    // 071-35: a non-object `personalization` (string, number, boolean, BigInt, array) goes to Alloy as given so its validation rejects the call, as stock does:
    // never re-objectified by the spreads above and never dropped when falsy. A function or Symbol is not forwarded (the bridge drops it), as before.
    const pagePznGiven = params.personalization;
    if (pagePznGiven !== undefined && pagePznGiven !== null && typeof pagePznGiven !== "function" && typeof pagePznGiven !== "symbol" && (typeof pagePznGiven !== "object" || Array.isArray(pagePznGiven))) options.personalization = pagePznGiven;
    // 071-35: unknown top-level `sendEvent` options the page passed ride `params.unknownOptions` and reach Alloy so its own validation rejects them, as stock does.
    // Keys the bridge consumes, the host-vetted `edgeConfigOverrides` and every key written above never come from it.
    const extra = params.unknownOptions;
    if (extra && typeof extra === "object" && !Array.isArray(extra)) {
      for (const k of Object.keys(extra)) if (!UNKNOWN_OPTION_BLOCKED.has(k) && !Object.prototype.hasOwnProperty.call(options, k)) Object.defineProperty(options, k, { value: extra[k], enumerable: true, writable: true, configurable: true }); // not an assignment: an own `__proto__` key must stay a key
    }
    const result = await getAlloy()("sendEvent", options);
    if (sendsScopes) scopesSent = true;
    // 012-03 + 034-02: the propositions cross the boundary as DATA via the granted
    // decisions capability. Deliver ALL returned scopes (`scope:null`) — the HOST maps
    // each decision to its reserved box BY SCOPE (adapters/eds/index.js), not a single
    // filtered scope. In the single-`__view__`/analytics-only paths this is unchanged
    // (only `__view__` — or nothing — comes back).
    // 071-49: a cold page notification's default query returns its propositions, as in stock; a notification that sent no query returns none.
    const queried = notification && options.personalization.defaultPersonalizationEnabled === true;
    const decisions = notification && !queried ? [] : extractDecisions(result, { scope: null });
    // 071-18: stock's `destinations` (activation:pull payloads) ride the same capability as data, on their own channel, elements as given.
    const destinations = result && Array.isArray(result.destinations) ? result.destinations.map((content) => ({ scope: null, content, channel: "destinations" })) : [];
    const delivered = [...decisions, ...destinations];
    if (delivered.length && granted && granted.decisions && typeof granted.decisions.deliver === "function") {
      granted.decisions.deliver(delivered);
    }
    return [];
  }

  return { manifest, init, handle };
}

/**
 * Is this XDM a personalization notification (display, interact, dismiss, trigger)? Those carry no query.
 * `decisioning.propositionFetch` is NOT one: it is the explicit personalization query (064-21, recorded S10).
 */
function isPropositionNotification(xdm) {
  return !!xdm && typeof xdm.eventType === "string" && /^decisioning\.proposition(Display|Interact|Dismiss|Trigger|SuppressDisplay)$/.test(xdm.eventType);
}

/**
 * The per-call stock `personalization` options a page may pass, kept to the plain-data ones: the two booleans, `surfaces`
 * as given (Alloy validates it), a malformed `decisionScopes` as given and `decisionContext` as given when not undefined.
 * Stock uses `decisionContext` only for client-side rule evaluation (components/RulesEngine/index.js:98-113,
 * components/RulesEngine/createOnResponseHandler.js:24-27), not in the Edge request; outside the notification branch Alloy's own
 * validation decides whether a value is valid (the pure-notification branch replaces these options, 064-20). Well-formed scopes
 * are merged separately; nothing else (no overrides, no callbacks) crosses.
 * @param {unknown} pzn
 * @returns {Record<string, unknown> | undefined}
 */
function perCallPersonalization(pzn) {
  if (!pzn || typeof pzn !== "object" || Array.isArray(pzn)) return undefined;
  const out = {};
  for (const k of ["defaultPersonalizationEnabled", "sendDisplayEvent"]) if (typeof pzn[k] === "boolean") out[k] = pzn[k];
  const clean = (list) => list == null || (Array.isArray(list) && list.every((x) => typeof x === "string" && x) && new Set(list).size === list.length);
  // Well-formed lists as before (the scopes are merged into the top level elsewhere); anything else goes to Alloy as given (064-32).
  // 071-29: a non-boolean flag goes to Alloy as given so its validation rejects the call (stock `boolean()`); `null` is skipped.
  for (const k of ["defaultPersonalizationEnabled", "sendDisplayEvent", "includeRenderedPropositions"]) if (pzn[k] != null && typeof pzn[k] !== "boolean") out[k] = pzn[k];
  if (pzn.decisionScopes !== undefined && !clean(pzn.decisionScopes)) out.decisionScopes = pzn.decisionScopes;
  if (pzn.surfaces != null) out.surfaces = pzn.surfaces;
  if (pzn.decisionContext !== undefined) out.decisionContext = pzn.decisionContext;
  return Object.keys(out).length ? out : undefined;
}

const UNKNOWN_OPTION_BLOCKED = new Set(["xdm", "data", "type", "documentUnloading", "decisionScopes", "personalization", "renderDecisions", "edgeConfigOverrides", "datasetId"]);

/**
 * Would stock Alloy 2.31.1's `sendEvent` fetch personalization data for these call params? Stock's `shouldFetchData` is
 * `hasScopes || hasSurfaces || defaultPersonalizationEnabled` over the RAW options: any non-empty `decisionScopes` array
 * (top-level or in `personalization`), any non-empty `personalization.surfaces` array (even one whose entries stock later
 * drops as invalid), or an explicit `defaultPersonalizationEnabled: true`. A `null` is as absent. Any other value that is not an array cannot pass
 * stock's validation, so it counts too and the call reaches Alloy to be rejected there (064-32).
 * @param {Record<string, unknown> | undefined} params
 * @returns {boolean}
 */
export function carriesPersonalizationQuery(params) {
  const p = params && typeof params === "object" ? params : {};
  const pzn = p.personalization && typeof p.personalization === "object" && !Array.isArray(p.personalization) ? p.personalization : {};
  const given = (v) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0);
  return given(p.decisionScopes) || given(pzn.decisionScopes) || given(pzn.surfaces) || pzn.defaultPersonalizationEnabled === true;
}

/**
 * Merge the decision scopes from the top-level config `decisionScopes` and a
 * `personalization.decisionScopes` (alloy's own sendEvent accepts + merges both
 * forms), deduped + order-preserving. Non-string / empty entries are dropped. Pure,
 * null-safe — returns `[]` when neither is configured (the caller then omits the key
 * so the interact keeps alloy's `__view__` default, byte-unchanged).
 * @param {unknown} top the config's top-level `decisionScopes`.
 * @param {{ decisionScopes?: unknown } | undefined} personalization the config's `personalization`.
 * @returns {string[]}
 */
function mergeDecisionScopes(top, personalization) {
  const fromTop = Array.isArray(top) ? top : [];
  const fromPzn = personalization && Array.isArray(personalization.decisionScopes) ? personalization.decisionScopes : [];
  const out = [];
  const seen = new Set();
  for (const s of [...fromTop, ...fromPzn]) {
    if (typeof s === "string" && s && !seen.has(s)) { seen.add(s); out.push(s); }
  }
  return out;
}

/**
 * The XDM for one event. Stock forwards the site-supplied `xdm`, so `params.xdm` (or
 * `payload.xdm`) goes through as given (ADR-0062). An event without one still gets the
 * minimal Analytics pageView (R-004's sendEvent shape, only the fields present) so the composite page_view fan-out
 * keeps working. `minimal` (opt-in `minimalXdm`) forces that 2-field mapping.
 * @param {{ params?: Record<string, unknown>, payload?: Record<string, unknown> }} event
 * @param {boolean} [minimal]
 */
function toXdm(event, minimal = false) {
  const p = (event && (event.params || event.payload)) || {};
  if (!minimal && p.xdm && typeof p.xdm === "object" && !Array.isArray(p.xdm)) return p.xdm;
  // Only what the event carries: Alloy merges this over the context it collects, so a
  // placeholder here would override the real page URL from the stock-context channel.
  const details = {};
  const url = p.page_location || p.URL;
  const name = p.page_title || p.name;
  if (url) details.URL = url;
  if (name) details.name = name;
  return {
    eventType: "web.webpagedetails.pageViews",
    ...(Object.keys(details).length ? { web: { webPageDetails: details } } : {}),
  };
}
