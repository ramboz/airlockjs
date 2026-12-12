---
status: done
frame_review: false
dependencies: [071-50, 071-52, 068-02, 068-03, ADR-0062, ADR-0070]
last_verified: 2026-12-11
---

## Slice 071-53 — a late TCF `in` verdict cannot re-grant after a later page-side refusal; the TCF exempt body is rebuilt from an allowlist; the opt-out forward filters identity cookie entries (fresh cross-slice review findings 1, 2, 3, 5)

**Goal:** (Status: done; base `f042a07db67d12b788d52ce5891d624291d56cda` on `vendor-adobe`.) Source: the fresh cross-slice review of 071-36..52 (verdict FAIL; findings file sha256 `0c3f63448dcd42d55473be28db623e568a902d09b1356f9a0610ea4f26f0e362`). Owner mandate: fix every finding through a writer slice. This slice takes findings 1, 2, 3 and 5. Finding 4 (scope cloner nit) is a separate later slice and is not touched here. Authority: ADR-0070 (not changed in decision; one wording amendment, finding 3), ADR-0062 (residual narrowing note, finding 5).

**Plain summary.** (1) The page sends a TCF consent call, then a separate Adobe-only "no" (or `handle.setConsent` denied) while the TCF reply is still in flight. When the TCF reply says `in`, the adapter grants consent again and opens the seal, although the page refused later. Fix: any page-side change that leaves analytics refused marks the pending TCF registrations stale (kept for hashes and `outstanding()`) and bumps a consent epoch; a verdict `in` from a registration of an older epoch is ignored. (2) The TCF request that leaves before consent is decided is cleaned by deleting known identity fields. Fix: rebuild it from a short allowlist so nothing unknown can ride along. (3) The ADR says a TCF verdict touches only analytics, but `out` also refuses personalization; reword the ADR to match the code (the safe direction). (5) The refusal forward leaves `meta.state.entries` unfiltered; apply the same consent-cookie-only filter.

**Main tradeoff.** The epoch also makes a late `in` after a page refusal a no-op even if the Edge-side cookie ends `in`; the local seal stays refused (fail-safe), and the page can grant again with an explicit call. No decision of an accepted ADR changes.

### Current behavior (cites at base `f042a07d`)

1. `edgeRegs` is cleared only in the mixed deny-early branch of `setAdobeConsent` (`adapters/eds/index.js:2982`). `applyVector` (`:1950`; used by `handle.setConsent` at `:2957` and by the Adobe-only `n` through `setAdobeConsent`, `:3061`) does not touch it, so a later `finishEdgeResponse` (`:2011`) applies `applyEdgeVerdict(reg, "in")`, which sets `analytics_storage` granted and calls `host.reconsider()`.
2. `edgeForward` (`core/wrapped-sdk-host.js:1051`) deletes the declared `dropPaths` and filters `meta.state.entries`, forwarding every other key (`events`, unknown top-level keys, other `query.*`/`meta.*`).
3. ADR-0070 point 3 says "`general` maps to `analytics_storage` only"; `applyEdgeVerdict` (`index.js:1985`) on `out` also sets `personalization` denied.
4. `optOutForward` (`wrapped-sdk-host.js:1099`) keeps `consent` and `meta` whole and the checked `identityMap`; `meta.state.entries` is unfiltered.

### Decisions

