> Status: Draft. Live status for the Alloy delivery plan. The coordinator updates it; nothing else writes here.

# Delivery status

Last update: 2026-12-08 11:03 PT. Lifecycle state lives in the [spec board](../specs/README.md), not here. Reporting rules: [delivery plan](alloy-delivery-plan.md#reporting).

## Overall

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| baseline pending | yellow | Parity source and inventory reconciliation advanced; demo preflight remains held by owner | Parity needs count review, retained-evidence links and resolution of open product contracts; live proof still requires separate authority |

Rule: equal weight per active track, rounded down to a whole percent, tracks not yet admitted left out and marked. RAG follows the critical path. Changes to weights, scope or denominators are logged below.

## Track 1: Demo and value

Denominator (frozen): the 9 accepted acceptance criteria of [070-01](../specs/070-adobe-adopter-demo-value-experiment/slice-01-three-arm-journey.md) (6) and [070-02](../specs/070-adobe-adopter-demo-value-experiment/slice-02-reproduction-and-recommendation.md) (3). Start and checkpoints are recorded by the successor.

Started Dec 8 at 08:39 PT. Checkpoints at 17:00 PT: Dec 8 freeze, Dec 9 journey and measurement, Dec 10 reproduction and recommendation.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| 0% (0 of 9) | yellow | Offline fidelity preflight specified; no experiment outcomes accepted | Verify network isolation and satisfy slice readiness; bands and live authority remain separate |

| Milestone | Outcomes | State | Blocker | Evidence |
|---|---|---|---|---|
| Working personalization and analytics journey, with real vendor confirmation | 2 | blocked | Real confirmation requires fresh scoped live authority; offline planning continues | [Authority boundary](alloy-delivery-plan.md#pending-decisions) |
| Preregistered equivalent three-arm measurement | 4 | blocked | Owner chose to hold the offline preflight. Revisit when a verified isolated browser environment is available; runner readiness and approved bands are still required | [Day 1 freeze](../specs/070-adobe-adopter-demo-value-experiment/day-1-freeze.md), [preflight run card](../specs/070-adobe-adopter-demo-value-experiment/preflight-run-card.md) |
| Clean adopter reproduction and value decision | 3 | queued | Owner value decision at the end | |

## Track 2: Full Alloy parity completion

Denominator: **baseline pending.** It is the set of accepted required outcomes that slice [071-01](../specs/071-alloy-full-parity-completion/slice-01-gap-register.md) derives from the frozen [inventory](../specs/064-adobe-parity-inventory/spec.md) and contracts. Milestone groups come from that mapping, not from a guessed list. Until the register is reconciled, no number is shown.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| baseline pending | yellow | 123 inventory rows mapped; 273 candidate IDs, retained evidence linked, and Push and streaming obligations separated from their proposed mechanisms; no new parity outcomes accepted | 273 is not the denominator. Independent review must confirm completeness and identify any remaining count blockers |

| Milestone | Outcomes | State | Blocker | Evidence |
|---|---|---|---|---|
| Gap register reconciled, denominator frozen | n/a | in-progress | Inventory, pinned-source follow-ups and historical lineage are recorded. Grouped outcomes and the effect of open function-value, Push and streaming contracts on the count are under review | [Gap register](gap-register.md), [inventory crosswalk](../specs/071-alloy-full-parity-completion/inventory-outcome-crosswalk.md), [callbacks](../specs/071-alloy-full-parity-completion/function-value-contract-options.md), [Push](../specs/071-alloy-full-parity-completion/push-subscription-contract-options.md), [streaming](../specs/071-alloy-full-parity-completion/streaming-transport-feasibility.md) |
| Close remaining behavior and evidence gaps | pending | queued | Coordinator dispatches from the reviewed register once slice readiness and actual dependencies clear | [Closure order](campaign-manifest.md#what-can-start-now) |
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
