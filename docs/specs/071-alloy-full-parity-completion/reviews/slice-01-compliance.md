---
slice: 071-01 — Gap register
pass: compliance
verdict: needs-changes
reviewer: jig:reviewer
reviewed_at: 2026-12-08T19:06:43Z
prompt_source: review.py implementation 071-01 at f2ec50f5
---

VERDICT: needs-changes

REASONING:
The register is thorough. All 123 inventory rows map once to 54 items (gap-register.md:1349-1408). Each item has a class, a home layer, a reason, a regression test and an owner (gap-register.md:1287-1347). The three live-only holds (A-11, A-13, DS-12) stay required, with their blocker named. Media, Push, streaming and conversation stay required and are mapped to outcome IDs. The register also keeps the known stock obligations separate from how Airlock would deliver them. That separation is applied in the push, function-value and streaming count-gate sections. So AC1–AC3 are substantially met.

AC5 is not met: the register says outright that the denominator is "pending" and that no percentage is given. AC4 is only partly met. The critical path and the batches exist, but there is no completion range, and no time-boxed feasibility task is named in its place. Several summary sections also predate the later passes and now contradict the current 273-ID tally. This is a static docs deliverable, so no runtime tests apply. The slice is still IN_PROGRESS, and its deviation log and reconciliation sweep are still TODO, which is expected before reconciliation.

SPECIFIC ISSUES:
- docs/delivery/gap-register.md:3,9-22 — AC5 blocking. The header and Summary say "denominator pending" and "No percentage is stated". They still describe the register as 54 items and never mention the 273 active outcome IDs of record (gap-register.md:1180-1182). The AC requires the register to define the accepted required outcomes that the status percentages use. Smallest fix: declare the 273 active IDs, as defined by the reproducible rule at :818-821 plus the later sections, to be the frozen denominator. Record accepted = 0 (0 of 273). State that compared-clean and differential evidence does not count as accepted. State that any later addition must be a dated change-log entry, which the Additions rule at :38-39 already requires.
- docs/delivery/gap-register.md:~1027-1030 vs :1186-1188 — The register contradicts itself. The "Unresolved contract shape (blocks freezing)" row says function values, STRM-01 and PUSH-01 block the freeze. Yet :1186-1188, push-subscription-contract-options.md:108-110 and streaming-transport-feasibility.md:333-338 all say the mechanism does not change membership. The genuinely open membership questions are narrower: E-28 re-entry splitting, SR-17 per-helper effects, and SR-22.3 filterClickProperties. Fix: reword the row to say these mechanisms affect proof, not count. Carry the narrow membership questions as named dated amendments rather than freeze blockers.
- docs/delivery/gap-register.md:1463-1468 — AC4 blocking. The Completion estimate says "None" and gives no named bounded feasibility task. It also still lists "the FT-2 feature feasibility assessment" as a prerequisite, but the FT-2 addendum is already written at :1209-1285. Smallest fix: either give an evidence-based range with a confidence level, or name one feasibility task with a time-box, inputs and an exit condition. Example: an FT-3 residual-membership check covering E-28, SR-17 helpers and SR-22.3, whose output is a range.
- docs/delivery/gap-register.md:1206 and :1450-1461 — Stale text. :1206 still cites the success-result groups as "SR-01..SR-34", but later passes added SR-35 to SR-41. The closure plan batches refer only to items. That is acceptable, but no batch or critical-path statement covers the per-ID proof sets (14 RT units, RT-ORDER, T-CFG).
- docs/specs/071-alloy-full-parity-completion/inventory-outcome-crosswalk.md:3-26,43,157-166 — The crosswalk does not match the current register. It is "read from 7b1978f3" and limited to SR-01..SR-34. It links parents the register has since retired (SR-02, SR-11, SR-14, SR-30). It marks WIRE-03 "none evidenced", although the register maps R-17 to SR-30.5 (gap-register.md:1024-1025). It marks LAUNCH-01 and DSM-02 "none evidenced", although SR-39 and SR-40 now exist (:1012-1013). Fix: refresh the crosswalk to the current ID set, or mark it superseded by the register's sections at :1002-1188.
- docs/delivery/gap-register.md:1395-1397 — Datastream items are placed in `tools` (DSL-01, DSP-01, DSG-*). The placement and its reason are given, which satisfies AC2. It is worth stating explicitly that "tools" means proof tooling for server-side behavior, not where those outcomes would be implemented.

RECONCILIATION NOTES:
- The register shipped two counting grains: the 54 items used for placement and owners, and the 273 outcome IDs used for the count. The spec envisioned one register. The deviation log should record this and say which grain feeds the delivery status percentages.
- The owner-approved one-time asset fetch (gap-register.md:65-79) used vendor inputs held in private custody. The spec did not foresee this, so it should be logged as a deviation. Third-party evidence is labelled UNINDEXED in the register. I relied only on its static claims and checked none of them against the pinned source.
- The slice's own Assumption (first-working-day mapping, or else a named bounded feasibility task) was not met. The mapping ran through many iterations on the same day, and no feasibility task was named. Log it.
- 069-04 is assigned to batch 3 (gap-register.md:1427). The spec Assumptions left that scope decision to the register, which has now made it. Record it.
- I did not run Scout impact, review or affected-test analysis on this repository, so those results are unknown rather than clear. My findings come from reading the source directly.