- **D1 (stale, not deleted).** `applyVector(v)` (the one door for `handle.setConsent` and for the Adobe-only calls, including deny-early) acts when the resulting ref's `analytics_storage` is `denied` (trigger chosen: `denied` only). It bumps `consentEpoch` and marks every registration in `edgeRegs` `stale = true`; it does NOT delete them and does not call `syncEdgeRegs` with a smaller list. A stale registration is kept for hashes and `outstanding()` only: (a) it still saves its hashes on its response (`finishEdgeResponse`), so stock's per-`standard.version` hash no-op holds: `[TCF A]`, `[Adobe n]`, `[TCF A]` posts nothing for the repeat and analytics stays denied (ADR-0070 pt 9); (b) it still counts in `outstanding()`. It does NOT keep a retry exempt: with analytics denied the host's gates reject a registered request with status 0 `held at the seal: consent` and never park it (`wrapped-sdk-host.js:650-654`, `:693-699`; only parked requests rerun, `rerunParked` `:393-399`), and `optOutForward` does not match a TCF-only consent. So after the refusal a 429/5xx retry of the in-flight body is rejected (status 0), nothing is sent, Alloy's call fails (Alloy does not retry status 0) and analytics stays denied; no `in` can arrive for it. An explicit `analytics_storage:"pending"` or a personalization-only update does not mark anything stale (the registration keeps its verdict, as at base). The in-flight response is relayed consent-entry only with no verdict. The mixed deny-early branch keeps its explicit clear (existing, ADR-0070 pt 8 mirror).
- **D2 (epoch).** Each registration is stamped `epoch = consentEpoch` at creation. `applyEdgeVerdict(reg, "in")` returns without granting when `reg.epoch !== consentEpoch` (equivalently stale); an `out` verdict is always applied (it only narrows). The stale `in` emits one `consent-verdict-ignored` warn diagnostic (reachable now that the registration is kept). A later TCF call after the refusal creates a registration at the new epoch whose own `in` grants as in 071-50. A stale `out` is applied (it only narrows), including after a later explicit page grant (base behavior; Residual 4); gating it was judged out of scope.
- **D3 (allowlist, stock shape).** Stock's consent call body (read in `probes/alloy-worker/node_modules/@adobe/alloy-core`: `createConsentRequestPayload`, `createRequestPayload.js` `mergeConfigOverride` -> `meta.configOverrides`, `injectSendEdgeNetworkRequest.js:84-91` -> `meta.sdkConfig.datastream.original`, `:128-131` -> `meta.queueTimeMillis`; Phase B executes the payload builder offline to confirm) carries `consent`, `query`, `meta.state`, `meta.configOverrides`, `meta.sdkConfig.datastream.original` and `meta.queueTimeMillis`. `edgeForward` rebuilds the body from a fixed field list in `edgeAllowBody` (core; the connector declares only `dropPaths` and the entries key pattern) as `{consent, query: {}, meta: {...}}` with: `meta.state.{domain, cookiesEnabled}` (primitives), `meta.state.entries` (key-pattern filter; the key is omitted when the chamber body has none, as stock/base), `meta.configOverrides` (a plain JSON object, leaves string/number/boolean/null, nested objects and arrays allowed, depth at most 4, at most 4096 serialized characters; otherwise dropped), `meta.sdkConfig` reduced to `{datastream: {original: string}}` (otherwise dropped) and `meta.queueTimeMillis` (a finite number). Everything else (`events`, unknown top-level keys, other `query.*`/`meta.*` keys) is dropped. `dropPaths` stays declared and honored first. Existing test G50-au is edited, as a dated labelled edit (2026-12-11, 071-53): its fixture moves from the non-stock top-level `configOverrides` to stock's `meta.configOverrides`, same expectation (forwarded unchanged). Residual: `meta.configOverrides` is page configuration, shape-checked not identity-checked; see Residuals.
- **D4 (ADR-0070 wording).** Point 3 reads: "`general=in` grants `analytics_storage` only; `general=out` denies `analytics_storage` and `personalization` (the Edge decides for the whole call, and the safe direction is refusal)". Recorded as a dated amendment line (2026-12-11, slice 071-53, review finding 3); the decision is unchanged.
- **D5 (opt-out entries filter).** `ALLOY_CONSENT_OPT_OUT` gains `filterEntries` (same path and key pattern as the edge); `optOutForward` filters `meta.state.entries` with it when declared. The `{consent, meta}` allowlist and the checked `identityMap` stay. Credentials are NOT omitted on the opt-out forward: ADR-0062 (2026-11-20 amendment) forwards the refusal so Adobe records it against the visitor; omitting credentials (and so the identity cookie) would make the record unlinkable, which is a behavior change beyond finding 5 (the finding marks it optional). Recorded as an ADR-0062 amendment line: the "meta unchecked" residual narrows to "`meta` keys other than `state.entries` unchecked"; credentials stay.

### Mechanism checklist

