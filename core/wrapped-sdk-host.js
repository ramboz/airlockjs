/**
 * Wrapped-SDK host (spec 014-01) — the MAIN-THREAD host that manages a
 * wrapped-SDK chamber's round-trip egress + cookie write-back, extracted from
 * the inline main-thread logic in rig/alloy-chamber-harness.html (spec 012-01
 * AC4) into a reusable, Node-unit-testable module.
 *
 * This is the sibling of core/connector-host.js: that module hosts a
 * connector INSIDE the chamber (worker-side, generic across archetypes); this
 * one hosts the chamber's round-trip egress from the ORCHESTRATOR side
 * (main-thread), implementing the declared-AND-gated
 * `caps.egress.dispatch(req) -> Response` capability
 * (contracts/capability.d.ts, ADR-0010). `core/airlock.js` + its hardcoded
 * GA4 `core/chamber.worker.js` (the fire-and-forget path) are UNTOUCHED by
 * this slice — convergence is 014-03.
 *
 * The wrapped-SDK egress model (contrast GA4's fire-and-forget): a stock
 * vendor SDK issues its OWN worker-side `fetch`; the chamber INTERCEPTS it
 * (unchanged chamber-internal transport — connectors/alloy/alloy-chamber.worker.js)
 * and posts `{ type: "intercepted-fetch", id, url, method, headers, body }` to
 * main. This host answers that message by calling the INJECTED
 * `caps.egress.dispatch(req)` — the orchestrator's OWN implementation of the
 * ADR-0010 capability (a future seal gates INSIDE that implementation,
 * against the connector manifest's declared `endpoints`/`purposes`; this
 * slice lands the gate-able surface, not the teeth) — and posts the response
 * back as `{ type: "intercepted-fetch-response", id, status, statusText,
 * headers, body }`. This host is deliberately transport-agnostic: it does not
 * know (or need to know) whether `caps.egress.dispatch` hits a real Edge, a
 * same-origin rewrite to a local stub, or a fake in a unit test — that is the
 * caller's wiring, injected.
 *
 * AC6 hardening: a `caps.egress.dispatch` call that never settles would hang
 * the chamber's `sendEvent` forever (the vendor SDK's own fetch promise never
 * resolves/rejects). A bounded `timeoutMs` races the dispatch; on timeout this
 * host posts a `status:0` error response itself, so the CHAMBER's pending
 * fetch REJECTS instead of hanging (mirrored by
 * connectors/alloy/alloy-chamber.worker.js's `resolveInterceptedFetch`,
 * unchanged) — `sendEvent` settles (rejected), it does not hang. The optional
 * `caps.egress.onTimeout(req)` is called, once and only then, with the very
 * `req` object that was handed to `dispatch`, when that timeout answered the
 * chamber while the dispatch was still pending (068-04): the SDK sees a failure
 * and may resend, and the caller's own bookkeeping for that request can follow.
 *
 * Cookie write-back: the chamber's synchronous cookie cache (012-01 AC3)
 * mirrors every write ASYNCHRONOUSLY to main as
 * `{ type: "cookie-writeback", value }`. The chamber's shim computes a fake
 * apex domain + Secure/SameSite=None (the R-004 shim location) that a real
 * jar on a plain http/localhost origin would reject outright, so this host
 * reconciles the raw `Set-Cookie`-shaped string to the test origin first
 * (`reconcileForBrokerJar`: drop `domain=`/`secure`/`samesite=`, keep
 * `name=value` + any other attrs) before handing it to the injected
 * `caps.cookies.reconcile(safe, withServerAttrs?)` sink. The optional second argument
 * (bug 010, owner decision A) is the safe form plus ONLY an allowlisted `SameSite`
 * (Lax/Strict/None; None forces Secure) and `Secure` (`serverAttrForm`); Domain is never
 * honoured, and the sink picks the form by `isSecureContext` — byte-for-byte the harness's proven logic
 * (rig/alloy-chamber-harness.html), just relocated.
 *
 * Cookie name-scope + validation (spec 035-01, ADR-0006 default-deny; the
 * WRITE-side twin of the READ boot-seed filter, `adapters/eds/index.js`'s
 * `scopeSeedCookies`): an optional `grantedCookieNames` pins the write-back to
 * the connector's declared cookie names BEFORE `caps.cookies.reconcile` ever
 * runs — the chamber is UNTRUSTED (034-01), so its write-back name is (a)
 * validated against the RFC 6265 cookie-name token
 * (`core/cookie-scope.js`'s `isValidCookieName` — rejects an
 * attribute-injection / header-splitting name) and (b) scoped to the granted
 * set (`matchesGrantedName`). A violation of EITHER SKIPS the reconcile
 * entirely (dropped, fail-closed — never reaches the real jar) and emits a
 * redacted `kind:"cookie-scope"` diagnostic naming the cookie only, never the
 * value (mirrors the config-integrity/endpoint-ceiling held-diagnostic
 * shape). Absent `grantedCookieNames` (the default, `null`), this gate is
 * OFF and every write-back reconciles exactly as before this slice
 * (back-compat, the same opt-in shape as `configIntegrity`/`endpointCeiling`/
 * `consent`).
 *
 * Pure — no `self`/`postMessage`/DOM at module top level (only `setTimeout` /
 * `clearTimeout` / `Promise`, all present in Node) — so it imports and
 * unit-tests directly in Node (test/wrapped-sdk-host.test.js), exactly like
 * core/connector-host.js. The real Worker chamber + a real main-thread
 * `fetch` are injected by the caller (rig/alloy-core-host.mjs's harness); a
 * fake chamber + fake caps drive the same logic in the unit test, no Worker
 * required.
 *
 * Config-integrity (spec 015-01, ADR-0011): an optional `configIntegrity` pin
 * gates `dispatchInterceptedFetch` BEFORE `caps.egress.dispatch` runs the real
 * fetch — the single chokepoint every intercepted interact crosses. On ANY
 * deviation (foreign host; tenant-key absent, polluted, or mismatched; a
 * transport downgrade off the pinned scheme — spec 021-02, defense-in-depth
 * against a config-integrity path with no endpoint-ceiling co-wired) the
 * default disposition is to HOLD (no real egress) and emit a redacted
 * diagnostic; absent the option, the host behaves exactly as before (back-compat).
 *
 * Disposition (spec 015-02): `configIntegrity.disposition` selects HOLD (the
 * default — fail-closed, no egress) or `"override"` — an opt-in availability
 * choice that, instead of holding, RE-DERIVES the dispatch to the host-pinned
 * host + tenant (`pinnedDispatchUrl`, evasion-proof — it discards whatever the
 * chamber supplied) and sends, STILL alerting (`disposition: "overridden"`).
 * Override is availability-over-integrity (it forwards the chamber-built body to
 * the honest tenant — the ADR-0011 body residual) and is never silent. An
 * INCOMPLETE pin can't be re-derived to a valid destination, so it HOLDS even
 * under override.
 *
 * Consent (spec 020-02, ADR-0007 — the TRUSTED seam-side enforcement, does
 * NOT trust the chamber): an optional `consent` vector + `egressPurposes`
 * gate `dispatchInterceptedFetch` AFTER config-integrity, BEFORE
 * mainDispatch/caps.egress.dispatch — the same chokepoint. alloy carries NO
 * body-consent field (020-01 Finding), so unlike 017-03's NON-STRICT
 * `egressVerdict` use at the GA4 seal (a denied DATA-USE purpose still
 * sends — delegate-and-send, premised on a body-consent field to reshape),
 * a denied/pending governing purpose here must be DROPPED, never sent:
 * `egressVerdict(consent, egressPurposes, { strict: true })` is REQUIRED,
 * not the non-strict default. A non-"send" verdict HOLDS (status:0,
 * `statusText: "held at the seal: consent"`, `consentHeld` incremented, a
 * redacted `kind:"consent"` diagnostic) — the same fail-closed shape the
 * ceiling/config-integrity holds use above. An explicit denial rejects
 * at once; a pending verdict rejects too unless the caller opts in with
 * `flushOnGrant` (Alloy does; Google's own seam never replays; a new adapter should opt in unless its SDK queues pending events itself), in which case it parks the request (the chamber fetch stays
 * pending) and `setConsent` re-runs it through every gate: sent once on
 * grant, dropped on denial or teardown (ADR-0062 point 4, spec 068-01).
 * This seam gate is independent of, and complements, alloy's OWN
 * `setConsent` command driven in the chamber's alloy-boot glue
 * (connectors/alloy/alloy-chamber.worker.js + connectors/alloy/consent.js):
 * defense-in-depth — seam-enforce (trusted) + delegate (idiomatic, but
 * inside the untrusted chamber). Gated on `egressPurposes.length`
 * (back-compat: no purposes wired -> skipped entirely, byte-unchanged).
 * The host rechecks live consent in the deferred callback before invoking
 * the capability. It cannot revoke a request already handed to that
 * capability or enforce consent inside an independently asynchronous transport.
 *
 * ADR-0013's "pending -> DROP" and "empty egressPurposes -> seam OFF" clauses are amended (ADR-0062, spec
 * 067-03, 068-01): pending is held (alloy's own queue, plus the seam parks and flushes on grant); an empty
 * `egressPurposes` with a consent vector holds on analytics_storage and warns.
 *
 * Payload strip (spec 020-02 AC3, optional, non-load-bearing): an optional
 * `payloadDenylist` strips denylisted fields from every intercepted
 * `events[].xdm`, `events[].data`, `events[].query` and top-level `query`/`meta` (067-10; parse -> core/payload-governance.js's `governPayload` ->
 * re-serialize; 020-01 live-confirmed the round-trip is Edge-safe) before
 * dispatch. Since 067-08 (ADR-0062) the alloy body is stock-shaped (the site's
 * `xdm` plus the stock `context` groups), no longer read-minimized by
 * construction, so this strip is the governance on what leaves. Since 067-09 the built-in credentials
 * denylist is on by default here; `payloadDenylistOverride` (`false` or an
 * array) is the only way to turn it off or replace it.
 */
