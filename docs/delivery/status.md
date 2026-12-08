> Status: Draft. Live status for the Alloy delivery plan. The coordinator updates it; nothing else writes here.

# Delivery status

Last update: not started (template, 2026-12-08). Evidence links go in the right-hand column, short and one per row. Lifecycle state lives in the [spec board](../specs/README.md), not here. Reporting rules: [delivery plan](alloy-delivery-plan.md#reporting).

## Overall

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| baseline pending | yellow | Plan committed, no work started | Coordinator launch, owner decisions listed in the plan |

Rule: equal weight per active track, rounded down to a whole percent, tracks not yet admitted left out and marked. RAG follows the critical path. Changes to weights, scope or denominators are logged below.

## Track 1: Demo and value

Denominator (frozen): the 9 accepted acceptance criteria of [070-01](../specs/070-adobe-adopter-demo-value-experiment/slice-01-three-arm-journey.md) (6) and [070-02](../specs/070-adobe-adopter-demo-value-experiment/slice-02-reproduction-and-recommendation.md) (3). Start and checkpoints are recorded by the successor.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| 0% of 9 | yellow | Not started | Day 1 freeze of contract, access, baseline and rules |

| Milestone | Outcomes | State | Blocker | Evidence |
|---|---|---|---|---|
| Working personalization and analytics journey, with real vendor confirmation | 2 | queued | | |
| Preregistered equivalent three-arm measurement | 4 | queued | | |
| Clean adopter reproduction and value decision | 3 | queued | Owner value decision at the end | |

## Track 2: Full Alloy parity completion

Denominator: **baseline pending.** It is the set of accepted required outcomes that slice [071-01](../specs/071-alloy-full-parity-completion/slice-01-gap-register.md) derives from the frozen [inventory](../specs/064-adobe-parity-inventory/spec.md) and contracts. Milestone groups come from that mapping, not from a guessed list. Until the register is reconciled, no number is shown.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| baseline pending | yellow | Not started | Gap register, first working day |

| Milestone | Outcomes | State | Blocker | Evidence |
|---|---|---|---|---|
| Gap register reconciled, denominator frozen | n/a | queued | | |
| Groups from the inventory | pending | queued | Needs the register | |

## Track 3: Next-library port trial

Denominator: frozen at trial admission from the agreed contract rows. Counted only after the owner value decision. Until then the track is **not admitted** and excluded from overall.

| Percent | RAG | Outcome | Next or blocker |
|---|---|---|---|
| not admitted | queued | Waiting by plan | Value decision, library choice |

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