| # | Mechanism | Answer | AC |
|---|---|---|---|
| 1 | Separate Adobe-only `n` after a TCF call | D1/D2: registrations marked stale, epoch bumped, late `in` ignored (kept for hashes and `outstanding()`) | AC1 |
| 2 | `handle.setConsent` denied after a TCF call | Same door (`applyVector`) | AC2 |
| 3 | Personalization-only or explicit `pending` update during a TCF flight | No stale marking; the verdict still applies (M1b widened trigger kills) | AC3 |
| 4 | Later TCF call after the refusal | New registration at the new epoch: a legitimate verdict applies as in 071-50 | AC4 (G53-d) |
| 5 | Late `out` after a refusal | Applied (narrowing); no regression | AC4 (G53-e) |
| 6 | Mixed deny-early `[Adobe n, TCF]` | Unchanged (071-50 R50-12) | AC5 |
| 7 | Exempt body with injected `events`, an unknown top-level key, extra `query`/`meta` keys | Dropped by the allowlist | AC6 |
| 8 | Stock-shaped exempt body | Forwards the same fields as before (consent, filtered entries, domain, cookiesEnabled) | AC7 |
| 9 | Opt-out forward with an identity cookie in `meta.state.entries` | Filtered to the consent entry | AC8 |
| 10 | Response direction | Unchanged (`relayConsentOnly`) | AC9 |
| 11 | Identical repeat after a refusal: `[TCF A]`, `[Adobe n]`, `[TCF A]` | Stale registration still saves hashes and is outstanding: the repeat posts nothing, analytics stays denied (stock hash no-op) | AC11 |
| 12 | Retry (429/5xx) of the in-flight request after the refusal | Rejected with status 0, never parked; nothing sent; analytics stays denied | AC12 |
| 13 | Stock-shape fields on the exempt body | Kept per D3 | AC7 |

### Acceptance criteria (R fails at base by assertion; G passes at base and kills mutants; adapter rows use the 071-50 harness with real `bootAlloy` and the reviewer's XP1/XP1b/XP1c sequences; host rows use real `createWrappedSdkHost`)

1. **AC1 (R).** XP1/XP1c: `setConsent(tcf)` deferred, then a separate `setConsent([Adobe 2.0 n])`, then the TCF reply with `general=in`: the interact stays held (consent not granted), `getState` shows analytics not granted, the chamber still receives the exempt response with no verdict. RED at base: forwarded after the late `in`.
2. **AC2 (R).** XP1b: the refusal via `handle.setConsent({analytics_storage:"denied", personalization:"denied"})`: same expectations as AC1.
3. **AC3 (G).** A personalization-only `handle.setConsent`, and an explicit `analytics_storage:"pending"`, during the flight do not stale the registration: a later `in` still grants analytics (071-50 behavior).
4. **AC4 (G53-d, G53-e).** G53-d: after a refusal, a new TCF call (different hash) grants on its own `in`. G53-e: a late `out` after a refusal still denies.
5. **AC5 (G).** The 071-50 mixed deny-early rows stay green.
6. **AC6 (R).** XP2: a chamber exempt request carrying `events` with an `identityMap`, an unknown top-level key (`exfil`), extra `query.*` and `meta.*` keys forwards exactly `{consent, query: {}, meta: {state: {...allowed}}}`; none of the injected values appears in the forwarded body. RED at base: all forwarded.
7. **AC7 (G for the stock fields, which are forwarded at base; R for the malformed-shape rows and for the moved G50-au fixture only if it fails at base, otherwise G).** A stock-shaped exempt body forwards `consent`, filtered entries (the `meta.state.entries` key is omitted when the chamber body has none), `domain`, `cookiesEnabled`, `meta.configOverrides`, `meta.sdkConfig.datastream.original` and `meta.queueTimeMillis` (G). R: non-conforming shapes of those (a non-plain `configOverrides`, an `sdkConfig` with extra keys, a non-number `queueTimeMillis`) are dropped; credentials omitted, Cookie header dropped. G50-au edited per D3.
8. **AC8 (R).** An opt-out request whose `meta.state.entries` holds `kndctr_x_identity` and `kndctr_x_consent` forwards only the consent entry; `consent`, `meta` other keys and the checked `identityMap` unchanged (071-52 rows stay green), and the forwarded request keeps its `credentials` init unchanged (not omitted; kills M4b). RED at base: both entries forwarded.
9. **AC9 (G).** `relayConsentOnly` and the verdict-missing/failed-request diagnostics stay as in 071-50.
10. **AC10.** The 071-5x, `wrapped-sdk-host-opt-out-identity` and `alloy-adobe-consent` suites stay green (G50-au edited per D3); docs updated (ADR-0070 wording, ADR-0062 note, this slice, spec index, README board, CHANGELOG).
11. **AC11 (R).** `[TCF A]` deferred, then `[Adobe n]`, then `[TCF A]` again, then the first reply `in`: the repeat posts no second chamber/Edge request, analytics stays denied, the interact stays held. RED at base: the late `in` grants.
12. **AC12 (G).** After the refusal the in-flight request fails (HTTP 429) and Alloy's retry of the same body is rejected with status 0 `held at the seal: consent`: no request leaves, analytics stays denied, nothing is parked.

### AC → test map plan

