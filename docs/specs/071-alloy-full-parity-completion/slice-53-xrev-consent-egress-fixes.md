---
status: ready
frame_review: false
dependencies: [071-50, 071-52, 068-02, 068-03, ADR-0062, ADR-0070]
last_verified: 2026-12-11
---

## Slice 071-53 — a late TCF `in` verdict cannot re-grant after a later page-side refusal; the TCF exempt body is rebuilt from an allowlist; the opt-out forward filters identity cookie entries (fresh cross-slice review findings 1, 2, 3, 5)

**Goal:** (Status: ready; base `f042a07db67d12b788d52ce5891d624291d56cda` on `vendor-adobe`.) Source: the fresh cross-slice review of 071-36..52 (verdict FAIL; findings file sha256 `0c3f63448dcd42d55473be28db623e568a902d09b1356f9a0610ea4f26f0e362`). Owner mandate: fix every finding through a writer slice. This slice takes findings 1, 2, 3 and 5. Finding 4 (scope cloner nit) is a separate later slice and is not touched here. Authority: ADR-0070 (not changed in decision; one wording amendment, finding 3), ADR-0062 (residual narrowing note, finding 5).

**Plain summary.** (1) The page sends a TCF consent call, then a separate Adobe-only "no" (or `handle.setConsent` denied) while the TCF reply is still in flight. When the TCF reply says `in`, the adapter grants consent again and opens the seal, although the page refused later. Fix: any page-side change that leaves analytics refused drops the pending TCF registrations and bumps a consent epoch; a verdict `in` from a registration of an older epoch is ignored. (2) The TCF request that leaves before consent is decided is cleaned by deleting known identity fields. Fix: rebuild it from a short allowlist so nothing unknown can ride along. (3) The ADR says a TCF verdict touches only analytics, but `out` also refuses personalization; reword the ADR to match the code (the safe direction). (5) The refusal forward leaves `meta.state.entries` unfiltered; apply the same consent-cookie-only filter.

**Main tradeoff.** The epoch also makes a late `in` after a page refusal a no-op even if the Edge-side cookie ends `in`; the local seal stays refused (fail-safe), and the page can grant again with an explicit call. No decision of an accepted ADR changes.

### Current behavior (cites at base `f042a07d`)

1. `edgeRegs` is cleared only in the mixed deny-early branch of `setAdobeConsent` (`adapters/eds/index.js:2982`). `applyVector` (`:1950`; used by `handle.setConsent` at `:2957` and by the Adobe-only `n` through `setAdobeConsent`, `:3061`) does not touch it, so a later `finishEdgeResponse` (`:2011`) applies `applyEdgeVerdict(reg, "in")`, which sets `analytics_storage` granted and calls `host.reconsider()`.
2. `edgeForward` (`core/wrapped-sdk-host.js:1051`) deletes the declared `dropPaths` and filters `meta.state.entries`, forwarding every other key (`events`, unknown top-level keys, other `query.*`/`meta.*`).
3. ADR-0070 point 3 says "`general` maps to `analytics_storage` only"; `applyEdgeVerdict` (`index.js:1985`) on `out` also sets `personalization` denied.
4. `optOutForward` (`wrapped-sdk-host.js:1099`) keeps `consent` and `meta` whole and the checked `identityMap`; `meta.state.entries` is unfiltered.

### Decisions

