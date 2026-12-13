/**
 * Airlock capability API — pinned contract (drive-order step 5).
 *
 * The orchestrator grants a connector a bounded set of mediated capabilities. A
 * connector has NO ambient authority (AD-5); it can only do what it was granted,
 * default-deny throughout. See ./connector.d.ts.
 *
 * FROZEN — the stable core (ADR-0017), grounded:
 *  - mediated cookie get/set (GA4 needs client_id persistence — R-002), incl.
 *    the single-chamber SYNCHRONOUS surface for the wrapped-SDK archetype
 *    (shipped 012-01 — see the `sync` docstring below for its residual)
 *  - mediated egress REQUEST via Connector.handle()'s return value, AND the
 *    round-trip `egress.dispatch` capability (ADR-0010) for the wrapped-SDK
 *    archetype; the seal (consent + host-owned endpoint allow-list) gates
 *    both (AD-9), enforced for GA4 (017-03), alloy (020-02), and the
 *    round-trip dispatch chokepoint (016-02 endpoint ceiling)
 *  - CWV-safe DOM injection (reserveSpace / insertAfterInteraction — AD-5)
 *  - projection snapshot declaration + default-deny filtering (ADR-0003)
 *  - decisions-as-data / host-applied personalization for the wrapped-SDK
 *    archetype (renderDecisions:false — R-004): FINALIZED in slice 012-03
 *    (push `deliver` reconciled with the `fetch` pull sketch; `reserveSpace` /
 *    `DomHandle.fill` host-apply implemented — adapters/eds/dom.js)
 *
 * NOT frozen — experimental (ADR-0017):
 *  - Multi-chamber COHERENCE of the synchronous cookie/storage cache for the
 *    wrapped-SDK archetype (OQ9's remaining axis) — the single-chamber `sync`
 *    surface above is frozen; coherence of that cache across chambers is not.
 *  - The event-payload SCHEMA (OQ3): the payload reaches the connector via
 *    AirlockEvent.payload (connector.d.ts) — pass-through, and read-governed
 *    by a host-owned denylist (OQ11, resolved — ADR-0012 / spec 019-01); the
 *    payload's shape remains site-defined and unfrozen.
 *  - The host-internal `cookies.reconcile` write-back sink and its 035
 *    name-scope coupling — see its docstring below.
 */

/** What a connector requests in its manifest (default-deny; host grants a subset). */
export interface CapabilityRequest {
  /**
   * Cookie names it may read/write (e.g. GA4's client_id cookie). Default-deny:
   * the host grants only the declared names (ADR-0006 `granted = declared ∩
   * allowed`), enforced on the trusted host seams (spec 035-01 —
   * `core/cookie-scope.js`).
   *
   * MATCH SEMANTIC (spec 035-01): a declared entry ENDING IN `_` matches by
   * PREFIX (e.g. `kndctr_` grants `kndctr_org`, `AMCV_` grants `AMCV_1234`);
   * every other entry matches EXACT only (e.g. `demdex` grants `demdex` but NOT
   * `demdex_evil`). Consequence to be aware of when declaring: an exact cookie
   * whose literal name ends in `_`, or a prefix intent whose base does not end
   * in `_`, cannot be expressed under this convention (no such name occurs in
   * any current declaration). On write, the name is additionally validated
   * against the RFC 6265 cookie-name token before it reaches the jar.
   */
  readonly cookies?: readonly string[];
  /** In-chamber key/value persistence. */
  readonly storage?: boolean;
  /**
   * The connector's STOCK localStorage/sessionStorage set per area (spec 067-12, ADR-0062 point
   * 7): exact keys and `prefix_` entries, the same match rule as `cookies`. It is the default
   * grant (boot seed and write-back); a site narrows it with `storageGrantNarrowing`, never
   * widens. Omitted = no storage grant imposed (today's behavior). Not read yet: Alloy supplies its grant through the `alloyStorageGrant` export (064-27). Enforced on the trusted host
   * seams (`core/storage-scope.js`).
   */
  readonly storageKeys?: {
    readonly localStorage?: readonly string[];
    readonly sessionStorage?: readonly string[];
  };
  /** May produce egress requests (subject to the seal). */
  readonly egress?: boolean;
  /** May request CWV-safe DOM injection. */
  readonly dom?: boolean;
  /** May request personalization decisions as data (wrapped-SDK; FINALIZED
   *  012-03 — see GrantedCapabilities.decisions). */
  readonly decisions?: boolean;
}

