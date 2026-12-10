---
status: IN_PROGRESS
frame_review: true
dependencies: [071-18, 071-17, 071-15]
last_verified: 2026-12-10
---

## Slice 071-19 — SR-09.6 / d4: ruleset items reach `subscribeRulesetItems` on an unconfigured boot (C8)

**Goal:** a page that boots Alloy without personalization placements or `onDecisions` (analytics-only) still gets stock's `subscribeRulesetItems` emissions: grouped, filtered, replayed, with the empty marker, the `collectEvent` helper and callback-throw surfacing, exactly as on a configured boot. Status: IN_PROGRESS. SHA chain: RED `119518dc` (base `b53aedd4`, published as `vendor-adobe`), FIX `d458205b`, recon `2d32a2fc`.

**Plain summary.** Stock builds the rules engine in the default bundle and delivers ruleset items to subscribers whenever an event carries a personalization query. An analytics-only page's first event carries the default `__view__` query. Since 071-18 the chamber already subscribes and ships `ruleset-items` entries to the host on every boot, but the host drops them when personalization is unconfigured. The fix is host-only: route those entries to the existing subscriber fan-out. No new capability, egress or ADR; no connector or contract change. It is a slice, not a hold.

**Decisions:** the "unconfigured means ignore" rule is a 033-03 slice choice (`docs/specs/033-alloy-config-wiring/slice-03-alloy-decisions.md:157`, nit #6 / arch #3; `adapters/eds/index.js:1995-2002`), not a law: ADR-0010:47 and :115 define only `decisions.deliver`, ADR-0063:38 already mediates the callback as data, and the manifest declares `decisions: true` (`connectors/alloy/connector.js:328`). The slice supersedes it for ruleset items only. All `adapters/eds/index.js` line references in this doc are at `b53aedd4`.

**Supersedes (DONE docs are not edited):** the "silent no-op" contract pinned by `test/eds-boot-alloy.test.js` (describe "SR-09 without personalization wiring", the former `current page contract: ruleset decisions are a silent no-op`), and the 071-11..17 wording that a boot without personalization ignores ruleset items.

## Evidence (pinned stock `a175b806`, read only, `packages/core/src`)

- S1. `components/RulesEngine/index.js:67-73` `onDecision` calls `subscribeRulesetItems.refresh`; `:140` exposes the command; `:42-46` reads only `orgId` and `personalizationStorageEnabled` (no personalization gate).
- S2. `core/componentCreators.js:23`: `rulesEngine` is one more optional component of the default bundle, a sibling of Personalization.
- S3. `components/RulesEngine/createOnResponseHandler.js:29-46`: payloads are added on every response; evaluation and `applyResponse` run only if `event.hasQuery()` (`core/createEvent.js:51-53`).
- S4. `components/RulesEngine/createApplyResponse.js:30-37` is the only caller of `lifecycle.onDecision`.
- S5. `components/Personalization/createPersonalizationDetails.js:120-136`: `shouldFetchData` is true for scopes, surfaces, or the default-personalization request (`defaultPersonalizationEnabled`, or an uninitialized view cache with the flag not `false`); `renderDecisions: false` does not gate it. So the first event of an analytics-only boot carries the default `__view__` query. With `defaultPersonalizationEnabled: false` and no scopes or surfaces there is no query and so no emission, as in stock; the connector suppresses the default query only when named scopes are configured (`connector.js:461-462`).
- S6. `components/RulesEngine/createSubscribeRulesetItems.js:71-136`: grouped emission, filters, collect helper, replay, `Promise.resolve({ unsubscribe })`. Already implemented host-side by 071-11..17; unchanged here.

## Design (FIX)

- Extract the ruleset block of `deliverBody` (`adapters/eds/index.js:1552-1558`) into a module-level helper (batch build, `content === undefined` reject with a `dropped` diagnostic, the null marker, `personalization.rulesetItems`); `deliverBody` calls it unchanged, so configured boots stay byte-identical in behavior. The "marker beside real entries is ignored" filter (`content !== null`) is kept.
- In the 071-18 splitter (`:2129-2145`), when `decisionsSink` is absent, pass the `ruleset-items` entries of `rest` to the helper synchronously. A throwing subscriber is rethrown as `Promise.reject(raw reason)`, asynchronously (the 071-17 owner decision, stock `createLifecycle.js:43`), never a synchronous throw: the host `try/catch` at `wrapped-sdk-host.js:745` would swallow it. Non-array `entries` still return `undefined` on an unconfigured boot, so the return type is unchanged.
- Real Target or view decisions stay dropped silently on unconfigured boots. The emission has no per-event slot, is ordered before the event's result, and is a no-op after dispose.
- `adapters/eds/index.js` only. `contracts/capability.d.ts` and the connector are untouched; no new egress; ADR-0063 allowlist unchanged.
- Diagnostics: the malformed `content: undefined` ruleset batch now warns `decisions/dropped` on an unconfigured boot. This narrows the 071-18 G1 "silent" claim for malformed ruleset batches only; real decisions stay silent.

## Test plan (RED)

New `test/adobe-071-19-ruleset-unconfigured.test.js` (14 tests): 10 red, 4 green.

- Red: R1 (one call with the proposition), R2 (grouped), R3 (null marker is `{ propositions: [] }`), R3b (marker beside a real proposition delivers only the real one), R4 (replay of the latest), R5 (surfaces and schemas filters, zero-survivor empty call), R6 (the second argument is a working `collectEvent`), R7 (callback throw: one `sink-threw` diagnostic, later subscribers skipped, raw reason via `unhandledRejection`), R8 (content-undefined batch: one `dropped` diagnostic, replay cache unchanged), R9 (mixed ruleset + destinations + view: item delivered, destinations resolved, view decision silent).
- Green guards: G1 (no call after dispose), G2 (real decisions alone stay silent, 071-18 G1), G3 (configured boot unchanged, `onDecisions` never sees ruleset entries), G4 (non-array `decisions` payloads never throw; return type unchanged).
- Edited assertion: `test/eds-boot-alloy.test.js` "SR-09 without personalization wiring" flips from silent no-op to one delivered call (red until FIX).

**Witnessed (RED, product byte-identical to `b53aedd4`):** 11 red (10 new + 1 edited), 4 green new guards; each red fails on the subscriber never being called (R1-R5, R8 first arm, R9, edited test), on `collectEvent` never handed to a callback (R6), or on the missing diagnostics and rethrow (R7).

## Retained limits and open residuals

- d3 async main-thread timing: structural, ADR-0063:38 / 064-19 AC2. Unchanged.
- Callbacks cross the airlock as data, no function: ADR-0063:38. Unchanged.
- **Open residual (no law behind it):** real decisions, `onDecisions` and rendering on unconfigured boots stay ignored (033-03 slice choice, slice-03:157). Recorded on the SR-09.6 row of `docs/delivery/gap-register.md` at reconciliation: "ruleset items closed by 071-19; real decisions, `onDecisions` and rendering on unconfigured boots remain open (033-03 slice choice, slice-03:157, not a law)". No new gap ID.
- Whether a real server returns ruleset payloads for an analytics-only datastream is live-only; not claimed.

## FIX file list

`adapters/eds/index.js` only.

**Non-goals / holds:** 304 required / 0 accepted, no acceptance credit; no browser, real-SDK, live, deployment or download work; no new capability or egress; push destinations (DS-12) and the consent `{}` edge (owner Q2, HELD) stay out.

## Reconciliation record

**Commits (on `b53aedd4`):** `119518dc` RED (test and docs only), `d458205b` FIX (`adapters/eds/index.js` only, +19/-6), plus this reconciliation commit. Status stays IN_PROGRESS until the DONE commit.

**Witnessed counts:** RED: 11 red / 4 green new (10 red + 4 green in the new 14-test file, plus the edited eds-boot-alloy assertion red); coordinator witness 11 red, 169 green. FIX: focused 8 files (071-19, 071-18, eds-boot-alloy, 069-01, 069-03, 071-15, notification-delivery, alloy-connector) 390/390; SDK-free suite (excluding `adobe-b[0-9]|chromium|browser|live|real-sdk`) 3860 pass = 3846 baseline + 14 new, with only the three allowed failures (adobe-compat-report x2, dom-chamber-host-prism load). eslint and build clean. Opus final-source review: PASS.

**Statements carried from the frame:** (N3) `personalization.defaultPersonalizationEnabled: false` with no scopes or surfaces sends no query, so there is no emission, as in stock. (N4) The `decisions/dropped` diagnostic for a malformed (`content: undefined`) ruleset batch narrows the 071-18 G1 "silent" claim for malformed ruleset batches only; real decisions stay silent on unconfigured boots. The rethrow of a callback throw is asynchronous (`Promise.reject` with the raw reason), because the host `try/catch` at `wrapped-sdk-host.js:745` would swallow a synchronous throw.

**Supersession (DONE docs not edited):** the `test/eds-boot-alloy.test.js` "SR-09 without personalization wiring" assertion now expects one delivered call. The d4 wording in 071-11..18 is superseded by this slice and not edited; only `remaining-frontier.md:487` changed.

**Docs updated:** `docs/delivery/gap-register.md` SR-09.6 (residual stays on that row, no new ID) and a dated SR-03.2 note; `docs/delivery/remaining-frontier.md` d4 text, a C8 071-19 row, and "published on `vendor-adobe`" for 071-16 (`2b4ecc99`), 071-17 (`ac8b516c`) and 071-18 (`ccacc8a5`, `b53aedd4`); `docs/delivery/status.md` rows; spec bullets.

**Holds:** 304 required / 0 accepted, no acceptance credit; no new capability or egress; ADR-0063 allowlist unchanged.