import { checkEndpointCeiling, resolveEndpointCeiling } from "./endpoint-ceiling.js";
import { checkConfigIntegrity, pinnedDispatchUrl, hostOf } from "./config-integrity.js";
import { egressVerdict, resolveConsent } from "./consent.js";
import { sanitizeFetchInit, createKeepaliveTracker } from "./egress.js";
import { governPayload, resolveDenylist } from "./payload-governance.js";
import { MAX_HELD_BEACONS } from "./airlock.js";
import { isValidCookieName, matchesGrantedName, resolveCookieGrant } from "./cookie-scope.js";
import { resolveStorageGrant, storageKeyGranted } from "./storage-scope.js";

// Default diagnostics seam (mirrors core/airlock.js's `consoleDiagnostic`):
// console-backed, so a caller that doesn't inject `onDiagnostic` still
// observes a held config-integrity deviation instead of it vanishing
// silently. Callers may inject `onDiagnostic` (the same 009-02 sink) to
// intercept the same records instead.
function consoleDiagnostic(record) {
  const fn = record.level === "error" ? console.error : console.warn;
  fn("airlock:", record);
}

/**
 * @param {{
 *   chamber: {
 *     postMessage: (msg: Record<string, unknown>) => void,
 *     onMessage: (cb: (msg: Record<string, unknown>) => void) => void,
 *   },
 *   caps: {
 *     egress: {
 *       dispatch: (req: { url: string, method?: string, headers?: Record<string, string>, body?: string }) =>
 *         Promise<{ status: number, statusText?: string, headers?: Record<string, string>, body: string }>,
 *       onTimeout?: (req: object) => void,
 *     },
 *     cookies?: { reconcile: (reconciledSetCookie: string) => void },
 *   },
 *   timeoutMs?: number,
 *   configIntegrity?: ({ pinnedHost: string, tenantKey: string, pinnedTenant: string, pinnedScheme?: string, disposition?: ("hold" | "override") } | null),
 *   endpointCeiling?: (readonly string[] | null),
 *   stockEndpoints?: readonly string[],
 *   endpointNarrowing?: readonly string[],
 *   knownHandleTypes?: (readonly string[] | null),
 *   consent?: (Record<string, string> | null),
 *   egressPurposes?: readonly string[],
 *   consentHold?: false,
 *   flushOnGrant?: boolean,
 *   consentOptOut?: ({ path: string, match: { path: readonly (string | number)[], equals: string }, forward: readonly string[], forwardChecked?: readonly string[] } | null),
 *   consentEdge?: ({ path: string, dropPaths: readonly (readonly string[])[], filterEntries: { path: readonly string[], keyPattern: string } } | null),
 *   payloadDenylist?: (readonly string[] | null),
 *   payloadDenylistOverride?: (false | readonly string[]),
 *   grantedCookieNames?: (readonly string[] | null),
 *   cookieGrantNarrowing?: readonly string[],
 *   cookiePurposes?: (Record<string, readonly string[]> | null),
 *   grantedStorage?: ({ localStorage?: readonly string[], sessionStorage?: readonly string[] } | null),
 *   storageGrantNarrowing?: { localStorage?: readonly string[], sessionStorage?: readonly string[] },
 *   storagePurposes?: ({ localStorage?: Record<string, readonly string[]>, sessionStorage?: Record<string, readonly string[]> } | null),
 *   onDiagnostic?: (record: { level: string, kind: string, [k: string]: unknown }) => void,
 * }} opts
 * @returns {{
 *   init: (initMsg?: Record<string, unknown>) => void,
 *   driveEvent: (event: object) => Promise<{ summary: object, ready: unknown[] }>,
 *   setConsent: (vector: (Record<string, string> | null)) => void,
 *   expectOptOutConsent: (values?: (readonly unknown[] | null), companions?: (readonly ({ [key: string]: readonly unknown[] } | null)[] | null)) => void,
 *   getState: () => {
 *     phases: string[],
 *     writeBacks: string[],
 *     mainDispatch: { count: number, requests: Array<{ url: string, method?: string, body?: string }> },
 *     summary: object | null,
 *     ready: unknown[],
 *     fatal: object | null,
 *     held: number,
 *     overridden: number,
 *     ceilingHeld: number,
 *     consentHeld: number,
 *     cookieScopeHeld: number,
 *     cookieConsentHeld: number,
 *     storageScopeHeld: number,
 *     storageConsentHeld: number,
 *   },
 * }}
 */