- **D1 (reset).** `applyVector(v)` (the one door for `handle.setConsent` and for the Adobe-only calls) drops every registration when the update leaves analytics refused: `v.analytics_storage` is present and not `granted`, or the resulting ref's `analytics_storage` is `denied`. It then sets `edgeRegs = []`, calls `syncEdgeRegs()` and bumps `consentEpoch`. A vector that leaves a still-pending analytics untouched (for example a personalization-only update) does not reset, so the legitimate TCF flow is unaffected. The in-flight exempt request is still relayed (consent entry only, `relayConsentOnly`), carries no verdict, and its failure path (`edgeRequestFailed`) is unchanged. The deny-early branch keeps its explicit clear (it also seeds the hash mirror) and is covered by the same bump through `applyVector`.
- **D2 (epoch).** Each registration is stamped `epoch = consentEpoch` when created. `applyEdgeVerdict(reg, "in")` returns without granting when `reg.epoch !== consentEpoch`; an `out` verdict is always applied (it only narrows). `finishEdgeResponse` stays silent for a stale `in` apart from a `consent-verdict-ignored` warn diagnostic.
- **D3 (allowlist).** `edgeForward` rebuilds the body as `{consent, query: {}, meta: {state: {domain, cookiesEnabled, entries}}}` where `consent` is the matched value, `domain` and `cookiesEnabled` are copied only when present and primitive, and `entries` is the existing key-pattern filter (empty array when absent). `meta` keys other than `state`, `state` keys other than those three, `events`, and every other top-level key are dropped. `dropPaths` stays declared (core remains vendor-neutral and the existing declaration is still honored first); the allowlist is the connector-declared `ALLOY_CONSENT_EDGE.allow`: `consent`, `meta.state.domain`, `meta.state.cookiesEnabled`, the filtered entries path, and `query` forced to `{}` (core reads the declaration, no Alloy knowledge in core).
- **D4 (ADR-0070 wording).** Point 3 reads: "`general=in` grants `analytics_storage` only; `general=out` denies `analytics_storage` and `personalization` (the Edge decides for the whole call, and the safe direction is refusal)". Recorded as a dated amendment line (2026-12-11, slice 071-53, review finding 3); the decision is unchanged.
- **D5 (opt-out entries filter).** `ALLOY_CONSENT_OPT_OUT` gains `filterEntries` (same path and key pattern as the edge); `optOutForward` filters `meta.state.entries` with it when declared. The `{consent, meta}` allowlist and the checked `identityMap` stay. Credentials are NOT omitted on the opt-out forward: ADR-0062 (2026-11-20 amendment) forwards the refusal so Adobe records it against the visitor; omitting credentials (and so the identity cookie) would make the record unlinkable, which is a behavior change beyond finding 5 (the finding marks it optional). Recorded as an ADR-0062 amendment line: the "meta unchecked" residual narrows to "`meta` keys other than `state.entries` unchecked"; credentials stay.

### Mechanism checklist

| # | Mechanism | Answer | AC |
|---|---|---|---|
| 1 | Separate Adobe-only `n` after a TCF call | D1/D2: registrations dropped, epoch bumped, late `in` ignored | AC1 |
| 2 | `handle.setConsent` denied after a TCF call | Same door (`applyVector`) | AC2 |
| 3 | Personalization-only update during a TCF flight | No reset; the verdict still applies | AC3 |
| 4 | Later TCF call after the refusal | New registration at the new epoch: a legitimate verdict applies as in 071-50 | AC4 |
| 5 | Late `out` after a refusal | Applied (narrowing); no regression | AC4 |
| 6 | Mixed deny-early `[Adobe n, TCF]` | Unchanged (071-50 R50-12) | AC5 |
| 7 | Exempt body with injected `events`, an unknown top-level key, extra `query`/`meta` keys | Dropped by the allowlist | AC6 |
| 8 | Stock-shaped exempt body | Forwards the same fields as before (consent, filtered entries, domain, cookiesEnabled) | AC7 |
| 9 | Opt-out forward with an identity cookie in `meta.state.entries` | Filtered to the consent entry | AC8 |
| 10 | Response direction | Unchanged (`relayConsentOnly`) | AC9 |

### Acceptance criteria (R fails at base by assertion; G passes at base and kills mutants; adapter rows use the 071-50 harness with real `bootAlloy` and the reviewer's XP1/XP1b/XP1c sequences; host rows use real `createWrappedSdkHost`)

