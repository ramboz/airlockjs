---
slice: 071-01 — Gap register
pass: compliance
verdict: needs-changes
reviewer: jig:reviewer
reviewed_at: 2026-12-08T19:15:19Z
prompt_source: review.py implementation 071-01 at 2665febf
---

VERDICT: needs-changes

REASONING:
The core register largely meets AC1 to AC3 and AC5. All 123 inventory rows map exactly once to 54 items. Every item has a placement, a reason, one owner and a regression test file, and all 20 named test files exist. The class subtotals (16/27/4/7) reconcile. The current-tally arithmetic adds up (320+33=353, 47+2=49, 304 = SR 206 + E 66 + S 32). The status line freezes 304 for review without claiming acceptance, and status.md matches that ("baseline pending", 0 accepted, adoption after reconciliation). This verdict rests on reading the docs only; I did not enumerate the 425 ID-table lines to independently check the 353 distinct IDs (UNINDEXED review; Scout was not used). The register is not ready to pass. The current header points proof stages to the wrong section and leaves most RT units unplaced. The crosswalk calls a pre-FT-3 commit its "current" index and still says the denominator is pending. The push and function-value notes still say questions are open that FT-3 closed. AC4's range-or-task alternative is met only formally.

SPECIFIC ISSUES:
- docs/delivery/gap-register.md:45-52 — The proof stages say they are "the batches already documented in 'Synthetic proof grouping'", but they use FT-2's suggested batches (see :1386-1388). The real grouping at :425-433 is lettered differently: (a) transport and consent, including RT-ORDER; (b) identity and cookies; (c) fake clock, which also holds E-28; (d) DOM; (e) component families. So the header's "(e) RT-ORDER" conflicts with the grouping's (a). The header also lists 14 RT units (E-05, E-07, E-14, E-19.x, S-05, S-07, S-14, S-17, S-20 to S-22, E-30, E-32) without placing most of them in any stage (a) to (e). Pick one batching scheme and place every RT unit and T-CFG in it.
- docs/specs/071-alloy-full-parity-completion/inventory-outcome-crosswalk.md:3-5 — The status still says "denominator still pending", and the note calls `f2ec50f5` the "current owner/index". The register's FT-3 pass is described as "from f2ec50f5", so the current membership (SR-17 and E-28 retired) comes after it. :231 repeats the stale "current" label.
- docs/specs/071-alloy-full-parity-completion/inventory-outcome-crosswalk.md:15-19 — The retired-parents list leaves out SR-17, E-28 and E-31, all of which are retired in the register (gap-register.md:37-41). Rows :58-60 still list SR-17, E-28 and E-31 with nothing marking them historical.
- docs/specs/071-alloy-full-parity-completion/push-subscription-contract-options.md:115-116 — "Count review still open: whether E-28's rethrow ... need separate IDs" contradicts the FT-3 resolution (E-28.1 to E-28.5, gap-register.md:87-93) and the frozen membership. :106-107 still treat E-28 as a single outcome.
- docs/specs/071-alloy-full-parity-completion/function-value-contract-options.md:126-127,139 — SR-22 is still "unread", and SR-17's helper effects are still "marked for characterization, not read". The register has since resolved SR-22.3 and enumerated SR-17.1 to SR-17.28 (gap-register.md:103-136), and nothing here marks the note as superseded.
- docs/delivery/gap-register.md:1294-1297 — A historical section still carries a bold "**Current tally:** 320 defined ... 273", plus a to-do ("whether E-28 needs separate ... outcomes") that FT-3 has since closed. The blanket disclaimer at :25-26 does not clearly override a heading that says "Current". Relabel it as historical. The same applies to "No total is frozen" and "No denominator is stated" at :461 and :475, and to the "(provisional, no denominator)" heading at :484.
- docs/delivery/gap-register.md:1573-1577 vs :19-20 — AC4 asks for either a completion range with confidence or a named bounded feasibility task. FT-3 is closed and "does not estimate closure", and no open task is named whose exit would produce a range. That meets AC4 only formally. Either name the bounded task (and its exit) that would produce a range, or record explicitly why the AC's alternative is satisfied.
- docs/delivery/gap-register.md:1589-1620 — There is no dated change-log entry for the 271→273 step (SR-03.4, E-31.1 and E-31.2 added, E-31 retired; :1279-1294). The register's own rule (:27-28) requires one for every membership change.

RECONCILIATION NOTES:
- The 304-ID membership is frozen "for 071-01 review" only. status.md correctly keeps Track 2 at "baseline pending" until reconciliation. The deviation log should state that the denominator is adopted only at RECONCILED.
- The register measures progress in outcome IDs (304) and keeps the 54 items as placement units. That differs from the item-level "rows" framing in AC1 to AC3. Record it, and record that per-outcome ownership comes from the parent item (for example, the SR-17.x and E-28.x tables have no owner column).
- "Retired or folded" (49) also covers folded aliases (E-23, E-24), trace-only units (E-08, E-09, E-38, S-11) and a retired child (S-04.2). The header calls these "29 parents", which is loose wording worth correcting.
- The 069-04 scope decision (spec assumption) went to batch 3 (:1536, :1563). Record it as a decision.
- The slice deviation log and reconciliation sweep are still template TODOs, and every DoD item is unchecked. That fits IN_PROGRESS but means nothing is complete yet.