export function createWrappedSdkHost({
  chamber,
  caps,
  timeoutMs = 5000,
  configIntegrity = null,
  endpointCeiling: declaredCeiling = null,
  // 067-04: the stock destination set (default ceiling) and the site's opt-in
  // narrowing; absent both, `endpointCeiling` is used as before.
  stockEndpoints,
  endpointNarrowing,
  consent = null,
  egressPurposes: declaredEgressPurposes = [],
  consentHold,
  consentOptOut = null,
  consentEdge = null,
  flushOnGrant = false,
  payloadDenylist = null,
  payloadDenylistOverride,
  // 064-18: the in-flight keepalive tracker (067-06) shared by every keepalive request the chamber
  // makes (beacons and `init.keepalive`). Default: one per host.
  keepaliveTracker = createKeepaliveTracker(),
  grantedCookieNames: stockCookieNames = null,
  cookieGrantNarrowing,
  cookiePurposes = null,
  grantedStorage: stockStorage = null,
  storageGrantNarrowing,
  storagePurposes = null,
  // 064-18 (spec 064 s6 point-11 analogue): the response `handle[].type` values the connector
  // knows. A type outside this list raises a visible `unknown-handle` diagnostic. Absent ->
  // no check (every other connector is unchanged).
  knownHandleTypes = null,
  onDiagnostic,
}) {
  const endpointCeiling =
    stockEndpoints != null || endpointNarrowing !== undefined
      ? resolveEndpointCeiling({ stock: stockEndpoints, narrowing: endpointNarrowing, declared: declaredCeiling }).endpoints
      : declaredCeiling;
  // 067-05: `grantedCookieNames` is the connector's STOCK set and is the default grant;
  // `cookieGrantNarrowing` is the site's opt-in subset (never wider). Absent stock = ungated (today).
  const grantedCookieNames = resolveCookieGrant(stockCookieNames, cookieGrantNarrowing).names;
  // 067-05 AC4: consent-driven cookie write denial. `cookiePurposes` maps a declared
  // cookie entry (`prefix_` or exact) to its purposes; only STORAGE purposes (`*_storage`)
  // gate a write, and only an explicit denial blocks it (pending is the seal hold's concern).
  function cookieWriteDenied(name) {
    if (!cookiePurposes || !consent) return false;
    for (const [entry, purposes] of Object.entries(cookiePurposes)) {
      if (!matchesGrantedName(name, [entry])) continue;
      if ((purposes || []).some((p) => p.endsWith("_storage") && resolveConsent(consent, p) === "denied")) return true;
    }
    return false;
  }
  // 067-12: the localStorage/sessionStorage twin of the cookie grant. `grantedStorage` is the
  // connector's stock set per area (default grant); `storageGrantNarrowing` is the site's opt-in
  // subset. Nothing declared = ungated (today's behavior).
  const storageAreas = resolveStorageGrant(stockStorage, storageGrantNarrowing).areas;
  function storageWriteDenied(area, key) {
    const table = storagePurposes && storagePurposes[area];
    if (!table || !consent) return false;
    for (const [entry, purposes] of Object.entries(table)) {
      if (!matchesGrantedName(key, [entry])) continue;
      if ((purposes || []).some((p) => p.endsWith("_storage") && resolveConsent(consent, p) === "denied")) return true;
    }
    return false;
  }
  const diagnose = typeof onDiagnostic === "function" ? onDiagnostic : consoleDiagnostic;
  // 064-18: the tenant pin covers `pinnedHost` plus any host-owned `extraHosts` (the Adobe edge
  // domain, a first-party edge domain). Each carries the same `configId` and is checked against
  // the same pinned tenant, with its own host as the pinned host.
  const pinnedHosts = new Set(configIntegrity ? [configIntegrity.pinnedHost, ...(configIntegrity.extraHosts || [])] : []);
  const pinFor = (url) => {
    const host = hostOf(url);
    return host && host !== configIntegrity.pinnedHost && pinnedHosts.has(host) ? { ...configIntegrity, pinnedHost: host } : configIntegrity;
  };
  const knownHandles = Array.isArray(knownHandleTypes) ? new Set(knownHandleTypes) : null;
  function checkHandleTypes(m, res) {
    if (!knownHandles || !res || typeof res.body !== "string" || !(res.status >= 200 && res.status < 300)) return;
    let parsed;
    try { parsed = JSON.parse(res.body); } catch { return; }
    const handles = parsed && Array.isArray(parsed.handle) ? parsed.handle : [];
    const unknown = [...new Set(handles.map((h) => (h && typeof h.type === "string" ? h.type : "<untyped>")).filter((t) => !knownHandles.has(t)))];
    if (!unknown.length) return;
    try {
      diagnose({
        level: "error",
        kind: "unknown-handle",
        disposition: "ignored",
        handleTypes: unknown,
        reason: `response carried handle type(s) outside the known list: ${unknown.join(", ")} — the connector does not act on them`,
        beaconId: `${inspectorTag}#${m.id}`,
        destination: hostOf(m.url),
      });
    } catch {
      // A throwing diagnostic sink must not turn a completed response into a network failure.
      consoleDiagnostic({ level: "error", kind: "diagnostic-sink", disposition: "ignored", reason: "unknown-handle diagnostic callback threw" });
    }
  }
  // 067-09: the built-in credentials denylist is ON by default here too; only an explicit
  // `payloadDenylistOverride` turns it off or replaces it (a host list still extends).
  const resolvedDenylist = resolveDenylist(payloadDenylistOverride, payloadDenylist);
  const effectiveDenylist = resolvedDenylist.list;
  if (resolvedDenylist.overridden) {
    diagnose({ level: "warn", kind: "payload-governance", disposition: "denylist-overridden", reason: resolvedDenylist.reason });
  }
  // 028-02 per-beacon correlation: a per-INSTANCE random tag namespaces this host's
  // beacon ids so they stay unique in the SHARED inspector collector. The beacon id
  // reuses the intercepted-fetch's own `m.id` (already unique per fetch): `<tag>#<m.id>`.
  // Fixed 6-char tag even for the ~2^-53 degenerate Math.random() values (028-02 craft review).
  const inspectorTag = (Math.random().toString(36).slice(2) + "000000").slice(0, 6);
  // 067-03 (ADR-0062 exception a): a consent vector wired with NO `egressPurposes` no longer
  // turns the TRUSTED seam drop off (the 020-02 "not-enforced" state, which let alloy send). It
  // holds on the primary collection purpose until that is granted, and warns once. Only the exact
  // value `consentHold: false` keeps the old behavior, with its own warning.
  const emptyPurposes = Boolean(consent) && !declaredEgressPurposes.length;
  const egressPurposes = emptyPurposes && consentHold !== false ? ["analytics_storage"] : declaredEgressPurposes;
  if (emptyPurposes) {
    diagnose({
      level: "warn",
      kind: "consent",
      disposition: consentHold === false ? "hold-off" : "empty-purposes",
      reason:
        consentHold === false
          ? "consent vector wired without egressPurposes and consentHold: false — the TRUSTED seam-side drop is OFF; only the in-chamber setConsent delegate is active"
          : "consent vector wired with empty egressPurposes — holding on analytics_storage until it is granted; declare egressPurposes to govern the connector's purposes",
    });
  }
  // Resolved controls, captured once and frozen: what the seam actually enforces, for passive observation
  // (never a live reference, never a secret).
  const pinnedHostList = configIntegrity ? [configIntegrity.pinnedHost, ...(configIntegrity.extraHosts || [])] : [];
  const controlsSnapshot = Object.freeze(structuredClone({
    egressPurposes: [...egressPurposes],
    denylist: { list: [...effectiveDenylist], overridden: resolvedDenylist.overridden, reason: resolvedDenylist.reason ?? null },
    endpointCeiling: endpointCeiling ? [...endpointCeiling] : null,
    configIntegrity: configIntegrity
      ? {
          pinnedHosts: pinnedHostList,
          disposition: configIntegrity.disposition ?? "hold",
          pinComplete: !!(configIntegrity.pinnedHost && configIntegrity.tenantKey && configIntegrity.pinnedTenant),
          pinnedTenant: configIntegrity.pinnedTenant ?? null,
        }
      : null,
    consentGateWired: egressPurposes.length > 0,
    consentHold: consentHold !== false,
    flushOnGrant: Boolean(flushOnGrant),
    consentAtBoot: consent ? { ...consent } : null,
  }));
  const state = {
    phases: [],
    writeBacks: [],
    mainDispatch: { count: 0, requests: [] },
    summary: null,
    ready: [],
    fatal: null,
    held: 0,
    overridden: 0,
    ceilingHeld: 0,
    consentHeld: 0,
    cookieScopeHeld: 0,
    cookieConsentHeld: 0,
    storageScopeHeld: 0,
    storageConsentHeld: 0,
  };

  // 068-01 (ADR-0062 point 4): a PENDING consent hold keeps the chamber's fetch pending (no
  // response) and parks the request here; the next consent update re-runs it through every gate.
  // Bounded by the shared hold ring (oldest dropped, ADR-0062 point 6). Denied/revoked and
  // teardown drop it.
  let parked = [];
  let disposed = false;
  // 068-03: the `consent` values the adapter expects on an opt-out request (opaque to core).
  // None registered means no opt-out is forwarded.
  let optOutExpected = [];
  let optOutCompanions = [];
  // ADR-0070: the `consent` arrays the adapter registered for the Edge-verdict path (oldest first).
  // While pending, a request on the declared path carrying one of them is forwarded stripped.
  let edgeExpected = [];
  // Re-run every parked request through the gates against the live ref: a grant sends it
  // once, a denial rejects it, and a still-pending decision re-parks it in order.
  function rerunParked() {
    if (disposed || !parked.length) return;
    const batch = parked;
    parked = [];
    for (const req of batch) dispatchInterceptedFetch(req);
  }
  function rejectHeld(req, statusText) {
    chamber.postMessage({ type: "intercepted-fetch-response", id: req.id, status: 0, statusText, body: "" });
  }
  const heldSeen = new WeakSet();
  function park(req) {
    parked.push(req);
    while (parked.length > MAX_HELD_BEACONS) {
      const dropped = parked.shift();
      rejectHeld(dropped, "held at the seal: consent (hold ring full)");
      diagnose({
        level: "warn",
        kind: "consent",
        disposition: "dropped",
        reason: `consent hold ring full (cap ${MAX_HELD_BEACONS}) — oldest held request dropped`,
        beaconId: `${inspectorTag}#${dropped.id}`,
      });
    }
  }

  let queuedEvent = null;
  let onResult = null; // { resolve, reject } for the in-flight driveEvent() call
  // 033-02 AC2 (N sequential events): once the chamber reports phase:"configured",
  // it stays ready for MORE events — so a driveEvent AFTER this flag is set posts
  // immediately rather than parking in `queuedEvent` waiting for a configured that
  // never fires again. Event #1 (before configured) still queues, unchanged (014-01).
  let configured = false;
  // ADR-0074: settles when the chamber has taken its config file (phase loaded/configured), or rejects with the
  // chamber's fatal{phase:"config"} message. A fatal in any other phase settles it too (boot failures keep
  // their own channel). The noop catch keeps a never-awaited gate from reporting an unhandled rejection.
  let settleConfig = null;
  const configSettled = new Promise((resolve, reject) => { settleConfig = { resolve, reject }; });
  configSettled.catch(() => {});

  /**
   * Answer one intercepted-fetch: call the injected `caps.egress.dispatch`
   * (the real main-thread fetch) and post the response back to the chamber.
   * Races a `timeoutMs` bound (AC6) so a dispatch that never settles still
   * yields a `status:0` response — the chamber's pending fetch REJECTS, it
   * never hangs. Guarded against posting twice (a timeout THEN a late
   * settle, or vice versa) with a per-call `settled` flag.
   */
  function dispatchInterceptedFetch(m) {
    const original = m;
    // (A) ENDPOINT CEILING (spec 016-01/016-02, ADR-0006): owns HOST+PATH, runs
    // on EVERY intercepted egress, BEFORE config-integrity and BEFORE
    // caps.egress.dispatch — an undeclared destination must never reach the
    // tenant check or the real fetch. Absent `endpointCeiling`, this control is
    // skipped entirely (back-compat with 014-01/015 callers that never pass it).
    if (endpointCeiling) {
      const c = checkEndpointCeiling(m.url, endpointCeiling);
      if (c.verdict === "hold") {
        state.ceilingHeld += 1;
        diagnose({ level: "error", kind: "endpoint-ceiling", disposition: "held", destination: c.destination, reason: c.reason, beaconId: `${inspectorTag}#${m.id}` });
        // HOLD: no real egress, and config-integrity never runs on this dispatch
        // — same fail-closed response shape as a config-integrity hold below.
        chamber.postMessage({ type: "intercepted-fetch-response", id: m.id, status: 0, statusText: "held at the seal: endpoint-ceiling", body: "" });
        return;
      }
    }

    // Config-integrity (spec 015-01/02, ADR-0011): checked BEFORE anything else
    // reaches egress — a HELD dispatch must not count as a real dispatch
    // (mainDispatch stays accurate) and must not reach caps.egress.dispatch (no
    // real egress).
    //
    // (B) AXIS RECONCILIATION (016-02 AC2): once a ceiling is ALSO wired, it has
    // already confirmed (above) that this destination is a DECLARED host+path —
    // config-integrity's remaining job narrows to the TENANT, so it is scoped to
    // requests aimed at its OWN `pinnedHost` (the interact). Absent a ceiling,
    // config-integrity runs on every egress exactly as 015 shipped it
    // (standalone, unchanged — the block below is byte-identical to 015).
    const runConfigIntegrity = configIntegrity && (!endpointCeiling || pinnedHosts.has(hostOf(m.url)));
    if (runConfigIntegrity) {
      const check = checkConfigIntegrity(m.url, pinFor(m.url));
      if (check.verdict === "hold") {
        // A complete pin can be re-derived to a valid destination; an incomplete
        // one (a misconfiguration) cannot, so it HOLDS even under override.
        const pinComplete = !!(configIntegrity.pinnedHost && configIntegrity.tenantKey && configIntegrity.pinnedTenant);
        if (configIntegrity.disposition === "override" && pinComplete) {
          // OVERRIDE (015-02, opt-in): re-derive to the host-pinned host+tenant and
          // SEND (evasion-proof — discards whatever the chamber supplied), STILL
          // alerting. Availability-over-integrity: the chamber-built body still
          // reaches the honest tenant (the ADR-0011 body residual). Never silent.
          state.overridden += 1;
          diagnose({ level: "error", kind: "config-integrity", disposition: "overridden", reason: check.reason, beaconId: `${inspectorTag}#${m.id}`, destination: hostOf(m.url) });
          m = { ...m, url: pinnedDispatchUrl(m.url, pinFor(m.url)) };
          // fall through to dispatch the CORRECTED url below
        } else {
          state.held += 1;
          // ALERT (009-02) — redacted: name the deviation, never the raw identifier values.
          diagnose({ level: "error", kind: "config-integrity", disposition: "held", reason: check.reason, beaconId: `${inspectorTag}#${m.id}`, destination: hostOf(m.url) });
          // HOLD: no real egress. Settle the chamber's pending fetch REJECTED (mirrors the AC6 error shape)
          // so sendEvent rejects instead of hanging — the seal bites, fail-closed.
          chamber.postMessage({ type: "intercepted-fetch-response", id: m.id, status: 0, statusText: "held at the seal: config-integrity", body: "" });
          return;
        }
      }
    } else if (endpointCeiling && configIntegrity && !pinnedHosts.has(hostOf(m.url))) {
      // (C) DISCLOSURE (016-02 AC4/AC6d-e — the tenant-coverage gap made
      // OBSERVABLE, never opened silently). Both controls are wired, and this
      // destination is a DECLARED origin (the ceiling above already allowed it)
      // that is NOT config-integrity's pinnedHost — so config-integrity did NOT
      // check a tenant on it. The ceiling's host+path confinement is real, but
      // this dispatch is tenant-BLIND. Only fires once a 2nd declared origin
      // exists — the single-origin FLOOR this slice ships (016-02 AC3) has no
      // non-pinnedHost declared origin, so this branch is dormant in the shipped
      // alloy config; it exists for the day a second tenant-keyed origin is
      // declared (which needs the multi-tenant-pin follow-up, not a blind add).
      diagnose({
        level: "warn",
        kind: "config-integrity",
        disposition: "unpinned-declared-origin",
        reason: "config-integrity: declared origin is not the tenant-pinned host — tenant NOT checked here (multi-tenant-pin follow-up)",
      });
    }

    // AC1 (spec 020-02, ADR-0007) — the TRUSTED seam-side consent gate: does
    // NOT trust the chamber. Runs AFTER config-integrity/endpoint-ceiling,
    // BEFORE mainDispatch/caps.egress.dispatch — same chokepoint, same
    // fail-closed shape. Gated on `egressPurposes.length` (back-compat: no
    // purposes wired -> skipped entirely, byte-unchanged).
    //
    // `strict: true` is REQUIRED here (020-01 craft catch) — NOT
    // `egressVerdict`'s non-strict default. The non-strict default returns
    // "send" on a data-use denial because that path is premised on a
    // body-consent field (GA4's MP `consent` object — 017-01's reshape-and-
    // send). alloy has NO body-consent field, so a denied/pending governing
    // purpose sent anyway would LEAK, not reshape — it must be SUPPRESSED.
    //
    // pending PARKS here (068-01): the chamber fetch stays pending and
    // `setConsent` re-runs the request through every gate, so a grant sends it
    // once and a denial or teardown drops it. This catches what alloy did not
    // queue itself (a stale consent cookie says "in" while page consent is
    // pending). Alloy's own `defaultConsent:"pending"` queue still holds
    // the normal case before it reaches this gate.
    // Set only from edgeForward's own result, never from the chamber's message.
    let edgeSent = false;
    function applyConsent(onHold) {
      if (!egressPurposes.length) return true;
      // AC1 (spec 034-01, ADR-0007) — COARSE-CONSENT SPLIT: consent gating is
      // PER-PURPOSE, not all-or-nothing. `personalization` is the one egress
      // purpose whose query alloy builds PER-EVENT (alloy-core `utils/event.js`'s
      // `mergeQuery` -> `events[i].query.personalization`), so the TRUSTED seam
      // can STRIP it and let an ANALYTICS-ONLY interact flow when personalization
      // is un-granted but the remaining (analytics) purposes are granted.
      //
      // Compute the EFFECTIVE gated purposes from the LIVE consentRef, read
      // per-interact (AC4 — `setConsent` mutating the ref changes the NEXT
      // interact; no chamber re-notify): drop `personalization` from the gated
      // set IFF it is un-granted AND some OTHER governing purpose remains to
      // carry the interact. analytics-denied still HOLDS the whole interact
      // (fail-closed) — the remaining set still includes analytics, which is
      // un-granted -> strict-drop -> hold. Both-granted -> no split -> gate on
      // both -> full interact + decisions (033 byte-unchanged).
      const splitPersonalization =
        egressPurposes.includes("personalization") &&
        resolveConsent(consent, "personalization") !== "granted" &&
        egressPurposes.some((p) => p !== "personalization");
      const effectivePurposes = splitPersonalization
        ? egressPurposes.filter((p) => p !== "personalization")
        : egressPurposes;
      function hold() {
        const denied = effectivePurposes.some((p) => resolveConsent(consent, p) === "denied");
        // 068-02: after an explicit refusal (never pending), the connector's declared opt-out
        // signal is forwarded alone so the vendor records the refusal; all else stays held.
        if (denied && consentOptOut) {
          const forwarded = optOutForward(m, consentOptOut, optOutExpected, optOutCompanions);
          if (forwarded) {
            m = forwarded;
            // The gate runs again in the deferred recheck; report the forward once per request.
            if (!heldSeen.has(original)) diagnose({
              level: "warn",
              kind: "consent",
              disposition: "opt-out-forwarded",
              purpose: egressPurposes.join(","),
              reason: "explicit refusal — the declared opt-out signal is forwarded alone, everything else stays held",
              beaconId: `${inspectorTag}#${m.id}`,
              destination: hostOf(m.url),
            });
            heldSeen.add(original);
            return true;
          }
        }
        // ADR-0070: a pending TCF/Adobe 1.0 `set-consent` the adapter registered is the one request the
        // Edge must answer before the seal can decide; everything else stays held.
        if (!denied && consentEdge) {
          const forwarded = edgeForward(m, consentEdge, edgeExpected);
          if (forwarded) {
            m = forwarded;
            edgeSent = true;
            if (!heldSeen.has(original)) diagnose({
              level: "warn",
              kind: "consent",
              disposition: "edge-consent-forwarded",
              purpose: egressPurposes.join(","),
              reason: "pending — the registered Edge consent request is forwarded stripped of identity so the Edge verdict can decide",
              beaconId: `${inspectorTag}#${m.id}`,
              destination: hostOf(m.url),
            });
            heldSeen.add(original);
            return true;
          }
        }
        // A parked request re-run by setConsent is the same request: count and report it once.
        const firstHold = !heldSeen.has(original);
        heldSeen.add(original);
        if (firstHold) state.consentHeld += 1;
        // ALERT (009-02) — redacted: names the governing purpose(s) only,
        // never the resolved identity/XDM values. Reports the full declared
        // `egressPurposes` (the governing set), not the post-split subset.
        if (firstHold) diagnose({
          level: "warn",
          kind: "consent",
          disposition: "held",
          purpose: egressPurposes.join(","),
          reason: denied
            ? "un-granted governing purpose — alloy interact held at the seal"
            : consentOptOut && optOutParse(original, consentOptOut)
              ? "pending governing purpose — opt-out request held at the seal and dropped, never sent after a later grant"
              : "pending governing purpose — alloy interact held at the seal until consent is decided",
          beaconId: `${inspectorTag}#${m.id}`,
          destination: hostOf(m.url),
        });
        // HOLD: no real egress. Settle the chamber's pending fetch REJECTED
        // (same shape as the ceiling/config-integrity holds above) so
        // sendEvent rejects instead of hanging — fail-closed.
        onHold(denied);
        return false;
      }
      if (egressVerdict(consent, effectivePurposes, { strict: true }) !== "send") return hold();
      // SEND — but if we dropped `personalization` from the gated set, the
      // egress must NOT carry the personalization QUERY (the TRUSTED seam
      // removes it; a compromised chamber is NOT trusted to have omitted it —
      // AC2, the 020-02 "does NOT trust the chamber" invariant). PATH PRECISION:
      // the query is PER-EVENT (`events[i].query.personalization`) — a top-level
      // `parsed.query.personalization` never exists, so a naive top-level delete
      // is a silent no-op that ships a LEAK. The strip iterates `events[]`.
      if (splitPersonalization && m.body) {
        const strippedBody = stripInterceptedPersonalizationQuery(
          m.body,
          () => diagnose({
            level: "warn",
            kind: "consent",
            disposition: "personalization-stripped",
            purpose: "personalization",
            reason: "personalization un-granted — per-event query stripped; analytics-only interact dispatched",
            beaconId: `${inspectorTag}#${m.id}`,
            destination: hostOf(m.url),
          }),
        );
        if (strippedBody !== m.body) m = { ...m, body: strippedBody };
      }
      // The strip diagnostic is an injected callback and may change consent.
      if (egressVerdict(consent, effectivePurposes, { strict: true }) !== "send") return hold();
      return true;
    }
    if (!applyConsent((denied) => {
      // An opt-out-shaped request is never parked: a refusal held while pending must not be sent
      // after a later grant (068-03).
      if (denied || disposed || !flushOnGrant || (consentOptOut && optOutParse(original, consentOptOut))) rejectHeld(m, "held at the seal: consent");
      else park(original);
    })) return;

    // AC3 (spec 020-02) — optional thin defense-in-depth payload strip: gated
    // on a non-empty effective denylist (built-in default unless overridden). The alloy body is
    // stock-shaped since 067-08 (ADR-0062 superseded the "read-minimized by
    // construction" claim), so this strip is the governance on what leaves.
    if (effectiveDenylist.length && m.body) {
      const strippedBody = stripInterceptedXdmBody(
        m.body,
        effectiveDenylist,
        (field) => diagnose({ level: "warn", kind: "payload-governance", disposition: "stripped", field }),
        (reason) => diagnose({ level: "error", kind: "payload-governance", disposition: "skipped", reason }),
      );
      if (strippedBody !== m.body) m = { ...m, body: strippedBody };
    }

    let settled = false;
    let dispatched = null;
    const respond = (payload) => {
      if (settled) return;
      settled = true;
      chamber.postMessage({ type: "intercepted-fetch-response", id: m.id, ...payload });
    };

    const timer = setTimeout(() => {
      if (dispatched && !settled && typeof caps.egress.onTimeout === "function") {
        try { caps.egress.onTimeout(dispatched); } catch { /* a throwing hook must not stop the timeout answer */ }
      }
      if (m.beacon && dispatched) { settled = true; return; }
      respond({
        status: 0,
        statusText: `intercepted-fetch timed out after ${timeoutMs}ms (no main-thread response)`,
        body: "",
      });
    }, timeoutMs);

    Promise.resolve()
      .then(() => {
        // Consent can change between the initial gate and this continuation.
        if (!applyConsent((denied) => {
          // Same rule as the first gate: a refusal-shaped request is never parked (068-03).
          if (denied || disposed || !flushOnGrant || (consentOptOut && optOutParse(original, consentOptOut))) {
            respond({ status: 0, statusText: "held at the seal: consent", body: "" });
          } else {
            settled = true;
            park(original);
          }
        })) {
          clearTimeout(timer);
          return;
        }
        state.mainDispatch.count += 1;
        // 064-18 (AC1): the chamber's fetch init, reduced to the four honored transport fields.
        // A beacon (navigator.sendBeacon from the chamber) is a keepalive POST; past the browser's
        // keepalive budget it goes without keepalive rather than being dropped.
        const init = sanitizeFetchInit(m.init);
        // Every keepalive request (a beacon or `init.keepalive`) shares the 067-06 in-flight quota:
        // past it, one plain fetch, no retry, nothing dropped.
        let slot = null;
        if (m.beacon || init.keepalive === true) {
          const bytes = m.method === "GET" || m.body == null ? 0 : new TextEncoder().encode(String(m.body)).length;
          slot = keepaliveTracker.reserve(bytes);
          init.keepalive = slot.keepalive;
        }
        state.mainDispatch.requests.push({ url: m.url, method: m.method, body: m.body, ...(Object.keys(init).length ? { init } : {}), ...(m.beacon ? { beacon: true } : {}) });
        let sent;
        try {
          dispatched = { url: m.url, method: m.method, headers: m.headers, body: m.body, ...(Object.keys(init).length ? { init } : {}), ...(edgeSent ? { edgeConsent: true } : {}) };
          sent = caps.egress.dispatch(dispatched);
        } catch (err) {
          slot?.release();
          throw err;
        }
        return slot ? Promise.resolve(sent).finally(slot.release) : sent;
      })
      .then((res) => {
        clearTimeout(timer);
        if (settled) return;
        // 071-90 S-12.4: stock processes no response for a beacon send, so none is relayed to the chamber.
        if (m.beacon) { settled = true; return; }
        checkHandleTypes(m, res);
        respond({
          status: (res && res.status) || 0,
          statusText: (res && res.statusText) || "",
          headers: (res && res.headers) || { "content-type": "application/json" },
          body: res && res.body != null ? res.body : "",
        });
      })
      .catch((err) => {
        clearTimeout(timer);
        if (m.beacon && !settled) { settled = true; return; }
        // `networkError`: a real dispatch failure (not a seal hold or timeout), so the chamber
        // rejects like a failed fetch and the SDK's own fallback can run.
        respond({ status: 0, statusText: String((err && err.message) || err), body: "", networkError: true });
      });
  }

  function handleMessage(raw) {
    const m = raw || {};
    if (m.type === "phase") {
      state.phases.push(m.name);
      if (m.name === "loaded" || m.name === "configured") settleConfig.resolve();
      // Mirrors the harness's reactive drive: the moment the chamber reports
      // it configured, send the queued page event (see driveEvent below) — and
      // latch `configured` so every LATER driveEvent dispatches immediately
      // (033-02 AC2: N sequential events, no re-wait for a one-time message).
      if (m.name === "configured") {
        configured = true;
        if (queuedEvent) {
          const event = queuedEvent;
          queuedEvent = null;
          chamber.postMessage({ type: "event", event });
        }
      }
    } else if (m.type === "intercepted-fetch") {
      dispatchInterceptedFetch(m);
    } else if (m.type === "unbridged-load") {
      // 064-18 (AC2): an element load the chamber cannot make (pixel / script / iframe) is tagged
      // with its reason, never swallowed.
      diagnose({ level: "warn", kind: "unbridged-load", disposition: "not-bridged", tag: m.tag, destination: hostOf(m.url), reason: m.reason, beaconId: `${inspectorTag}#load` });
    } else if (m.type === "decisions") {
      // 033-03 AC1: the chamber posts `{type:"decisions", decisions}` when alloy
      // returns Target propositions as DATA (renderDecisions:false —
      // connectors/alloy/alloy-chamber.worker.js's `granted.decisions.deliver`).
      // Hand them to the adapter's wired sink (caps.decisions.deliver) — which
      // applies them host-side via reserveSpace (the worker touches NO DOM).
      // ADDITIVE + opt-in: NO caps.decisions (GA4 / analytics-only alloy) -> the
      // message is IGNORED exactly as pre-033-03 (033-02 byte-unchanged). Never
      // throws on a mis-shaped/absent sink — a bad decisions message can't take
      // down the message handler (mirrors the cookie-writeback sink guard below).
      if (caps.decisions && typeof caps.decisions.deliver === "function") {
        try { caps.decisions.deliver(m.decisions); } catch (e) { /* sink self-guards */ }
      }
    } else if (m.type === "cookie-writeback") {
      state.writeBacks.push(m.value);
      // spec 035-01 (ADR-0006 default-deny) — gated on `grantedCookieNames`
      // being wired (back-compat: null/unset behaves byte-identically to
      // pre-035-01 — every write-back reconciles unconditionally). When
      // wired, the untrusted chamber's write-back name must be BOTH a valid
      // RFC 6265 cookie-name token AND scoped to the connector's declared
      // names — the WRITE-side twin of the READ-side scopeSeedCookies
      // (adapters/eds/index.js's bootAlloy). Same name-extraction as
      // sync-cookie-cache.js's writeSync (`split("=")[0].trim()`).
      const cookieName = String(m.value).split("=")[0].trim();
      const invalidName = grantedCookieNames && !isValidCookieName(cookieName);
      const ungranted = grantedCookieNames && !invalidName && !matchesGrantedName(cookieName, grantedCookieNames);
      if (invalidName || ungranted) {
        state.cookieScopeHeld += 1;
        // ALERT (009-02) — redacted: the cookie NAME only, NEVER the value (a
        // cookie value can carry identity/session material — the same
        // redaction discipline as payload-governance's field-name-only strip
        // diagnostic). Mirrors the endpoint-ceiling/config-integrity
        // held-diagnostic shape.
        diagnose({
          level: "error",
          kind: "cookie-scope",
          disposition: "dropped",
          reason: invalidName
            ? "invalid cookie-name token — write-back dropped at the seal"
            : "un-granted cookie name — write-back dropped at the seal",
          name: cookieName,
        });
        // DROP: never reconciled, never reaches document.cookie — fail-closed,
        // the untrusted chamber cannot persist an arbitrary/malformed name to
        // the real jar.
      } else if (cookieWriteDenied(cookieName)) {
        // 067-05 AC4: a granted name is still not WRITTEN while a storage purpose it
        // serves is denied (the live consent ref, read per write). Name only, no value.
        state.cookieConsentHeld += 1;
        diagnose({ level: "warn", kind: "cookie-consent", disposition: "dropped", reason: "storage purpose denied — cookie write-back dropped at the seal", name: cookieName });
      } else {
        const reconciled = reconcileForBrokerJar(m.value);
        const attrs = serverAttrForm(m.value);
        if (attrs.rejected !== undefined) {
          diagnose({ level: "warn", kind: "cookie-attr", disposition: "dropped", reason: "SameSite value outside Lax/Strict/None — safe form written", name: cookieName });
        }
        if (caps.cookies && typeof caps.cookies.reconcile === "function") {
          // Guard a throwing sink so one bad write-back can't take down the message
          // handler (mirrors the harness's `try { document.cookie = … } catch {}`).
          try { caps.cookies.reconcile(reconciled, attrs.form); } catch (e) { /* sink self-guards */ }
        }
      }
    } else if (m.type === "storage-writeback") {
      // 067-12: the chamber's localStorage/sessionStorage write-back. Fail closed on an
      // unknown area, a non-string key, a non-string/non-null value, or a key outside the grant
      // (ungated only when nothing is declared); a denied storage purpose drops a granted key.
      // Diagnostics carry the area and key name only, never the value.
      const { area, key, value } = m;
      const badShape = typeof key !== "string" || !(typeof value === "string" || value === null);
      if (badShape || !storageKeyGranted(storageAreas, area, key)) {
        state.storageScopeHeld += 1;
        diagnose({ level: "error", kind: "storage-scope", disposition: "dropped", reason: "un-granted or malformed storage key — write-back dropped at the seal", area: String(area), name: typeof key === "string" ? key : "" });
      } else if (storageWriteDenied(area, key)) {
        state.storageConsentHeld += 1;
        diagnose({ level: "warn", kind: "storage-consent", disposition: "dropped", reason: "storage purpose denied — storage write-back dropped at the seal", area, name: key });
      } else if (caps.storage && typeof caps.storage.reconcile === "function") {
        try { caps.storage.reconcile(area, key, value); } catch (e) { /* sink self-guards */ }
      }
    } else if (m.type === "result") {
      state.summary = m.summary;
      state.ready = m.ready || [];
      if (onResult) {
        const { resolve } = onResult;
        onResult = null;
        resolve({ summary: m.summary, ready: m.ready || [] });
      }
    } else if (m.type === "diagnostic" && m.kind === "chamber-config-callback-threw") {
      // ADR-0074 failure mode 3: attribute a throwing config-file callback to its key; the error itself reaches Alloy unchanged.
      diagnose({ level: "warn", kind: "chamber-config-callback-threw", disposition: "not-bridged", reason: `a callback in chamber config threw: ${String(m.key)}`, beaconId: `${inspectorTag}#config` });
    } else if (m.type === "fatal") {
      state.fatal = m;
      if (m.phase === "config") settleConfig.reject(Object.assign(new Error(m.message || "chamber config failed"), { detail: m.detail || { name: "Error", message: m.message } }));
      else settleConfig.resolve();
      if (onResult) {
        const { reject } = onResult;
        onResult = null;
        reject(Object.assign(new Error(m.message || "chamber fatal"), { detail: m }));
      }
    }
    // Any other message type (e.g. the 012-01 AC5 `egress-probe-result`) is a
    // chamber-protocol concern this host does not own — deliberately ignored
    // here; a caller that needs it registers its OWN independent listener on
    // the underlying transport (see rig/alloy-core-host-harness.html, which
    // uses `addEventListener` rather than the single-slot `onmessage`).
  }

  chamber.onMessage(handleMessage);

  return {
    /** ADR-0074: resolves once the chamber took its config file; rejects with `.detail` {name, message, code?} on a config failure. */
    configSettled,
    /** Boot the chamber: posts `{ type: "init", ...initMsg }`. */
    init(initMsg) {
      chamber.postMessage({ type: "init", ...(initMsg || {}) });
    },
    /**
     * Drive one page event through the chamber, and settle when the chamber
     * reports back — resolves `{ summary, ready }` on `result`, rejects on
     * `fatal`. Single-slot: exactly one event may be in flight at a time
     * (re-entry is rejected), but — unlike 014-01 — the host may be driven
     * REPEATEDLY once configured (033-02 AC2). Before the chamber reports
     * `phase:"configured"`, the event is QUEUED and sent on that message (the
     * unchanged 014-01 boot flow); AFTER configured, the chamber is already
     * live, so the event is posted IMMEDIATELY. The adapter (bootAlloy)
     * serializes its `push`/`pushCritical` through this call so the re-entry
     * guard is never tripped — one page event per host round-trip, N in
     * sequence.
     */
    driveEvent(event) {
      return new Promise((resolve, reject) => {
        // Single-slot by design (one page event per host round-trip). Guard
        // re-entry so a second call can't silently clobber the first's
        // resolve/reject and hang it.
        if (onResult) {
          reject(new Error("driveEvent already in flight — call once, after init()"));
          return;
        }
        onResult = { resolve, reject };
        if (configured) {
          // Post-configure: the chamber is already live and stays ready for the
          // next event — dispatch NOW (no configured message will fire again).
          chamber.postMessage({ type: "event", event });
        } else {
          // Pre-configure (event #1): queue it; handleMessage posts it the
          // moment the chamber reports configured (unchanged 014-01 flow).
          queuedEvent = event;
        }
      });
    },
    /**
     * Post a mid-session consent update to the chamber (spec 045-02, ADR-0023).
     * ADDITIVE — the chamber's alloy-boot glue drives alloy's OWN `setConsent`
     * on this message, which natively FLUSHES alloy's `defaultConsent:"pending"`
     * queue (grounded: rig/alloy-consent-pending.mjs). This does NOT touch the
     * TRUSTED seam enforcement (the strict `egressVerdict` + the 034-01 strip in
     * `dispatchInterceptedFetch`), which reads the caller's LIVE `consent` ref
     * and stays the byte-unchanged backstop — the adapter (bootAlloy) mutates
     * that ref separately, so a flushed interact is still gated by the seam.
     * @param {Record<string, string>|null} vector the ADR-0007 consent vector.
     */
    setConsent(vector) {
      chamber.postMessage({ type: "setConsent", consent: vector });
      rerunParked();
    },
    /**
     * ADR-0070 — a seal-only consent update: the adapter already mutated the live ref; re-run the parked
     * requests against it. Posts nothing to the chamber, so Alloy's own setConsent is not driven.
     */
    reconsider() {
      rerunParked();
    },
    /**
     * ADR-0070 — register the `consent` arrays the adapter expects on the pending Edge-verdict request
     * (oldest first, opaque to core). Each call replaces the list; empty clears it.
     * @param {readonly unknown[]|null} [values]
     */
    expectEdgeConsent(values) {
      try {
        edgeExpected = Array.isArray(values) ? structuredClone(values) : [];
      } catch {
        edgeExpected = [];
      }
    },
    /**
     * 068-03 — register the `consent` value(s) the adapter expects on a forwarded opt-out request.
     * Opaque to core. Each call replaces the previous registration; `null`, `undefined` or `[]`
     * clears it, and with nothing registered the opt-out is held. Values are deep-copied (JSON data).
     * 071-52 (ADR-0062 amendment): `companions[i]` is `null` or `{ [key]: [map, …] }` (oldest first), the
     * page-validated maps registered beside `values[i]` for a connector-declared `forwardChecked` key.
     * @param {readonly unknown[]|null} [values]
     * @param {readonly ({ [key: string]: readonly unknown[] } | null)[]|null} [companions]
     */
    expectOptOutConsent(values, companions) {
      try {
        optOutExpected = Array.isArray(values) ? structuredClone(values) : [];
        optOutCompanions = Array.isArray(values) && Array.isArray(companions) ? structuredClone(companions) : [];
      } catch {
        optOutExpected = [];
        optOutCompanions = [];
      }
    },
    /** Teardown: parked requests have no later consent decision to flush to, so they are dropped. */
    dispose() {
      if (disposed) return;
      disposed = true;
      const batch = parked;
      parked = [];
      for (const req of batch) rejectHeld(req, "held at the seal: consent (teardown)");
    },
    /** A snapshot of everything observed so far (for rig/test assertions). */
    getState() {
      return {
        phases: state.phases.slice(),
        writeBacks: state.writeBacks.slice(),
        mainDispatch: { count: state.mainDispatch.count, requests: state.mainDispatch.requests.slice() },
        summary: state.summary,
        ready: state.ready.slice(),
        fatal: state.fatal,
        held: state.held,
        overridden: state.overridden,
        ceilingHeld: state.ceilingHeld,
        consentHeld: state.consentHeld,
        cookieScopeHeld: state.cookieScopeHeld,
        cookieConsentHeld: state.cookieConsentHeld,
        storageScopeHeld: state.storageScopeHeld,
        storageConsentHeld: state.storageConsentHeld,
        controls: structuredClone(controlsSnapshot),
      };
    },
  };
}