/** The mediated capabilities actually granted, passed to Connector.init(). */
export interface GrantedCapabilities {
  /**
   * Mediated cookie access. ASYNC get/set backed by the orchestrator on the
   * main thread, serving any connector archetype. A SYNCHRONOUS variant for
   * stock vendor SDKs is also exposed below (`sync`, shipped 012-01) for the
   * single-chamber case; multi-chamber coherence of that sync-cache is the
   * remaining OQ9 axis, not frozen — experimental (see the header carve-out).
   */
  readonly cookies?: {
    get(name: string): Promise<string | null>;
    set(name: string, value: string, opts?: CookieOptions): Promise<void>;
    /**
     * SYNCHRONOUS cookie surface for the wrapped-SDK archetype (OQ9 / R-004),
     * ADDED in slice 012-01 AC3 — the async `get`/`set` above are unchanged
     * (additive-only; AC6 signature stability). A stock vendor SDK (alloy) reads
     * `document.cookie` synchronously (the getApexDomain/getTld apex probe at
     * first command, then identity reads); a worker has no `document.cookie`, so
     * the chamber serves those from a synchronous in-worker string cache seeded
     * at boot and reconciled to the broker's authoritative jar asynchronously
     * (no SharedArrayBuffer — AD-4). The chamber's `document.cookie` shim
     * delegates here.
     *
     *  - `readSync()` returns the full cookie string (the `document.cookie`
     *    getter shape).
     *  - `writeSync(setCookie)` takes a `name=value; attrs` string (the
     *    `document.cookie` setter shape), updates the cache synchronously, and
     *    queues the async write-back.
     *
     * Multi-chamber coherence of this cache is the remaining OQ9 axis (011 /
     * 012-02), not resolved by exposing the surface, and is explicitly NOT
     * frozen — experimental (ADR-0017) — the single-chamber surface above is.
     */
    readonly sync?: {
      readSync(): string;
      writeSync(setCookie: string): void;
    };
    /**
     * The async write-back SINK (main thread), ADDED in slice 014-01: receives the
     * Set-Cookie string the chamber's `sync.writeSync` queued (012-01 AC3) and
     * reconciles it into the broker's authoritative jar. Co-equal to
     * `egress.dispatch` — an orchestrator-provided method the wrapped-SDK host
     * (`core/wrapped-sdk-host.js`) calls on the main thread; documented here so it is
     * not an undocumented parallel (014-01 arch-review). NOTE: origin-incompatible
     * attribute handling is the **origin's** concern — a localhost/http rig strips
     * `Secure`/`SameSite=None`/`Domain` (a plain-http jar rejects them), whereas a
     * **production https** jar PRESERVES them (stripping `Secure` on https is a
     * downgrade — tracked as a 014 production-cookie-semantics follow-up).
     *
     * Bug 010 (S-01, owner decision A): an OPTIONAL second argument `withServerAttrs` is the first
     * argument plus ONLY the server-given `SameSite` (Lax/Strict/None, case-insensitive; anything
     * else is not carried and the host emits a diagnostic) and `Secure` (`SameSite=None` forces it);
     * `Domain` is never honoured. The sink picks the form by `isSecureContext` before writing:
     * a secure context writes `withServerAttrs` when present, otherwise the safe first argument.
     *
     * NOT frozen — experimental (ADR-0017): this is a HOST-INTERNAL write-back sink,
     * not a connector-facing grant, so it — and its name-scope coupling to
     * `grantedCookieNames` (spec 035-01) — may change without a major-version
     * break. A caller that wires `reconcile` without `grantedCookieNames`
     * gets unscoped/unvalidated writes; this is a named, unpinned risk for the
     * integrator to manage, not a shipped guarantee (refinement-todo.md).
     */
    reconcile?(setCookie: string, withServerAttrs?: string): void;
  };
  /** In-chamber mediated key/value storage (not real localStorage). */
  readonly storage?: {
    /**
     * Host-internal write-back SINK (spec 067-12, not connector-facing, unpinned like
     * `cookies.reconcile`): receives a chamber `localStorage`/`sessionStorage` write AFTER the
     * host seam filtered it against the grant. `value === null` is a removal.
     */
    reconcile?(area: "localStorage" | "sessionStorage", key: string, value: string | null): void;
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
  };
  /**
   * CWV-safe DOM injection — the ONLY DOM path (AD-5). Fulfilled by the
   * orchestrator on the main thread so injected content is layout-stable by
   * construction. CORRECTION (spec 018-01): the EDS boilerplate's default
   * Trusted-Types policy makes the write COMPATIBLE (it does not throw under
   * `require-trusted-types-for 'script'`, R-005) — that is a compatibility
   * property, not a sanitization one (the default policy does not strip
   * `on*` handlers or active markup for the `Element innerHTML` sink,
   * probes/eds-testbed/scripts/scripts.js:61-78). The mediated
   * implementation (`adapters/eds/dom.js`) therefore runs its OWN sanitizer
   * before the write, then assigns the result through a Trusted-Types
   * policy — conservative defense-in-depth, not a complete XSS guarantee.
   */
  readonly dom?: {
    reserveSpace(spec: ReserveSpaceSpec): Promise<DomHandle>;
    insertAfterInteraction(spec: InsertSpec): Promise<DomHandle>;
  };
  /** Personalization decisions delivered as data for the host to apply.
   *  FINALIZED in slice 012-03 (the MVP2 wrapped-SDK connector): the deferred
   *  `fetch(scopes)` PULL sketch is reconciled with alloy's actual flow. alloy
   *  (renderDecisions:false — R-004) does not answer a separate fetch; it PUSHES
   *  the propositions on the `sendEvent` interact response. So the connector calls
   *  `deliver(decisions)` from inside the chamber and the orchestrator hands them
   *  to the host (which applies them via `dom.reserveSpace`). `fetch` is retained
   *  (additive-only; existing shape byte-identical) for a future pull consumer. */
  readonly decisions?: {
    fetch(scopes: readonly string[]): Promise<readonly Decision[]>;
    /** ADDED 012-03: push the decisions alloy returned across the chamber
     *  boundary as DATA (the chamber has no DOM — the host applies them). */
    deliver(decisions: readonly Decision[]): void;
  };
  /**
   * Round-trip egress dispatch for the wrapped-SDK archetype — ADDED in slice
   * 014-01 ([ADR-0010](../docs/decisions/adr-0010-roundtrip-egress-capability.md):
   * "Wrapped-SDK round-trip egress as a declared-and-gated capability"),
   * additive-only; the pinned MVP1 fire-and-forget model (`Connector.handle()`
   * returning `EgressRequest[]`, response never read — see connector.d.ts) is
   * UNCHANGED and coexists with this surface. The two egress models do NOT
   * unify (ADR-0010 Option C, rejected): `EgressRequest` carries no response
   * channel, and the wrapped SDK must read one.
   *
   * A stock vendor SDK (alloy, R-004) issues its OWN worker-side `fetch`; the
   * chamber INTERCEPTS it (chamber-internal transport, unchanged by this
   * slice) and the orchestrator must post the RESPONSE back so the SDK can
   * read it synchronously (e.g. persist a server-assigned identity) — a shape
   * `EgressRequest` cannot carry. `dispatch` is the documented, contract-home
   * capability surface for that round-trip: declared here (this ADR) AND
   * GATED — the orchestrator's OWN implementation of `dispatch`
   * (`core/wrapped-sdk-host.js`'s `dispatchInterceptedFetch`) is the single
   * chokepoint the seal gates `req` against a host-configured endpoint
   * ceiling (spec 016-02) and consent-purpose vector (`egressVerdict`, spec
   * 020-02) — declared-AND-gated, not either/or. Those host-side controls
   * mirror, but do not yet mechanically read, the connector manifest's
   * declared `endpoints` / `purposes` (a documented mirror-drift residual;
   * refinement-todo.md) — nothing here is "unbuilt" any more.
   */
  readonly egress?: {
    dispatch(req: EgressDispatchRequest): Promise<EgressDispatchResponse>;
  };
}

