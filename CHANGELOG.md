# Changelog

All notable changes to **airlockjs** are documented here (format loosely follows
[Keep a Changelog](https://keepachangelog.com/)).

Two tag families:

- **`vX.Y.Z`** — source releases (this repo; the `package.json` version).
- **`dist-vX.Y.Z`** — the git-subtree-consumable **distribution** cut of a source release: a
  dist-rooted tree (`eds.js` + the four `*.worker.js` bundles + `VERSION`) that an EDS site
  vendors with `git subtree add`/`pull --prefix scripts/airlock airlock dist-vX.Y.Z --squash`.
  See [ADR-0015](docs/decisions/adr-0015-distribution-git-subtree.md) and the README.

## [Unreleased]

- `test(adobe)` (071-92): live capture staging and the one batched live run. A runner (`probes/alloy-live-capture-92.mjs`) with a zero-outbound dry run and a single-org mode (the second-org keys are optional; SR-25.4 is then no-evidence) was run once against the pinned stock Alloy bundle; the redacted run record and a tombstone that refuses a second run are committed (no raw capture, no `.env`). It recorded stock evidence only, so no row status changes (SR-12.5, SR-12.6, SR-27.2 and E-19.4 are recorded, replay comparison pending; SR-25.4, SR-03.3, SR-03.4, SR-41.5 and S-13 have no evidence). 55 of 304 accepted, 144 open, 105 de-scoped, unchanged. Reviewed by a fresh independent Opus review (PASS).
- `docs(adobe)` (071-88): documented the intentional non-parity of `bootAlloy` early validation (E-05, E-06.1, E-06.3, E-06.4, E-06.9) in `docs/adoption/alloy-configure-non-parity.md`: what stock Alloy does, what Airlock does and why (ADR-0074 D4, ADR-0011). The page is linked from `README.md` and `docs/adoption-readiness.md`. The five rows stay open, partial; counts unchanged (55 of 304 accepted). E-06.9's premise needs a re-check in a later slice, since chamber-file keys now reach stock `configure`. Review record: `9dbeb8c7e7e79452e4d82042dd8513aba4243688`; delta reviews review-07188-v1 `1fae13bfeb4fd14a0aed5067f935b241395a1d64715a28da0dfc98fafc4a9039` (FAIL), v2 `6c8c74145a3b63771e2a5540ddbd4fe2e2a5443692e6f860d27ebc0d4f4c7538` (PASS), v3 `d1dfc56f5908386bbbd71f625357c7f164fb8898e38d81c86bd0b50f72b9f04f` (PASS).
- `feat(adobe)` (071-86): a page `defaultConsent: "out"` now reaches the chamber and holds until the consent manager grants; the worker never resets it to the derived `"pending"` (ADR-0074 D2). A bad value is rejected at boot with stock's own message, `"in"` is refused, and so is `"out"` with `consentHold: false` and no `consent` (nothing could lift it). E-18 and E-19.3 accepted through the ADR-0073 sink on the local stock recording of the declined path (no live traffic); E-06.6 stays open. 57 of 304 accepted on head evidence (57 of 199 in scope, 142 open). Review record: `bb237e8b4c92ff56f0265e2225ea2780d8fce7be`; reviews review-07186-v1 sha256 `e8dfe92171c7d1c815ba310c2099f145e074da2d4c489676c28297c1a3f593c0` and delta review-07186-v2 sha256 `68d73b230efa35e09c1af5626cd7e4ea073074d23a65ef5791a3797ce5906ef0`.
- `feat(build)` (071-91): every iife chamber worker bundle the build emits now starts with a `"use strict"` directive, so a chamber config file cannot reach the private `importScripts` through the caller chain. Reviewed by a fresh reviewer (review record fbe50054); no acceptance row changes.
- `test(adobe)` (071-74): sink remainder and closeout recount, the last ADR-0073 batch (2 rows tried, 1 accepted: S-04.1, a stored consent cookie is removed when the identity cookie is missing and kept when present, equal on stock and chamber; S-14 stays open, no-evidence, because no recorded response is retryable or carries `Retry-After`). Totals recounted: 52 of 304 accepted on head evidence, 52 of 199 in scope, 147 open, 105 de-scoped (the acceptance map body text that said 4 rows for 071-72, and 52 accepted after it, now says 3 and 51). No product change, no new Tier A row. Reviewed by a fresh independent Opus review (PASS).
- `fix(adobe)` (071-90): owner-decision rows left open by 071-73. E-17.1 and E-17.2 now match stock: once consent is out, a send that never left resolves `{}` instead of the three empty arrays (queued and direct; the 4th Tier A product change, approved by the owner for these rows only). S-12.4 now matches stock: the chamber relays no response for a beacon send (Tier B; asserted in the 071-66 recorded-204 replay, since the sink cannot serve a beacon whose recorded request body is empty). SR-25.7 is documented as intentional non-parity under ADR-0011 (no code change). 55 of 304 accepted on head evidence, 55 of 199 in scope, 144 open; the rows were reviewed and passed by a fresh independent Opus review (review commit 4ee4393b33558e96e106905546cee04b010fadef). Residual: the chamber's beacon result carries `decisions: []` (the 071-66 test pins it); not compared with stock here.
- `test(adobe)` (071-73): sink response batch, the third ADR-0073 batch (10 response-side rows tried or pinned, 0 accepted; 51 of 304 accepted on head evidence, 51 of 199 in scope). E-12 and SR-41.7 stay open, partial; E-17.1 and E-17.2 stay open because the chamber differs from stock (empty-arrays result instead of `{}`, seen with the event queued before consent out), flagged and not fixed; SR-25.7 stays open as intentional non-parity under ADR-0011 Option C (the chamber holds a datastreamId override at the seal), awaiting the owner; SR-03.3, SR-03.4, S-13, SR-41.5 and E-19.4 need recordings the corpus lacks. No product change, no new Tier A row.
- `test(adobe)` (071-72): sink request batch 2, the second ADR-0073 batch (8 of 10 rows tried, 2 not tried again, 3 accepted: SR-30.7, SR-11.2, S-04.5; 51 of 304 accepted on head evidence, 51 of 199 in scope). SR-10.1, SR-27.2 and S-04.4 stay open, partial (the clause is only partly recorded); SR-12.5 stays open (on a fresh profile the identity cookie hold orders the requests the same way, so the consent hold is not isolated, and isolating it needs an or2-host consent exchange that is not recorded); SR-12.6 stays open (no servable replay); SR-25.4 stays open (not re-tried through the sink) and S-12.4 stays open as an owner-decision item (Tier B product change; the chamber relays the served 204). Guarded offline run at run commit `d84edeac` (235 passed, 103 failed, 42 skipped; 0 outbound, 0 synthetic). No product change.
- `test(adobe)` (071-71): sink request batch 1, the first ADR-0073 batch (10 rows tried, 5 accepted: SR-04.2, SR-04.3, SR-12.3, SR-30.5, SR-30.8; 48 of 303 accepted on head evidence, 48 of 199 in scope). Stock and chamber requests of each row are in the sink ledger and compared on the whole clause. SR-04.4 (`mergeId` not forwarded), SR-30.6 (the chamber collects the referrer only when `web` is also listed), SR-41.6 (the authoring warning is not asserted) and S-04.3 stay open (the chamber differs from stock), SR-25.1 stays open (no recorded custom edge host). `test/helpers/airlock-sink.js` is bound into the guard evidence hash. Guarded offline run at run commit `2ecc4dbc` (226 passed, 103 failed, 42 skipped; 0 outbound, 0 synthetic). No product change.
- `docs(adobe)` (071-67): de-scope the 105 rows held open by R55-5 by owner decision ([ADR-0072](docs/decisions/adr-0072-descope-r55-5-rows.md)); new map status `de-scoped`, 43 of 199 in scope (156 open, 105 de-scoped; 43 of 303 accepted). Docs and checker tests only.
- `test(adobe)` (071-66): H4 replay batch on existing recorded fixtures (9 rows tried, 3 accepted: SR-01, SR-10.3, SR-28.4, SR-41.1; 43 of 303 accepted on head evidence). No new recording: the tests replay committed captures through Airlock offline. Guarded offline run at run commit `93a02b61` (216 passed, 103 failed, 42 skipped against a 207/103/42 baseline, the +9 being the new tests; a first run at `7ef132f7` is superseded and disclosed). SR-12.5 (the test boots with the consent hold on; no recording starts at consent in and sends in flight) and S-12.4 (the delayed 204 is still relayed as a response) were reopened after the first review. SR-41.3 stays open, partial (the request half holds; the `applyResponse` half has no capture; owner ruling B, no follow-up slice); S-13 (no read-back of a merged region) and SR-03.3 (merge order unobservable) stay open. Release closeout blockers 3 and 4 remain open.
- `test(adobe)` (071-65): second local recording batch (12 rows tried, 1 accepted: SR-13; 39 of 303 accepted on head evidence). The pinned Alloy 2.31.1 bundle was recorded again with the network guard (zero outbound requests) and replayed through Airlock. One guarded offline run (run commit `0e9dc159`, a rerun after review v1; 207 passed, 103 failed, 42 skipped against a 198/103/42 baseline, the +9 being the new tests). E-06.3, E-06.6, E-06.9, E-15, E-16, E-18, E-19.2, E-19.3, SR-22.3 and SR-35.3 stay open (E-19.2: the stock debug warning cannot be observed because `debugEnabled` is not forwarded; Airlock's surface differs from stock or the clause is not reachable through its forwarded configuration); SR-27.2 stays open because stock attempted a network request, so it was not recorded. R55-8 named-supersession rule confirmed by the owner. Release closeout blockers 3 and 4 remain open.
- `test(adobe)` (071-63): local recording batch (20 rows tried, 9 accepted after the independent review: E-04.1 to E-04.4, E-04.6 to E-04.8, E-10, E-41; 38 of 303 accepted on head evidence). The pinned Alloy 2.31.1 bundle was recorded with `boot:false` and a network guard (zero outbound requests) and replayed through Airlock. One guarded offline run (run commit `45f2e8df`, 198 passed, 103 failed, 42 skipped against a 180/103/42 baseline, the +18 being the new tests). E-01, E-02, E-03, E-04.5, E-05, E-06.1, E-06.3, E-06.4, E-07, SR-02.1 and SR-02.2 stay open (Airlock's surface differs from stock); E-20, E-21, E-33 and E-39 need an Edge response and were not recorded. The E-07 register wording is corrected: stock rejects commands after a failed configure. Release closeout blockers 3 and 4 remain open.
- `test(adobe)` (071-64): re-acceptance after bug fixes 009, 010 and 011 (3 rows tried, 3 accepted: SR-14.2, S-01, SR-04.5; 29 of 303 accepted on head evidence). One guarded offline run (run commit `adb48c7a`, a rerun after the S-01 host-only assertion, 180 passed, 103 failed, 42 skipped against a 177/103/42 baseline, the +3 being the new tests). SR-04.5 is accepted as "carried under the host opt-in" (ADR-0071; the default stays drop plus diagnostic). Release closeout blockers 3 and 4 remain open.
- `test(adobe)` (071-62): H3 replay batch (propositions, consent). Two guarded offline runs (the first at `043e74e5` superseded after review v1; evidence from run commit `d1ac3692`) passed 9 row-bound fixture replays (SR-03.1, SR-03.2, SR-41.4, SR-04.1, SR-04.5, SR-12.1, SR-12.2, E-19.1, S-04.4); 7 accepted pending the independent per-ID review, SR-04.5 and S-04.4 kept open (26 of 303 accepted on head evidence). SR-04.5 is a probable real gap: the handle does not carry a per-event `edgeConfigOverrides` onto the wire. Release closeout blockers 3 and 4 remain open.
- `test(adobe)` (071-61): H2 replay batch (routing, identity, state). Two guarded offline runs (first superseded; evidence from run commit `9923f036`) passed 11 row-bound fixture replays (SR-25.2, SR-25.4 to SR-25.6, SR-36, E-14, SR-10.2, SR-11.1, SR-11.3, S-01, S-03); 8 accepted pending the independent per-ID review, SR-25.2, SR-25.4 and S-01 kept open (19 of 303 accepted on head evidence). S-01 is a probable real gap: the host drops a server-given `SameSite=None` when writing the cookie. Release closeout blockers 3 and 4 remain open.
- `test(adobe)` (071-60): H1 replay batch. One guarded offline run (tree `169219aa`, run commit `e68725e0`) passed 11 row-bound fixture replays (SR-25.3, SR-27.1, SR-28.3, SR-30.1 to SR-30.4, SR-30.7, SR-14.2 to SR-14.4); 9 accepted after the independent per-ID review and SR-30.7 and SR-14.2 kept open (11 of 303 accepted on head evidence); release closeout blockers 3 and 4 remain open.
- `docs(adobe)` (071-59): the S4 cold notification passes on its one owner-authorised live rerun (runner now compares decisions to propositions by ID): `sendEvent` resolved with 2 propositions, all `renderAttempted:false`, and decisions matching by ID. This replaces slice 071-58 item 2's open fail; evidence under `docs/specs/071-alloy-full-parity-completion/evidence-59/`. No acceptance-map row is claimed.
- `docs(adobe)` (071-58): step-3 live batch. Five owner-authorised live checks ran once each against the real Edge with redacted evidence under `docs/specs/071-alloy-full-parity-completion/evidence-58/`: H2, the 071-47 bridge text, the ADR-0070 TCF round trip and Alloy 2.31.1 `initializePersonalization` pass; the S4 cold notification stays open as fail (its by-ID decision match was not observed; a rerun needs a runner fix and a fresh review). Not all five passed.
- `fix(adobe)` (071-53): a late TCF `in` Edge verdict can no longer re-grant consent after a later page-side refusal (Adobe-only `n` or `handle.setConsent` denied); the TCF exempt `set-consent` body is rebuilt from an allowlist (events and unknown keys dropped; stock `meta.configOverrides`, `sdkConfig` and `queueTimeMillis` kept); the opt-out forward filters `meta.state.entries` to the consent cookie. ADR-0070 point 3 reworded and ADR-0062 residual narrowed (amendment notes).
- `fix(adobe)` (071-57): `rig/adobe-compat-rows.mjs` is hashed into the evidence product binding again (the exclusion and its tests are removed); one guarded offline run (tree `25ec2225`, run commit `7e03f80d`) regenerated the evidence; SR-14.1 and SR-41.2 re-confirmed, 2 of 303 accepted; release closeout blockers 3 and 4 remain open.
- `docs(adobe)` (071-56): offline-replay acceptance. Per the owner decision (`docs/decisions/owner-decision-offline-chromium.md`), executed, network-guarded offline headless-Chromium replays of recorded fixtures now count; 2 of 303 accepted on head evidence (SR-14.1 and SR-41.2, by row-bound guarded offline replays with per-ID review; SR-13 was reviewed and reversed), 302 open with reasons; release closeout blockers 3 and 4 remain open. Fresh evidence is in `docs/delivery/offline-replay-evidence/`.
- `docs(adobe)` (071-55): acceptance-count pass. Every one of the 304 required outcomes has one disposition in `docs/delivery/acceptance-map.md`; result 0 accepted on head evidence, 304 open (capture replays are Chromium-gated); release closeout blockers 3 and 4 remain open. Checked by `test/adobe-071-55-acceptance-map.test.js`.
- `refactor(adobe)` (071-54): the two decision-scope cloners in `alloy-bridge.js` are one `scopeListClone(arr, whole)` helper with a mode flag; no behavior change (guards G54-1..5). Alloy's validation message still quotes the `{}` sentinel where stock quotes the original value (residual).
- `feat(adobe)`: `alloy("setConsent")` now validates `identityMap` (a malformed map rejects before any consent is applied, also on `handle.setAdobeConsent`) and carries a valid map on the Adobe 2.0 consent call; the opt-out request forwards the registered map the wire contains, never an Alloy-added ECID, and TCF/Adobe 1.0 calls stay identity-stripped (spec 071-52, ADR-0062 amendment).
- `fix(adobe)`: `alloy("sendEvent")` now rejects a non-object `edgeConfigOverrides` (a string, number, boolean including `0`/`false`/`""`, or array) before `onBeforeEventSend` runs and before any egress, as stock does (071-51); object, `null` and `undefined` values behave as before. `advertising` is now a recognised stock option key, so a hook-dropped call carrying a valid one (`handleAdvertisingData` nil or `disabled|wait|auto`) spends the saved grouped click, and an invalid one keeps it.
- `feat(adobe)`: a page `setConsent` carrying an IAB TCF 2.0 (or Adobe 1.0) entry is no longer dropped on vector boots: the request is forwarded whole to the Edge (credentials omitted), the seal stays pending and holds events until the Edge's consent cookie answers `general=in|out`, and only the consent entry (never an identity) is relayed from that response; a changed TCF/Adobe 1.0 hash resets the seal to pending mid-session, a stale verdict never overrides a newer registration, a failed request keeps consent pending with a `consent-request-failed` diagnostic, and an Adobe 2.0 `n` in the same call denies at once. TCF `in` does not grant personalization. No client-side TC-string decode; the real-SDK/live TCF round trip is held to the release check (071-50, ADR-0070). No worker protocol change.
- `fix(adobe)`: a page-called display notification on a cold view cache now returns the default query's propositions (`renderAttempted:false`, rendered only with `renderDecisions:true`), delivers them once to `onDecisions` and ends prehiding, as in stock; an explicit `defaultPersonalizationEnabled:false` still sends no query. Reverses that part of 071-37 D5 (071-49, hold H1, owner decision 1). A cyclic `decisionContext` keeps resolving, documented as an intentional residual (owner decision 2). No bridge or worker protocol change.
- `fix(adobe)`: a named `alloy("sendEvent")` dropped by the page's `onBeforeEventSend` (returns `false` or throws) now spends the saved grouped link click, as in stock (071-48, hold H5); a call Alloy would validation-reject keeps it. The bridge tells the handle through a new optional `consumeClick`; no worker protocol change.
- `fix(adobe)`: `alloy("sendEvent")` now rejects a non-object `xdm` or `data` (a string, number, boolean including `0`/`false`/`""`, array or `Proxy([])`) before `onBeforeEventSend` runs and before the handle call, as stock does, so no empty `xdm: {}` event reaches Edge (071-47, H4b). `null`, `undefined`, plain objects, Date, null-proto, boxed `String`, `Proxy({})` and `Map` values still resolve. The rejection text is bridge-written; the real-SDK text is held to the release live check.
- `fix(adobe)`: `alloy("sendEvent")` now rejects a `decisionContext` that stock rejects when a throwing object is first reached inside a non-plain leaf and again directly (a later reference to the failing object itself now fails as in stock), and when an array (also a `Proxy` of one, or the root) has a throwing non-index own key; an array that needs rebuilding now keeps its non-index keys (071-46). Known gaps (stack-overflow cleanup, a failing object cached inside a successful descendant, Proxy `ownKeys`) are residuals in the slice doc.
- `fix(adobe)`: `alloy("sendEvent")` now matches stock's options verdicts (071-45): an unknown `personalization` key holding a BigInt, cycle, throwing `toJSON` or revoked Proxy no longer rejects (the key is dropped); a ~2000-deep `decisionContext` holding a BigInt resolves; a function, Symbol or Proxy(function) `decisionContext` or `personalization`, and non-object options (function, Symbol, string, number, boolean, array, BigInt), reject before the hook; a `decisionContext` whose read throws (throwing getter, revoked Proxy, throwing `toJSON`-bearing object on a plain-object path) rejects instead of resolving through the JSON copy. Known divergences recorded in the slice (cycles, real-SDK message text).
- `fix(adobe)`: a top-level `decisionScopes` entry that is `undefined` (or a hole) passed to `alloy("sendEvent")` now reaches the handle as `undefined` instead of `null`, so stock's `uniqueItems` verdict is kept (`[undefined, null]` resolves, `[undefined, "undefined"]` rejects); and `type` no longer overwrites an explicit (own, inherited, hidden or Proxy-read) `xdm.eventType` of `""`, `null`, `0`, `false` (stock rejects `0`/`false`) (071-44, R4 and R3; closes 071-42 residual 1 and 071-43 residual 1).
- `fix(adobe)`: an array `personalization.decisionScopes` or `surfaces` passed to `alloy("sendEvent")` with a function or Symbol entry now rejects with `DataCloneError` before the hook, and a Proxy array is copied per entry instead of through JSON, so `NaN`, a `Date`, a boxed `String` and a `toJSON` object are no longer rewritten into `null` or a string; a flag, scope or surface object or array value whose `toJSON` returns a primitive, `null` or array is sent as `{}` so Alloy rejects it (071-43, R1; 071-41/071-42 gap on the nested keys). A `decisionContext` that holds a function or Symbol beside a BigInt, a cycle or a Proxy now resolves instead of throwing `TypeError`, as stock accepts it (R2); in that fallback a `Date`, `NaN`, `Map` and `Set` are kept as given instead of being JSON-ed. Arrays `structuredClone` already copies are unchanged. No new egress.
- `fix(adobe)`: a JSON-lossy entry in an array `decisionScopes` passed to `alloy("sendEvent")` (`NaN`, `Infinity`, `-Infinity`, a `Date`, an object whose `toJSON` returns a string, a boxed `String`) now reaches Alloy as given and is rejected, as in stock, instead of being rewritten to `null` or a string (071-42, R1; corrects 071-41 D3). Arrays of strings, `null`, `undefined` and holes, and Proxy arrays, are unchanged. No new egress.
- `fix(adobe)`: a function or Symbol entry (also nested) in an array `decisionScopes` passed to `alloy("sendEvent")` now rejects the call with `DataCloneError` before the hook runs, as stock's `arrayOf(string())` does (071-41, R1; 071-39 residual 2). Proxy arrays, `[undefined]` and holes still pass, and the request payload is unchanged. No new egress.
- `fix(adobe)`: a selected current-view redirect on a reserved scope now renders alone, as in stock (`onlyRenderThis`): the reserved box is no longer filled and no `proposition_display` exposure is sent for an html item beside it, and only the view loop navigates; a redirect-only reserved case now reports `renderAttempted` true instead of false (071-40, R3). Supersedes 071-33 G33-e. No new egress.
- `fix(adobe)`: a non-conforming top-level `decisionScopes`, `renderDecisions`, `documentUnloading` or `type` passed to `alloy("sendEvent")` now reaches Alloy and is rejected, as in stock (071-39, R2), instead of being dropped or coerced. `null`/`undefined` and valid values are unchanged; generic `push` cannot trigger a rejection. No new message, contract or egress. `xdm`/`data` validation and the hook-before-validation order stay out of scope.
- `fix(adobe)`: a validation-rejected named event no longer sets the page name a later link click reports as `activitymap.page` (071-38, R1), as in stock, which stores it only after validation. It reuses the ADR-0069 verdict; no new message, contract or egress. The window between enqueue and the verdict is the only part left open.
- `fix(adobe)`: a display (or other proposition) notification the page sends on a cold view cache, through `sendEvent` or the ruleset `collectEvent`, now makes the request carry stock's default personalization query (071-37, R-D(b); owner-accepted new egress). Warm, host-internal, `push` and `pushCritical` notifications are unchanged, and the query's answer is not rendered or returned. The recorded 064-20 S4 fixture is untouched; a live re-record that captures the cold request is pending (`test/fixtures/adobe-capture/s4-PENDING-RERECORD.md`).
- `fix(adobe)`: a grouped link click is now consumed only after Alloy validates the event that carries it (071-36, R-E; ADR-0069), as in stock. The chamber's `result` summary gains an additive `validationRejected` boolean (true only for Alloy's `Invalid sendEvent command options:` rejection). When it is true, the main thread restores the click it took for that event, so the next event carries it. Back-to-back named events, a newer click, `clear()` and any other failure keep today's behavior (click stays consumed); no new message type and no `core/` change. Residual: back-to-back events lose the click where stock gives it to the second event.
- `fix(adobe)`: the stock-shaped `alloy("sendEvent")` bridge now copies `personalization` with `structuredClone` (071-35, R-G of 071-26): a `Date` `decisionContext` reaches Alloy as a `Date`, `NaN`/`Infinity`/BigInt stay as given, and a function or Symbol flag, scope or surface rejects with `DataCloneError`. A non-object `personalization` and unknown top-level options (event field `unknownOptions`) now reach Alloy's validation and reject, as in stock. Values stock accepts that `structuredClone` cannot copy (Proxy, nested function) keep the previous JSON copy. `xdm` and `data` are unchanged.
- `fix(adobe)`: on a configured boot (`placements`, `reservedPlacements` or `onDecisions`), a direct `handle.sendEvent`, `push`, `pushCritical` (and composite fan-out) now renders, fills reserved boxes and reports exposure only with an explicit per-call `renderDecisions:true` (071-28, owner decision), as stock and the unconfigured boot (071-21) do. Omitted or `false` makes zero DOM mutations; the answer still reaches `onDecisions`. Compatibility: sites that relied on the old default must pass `renderDecisions:true`. This includes explicit-`false` direct calls: every `alloy-bridge` `sendEvent` without `true` and the martech `applyPropositions` path no longer fill reserved boxes or report exposure (bridge flag pass-through code unchanged). A reserved box left unfilled stays hidden until its prehide timeout (default 3000 ms), then keeps its reserved height; a later fill swaps visibly. Mis-wire diagnostics fire only on rendering calls. Site code that pushes non-`page_view` events on a raw `bootAlloy` handle stops filling and reporting exposure too. Unchanged: automatic capture (link click) and deliveries outside an event keep the boot default, `applyResponse`, renderless notifications (a direct renderless notification keeps the boot default, residual), consent, egress and the chamber. Real-browser (b4), replay-rig and hosted-pair tests that push flagless on a configured boot encode the old default and are not updated. No acceptance credit.
- `fix(eds)`: a redirect proposition item with content is now selected as "render only this" even when Airlock refuses its URL (071-27, N3 selection-only), as in stock: nothing else renders beside it. Behavior changes: a refused page-wide redirect before a followable one no longer lets the followable one navigate; a refused page-wide redirect no longer lets a current-view redirect navigate (closes the 071-23 residual); `[refused, followable]` redirect items in one proposition navigate nowhere; sibling items, other propositions, the named view and reserved boxes in the same answer do not render beside a refused redirect; a selected refused redirect emits only `redirect refused`; a named-scope proposition with a refused redirect stays whole data. The URL policy and refusal are unchanged and no new URL is followed. A refused redirect still reports `renderAttempted:false` (stock `true`); renderer-level paths (`applyPropositions`, `withViewDisplay`, `finishEvent`) keep followable-only selection. No acceptance credit.
- `fix(adobe)`: a notification-shaped `sendEvent` (display, interact, dismiss, trigger, suppressDisplay) now forwards the page's `personalization.decisionContext` to Alloy (071-26, R-D(a) of 071-24), so an invalid value (a string, number, boolean or array) rejects the call as in stock instead of being dropped. A valid value adds no query and no wire bytes. A pushed notification has no promise, so an invalid `decisionContext` there is silently dropped. Through the page-facing `alloy("sendEvent")` bridge, which JSON-clones `personalization`, a `Date` value reaches Alloy as a string and rejects (stock accepts it), and `NaN`, `Infinity` and functions pass (stock rejects them).
- `fix(adobe)`: the redirect navigation gate (064-32, still in review) waits for each pending push to finish on its own. The chamber posts its `result` and `fatal` behind the requests the event reserved (ADR-0066). A push is done when it settles, when the consent ring drops it, or on dispose. No request is credited to a push. The 250 ms cap stays as the backstop: a request parked at the consent seam sends nothing and releases the navigation at the cap.
- `fix(adobe)`: first-push query edge cases match stock 2.31.1 (064-32). A non-empty `personalization.surfaces` array queries even when stock drops every entry; an empty-string or `[null]` scope entry queries, and a non-string entry other than `null`, a non-array value or a repeated entry is rejected; an explicit `defaultPersonalizationEnabled: true` also makes a notification-shaped push a query by Alloy as in stock; a `decisioning.proposition*` push that passes scopes or surfaces is a query; a push called before an `applyResponse` runs cold even if the apply finishes first (for the host cache and the declared scopes, also with no placement scopes, and a failed apply does not warm it). This reverses 064-21: non-string surfaces are no longer dropped and repeated scopes are no longer deduped, both go to Alloy as given. Adopters: an earlier `applyResponse` spends the declared placement scopes. The owner approved correcting the slice's first criterion to match stock (a cache-only answer applies to empty or absent surfaces only). Round 5: a push called behind an unawaited `applyResponse` is sent before that apply's redirect display, as stock (amends the 064-29 gate), and a cold push that passes its own scopes also queries `__view__`. A redirect navigation now waits up to 250 ms for a pending push (best effort). Round 6: the wait covers a push already dequeued but not yet issued, so the redirect no longer drops it; the navigation order against stock after an awaited apply is not guaranteed and stock itself races. Round 7 (superseded by ADR-0066): a redirect navigation waits for the pending push's own request, so an identity request, another event type or the display's own request no longer releases it.
- `fix(adobe)`: the Alloy chamber shim posts `fetch` and `navigator.sendBeacon` calls to the bridge in the order the tag made them (bug 007). A Blob-bodied beacon was posted only after its async `Blob.text()` read, so a later `fetch` could overtake it; the shim now holds later posts behind a pending Blob read (no wait on network responses). Consent and egress policy are unchanged: the seal still decides at main dispatch. A failed read still posts the beacon (empty body) and releases later calls.
- `feat(adobe)`: stock Adobe consent path (ADR-0064, 064-30): `handle.setAdobeConsent`, `thirdPartyCookiesEnabled` boot option.
- `feat(adobe)`: the Airlock martech library (ADR-0065, 069-03, DONE with 069-05's real-Chromium display-flow proofs and reviews, after the owner accepted AC8 on 2026-11-23): `adapters/eds/martech.js` exports the `aem-martech` API (`initMartech`, `sendEvent`, `updateUserConsent`, `martechEager`/`Lazy`/`Delayed`, ...) plus `getAirlockHandle`, on the `bootAlloy` handle with no `window.alloy` and no ACDL; consent goes through `setAdobeConsent` only; `THIRD_PARTY_NOTICES.md` credits `adobe-rnd/aem-martech` (Apache-2.0).
- `feat(adobe)`: the `bootAlloy` handle returns what stock Alloy returns (ADR-0065, 069-01): `handle.sendEvent` resolves `{ propositions, decisions }`, `applyPropositions({ viewName })`, a settling `handle.setAdobeConsent`, and a shared `onBeforeEventSend` helper (a throwing hook rejects like stock). `applyPropositions({ viewName })` differs from stock 2.31.1, which is a no-op for the bare form: the difference is the handle and the library, which render the cached view, not the stock-shaped wrapper, which matches stock and renders nothing.
- `feat(adobe)`: Airlock's generic data layer and an opt-in `adobeDataLayer` migration proxy (ADR-0065, 069-02): `adapters/eds/martech-datalayer.js` (`createDataLayer`, O(1) `push`, lazy deep-merge `getState`, no page global by default, functions never executed, optional forward to core); no `core/` change.
- `fix(adobe)`: an opt-out in flight for a superseded consent update still forwards (064-34): the adapter keeps a registration generation per consent update until a request carrying its consent leaves (that generation and older ones are consumed; a failed, non-ok, body-rejected or host-timed-out request puts its own generation back, using the 068-04 `onTimeout` hook); adds a gating real-Chromium wire check in `browser-oracle`.
- `feat(adobe)`: the opt-out forward carries only the consent the page gave (064-33): the adapter registers the page's Adobe 2.0 object and the vector-shaped consent through `host.expectOptOutConsent`.
- The wrapped-SDK host calls the optional `caps.egress.onTimeout(req)` when its own timeout answers a still-pending dispatch (spec 068-04).
- The Alloy opt-out forward now checks the `consent` it carries: the host method `expectOptOutConsent` registers the expected value and anything else is held; a refusal held while pending is dropped, not parked (spec 068-03, ADR-0062 amendment).

## [0.8.0] — 2026-09-14 — MVP8 (Ad-Conversion Offloading)

The ad-conversion tags that carry ~two-thirds of the reference site's martech TBT are now rewired off-thread,
consent-gated, and parity-confirmed — plus the OneTrust consent-input driver the reference site's CMP needs. Scope is the
**page-load** ad-beacon family; the true conversion ping (enhanced-match) + console-level attribution are MVP9.

### Added

- **The Google Ads (AW) ad-conversion connector** (spec 044, MVP8): `connectors/google-ads/` reproduces the AW page-load
  `www.google.com/ccm/collect` remarketing beacon off-thread, carrying Consent Mode v2 (`gcs`/`gcd`/`npa`) + a read-only
  host-sourced `_gcl_au`→`auid` (never minted, §A5), parity-confirmed by the 038 harness. Under `ad_storage`-denied it
  holds at the seal and re-maps on grant (no cookieless AW send), via the connector's `holdOnDenied` opt-in (044-02).
- **The Floodlight (DoubleClick / DC) ad-conversion connector** (spec 046, MVP8): `connectors/floodlight/` reproduces
  DC's two page-load beacons off-thread — the query-delimited `www.google.com/ccm/collect` and the `;`-delimited
  matrix-path `ad.doubleclick.net/activity;src=…` (Floodlight-native `src`/`type`/`cat` + `auiddc`) — both carrying
  Consent Mode v2 + a read-only `_gcl_au`-derived linker (never minted), parity-confirmed by the 038 harness. Under
  `ad_storage`-denied both hold at the seal and re-map on grant (no cookieless DC send).
- **The OneTrust consent-input driver** (spec 047 / [ADR-0026](docs/decisions/adr-0026-onetrust-consent-input-source.md)):
  a host-neutral, zero-import pure leaf reading OneTrust's **resolved** surface (`OnetrustActiveGroups` — never
  `GetDomainData().Status`, which is configured-default) and mapping the site's groups → the `core/consent.js` vector via
  a host-provided `{ groupId: purpose[] }` map. Subscribes OneTrust's consent-CHANGE signal (`OnConsentChanged` /
  `OptanonWrapper`) → `setConsent`, so a mid-session accept flushes 045-held ad beacons (047-02).
- **Ad-connector boot wiring + `onetrust` as a `boot(config)` composite governance field** (spec 048 /
  [ADR-0027](docs/decisions/adr-0027-onetrust-composite-governance-field.md)): `bootGoogleAds` / `bootFloodlight` +
  declarative `{type:"google-ads"|"floodlight"}` config + composite membership, each hosted in an egress-confined worker
  chamber. `onetrust` is promoted to a top-level composite governance field wired to the `setConsent` fan-out (the
  composite is the SOLE subscriber by construction), so a mid-session OneTrust **accept flushes held Google Ads AND
  Floodlight beacons end-to-end through the real composite**.
- **Seal hold-until-granted + fan-out re-map** (spec 045 / [ADR-0023](docs/decisions/adr-0023-ad-pzn-egress-hold-until-consent.md),
  045-03 / [ADR-0024](docs/decisions/adr-0024-fanout-remap-per-beacon-key.md)): `holdOnDenied` buffers a denied-purpose
  beacon and re-maps it under the now-current consent on the grant edge; a per-beacon `EgressRequest.remapKey` lets a
  connector that fans one event out to N held beacons re-map **each** to its own form (the 1:1 seal could not); 1:1
  connectors are byte-unchanged.
- **Endpoint-ceiling matrix-URI granularity** (spec 046-02 / [ADR-0025](docs/decisions/adr-0025-endpoint-ceiling-matrix-prefix-match.md)):
  a declared `;`-matrix path opts into a segment-anchored prefix match (admitting a per-request path cachebuster); exact
  match preserved for every query-delimited endpoint.

### Changed

- **Manifest vocabulary is a single source of truth.** Each connector exports its `events` / `purposes.egress`
  vocabulary (`GA4_EVENTS`, `GOOGLE_ADS_EGRESS_PURPOSES`, …) as a frozen const the manifest AND `adapters/eds/index.js`
  share by reference — retiring the adapter's hand-maintained `*_MANIFEST_EVENTS` / `*_EGRESS_PURPOSES` mirror consts (a
  reference-identity guard test makes drift impossible).
- **`boot(config)` rejects unknown top-level config keys** (loud + actionable, surfacing the known set), matching the
  pinned schema's `additionalProperties:false` — and making the schema↔runtime governance-field cross-check two-sided.

### Fixed

- **A re-`boot()` no longer strands the composite's held OneTrust-gated beacons**
  ([ADR-0028](docs/decisions/adr-0028-onetrust-unsubscribe-reboot-safety.md)): `subscribeOnetrustConsentChanges` grows an
  idempotent, compare-and-clear `unsubscribe()` (a stable trampoline over a mutable active-handler slot), folded into
  `dispose()` — so a re-boot's new subscription takes the surface over without the prior teardown stranding it.

## [0.7.0] — 2026-09-11 — MVP7 (Pixel Parity & the Parity Harness)

### Added

- **The vendor-generic parity harness** (spec 038 / [ADR-0020](docs/decisions/adr-0020-parity-contract-anti-drift.md)):
  capture → replay → per-protocol semantic oracle → report, confirming a rewired tag reaches the vendor boundary with
  the same attribution-bearing fields its tag-manager container carried. Per-field gap ownership,
  drift-as-regression-guard, and hard-gap owner-re-decision are the enforced parity contract. Meta advanced-matching
  `ud[external_id]` **field-presence** parity is confirmed (038-04, via redact-both-sides); GA4 rides the same engine.
- **The generic pixel connector** (spec 026): one config-driven `createPixelConnector` interpreting a declarative
  `PixelVendorConfig` — Meta / LinkedIn / Bing as pure configs on the GET `/tr` wire shape, governed end-to-end.
  **Meta advanced matching** (026-04 / [ADR-0022](docs/decisions/adr-0022-pixel-advanced-matching-hashing.md)): the
  egress-confined worker normalizes + SHA-256-hashes `ud[external_id]` + `ud[em]`/`ph`/… eagerly and posts only the
  hash back to a main-thread hash-only cache; a dedicated `setIdentity`/`init` channel feeds raw PII to in-chamber
  hashing (bypassing `push()` governance by design, safe under egress confinement). Only hashes egress.
- **The GA4 gtag-protocol connector** (spec 039 / [ADR-0019](docs/decisions/adr-0019-ga4-gtag-protocol-connector.md)):
  an additive off-thread `/g/collect` connector carrying Consent-Mode `gcs`/`gcd` + `_ga_<stream>` session-state,
  coalescing same-context bursts into gtag's batched `/g/collect` POST (spec 040).
- **The GET-critical unload dispatcher** (spec 042): `createCriticalDispatcher`'s `requestMapper` GET path flushes a
  worker-mapped GET connector's ring tail at page teardown (pixel `/tr` + ga4-gtag `/g/collect`), retiring the
  `workerMappedGetEgress` drop-gate.

### Changed

- **`setIdentity(raw)`** — an additive, pixel-only method on the frozen stable core (ADR-0017 permits additive,
  non-breaking extensions), present only on an advanced-matching-capable pixel boot handle (Meta today); pinned in
  `test/contract-stability.test.js`.

**Distribution:** **`dist-v0.7.0`** — the git-subtree cut of the v0.7.0 runtime, byte-pinned to the `v0.7.0` source tag.

## [0.6.0] — 2026-09-07 — MVP6 (Stable Core & Validation Harness)

### Added

- **The stable-core API contract** (spec 037 / [ADR-0017](docs/decisions/adr-0017-airlock-1-0-api-contract.md)):
  the five contract surfaces (GA4 MP, `push()`, connector interface, capability API, seam drivers) + the adopter
  boot layer are **frozen and enforced** (`test/contract-stability.test.js`); the instrumentation-config schema
  stays an explicit experimental carve-out.
- **Distribution channel** (spec 031 / [ADR-0015](docs/decisions/adr-0015-distribution-git-subtree.md)):
  airlock ships as ready-to-serve built artifacts over **git subtree** (npm deferred as the future
  bundler-audience channel). `npm run build:dist` emits `dist/`; `npm run publish:dist -- --target <t>
  --release` publishes a dist-rooted `dist` branch + an **immutable `dist-vX.Y.Z` tag**
  (`VERSION` == the tag by construction). Consume/update with `git subtree add`/`pull …
  dist-vX.Y.Z --squash` (overwritten wholesale — never hand-edit the vendored tree). Proven
  end-to-end by `npm run rig:subtree` (install + update paths, on a clean EDS checkout, CWV preserved).
- **Release wiring:** `npm run release:dist` cuts the `dist-vX.Y.Z` tag for the current version, and a
  `postversion` hook runs it so `npm version X.Y.Z` cuts the distribution tag automatically.
- **Name-scoped cookie-grant hardening** (spec 035): default-deny name-scope + RFC-6265 name-validation on
  **both** halves of the live alloy cookie grant (the boot-seed read filter and the write-back sink), so a
  chamber granted `kndctr_`/`AMCV_`/`demdex` can neither read nor write outside its declared names.
- **Real-site validation harness** (spec 036): the CWV before/after harness (`rig/lh-live.mjs`) + the
  supported-subset smoke (`rig/subset-smoke.mjs`) + the run procedure
  ([docs/real-site-validation.md](docs/real-site-validation.md)). The live run is the operator's creds-gated
  step (carried to MVP9). `reserveSpace` eager pre-paint production wiring landed via `reservePersonalization`
  (spec 033-03), closing OQ13/018-h.

### Changed

- **1.0 redefined** ([ADR-0018](docs/decisions/adr-0018-reframe-onto-adoptable-one-point-oh.md), a reframe):
  1.0 now means *adoptable with confirmed parity* — a developer rewires a real intuit-class site's TBT-dominant
  generic vendor tags (GA4, Meta Pixel, Google Ads, Floodlight) onto airlock with vendor-boundary parity, cut at
  **MVP9** — **not** the API pin. ADR-0017's frozen surface is re-read as **"the stable core"** (contract
  unchanged). Release ladder re-scoped: MVP6 Stable Core → MVP7 Pixel Parity & the Parity Harness → MVP8
  Ad-Conversion Offloading → MVP9 Real-Site Rewire → **v1.0.0** (container translator post-1.0).