/**
 * Reconcile a vendor `Set-Cookie`-shaped string into the broker's REAL jar
 * (byte-for-byte the proven logic from rig/alloy-chamber-harness.html,
 * relocated here per spec 014-01). The chamber's sync-cookie shim computes a
 * fake `airlock.example` domain + `Secure`/`SameSite=None` (the R-004 shim
 * location); those attributes make a plain http/localhost jar reject the
 * cookie outright. Dropping them (keeping `name=value` + any other attrs)
 * lets the cookie actually land on the test origin.
 * @param {string} raw
 * @returns {string}
 */
export function reconcileForBrokerJar(raw) {
  return String(raw)
    .split(";")
    .map((s) => s.trim())
    .filter((seg) => {
      const s = seg.toLowerCase();
      return !s.startsWith("domain=") && s !== "secure" && !s.startsWith("samesite=");
    })
    .join("; ");
}

/**
 * Bug 010 (S-01), owner decision A: the optional second `caps.cookies.reconcile` argument. It is the
 * plain-http-safe form (`reconcileForBrokerJar`) plus ONLY the server-given `SameSite` (allowlist:
 * Lax / Strict / None, case-insensitive) and `Secure`; `SameSite=None` forces `Secure`; `Domain` is
 * never honoured. A SameSite value outside the allowlist yields `{ form: undefined, rejected }` so the
 * caller falls back to the safe form and emits a diagnostic. No server attribute present: `form`
 * is undefined (nothing to carry).
 * @param {string} raw
 * @returns {{ form: string|undefined, rejected?: string }}
 */