export interface CookieOptions {
  readonly maxAge?: number;
  readonly path?: string;
  readonly domain?: string;
  readonly sameSite?: "strict" | "lax" | "none";
  readonly secure?: boolean;
}

/** CWV-safe injection shapes. Finalized with UC-1 / the eager-window work (R-005). */
export interface ReserveSpaceSpec {
  readonly selector: string;
  /** Reserve height up front so the later insert causes no layout shift. */
  readonly minHeight: number;
  /**
   * ADDED 018-02 (AC1): opt OUT of the default overflow-clip. By default the
   * reserved box's height is capped at `minHeight` (a `max-height` ceiling +
   * `overflow: clip`) so a decision taller than the reserve CLIPS instead of
   * growing the box and reflowing surrounding content — the CWV-safety
   * default (no layout shift by construction). Set `grow: true` when a host
   * legitimately wants a growable box and accepts the reflow risk for that
   * specific reserve. Default (omitted or any non-`true` value): clip.
   */
  readonly grow?: boolean;
}
export interface InsertSpec {
  readonly selector: string;
  readonly html: string;
  readonly position: "before" | "after" | "append";
}
export interface DomHandle {
  readonly id: string;
  release(): void;
  /** ADDED 012-03: fill the PRE-RESERVED box with the decision content. The box
   *  was sized at reserve-time (before paint), so a fill of content <= the reserve
   *  causes no reflow (UC-1 no-flicker). Optional (additive-only): a handle from a
   *  future insert path need not implement it. */
  fill?(content: string): void;
}

/** A personalization decision (data, not applied); `content` is intentionally
 *  opaque (`unknown`) — a connector/adapter narrows it itself (e.g. the
 *  `contentOf` / `propositionOf` accessors). */
export interface Decision {
  readonly scope: string;
  readonly content: unknown;
}

/**
 * The round-trip egress request descriptor (ADR-0010 / slice 014-01) — a
 * plain, structured-clone-safe object (not a WHATWG `Request`), settled
 * during 014-01 implementation against what the chamber's fetch-interception
 * actually hands over (ADR-0010 Open questions).
 */
export interface EgressDispatchRequest {
  readonly url: string;
  readonly method?: string;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

/**
 * The round-trip egress response descriptor (ADR-0010 / slice 014-01) — the
 * wrapped SDK reads this synchronously (e.g. to persist a server-assigned
 * identity), unlike the fire-and-forget `EgressRequest` model, which never
 * reads a response.
 */
export interface EgressDispatchResponse {
  readonly status: number;
  readonly statusText?: string;
  readonly headers?: Record<string, string>;
  readonly body: string;
}