1. **AC1 (R).** XP1/XP1c: `setConsent(tcf)` deferred, then a separate `setConsent([Adobe 2.0 n])`, then the TCF reply with `general=in`: the interact stays held (consent not granted), `getState` shows analytics not granted, the chamber still receives the exempt response with no verdict. RED at base: forwarded after the late `in`.
2. **AC2 (R).** XP1b: the refusal via `handle.setConsent({analytics_storage:"denied", personalization:"denied"})`: same expectations as AC1.
3. **AC3 (G).** A personalization-only `handle.setConsent` during the flight does not drop the registration: a later `in` still grants analytics (071-50 behavior).
4. **AC4 (G for the later-call half, G for late `out`).** After a refusal, a new TCF call grants on its own `in`; a stale `out` after a refusal still denies.
5. **AC5 (G).** The 071-50 mixed deny-early rows stay green.
6. **AC6 (R).** XP2: a chamber exempt request carrying `events` with an `identityMap`, an unknown top-level key (`exfil`), extra `query.*` and `meta.*` keys forwards exactly `{consent, query: {}, meta: {state: {...allowed}}}`; none of the injected values appears in the forwarded body. RED at base: all forwarded.
7. **AC7 (G).** A stock-shaped exempt body forwards its consent, filtered entries, `domain` and `cookiesEnabled`; credentials omitted and the Cookie header dropped (071-50 rows stay green).
8. **AC8 (R).** An opt-out request whose `meta.state.entries` holds `kndctr_x_identity` and `kndctr_x_consent` forwards only the consent entry; `consent`, `meta` other keys and the checked `identityMap` unchanged (071-52 rows stay green). RED at base: both entries forwarded.
9. **AC9 (G).** `relayConsentOnly` and the verdict-missing/failed-request diagnostics stay as in 071-50.
10. **AC10.** The 071-5x, `wrapped-sdk-host-opt-out-identity` and `alloy-adobe-consent` suites stay green; docs updated (ADR-0070 wording, ADR-0062 note, this slice, spec index, README board, CHANGELOG).

### AC → test map plan

Extend `test/adobe-071-50-tcf-consent-edge-verdict.test.js` harness helpers in a new `test/adobe-071-53-xrev-consent-egress.test.js` (AC1-AC4, AC5 re-run). Host-level AC6-AC8 in the same file with real `createWrappedSdkHost` (copying the 071-52 host harness pattern) and the 068-03 opt-out cases. Labels in test names: `R53-n` (red at base), `G53-n` (guard).

### Mutations (each alone, reverted; `probes/xrev-consent-egress-mutants.mjs`, every mutant killed)

- M1: drop the `applyVector` reset (revives AC1/AC2). M1b: reset only on `denied`, not an explicit non-granted (kills nothing extra but guarded by a pending-explicit row). M1c: reset on every `applyVector` (breaks AC3).
- M2: drop the epoch check in `applyEdgeVerdict`. The reset already empties `edgeRegs`, so a stale registration is unreachable and M2 is an equivalent mutant by construction (the epoch is the reviewer-mandated belt and braces); the probe reports it as EQUIVALENT (not claimed killed) and instead proves reachability with M2d: drop the reset only for the Adobe-only route while keeping the epoch, which AC1 kills through the epoch alone. M2b: do not bump the epoch on refusal together with M1 (AC1 kills). M2c: ignore `out` for a stale epoch (breaks AC4).
- M3: revert `edgeForward` to the denylist (AC6). M3b: allow top-level `events`. M3c: allow an unknown top-level key. M3d: keep all of `meta` (AC6). M3e: drop `domain`/`cookiesEnabled` (breaks AC7).
- M4: skip the entries filter in `optOutForward` (AC8). M4b: filter and also omit credentials (breaks the credentials-kept row).

### Files to change (Phase B)

`adapters/eds/index.js` (epoch, `applyVector` reset, `applyEdgeVerdict`, `finishEdgeResponse` diagnostic); `core/wrapped-sdk-host.js` (`edgeForward` allowlist, `optOutForward` entries filter); `connectors/alloy/connector.js` (`ALLOY_CONSENT_EDGE.allow`, `ALLOY_CONSENT_OPT_OUT.filterEntries`); tests and mutant probe above; docs: `docs/decisions/adr-0070-*.md` (point 3 wording + dated amendment line), `docs/decisions/adr-0062-stock-default-parity.md` (residual narrowing line), this slice, `spec.md`, `docs/specs/README.md`, `CHANGELOG.md`.

### Residuals (out of scope)

1. Finding 4 (scope cloner nit) is a separate later slice.
2. `meta` keys other than the allowlisted `state` members never leave the exempt request; `meta` on the opt-out forward is checked only for `state.entries` (ADR-0062 residual, narrowed).
3. The opt-out forward keeps credentials (D5 reasoning). Revisit only on an owner decision.
4. When a late `in` is ignored after a page refusal, the Edge-side consent cookie may say `in` while the local seal is refused; the page's next explicit consent call reconciles. Fail-safe by design.

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, download, push or PR work.

### Outcome

Pending (frame).