export function serverAttrForm(raw) {
  const safe = reconcileForBrokerJar(raw);
  let sameSite;
  let secure = false;
  for (const seg of String(raw).split(";").map((x) => x.trim())) {
    const low = seg.toLowerCase();
    if (low === "secure") secure = true;
    else if (low.startsWith("samesite=")) {
      const v = low.slice("samesite=".length);
      if (v !== "lax" && v !== "strict" && v !== "none") return { form: undefined, rejected: seg.slice("samesite=".length) };
      sameSite = v[0].toUpperCase() + v.slice(1);
    }
  }
  if (sameSite === "None") secure = true;
  if (sameSite === undefined && !secure) return { form: undefined };
  return { form: `${safe}${sameSite ? `; SameSite=${sameSite}` : ""}${secure ? "; Secure" : ""}` };
}

/**
 * 068-02 — parse a request that matches a connector's declared opt-out signal (URL path suffix plus
 * one body value equal to the refusal marker), or null. Vendor-neutral. Never throws.
 * @param {{ url: string, body?: string }} m
 * @param {{ path: string, match: { path: readonly (string | number)[], equals: string } }} optOut
 * @returns {object|null} the parsed body
 */
function optOutParse(m, optOut) {
  let pathname;
  try {
    pathname = new URL(m.url).pathname;
  } catch (e) {
    return null;
  }
  if (!pathname.endsWith(optOut.path) || typeof m.body !== "string") return null;
  let parsed;
  try {
    parsed = JSON.parse(m.body);
  } catch (e) {
    return null;
  }
  // A "*" step matches any array element (ADR-0070: the refusal is found by content, not position).
  const find = (node, steps) => {
    if (!steps.length) return node === optOut.match.equals;
    if (node == null || typeof node !== "object") return false;
    const [key, ...rest] = steps;
    if (key === "*") return Array.isArray(node) && node.some((x) => find(x, rest));
    return find(node[key], rest);
  };
  return find(parsed, optOut.match.path) ? parsed : null;
}