Extend `test/adobe-071-50-tcf-consent-edge-verdict.test.js` harness helpers in a new `test/adobe-071-53-xrev-consent-egress.test.js` (AC1-AC4, AC5 re-run). Host-level AC6-AC8 in the same file with real `createWrappedSdkHost` (copying the 071-52 host harness pattern) and the 068-03 opt-out cases. AC9 (relay consent-only, verdict-missing diagnostic) and the AC11/AC12 sequences go in the adapter file (`R53-11`, `G53-12`; AC12 uses the host reject path through the real `bootAlloy` fetch), AC10 is the suite run. Labels in test names: `R53-n` (red at base), `G53-n` (guard).

### Mutations (each alone, reverted; `probes/xrev-consent-egress-mutants.mjs`, every mutant killed)

- M1: drop the `applyVector` reset (revives AC1/AC2). M1b: widen the trigger to any explicit non-granted value (an explicit `pending` stales the registration; killed by AC3). M1c: stale on every `applyVector` (breaks AC3). M1d: delete instead of mark stale (killed by AC11 alone: the hash is not saved and the repeat re-sends).
- M2: drop the epoch/stale check in `applyEdgeVerdict` (killed by AC1/AC2/AC11: the stale registration is kept, so it reaches the check). M2b: do not bump the epoch / mark stale on refusal (AC1). M2c: ignore `out` for a stale registration (breaks G53-e).
- M3: revert `edgeForward` to the denylist (AC6). M3b: allow top-level `events`. M3c: allow an unknown top-level key. M3d: keep all of `meta` (AC6). M3e: drop `domain`/`cookiesEnabled`, or `meta.configOverrides`/`sdkConfig`/`queueTimeMillis` (breaks AC7). M3f: forward `configOverrides` unchecked (breaks the shape rows).
- M4: skip the entries filter in `optOutForward` (AC8). M4b: filter and also omit credentials (breaks the credentials-kept row).

### Files to change (Phase B)

`adapters/eds/index.js` (epoch, `applyVector` reset, `applyEdgeVerdict`, `finishEdgeResponse` diagnostic); `core/wrapped-sdk-host.js` (`edgeForward` allowlist, `optOutForward` entries filter); `connectors/alloy/connector.js` (`ALLOY_CONSENT_EDGE.allow`, `ALLOY_CONSENT_OPT_OUT.filterEntries`); tests and mutant probe above; docs: `docs/decisions/adr-0070-*.md` (point 3 wording + dated amendment line), `docs/decisions/adr-0062-stock-default-parity.md` (residual narrowing line), this slice, `spec.md`, `docs/specs/README.md`, `CHANGELOG.md`.

### Residuals (out of scope)

1. Finding 4 (scope cloner nit) is a separate later slice.
2. `meta.configOverrides` is page configuration that is shape- and size-checked, not identity-checked (stock puts it on the same call); a compromised chamber could place a small amount of data there. `meta` keys other than the allowlisted `state` members never leave the exempt request; `meta` on the opt-out forward is checked only for `state.entries` (ADR-0062 residual, narrowed).
3. The opt-out forward keeps credentials (D5 reasoning). Revisit only on an owner decision.
4. When a late `in` is ignored after a page refusal, the Edge-side consent cookie may say `in` while the local seal is refused; the page's next explicit consent call reconciles. Fail-safe by design. Conversely a late stale `out` after a refusal AND a later explicit page grant still denies that grant (same as base, fail-safe; not gated here).

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, download, push or PR work.

### Outcome

Done (impl review v1 PASS, fixup 12c77b93). New file `test/adobe-071-53-xrev-consent-egress.test.js`: at base f042a07d 6 R rows fail by assertion (R53-1, R53-2, R53-11, R53-6, R53-7, R53-8) and the 9 G rows pass (G53-3, 3b, d, e, e2, 5, 7, 12 and the edited G50-au); with the fix all pass. G50-au is a dated labelled edit to the stock `meta.configOverrides` shape (harness `bodyExtra.meta` now merges into `meta`). `probes/xrev-consent-egress-mutants.mjs`: all 19 mutants killed (M1, M1b, M1c, M1d, M2, M2c, M3, M3b-d, M3e1-5, M3f, M3g, M4, M4b). The `stale` flag and the epoch each suffice alone for a registration that existed at the refusal, so they are mutated together (M1/M2). Full SDK-free vitest: only the accepted failures (adobe-compat-report x2, dom-chamber-host-prism ENOENT); eslint clean. ADR-0070 (point 3 wording, amendment) and ADR-0062 (residual narrowing) amended.
