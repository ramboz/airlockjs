---
status: DONE
frame_review: true
dependencies: [071-26]
last_verified: 2026-12-10
---

## Slice 071-29 — a non-boolean per-call personalization flag reaches Alloy and rejects the call, as in stock (R-F connector subset of 071-26)

**Goal:** (Status: DONE; base `815586026f608466c9bb4ed7c7770634056414d9`; RED `54f4264d`, FIX `432a36f5`.) The connector now hands a non-boolean `personalization.defaultPersonalizationEnabled`, `sendDisplayEvent` or `includeRenderedPropositions` to Alloy's `sendEvent` as given, so Alloy's own validation rejects the call and nothing is sent. The claim stops at the options handed to Alloy's `sendEvent` (fake Alloy that validates the three keys as booleans); no real-SDK claim.

**Plain summary.** Stock rejects `sendEvent({personalization:{sendDisplayEvent:"yes"}})`. Airlock silently dropped the bad value and sent the event. Now the bad value reaches Alloy and the call rejects. Fail-closed: a call that used to succeed with a bad flag now rejects and sends nothing. Valid booleans behave as before.

## Stock vs airlock

- Stock `validateUserEventOptions.js:44-46`: `sendDisplayEvent: boolean().default(true)`, `includeRenderedPropositions: boolean().default(false)`, `defaultPersonalizationEnabled: boolean()`. `booleanValidator.js:17` rejects non-booleans; it runs on every `sendEvent` (`DataCollector/index.js:22-24`).
- Airlock before: `perCallPersonalization` (`connectors/alloy/connector.js:512` at base, `:513` after the fix) kept only boolean flags, so a non-boolean value was dropped (this loop also drops the R29-6 value) and the call succeeded. The query-carrying notification force at `:459` also overwrote any `sendDisplayEvent` with `false`.
- Airlock after: `:517` forwards a non-boolean, non-null flag as given (`null` matches stock: `nullSafeChain` plus `createDefaultValidator.js:13-16` accept it). `:459-460` forces `sendDisplayEvent:false` only when the page value is absent or boolean.

## Behavior changes (each pinned by a test)

- Non-boolean `sendDisplayEvent`, `defaultPersonalizationEnabled` or `includeRenderedPropositions` on a plain event: the call rejects and nothing is sent. R29-1 to R29-3.
- An invalid flag beside valid `decisionScopes` and boot scopes still rejects with no partial send. R29-4.
- Warm-cache and cold-view calls both reject (the cold override at `:457` does not mask it). R29-5.
- A `propositionDisplay` with `decisionScopes` and `sendDisplayEvent:"yes"` rejects and sends nothing. R29-6.
- Unchanged: boolean flags forwarded as before (G29-a); a boolean `includeRenderedPropositions` is still not forwarded, R-A (G29-b); `null` or absent flags are not forwarded (G29-c); a pure notification keeps its options (`:423`) (G29-d); a boolean or absent `sendDisplayEvent` on the query-carrying notification path still becomes `false` (G29-f); the string reaches the chamber event message through `bootAlloy` with a fake Worker (G29-e).

## Tests (`test/adobe-071-29-personalization-flag-validation.test.js`; hermetic, SDK-free)

- RED at `54f4264d`: 6 R29 cases fail; 6 G29 guards pass.
- After FIX `432a36f5`: 12/12; with 071-26, 071-24, 071-25 and the alloy-connector tests, 92/92.
- SDK-free vitest (excluding b[0-9], chromium, browser, live, real-sdk): 4015 pass, 2 fail, 42 skipped; the 2 failures are the known `test/adobe-compat-report.test.js` baseline. No new failure identity.

## Interaction checks

- Pure notification path (`:423`): options are replaced wholesale, so a non-boolean flag there is still dropped (residual).
- Query-carrying path: `:457` cold override skips when the page set `defaultPersonalizationEnabled`; `:459` force now yields to a non-boolean; `:468` merges `{defaultPersonalizationEnabled:false, ...callPzn}` so the page value wins.

## Holds (not taken; owner or bridge decision)

- R-G decisionContext JSON-cloned through the bridge: host-wide bridge posture.
- R-D(b) cold display-notification query: an extra Edge request is an egress change and contradicts the recorded 064-20 S4 fixture.
- R-E consume grouped clicks after validation: the verdict lives in the worker's Alloy and needs a protocol change.
- N2/N4 (redirect): closed as non-defects (frame 82ecd346, review PASS). The no-redirect named render is deliberate placement design (slice-23:22/45/47).

## Residuals (left open)

- R-F remainder: a non-object `personalization` and unknown top-level options never reach the connector (bridge change); non-boolean flags on the pure notification path stay dropped.
- Boolean `includeRenderedPropositions` stays dropped (R-A); R-B, R-D, 069-01, configured-boot default render.
- `null` is not a residual: it matches stock. The test fake's `stockBoolean` rejects null, stricter than stock and harmless since the connector never forwards null.
- 304 required / 0 accepted unchanged, no acceptance credit; no live, b4, browser or real-SDK claim; no capability, egress, consent or allowlist change; grants f1b2884e and cba397f7 are not widened. No DONE doc (071-11 to 071-28) is edited.

## Review chain

- Frame v1 PASS `82ecd346` (N2/N4 closed as non-defects); v2 CHANGES (RC1, RC2); v3 PASS (notes folded: R29-6 fails at base because `:512` drops the value; the fake Alloy validates all three keys).
- RED `54f4264d`; FIX `432a36f5`.
- Final source review at tree `e40f98af`: PASS.