/**
 * ADR-0070 — the forwarded form of a pending Edge-verdict request, or null: the request is on the declared
 * path and its `consent` deep-equals a registered value. Identity is stripped (declared drop paths; state
 * entries filtered to the declared key pattern), credentials are always omitted, and any Cookie header is dropped.
 * Never throws.
 */
function edgeForward(m, edge, expected) {
  let parsed;
  try {
    if (!new URL(m.url).pathname.endsWith(edge.path) || typeof m.body !== "string") return null;
    parsed = JSON.parse(m.body);
  } catch (e) {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || !Object.hasOwn(parsed, "consent")) return null;
  if (!expected.some((v) => jsonEqual(v, parsed.consent))) return null;
  for (const path of edge.dropPaths) {
    let node = parsed;
    for (const key of path.slice(0, -1)) node = node && typeof node === "object" ? node[key] : undefined;
    if (node && typeof node === "object") delete node[path[path.length - 1]];
  }
  const body = edgeAllowBody(parsed, edge);
  const headers = {};
  for (const [k, v] of Object.entries(m.headers || {})) if (k.toLowerCase() !== "cookie") headers[k] = v;
  return { ...m, headers, body: JSON.stringify(body), init: { ...(m.init || {}), credentials: "omit" } };
}

const filterStateEntries = (entries, pattern) => {
  const re = new RegExp(pattern);
  return entries.filter((e) => e && typeof e.key === "string" && re.test(e.key));
};
const isPlainJson = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const jsonLeaf = (v, depth) => {
  if (v === null || ["string", "number", "boolean"].includes(typeof v)) return typeof v !== "number" || Number.isFinite(v);
  if (depth <= 0) return false;
  if (Array.isArray(v)) return v.every((x) => jsonLeaf(x, depth - 1));
  return isPlainJson(v) && Object.values(v).every((x) => jsonLeaf(x, depth - 1));
};