**Distribution:** **`dist-v0.6.0`** — the git-subtree cut of the v0.6.0 runtime (`eds.js` +
`reserve-personalization.js` + 5 worker siblings), byte-pinned to the `v0.6.0` source tag.

## [0.5.0] — 2026-09-03 — MVP5 (inspector + CWV scoreboard + RUM subsume)

- The **enforcement inspector** — why a beacon fired / held at the seal / was gated / stripped
  (spec 028); the before/after **CWV scoreboard** (spec 029); and airlock as the page's **governed
  RUM authority** + the page-side replace, no double-count (spec 030). A testbed proof, not a
  real-site rollout.

**Distribution:** **`dist-v0.5.0`** — the git-subtree cut of the v0.5.0 runtime, byte-identical to the
`v0.5.0` source tag (the distribution channel landed after v0.5.0, so v0.5.0 is cut retroactively).

## [0.4.0] — 2026-09-03 — MVP4 (the core AEM stack)

- GA4 + governed Adobe/**alloy** + the **`helix-rum`** connector — the core of an AEM/Adobe site,
  running off-thread behind the airlock.

## [0.3.0] — 2026-08-31 — MVP3 (secured I/O seams)

- Turned the declared least-privilege shape into **enforced** least-privilege: config-integrity
  enforcement, endpoint-ceiling enforcement, the purpose-vector **consent** gate, and payload governance.

## [0.2.0] — 2026-08-29 — MVP2 (the wrapped-SDK archetype)

- The second connector archetype: a stock vendor SDK (**alloy**) runs isolated in a chamber;
  concurrent-chamber mint coalescing.

## [0.1.0] — 2026-08-28 — MVP1 (the runtime + wire-protocol archetype)

- The off-main-thread, capability-secured runtime and the **wire-protocol** connector archetype
  (GA4 via the Measurement Protocol), CWV-safe by construction; hermetic + browser CI.
