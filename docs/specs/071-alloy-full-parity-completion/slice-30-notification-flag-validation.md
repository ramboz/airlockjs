---
status: DONE
frame_review: true
dependencies: [071-29]
last_verified: 2026-12-10
---

## Slice 071-30 — a non-boolean personalization flag on a pure notification `sendEvent` reaches Alloy and rejects the call, as in stock (R-F remainder of 071-29)

**Goal:** (Status: DONE; base `3c7e75b815e05377f8204a5d106ecb199e0cbde8`; RED `9a7ceb69`; FIX in the final commit.) A display, interact, dismiss, trigger or suppressDisplay `sendEvent` that carries no personalization query hands a non-boolean, non-null `personalization.defaultPersonalizationEnabled`, `sendDisplayEvent` or `includeRenderedPropositions` to Alloy's `sendEvent` as given, so Alloy's own validation rejects the call and nothing is sent. The claim stops at the options handed to Alloy's `sendEvent` (fake Alloy that validates the three keys as booleans); no real-SDK claim.

**Plain summary.** Stock rejects `sendEvent({xdm:{eventType:"decisioning.propositionDisplay"}, personalization:{sendDisplayEvent:"yes"}})`. Airlock replaces the options of a pure notification wholesale, silently drops the bad value and sends the notification. Intended: the bad value reaches Alloy and the call rejects (fail-closed). Valid booleans, `null` and absent flags behave as before.

## Stock evidence

- `validateUserEventOptions.js:44-46`: `sendDisplayEvent: boolean().default(true)`, `includeRenderedPropositions: boolean().default(false)`, `defaultPersonalizationEnabled: boolean()`; `booleanValidator.js:17` rejects non-booleans. The validator runs on every `sendEvent` (`DataCollector/index.js:22-24`), notifications included; nothing in stock exempts an event by `eventType`. `null` passes (071-29).

## Airlock before

- `connectors/alloy/connector.js:419-423` (the `notification` branch of `handle`) sets `options.personalization = { defaultPersonalizationEnabled:false, sendDisplayEvent:false }` and adds only `decisionContext` (071-26). The page's flags are never read, so a non-boolean flag is dropped and the call succeeds. 071-29 recorded this as a residual (slice-29 "Interaction checks", "Residuals").
- `notification` is true when the XDM is a proposition notification and `carriesPersonalizationQuery(params)` is false (`:419`). That function treats only `defaultPersonalizationEnabled === true` as a query (`:537-541`, the check at `:541`), so a non-boolean flag leaves the call on the notification branch.

## Intended behavior

- On the notification branch, a flag in `{defaultPersonalizationEnabled, sendDisplayEvent, includeRenderedPropositions}` whose page value is non-boolean and not `null`/`undefined` is forwarded as given, overriding the forced `false` for the first two. Alloy rejects; nothing is sent.
- Same object gate as 071-26 (`personalization` a plain object, not an array).
- Unchanged: boolean flags are not forwarded on the notification branch (the forced `false` pair stays; a boolean `includeRenderedPropositions` stays dropped, R-A); `null` or absent flags; `decisionContext` forwarding (071-26); the query-carrying path (071-29).

## Acceptance criteria

- R30-1: a pure `propositionDisplay` notification with `sendDisplayEvent:"yes"` rejects; the fake Alloy sees the string and nothing is sent.
- R30-2: same for `defaultPersonalizationEnabled:"yes"`; asserts explicitly that no query is added: `carriesPersonalizationQuery(params)` is false and `decisionScopes` is absent from the options handed to Alloy.
- R30-3: same for a non-boolean `includeRenderedPropositions`.
- R30-4: same for interact, dismiss, trigger and suppressDisplay event types (one table-driven case). Asserts only the connector's rejection; it does not change grouped-click consumption (stays under R-E).
- R30-5: an invalid flag beside a valid `decisionContext` still rejects.
- Guards G30 (green before and after): reachability G30-f: a `propositionDisplay` event with a non-boolean flag reaches the chamber event message through `bootAlloy` with a fake Worker (the host already passes `params.personalization` through, as G29-e in `test/adobe-071-29-personalization-flag-validation.test.js:164-170`; the fake Worker never runs the connector, so this is green at base); `sendDisplayEvent` true/false and `defaultPersonalizationEnabled:false` still yield exactly `{defaultPersonalizationEnabled:false, sendDisplayEvent:false}` (G30-a; `defaultPersonalizationEnabled:true` is a query, `connector.js:539`, and takes the other path); `null`/absent flags (G30-b); `decisionContext` forwarding (G30-c); a boolean `includeRenderedPropositions` not forwarded (G30-d); a non-notification path unchanged (G30-e).

## RED plan

New `test/adobe-071-30-notification-flag-validation.test.js` (hermetic, SDK-free), modelled on `test/adobe-071-29-personalization-flag-validation.test.js` (same fake Alloy validating the three keys as booleans). Every R30 case (R30-1 to R30-5) must fail at base because the options handed to Alloy lack the bad flag. FIX: in the `:419-423` branch, forward non-boolean non-null flags with an inline loop (`:432`) that applies the same rule as `perCallPersonalization`'s loop.

## Screen of other candidates

- 071-27 renderer-level followable-only selection (`withViewDisplay` `adapters/eds/index.js:2377`, `finishEvent` `:2390`, `applyPropositions` `:2701`): not picked. It needs renderer redirect-selection semantics and a `renderAttempted` answer-shape decision (stock `true` vs airlock `false`, 071-27 "Kept"); larger and less bounded. Stays open.
- R-A boolean `includeRenderedPropositions`: not picked. Stock returns rendered propositions in the result; dropping it is a result-shape/egress-adjacent decision, not a validation divergence. Stays open.
- 071-25/26 leftovers: the only item that is a real, bounded stock divergence is this one (071-26 residual R-F, carried by 071-29). Others are carried design notes.

## Holds (not taken)

- R30-4 does not touch grouped-click consumption after validation (R-E, slice-29 holds).
- R-G decisionContext bridge clone posture; R-D(b) cold display-notification query (egress, recorded 064-20 S4 fixture); R-E grouped clicks after validation (worker protocol); configured-boot default render beyond 071-28.
- A non-object `personalization` and unknown top-level options never reach the connector (bridge change); stays residual.

## Residuals (left open)

- R-A, R-B, R-D, 069-01, renderer-level followable-only selection (above), configured-boot default render.
- 304 required / 0 accepted unchanged, no acceptance credit; no live, b4, browser or real-SDK claim; no capability, egress, consent or allowlist change. No DONE doc (071-11 to 071-29) is edited.

## Tests and results

- `test/adobe-071-30-notification-flag-validation.test.js` (11): RED at `9a7ceb69` = 5 R30 fail by assertion, 6 G30 pass. After FIX: 11/11; with 071-24, 071-25, 071-26, 071-29 and alloy-connector tests, 103/103.
- FIX: `connectors/alloy/connector.js` notification branch forwards non-boolean non-null flags (same rule as `perCallPersonalization`).
- SDK-free suite failure identities equal the `.servo/known-failures.txt` baseline (oracle.sh composite 1.0); eslint clean; build ok.
- oracle.sh now excludes only `**/alloy-live-*` among live names (so `adobe-notification-delivery` is covered) plus the two hosted-pair real-Chromium drivers.

## Review chain

- Frame v1 CHANGES; v2 PASS (G30-f, N2/N3 folded). Final source review: fresh Opus PASS on tree `301cb1b7` (RED 5F/6P witnessed, GREEN 202/202 across 12 files, oracle 1.0 offline); a code-review subagent also passed that tree.