/**
 * 071-53 — rebuild the exempt body from an allowlist (nothing the chamber added beside it leaves): `consent`,
 * `query: {}`, and `meta` reduced to state.domain / state.cookiesEnabled / the key-filtered state.entries (omitted when absent)
 * and the stock consent-call fields configOverrides (a bounded plain JSON object), sdkConfig.datastream.original and queueTimeMillis.
 */
function edgeAllowBody(parsed, edge) {
  const meta = {};
  const src = isPlainJson(parsed.meta) ? parsed.meta : {};
  const st = isPlainJson(src.state) ? src.state : {};
  const state = {};
  if (typeof st.domain === "string") state.domain = st.domain;
  if (typeof st.cookiesEnabled === "boolean") state.cookiesEnabled = st.cookiesEnabled;
  if (Array.isArray(st.entries)) state.entries = filterStateEntries(st.entries, edge.filterEntries.keyPattern);
  if (Object.keys(state).length) meta.state = state;
  const co = src.configOverrides;
  if (isPlainJson(co) && jsonLeaf(co, 4) && JSON.stringify(co).length <= 4096) meta.configOverrides = co;
  const orig = isPlainJson(src.sdkConfig) && isPlainJson(src.sdkConfig.datastream) ? src.sdkConfig.datastream.original : undefined;
  if (typeof orig === "string") meta.sdkConfig = { datastream: { original: orig } };
  if (typeof src.queueTimeMillis === "number" && Number.isFinite(src.queueTimeMillis)) meta.queueTimeMillis = src.queueTimeMillis;
  return { consent: parsed.consent, query: {}, meta };
}

