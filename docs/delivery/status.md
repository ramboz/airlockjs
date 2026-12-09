> Status: Draft. Live status for the Alloy delivery plan. The coordinator updates it; nothing else writes here.

# Delivery status

Last update: 2026-12-09, SR-09 source cleared at `6541248c`; docs rechecks at `4f0bd608` and `bfa708f6` returned NEEDS-CHANGES; one owner-authorized docs correction followed, recheck pending. Lifecycle state lives in the [spec board](../specs/README.md), not here. Reporting rules: [delivery plan](alloy-delivery-plan.md#reporting).

## Overall

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| 0% | yellow (in progress) | The adopter smoke and targeted stock checks finished. Parity implementations through SR-09 grouped emission, governed image loads, ID-sync admissions and the dataset option are implemented but unverified against stock, with SDK-free regression evidence. No required product outcomes accepted | Next executable: the final SR-09 reconciliation of 071-12 and 071-13, then coordinator-guarded publication (see the readiness section in the frontier note). Formal preflight and environment work are paused; the owner declined the exact Linux tool downloads. Measurement and release evidence stay gated |

Rule: equal weight per active track, rounded down to a whole percent, tracks not yet admitted left out and marked. RAG follows the critical path. Changes to weights, scope or denominators are logged below.

## Track 1: Demo and value

Denominator (frozen): the 9 accepted acceptance criteria of [070-01](../specs/070-adobe-adopter-demo-value-experiment/slice-01-three-arm-journey.md) (6) and [070-02](../specs/070-adobe-adopter-demo-value-experiment/slice-02-reproduction-and-recommendation.md) (3). Start and checkpoints are recorded by the successor.

Started Dec 8 at 08:39 PT. Checkpoints at 17:00 PT: Dec 8 freeze, Dec 9 journey and measurement, Dec 10 reproduction and recommendation.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| 0% (0 of 9) | yellow (in progress) | Contained adopter smoke and runner authoring review passed; committed preflight fixture verified offline; no experiment outcomes accepted | Formal preflight needs exact tools inside verified isolation, independently locked build outputs and separate admission. Live confirmation stays separately gated |

| Milestone | Outcomes | State | Blocker | Evidence |
|---|---|---|---|---|
| Exercise current adopter display and page view with local fixtures | n/a | done (smoke only) | One synthetic load per arm on the cached toolchain; no acceptance credit | [Contained adopter smoke](remaining-frontier.md#contained-adopter-smoke) |
| Prepare and implement the offline preflight runner | n/a | done (authoring only) | Independent reviews passed and evidence reconciled; no formal browser run or acceptance credit | [Runner slice](../specs/070-adobe-adopter-demo-value-experiment/slice-03-offline-preflight-runner.md), [preflight run card](../specs/070-adobe-adopter-demo-value-experiment/preflight-run-card.md) |
| Check the checkout and committed fixture before formal preflight | n/a | done (SDK-free input check only) | The check verifies the commit and fixture and emits a receipt with no launch authority. Release build inputs remain gated | [Input provenance handoff](../specs/070-adobe-adopter-demo-value-experiment/preflight-run-card.md#129-input-provenance-handoff), [070-04](../specs/070-adobe-adopter-demo-value-experiment/slice-04-preflight-input-check.md) |
| Working personalization and analytics journey, with real vendor confirmation | 2 | blocked | Real confirmation requires fresh scoped live authority | [Authority boundary](alloy-delivery-plan.md#pending-decisions) |
| Preregistered equivalent three-arm measurement | 4 | blocked | Formal preflight needs the freeze, verified containment with locked tools and separate admission. Measurement also needs approved bands | [Day 1 freeze](../specs/070-adobe-adopter-demo-value-experiment/day-1-freeze.md), [preflight run card](../specs/070-adobe-adopter-demo-value-experiment/preflight-run-card.md) |
| Clean adopter reproduction and value decision | 3 | queued | Owner value decision at the end | |

## Track 2: Full Alloy parity completion

Denominator (frozen): **304 required outcomes** in the [gap register](gap-register.md), reviewed and reconciled by [071-01](../specs/071-alloy-full-parity-completion/slice-01-gap-register.md). Compared-clean, differential and historical lineage do not establish acceptance on the applicable build.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| 0% (0 of 304) | red (acceptance blocked) | Register and configuration characterization complete. Reviewed implementations (viewport, orientation, diagnostics, click grouping, dataset option, governed images, ID-sync admissions, SR-09 grouping) are implemented but still lack qualifying stock comparisons | Next executable: read-only SR-09 replay and explicit-empty screening (adapter-only; a new bridge, API shape or storage retires it). The replay part became 071-13 (REVIEWED at `6541248c`, unpublished); explicit `[]` filters stay held as C4. Recorded stock evidence, contract decisions (function values, explicit `[]`) and live authority remain required for the rest |

| Milestone | Outcomes | State | Blocker | Evidence |
|---|---|---|---|---|
| Gap register reconciled, denominator frozen | n/a | done | No product acceptance implied | [Gap register](gap-register.md), [reconciliation review](../specs/071-alloy-full-parity-completion/reviews/slice-01-reconciliation.md) |
| Locate the configuration drop | n/a | done | The host init configuration drops all three settings. Independent reviews cleared. No options were enabled and no parity proof was accepted | [Configuration characterization](../specs/071-alloy-full-parity-completion/slice-03-config-forwarding-proof.md) |
| Preserve measured zero viewport dimensions | WIRE-01 / SR-30.3 (partial) | done (implementation only) | Implemented but unverified against stock; no parity credit | [071-02](../specs/071-alloy-full-parity-completion/slice-02-first-shared-gap-closure.md) |
| Prepare viewport stock comparison | n/a | done (preparation only) | No retained zero-dimension recording; local-fixture authority does not cover this held comparison | [Run card](viewport-stock-comparison-plan.md) |
| Run qualifying viewport comparison | WIRE-01 / SR-30.3 (partial) | blocked | Owner held for real-page evidence; no qualifying recording, replay selector or execution authority | [Run card](viewport-stock-comparison-plan.md) |
| Select next bounded shared-core fix | n/a | done | Device orientation selected; frame review cleared | [071-04](../specs/071-alloy-full-parity-completion/slice-04-device-orientation-fallback.md) |
| Correct missing device orientation | WIRE-01 / SR-30.2 (partial) | done (implementation only) | Implemented but unverified against stock; no parity credit | [071-04](../specs/071-alloy-full-parity-completion/slice-04-device-orientation-fallback.md) |
| Isolate a failing egress diagnostic callback | NET-01/C7 (partial) | done (implementation only) | Implemented but unverified against stock; no parity credit | [071-05](../specs/071-alloy-full-parity-completion/slice-05-egress-diagnostic-isolation.md) |
| Identify ready work across existing proof batches | n/a | done (readiness map) | Implementation and proof candidates advance separately | [Remaining frontier](remaining-frontier.md) |
| Restore the browser label in the existing hook projection | WIRE-01 / SR-30.3 (partial) | done (implementation only) | Reviewed, no recorded stock comparison | [071-06](../specs/071-alloy-full-parity-completion/slice-06-hook-environment-projection.md) |
| Verify adapter apex-probe control | S-05 (Airlock side only) | done (isolated proof only) | Fake jar verifies suffix order, cleanup and worker init. The separate browser check did not establish mirror visibility | [Frontier group (c)](remaining-frontier.md#proof-groups-a-to-e) |
| Check recorded egress-pair field paths | EVID-01 / capture state S13 | done (reference check only) | One body-bearing response pair; no value comparison or stock credit | [Remaining frontier](remaining-frontier.md#closure-batches-1-to-6) |
| Verify containment and exercise local fixture comparisons | Proof groups (a)–(c), capture state S11 | done (local evidence only) | Recorded replay and synthetic observations used a cached toolchain, not the release oracle. E-07 did not reach the pending-promise branch | [Contained receipt](remaining-frontier.md#contained-local-fixture-verification-2026-12-08) |
| Prepare tracker-helper contract decision | SR-17 (partial) | done (static preparation only) | Reviewed reuse/hold note; no implementation contract or acceptance | [Function-value options](../specs/071-alloy-full-parity-completion/function-value-contract-options.md) |
| Prove configuration forwarding and lifecycle | n/a | blocked | Positive T-CFG needs a separately admitted forwarding change. The E-07 configure-promise branch remains untested and its attempt cap is spent | [Proof group (a)](remaining-frontier.md#proof-groups-a-to-e) |
| Characterize stock `sendEvent.datasetId` | SR-04 override route | done (stock-only check) | Stock maps the ID to the event dataset override; no Airlock acceptance credit | [Contained stock check](remaining-frontier.md#contained-stock-datasetid-check) |
| Honor `sendEvent.datasetId` only | SR-04 override route (partial) | done (implementation only) | The option reaches Alloy's command; generic pushes and page-supplied `edgeConfigOverrides` do not gain dataset routing. No qualifying comparison | [Owner decision and scope](campaign-manifest.md#items) |
| Document the existing page-side event filter | CB-01 / SR-21 | done (adopter guidance only) | No new API or bundle change. Filtering on the SDK-finalized event remains open | [Adopter guidance](../releases/adobe-compatibility.md#4-repeatable-adoption-and-performance-proof) |
| Characterize stock click-filter dispatch | SR-22/SR-23 | done (stock-only check) | Confirmed one validator-only case plus legacy fallback, modern precedence and cancellation. Airlock's collector queues clicks directly; the stock test ran with grouping disabled. Any parity implementation must account for grouping and preserve Target interactions | [Contained stock click check](remaining-frontier.md#contained-stock-click-filter-check) |
| Honor explicitly configured filters with grouping off | SR-22/SR-23 (partial) | done (implementation only) | Configured Alloy adapter keeps the Target interaction after filter cancellation. Grouping, storage and qualifying comparison remain open | [071-07](../specs/071-alloy-full-parity-completion/slice-07-ungrouped-activity-filters.md) |
| Opt-in transient same-page click grouping | SR-26.5 (transient only), SR-22/SR-23 in grouped mode | done (implementation only) | With literal `clickCollection.eventGroupingEnabled: true`, an eligible same-host internal link is held in one per-handle in-memory snapshot and merged once into the next named event; Target stays in the immediate click event. Default off is unchanged; `initMartech` owned handles forward the opt-in. Session persistence (`sessionStorageEnabled`, a `clickData` storage decision) and a qualifying stock comparison remain open; non-link activity-map grouping is 071-09. No parity credit | [071-08](../specs/071-alloy-full-parity-completion/slice-08-transient-click-grouping.md) |
| Group activity-map-only clicks | SR-26.5 (transient only) | done (implementation only) | Under the same opt-in, a click whose filtered properties are valid activity-map data but not a valid link is held in the same in-memory snapshot. Its `data` alone is merged once into the next named event; nothing is sent for the click, and Target stays immediate. With the opt-in `minimalXdm`, `web.webInteraction` is never sent (067-08 contract). The writer skipped frame approval and has no red-only commit; red was reproduced independently. Persistence and a qualifying stock comparison remain open. No parity credit | [071-09](../specs/071-alloy-full-parity-completion/slice-09-activity-map-grouping.md) |
| Persist click grouping in sessionStorage | SR-26.5 (session half) | done (implementation only) | With literal `clickCollection.sessionStorageEnabled: true` and `eventGroupingEnabled: true`, the grouping snapshot is also kept in page sessionStorage under `com.adobe.alloy.<orgId>clickData` (stock save, recall and post-recall overwrite). Read and write only while `analytics_storage` consent is open; revocation removes the key; narrowing can disable it; dispose stops access. The chamber never seeds or writes the key. Red witnessed at `96f79f17` and `4507bba5`; independent review failed once on revocation and passed after the fix. Qualifying stock comparison remains open. No parity credit | [071-10](../specs/071-alloy-full-parity-completion/slice-10-click-session-persistence.md) |
| Forward the supported filters from `initMartech` | SR-22/SR-23 (adopter entry only) | done (implementation only) | Filters apply to handles the library creates. Supplied handles keep their creation-time options. Red witnessed at `ac299e39` and `c47d8abb`; `509a1669` passed 193 SDK-free tests, scoped lint and focused independent review | [Adopter guidance](../releases/adobe-compatibility.md#4-repeatable-adoption-and-performance-proof) |
| Governed image loads for chamber IMG | SR-40 / DS-12 (partial) | done (implementation only) | Synthetic proof only. S9-04 `activation:push` is unrecorded; live confirmation needs authority and a recording. No parity credit | [DS-12 receipt](remaining-frontier.md#ds-12--sr-40-governed-image-bridge-2026-12-08-base-255ed8da) |
| Admit recorded ID-sync destinations (Everest cm/dd, Demdex dpm) | DS-30 (partial) | done (implementation only) | cm/dd passes the contained C157 fixture check; dpm is unit and seam tested only (neither replay arm emits it). Not live, no parity credit | [DS-30 receipt](remaining-frontier.md#ds-30-recorded-cmdd-id-sync-stock-default-entry-2026-12-09-base-e6eb13d5) |
| Group SR-09 ruleset emission | SR-09.1 (partial) | done (implementation only) | One callback per emission with all surviving propositions; independently reviewed, coordinator-validated. No stock comparison. Replay, explicit-empty semantics, zero-survivor callback, return shape and `collectEvent` were open at 071-11 closure. Since then 071-12/13 implemented the zero-survivor callback, same-handle replay and delivery of truly empty producer emissions (REVIEWED at `6541248c`, unpublished, no acceptance; see the closure row below). Explicit `[]` filter semantics (C4), return shape and `collectEvent` (C5) stay held. An empty producer emission is not an explicit `[]` filter. The red commit preceded slice authorization (recorded) | [071-11](../specs/071-alloy-full-parity-completion/slice-11-sr09-grouped-ruleset-emission.md) |
| Accept Assurance client ID persistence | S-07 | blocked | Both arms reused their ID in the contained synthetic check; release-applicable recorded evidence is still missing | [Proof group (c)](remaining-frontier.md#proof-groups-a-to-e) |
| Close remaining behavior and evidence gaps | pending | blocked | SR-09 zero-survivor, empty-emission and replay source is implemented and locally validated at `6541248c` (unpublished; 54 SR-09 and 214 combined tests pass) after one owner-approved bounded repair. Independent compliance PASS for 071-12 and 071-13 and a combined craft PASS; both slices REVIEWED. Final reconciliation and publication are pending, and the slices publish together or not at all. Fresh combined reconciliation at `4f0bd608` returned NEEDS-CHANGES (historical, kept in Git and in the 071-12 and 071-13 reconciliation reviews, 2026-12-09). One batched docs correction followed under front-door guidance: the campaign register `docs/delivery/gap-register.md` SR-09.1 and SR-09.4 got dated source-fact notes, both sweeps now name that register, the frontier open list drops snapshot iteration and nested sharing (stock-retained), the options note labels the sharing intentional and stock-retained, and the nonblocking notes are fixed. One docs reconciliation recheck is pending; if it fails, stop without a loop. Both slices stay REVIEWED, not RECONCILED or DONE, and stay held from publication. The stop honors the owner exception's terms and does not claim the original three-attempt rule triggered. The one authorized docs recheck at `bfa708f6` returned NEEDS-CHANGES for both slices (envelope recorded in the reconciliation reviews, 2026-12-09), with the earlier `4f0bd608` result kept below it. Open findings at `bfa708f6`, left unfixed by the `430c4f7c` stop record: `status.md:70` wrongly says explicit-empty semantics (C4) is implemented (only empty producer emissions are; C4 stays held); `campaign-manifest.md:102` still lists shared item objects as a held difference; `function-value-contract-options.md:47` calls the sharing a remaining stock difference and also not one; `gap-register.md:717` SR-09.1 status cell has duplicated text; the 071-13 heading-date correction needs a deviation-log disclosure. That record stopped the lane: no further correction or review loop, no publication, both slices REVIEWED, not RECONCILED or DONE. The owner then approved one more documentation-only correction by a fresh writer and one independent recheck (summary record `sr09-docs-closeout-owner-approval.json`, sha256 `a47a2ab3`, a faithful summary of a native ask_user answer, not a native event export, and not a reset). That correction addresses the five findings above with product and test bytes unchanged from `6541248c`. The recheck is PENDING; if it fails, the lane stops again with no further correction. Both slices stay REVIEWED, not RECONCILED or DONE, and held from publication. Not reconciled, not done, no parity credit. Every other batch stays queued on its named evidence, contract or authority gate | [Closure order](campaign-manifest.md#what-can-start-now) |
| Prove required live-only outcomes | pending | blocked | Fresh live authority unavailable; required outcomes stay in scope | [Full parity cutline](../releases/alloy-full-parity-completion.md#split) |

## Track 3: Next-library port trial

Denominator: frozen at trial admission from the agreed contract rows. Counted only after the owner value decision. Until then the track is **not admitted** and excluded from overall.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| not admitted | green (queued) | Waiting by plan | Value decision, library choice |

| Milestone | Outcomes | State | Blocker | Evidence |
|---|---|---|---|---|
| Contract | pending | queued | Library choice | |
| Shared capabilities | pending | queued | | |
| Full journey | pending | queued | | |
| Independent timed reproduction | pending | queued | | |

States: done, in-progress, queued, blocked (with the blocker in one line). Show changed rows in updates; keep the full one-level view here. No lower tree.

## Change log

| Date | Change | Reason |
|---|---|---|
| 2026-12-08 | Template created, no numbers | Baselines not reconciled |
| 2026-12-08 | Track 1 denominator set to 9 ACs (070-01: 6, 070-02: 3) before any work | Added real vendor confirmation and preregistration ACs; denominator was 7 and no work had started |
| 2026-12-08 | Demo freeze and parity map admitted from the same plan revision | Independent Day 1 work; no change to scope, weights or denominators |
| 2026-12-08 | Day 1 draft frames passed review; pinned inputs and proof are unresolved | No change to scope, weights or denominators; both lanes remain blocked before outcomes can be accepted |
| 2026-12-08 | One-time pinned input fetch verified; read-only preflight and enumeration started | File digests and upstream source revision match; no runtime or live evidence produced |
| 2026-12-08 | Placement moved to coordinator dispatch, not an ADR gate | Owner declined the draft as an orchestration decision. Product contract and evidence gates are unchanged. |
| 2026-12-08 | Owner held the offline demo preflight | Revisit with a verified isolated environment and separate execution authority. Demo remains in scope; parity work continues. |
| 2026-12-08 | 304 outcomes frozen in the parity register for review; scorecard still pending | FT-3 closed the static membership questions without changing scope. Adopt this count when 071-01 reconciles. |
| 2026-12-08 | Track 2 adopted 304 required outcomes at 071-01 reconciliation | Independent compliance, craft and reconciliation passed. Both active tracks have zero accepted outcomes; equal weighting is unchanged. |
| 2026-12-08 | Local-fixture grant exercised, including the bounded adopter smoke | The old offline hold no longer applies to that work. Formal demo and real-page viewport gates remain. No change to acceptance counts. |
| 2026-12-09 | Added governed image, DS-30 ID-sync and 071-11 SR-09 grouping rows; refreshed the date | Reconciles published receipts. 304 required and 0 accepted are unchanged; no weight, scope or denominator change |
