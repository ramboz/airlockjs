# S6f design (v3): Airlock-owned early boot under the hub flag (spec 072-08, ADR-0075)

Status: design, reviewed (arch pass v2: PASS WITH CHANGES; all required changes folded in below). Replaces the v1 note. Owner decisions D1 (Airlock's own early boot, not the aem-martech methods) and D2 (separate hub-ON replay baseline) were made on 2026-12-21. ADR text is unchanged.

## Plain summary

With the hub flag on, Airlock boots the hub worker and the Alloy chamber from the page head, and sends the first propositions request as soon as consent allows. It does not wait for martech-core, for any `aem-martech`-shaped call (`martechEager`), or for the page's `initMartech`. Core still loads, after the first interact or on idle, and adopts the request that is already in flight. The init and parse work for that request moves into the hub worker.

Main tradeoff: a second path builds the first request, so equivalence needs its own proof: a separate hub-ON replay baseline (D2) plus a byte-level check of the first request against flag-off.

Honest limit: the first request also needs consent. In the demo, consent arrives through the page's `updateUserConsent` after `await initMartech`, so the head source mostly moves hello and chamber `init` earlier; the request itself moves only as far as consent (or a stored `general=in`) allows. The harness reports consent-to-request time separately.

## 1. D1 and R1: the trigger does not care where the config comes from

Rule: the early config is complete from whichever source arrives first; hello and the chamber `init` go as soon as it is known; the first request goes when consent allows. No `martechEager`, no core.

Sources:

1. **Head early config (required, not optional).** A declarative, opt-in config set in the page head next to `window.__airlockHubOptIn`, plus a tiny head inline module that calls `hub-start.js` (already modulepreloaded when opted in) to start the session with it. It must declare the decision scopes (`init`'s configure config carries `decisionScopes`). It is a new page-facing, experimental, opt-in surface, documented with the versioned prestart snippet (it is not frozen by ADR-0017).
2. **`initMartech` arguments (fallback).** If the head config is absent, the loader posts the page's `initMartech` args to the hub. When both sources exist, a canonical hash over both is compared (R2); a mismatch, or reserved scopes that are not a subset of the declared ones, fails closed (the early path is dropped and the old order applies).
3. **Page facts only main can read** (`location`, referrer, `pageRaw` inputs, apex probe, storage seed, stored-consent grant), collected by a small DOM reader in the loader/head module.

## 2. R2: scope names, not handles

`airlock.reservedPlacements` maps scope to a reserve-handle Promise. The builder needs only `Object.keys(reserved)` (as `deriveDecisionScopes` does). The early payload and the f-2 builder take **scope names**, so the inputs stay cloneable and the module stays worker-loadable.

## 3. What moves to the worker (f-2 module)

A pure, DOM-free module extracted from `bootAlloy`/`martech.js`, runs in the hub worker on raw inputs: the one init-args builder (config resolution, `decisionScopes`, `defaultConsent`, `edgeConfigOverrides`, `clickCollection`, `minimalXdm`, `resolvePageOptions`, chamber `environment`, stored-consent grant, stock-context message, `addOptOutGeneration`), all refusals of `martech.js initMartech` and `bootAlloy`, the first-event builder, the consent-object builder (moves to the worker in f-4), and the canonical hash. Core imports the same module (one copy). The seam test asserts it imports no DOM globals and does **not** import `adapters/eds/index.js` (N3).

## 4. R4: the hub drives itself (no post-back fallback)

The hub handler can call `host.init`/`host.driveEvent` directly (or its own `cmd`). Additive `bridge-protocol.d.ts` changes only:

- carrying early inputs: an `early` field on `HelloMessage` or a new `early-boot` message (hello's config is limited to `HELLO_KEYS`);
- adopting the result: buffer a reserved-id `result` in the session (like the outcome sink), or add a `takeEarly` `cmd` name to both allowlists that returns the stored settled result as plain data.

Hub self-drive sets `interacted`, which closes the hello-config window; consistent with section 6.

## 5. R3 and R6: one set-consent (f-1, independent of f-2)

- The Adobe consent object stays **built on main** in f-1 (`buildConsentObject` is pure; hub-start or core builds it). Building it in the worker moves to f-4.
- Early `adobe-consent` ids come from a reserved range (the hub drops ids that are not integers).
- The session gets a buffered outcome sink so the early outcome is kept before core arrives.
- Core maps its `setAdobeConsent` call onto the early id when the canonical object is equal, and takes the buffered outcome instead of sending a second set-consent and waiting for the timeout.
- Invariant: the early entry exists before core's claim. The loader calls `consent` on the settled session synchronously (before forwarding), and consent calls made before init are vector-only (core rejects them, so nothing could claim an object for them). An unclaimable call (identity map or per-call override) drops its entry and diagnoses `consent-early-unclaimed`.
- A test asserts `consentVectorOf` equals the vector derived from core's object.
- R6: the stored-consent `general=in` read goes through hub-start's `sendVector`, so the pump and the hub hold the same vector (a hub-only grant is safe but silently costs the early request).

## 6. R5 and R7: host-owned options and the narrowing

- The early payload and builder accept only what the library path can set today (`checkAirlockKeys`, `bootOptions`). `allowEdgeConfigOverrides` is host-only and fixed to `undefined` in the early builder. Refusals surface the way the page sees them today: the loader's `initMartech` promise rejects with the same error (the worker's refusal arrives as a `result` or diagnostic).
- The hello narrowing is the builder's `chamberNarrowing` (click-collection split out of `storageGrantNarrowing`) plus `cookieGrantNarrowing`. The same values go in hello or the head config, so core's `sendHubHelloConfig` sees no difference. If they are missing from the source, the early `init` waits. Core fails closed if its narrowing arrives after the early interact (tested).

## 7. Seals (unchanged)

The first request goes only as far as consent allows; analytics-only-while-personalization-pending stays. Every request goes handler, hub pre-filter, `egress-req`, main pump (re-checks `egressVerdict` and `checkEndpointCeiling` with current consent), fetch. The hub worker network stays locked and counted. Test: a revoke between the early `driveEvent` and its `egress-req` is dropped by the pump.

## 8. Core adoption and loader changes

- Core inserts the in-flight early entry at the head of its bootAlloy queue (the host allows one `driveEvent` at a time) and runs the same per-event post-processing on the early result; if the drive already settled it takes the stored result at once. No second interact.
- The equivalence check compares the descriptor passed to `host.driveEvent` and the Edge request body, ON versus OFF, with a fallback to the old order whenever data-layer state could be non-empty.
- Under the flag: drop the top-level `load()` and the core modulepreload; core loads after the first interact or on idle. The ADR-0017 handle and `push`/`pushCritical` are untouched. The perf harness asserts core is fetched after interact.

## 9. Slice split

- **f-1**: one set-consent (section 5). Independent.
- **f-2**: the pure init-args builder (scope names), refusals, event builder, hash. Refactor only; flag-off replay 442/138/1, 0 diffs.
  - As landed, f-2 moves only the scope derivation, the config object and `pageRaw` (`adapters/eds/init-args.js`). The refusals, the first-event builder, `resolvePageOptions`, the stock-context message and the hash are closure-bound to `bootAlloy` and move in f-4.
- **f-3**: hub-ON replay mode and recorded baseline (D2). Request order is an intended difference class (N1), with earlier timing and consent still respected. Flag-off 442/138/1 stays the bar for the default path.
- **f-4**: early boot (head source + fallback), the hub self-drive protocol, worker-side consent object, adoption, loader de-eager, the perf run (consent-to-request time reported separately), and the kill criterion 1 verdict. A head-source follow-on may land as f-5, but before the verdict.

## 10. Bytes and ms (estimates)

S6e hub arm 200.3 KiB (152.4 main + 47.9 workers); base 180.3; old path 160.9; core 74.3 KiB gzip. Removing core from the pre-interact set and adding the builder to the hub worker (4-8 KiB) gives about 130-134 KiB, roughly -46 to -50 KiB versus base. Mobile interact about 1.9-2.1 s against 2332 ms; desktop unproven. hub-start and the hub worker are reported separately (N5).

## 11. ADR, seal bypass, frozen contracts

None needed. Protocol additions are additive and experimental (`bridge-protocol.d.ts`). When S6 closes, add a status note to the S6 row ("closes the hero gap offline"): S7 owns render (N4). Anything that let core or the loader skip the pump re-check would be a seal bypass and is out of scope.

## 12. Head early config (f-4b, EXPERIMENTAL v1)

A page opts in to booting the hub from the document head. Nothing here is a stable API; the shape is versioned by `v` and may change.

Versioned prestart snippet (the demo's `index.html` carries the live copy):

```html
<script>
if (window.__airlockHubOptIn) {
  window.__airlockEarly = { v: 1, options: { bundleUrl, orgId, datastreamId, edgeDomain, context, thirdPartyCookiesEnabled,
    targetMigrationEnabled, clickCollectionEnabled, decisionScopes: [...], storedConsent?: true } };
  import("/scripts/airlock/early-boot.js").then((m) => m.earlyBoot());
}
</script>
```

- Data only: no callbacks and no host-owned override options (`allowEdgeConfigOverrides` stays undefined). Unknown or invalid input falls back (reason on `window.__airlockEarlyFallback`).
- The early session carries an `earlyKey` (bundleUrl, config, pageRaw, environment, cookieGrantNarrowing, chamberNarrowing, storedGrant). Core adopts it only when its own resolved options give the same key; any mismatch releases the early hub and boots the ordinary (non-hub) way. Apex is derived from the hostname by the shared probe and the cookie seed is read at head time (early) or core time (ordinary), so neither is in the key.
- **`hubSession: true` in `initMartech` is still the opt-in (R2).** The head declaration alone never opts core in: without it the loader releases the early hub and core boots normally.
- Defaults mirror the loader: `context` defaults to `["web","device","environment"]` (no `placeContext`) and `defaultConsent` is refused (aem-martech never passes it). An `initMartech` without `hubSession:true` also sets `window.__airlockEarlyDeclined`, so a head boot that finishes later does not start. A key mismatch sets `window.__airlockEarlyFallback` and emits an `early-boot` diagnostic.
- Consent: nothing is sent before consent allows it; every send goes through the pump. A stored `general=in` cookie grants only when `storedConsent: true` is declared (R6).
- Request order across the early and ordinary paths is an intended class of difference, not a regression (N2).