/** Deep equality for JSON values: object key order is ignored, array order is kept. */
function jsonEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => jsonEqual(v, b[i]));
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && jsonEqual(a[k], b[k]));
}

/**
 * 068-02 + 068-03 — build the forwarded form of an opt-out request, or null. The connector declares
 * the signal and the only top-level body keys that may leave; the adapter registers the `consent`
 * value(s) expected on the wire (opaque to core). The request is forwarded only when its `consent`
 * deep-equals one of them. Never throws; anything else returns null (stays held).
 * @param {{ url: string, body?: string }} m
 * @param {{ path: string, match: { path: readonly (string | number)[], equals: string }, forward: readonly string[] }} optOut
 * @param {readonly unknown[]} expected
 * @returns {object|null}
 */
function optOutForward(m, optOut, expected, companions = []) {
  const parsed = optOutParse(m, optOut);
  if (!parsed || !Object.hasOwn(parsed, "consent")) return null;
  if (!expected.some((v) => jsonEqual(v, parsed.consent))) return null;
  const kept = {};
  for (const key of optOut.forward) if (Object.hasOwn(parsed, key)) kept[key] = parsed[key];
  // 071-52: a checked key leaves only as the registered value the wire contains, never as the chamber built it.
  for (const key of optOut.forwardChecked || []) {
    if (!Object.hasOwn(parsed, key)) continue;
    const candidates = [];
    expected.forEach((v, i) => {
      if (!jsonEqual(v, parsed.consent)) return;
      const list = companions[i] && companions[i][key];
      if (Array.isArray(list)) candidates.push(...list);
    });
    const chosen = pickContained(candidates, parsed[key]);
    if (chosen !== undefined) kept[key] = chosen;
  }
  // 071-53: stored entries leave filtered to the declared key pattern, as on the Edge-verdict request (credentials are kept: ADR-0062 forwards the refusal so Adobe can link it).
  const fe = optOut.filterEntries;
  const st = kept.meta && isPlainJson(kept.meta) && isPlainJson(kept.meta.state) ? kept.meta.state : null;
  if (fe && st && Array.isArray(st.entries)) kept.meta = { ...kept.meta, state: { ...st, entries: filterStateEntries(st.entries, fe.keyPattern) } };
  return { ...m, body: JSON.stringify(kept) };
}

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** `a` is contained in `b`: per key, `a`'s list is a sub-multiset of `b`'s (order-free, duplicates counted). */
export function mapContainedIn(a, b) {
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  return Object.keys(a).every((k) => {
    if (!Array.isArray(a[k]) || !Array.isArray(b[k])) return false;
    const pool = [...b[k]];
    return a[k].every((item) => {
      const at = pool.findIndex((x) => jsonEqual(x, item));
      if (at < 0) return false;
      pool.splice(at, 1);
      return true;
    });
  });
}

/** The maximal registered map the wire map contains (not strictly contained in another contained map); ties to the newest. */
export function pickContained(registered, wire) {
  const contained = registered.filter((r) => mapContainedIn(r, wire));
  const maximal = contained.filter((r) => !contained.some((o) => mapContainedIn(r, o) && !mapContainedIn(o, r)));
  return maximal.length ? maximal[maximal.length - 1] : undefined;
}

/**
 * AC3 (spec 020-02) + 067-10 — parse the intercepted alloy interact body, strip every
 * `denylist`-denied field from EVERY `events[].xdm|data|query` and top-level `query|meta` via
 * core/payload-governance.js's `governPayload`, and re-serialize (020-01
 * live-confirmed this parse -> strip -> re-serialize round-trip is
 * Edge-safe). Calls `onStripped(field)` once per stripped field NAME (never
 * the value — redaction discipline) and `onError(reason)` if governance
 * failed safe on any governed container, or the body is not a JSON object. Never throws: a body that is not valid
 * JSON (error diagnostic `unparseable-body`) is returned UNCHANGED (the identical
 * string reference) — same when nothing actually matched the denylist,
 * mirroring `governPayload`'s own no-needless-copy contract.
 * @param {string} rawBody
 * @param {readonly string[]} denylist
 * @param {(field: string) => void} onStripped
 * @param {(reason: string) => void} onError
 * @returns {string}
 */
function stripInterceptedXdmBody(rawBody, denylist, onStripped, onError) {
  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch (e) {
    if (typeof onError === "function") onError("unparseable-body");
    return rawBody; // not JSON — leave untouched, never throw
  }
  if (!parsed || typeof parsed !== "object") {
    if (typeof onError === "function") onError("unparseable-body");
    return rawBody;
  }

  let changed = false;
  // 067-10: one pass governs every input container Alloy writes into the body (site xdm and
  // context land in `events[].xdm`; `data`, `query` and `meta` carry the rest). Same reference
  // back when nothing matched.
  const govern = (obj) => {
    if (obj == null || typeof obj !== "object" || Array.isArray(obj)) return obj;
    const { governed, stripped, error } = governPayload(obj, denylist);
    if (error && typeof onError === "function") onError("govern-failed");
    if (!stripped.length) return obj;
    changed = true;
    for (const field of stripped) {
      if (typeof onStripped === "function") onStripped(field);
    }
    return governed;
  };
  const governKeys = (obj, keys) => {
    let out = obj;
    for (const k of keys) {
      if (!(k in obj)) continue;
      const g = govern(obj[k]);
      if (g !== obj[k]) out = out === obj ? { ...obj, [k]: g } : { ...out, [k]: g };
    }
    return out;
  };

  const events = Array.isArray(parsed.events)
    ? parsed.events.map((evt) => (evt && typeof evt === "object" ? governKeys(evt, ["xdm", "data", "query"]) : evt))
    : parsed.events;
  const top = governKeys(parsed, ["query", "meta"]);

  return changed ? JSON.stringify(Array.isArray(parsed.events) ? { ...top, events } : top) : rawBody;
}

/**
 * AC2 (spec 034-01) — parse the intercepted alloy interact body and strip the
 * PER-EVENT personalization query (`events[i].query.personalization`) from
 * EVERY event, then re-serialize. This is the coarse-consent-split's TRUSTED
 * seam-side suppression: when personalization is un-granted but analytics is,
 * the interact still egresses (analytics flows) but must carry NO
 * personalization query — the seam removes it (NOT chamber-trust).
 *
 * PATH PRECISION (grounded against @adobe/alloy@2.35.0): the personalization
 * query is written PER-EVENT — alloy-core `utils/event.js`'s `mergeQuery`
 * deep-assigns `{ personalization: {...} }` into each event's `content.query`,
 * so it lands at `events[i].query.personalization`. The ECID
 * `query.identity.fetch` is TOP-LEVEL (request-scoped) and is LEFT UNTOUCHED. A
 * naive top-level `parsed.query.personalization` delete would be a silent no-op
 * that ships a LEAK, so this iterates `events[]` (mirroring
 * `stripInterceptedXdmBody`'s per-event scaffold, operating on `evt.query`
 * instead of `evt.xdm`).
 *
 * BYTE-MATCH: when removing `personalization` empties an event's `query`, the
 * whole `query` key is deleted — alloy's own personalization-off shape omits
 * `events[i].query` entirely (verified: `defaultPersonalizationEnabled:false`
 * on a fresh boot never merges the query), so the stripped body deep-equals
 * alloy's native analytics-off interact (034-01 AC6). Any OTHER per-event query
 * key is preserved (the strip is minimal).
 *
 * Never throws: a body that is not valid JSON, or carries no `events` array, or
 * no per-event personalization query, is returned UNCHANGED (the identical
 * string reference) — mirroring `stripInterceptedXdmBody`'s no-needless-copy
 * contract. Calls `onStripped()` once per event whose personalization query was
 * removed (redacted — names nothing but the field it already knows).
 * @param {string} rawBody
 * @param {() => void} [onStripped]
 * @returns {string}
 */
function stripInterceptedPersonalizationQuery(rawBody, onStripped) {
  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch (e) {
    return rawBody; // not JSON — leave untouched, never throw
  }
  if (!parsed || !Array.isArray(parsed.events)) return rawBody;

  let changed = false;
  const events = parsed.events.map((evt) => {
    if (!evt || typeof evt !== "object" || evt.query == null || typeof evt.query !== "object") return evt;
    if (!Object.prototype.hasOwnProperty.call(evt.query, "personalization")) return evt;
    changed = true;
    if (typeof onStripped === "function") onStripped();
    const nextQuery = { ...evt.query };
    delete nextQuery.personalization;
    // An emptied per-event `query` is DELETED — byte-match alloy's native
    // personalization-off event shape (no `events[i].query` at all).
    if (Object.keys(nextQuery).length === 0) {
      const nextEvt = { ...evt };
      delete nextEvt.query;
      return nextEvt;
    }
    return { ...evt, query: nextQuery };
  });

  return changed ? JSON.stringify({ ...parsed, events }) : rawBody;
}
