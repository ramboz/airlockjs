---
slice: 071-01 — Gap register
pass: compliance
verdict: pass
reviewer: jig:reviewer
reviewed_at: 2026-12-08T19:19:26Z
prompt_source: review.py implementation 071-01 at 608add6a
---

VERDICT: pass

REASONING:
All five acceptance criteria are met in the current docs. The 123-row map lists each inventory row exactly once (C17+F6+H10+R27+A13+S14+DS36), and each of the 54 items has a class, a home, a reason, a regression file and one owner. The live-only rows A-11, A-13 and DS-12 are held open with the missing live grant as their blocker. There is now one authoritative proof table (gap-register.md:427-433). It places all 16 cases exactly once: 14 RT groups plus RT-ORDER and T-CFG, split 3/4/2/1/6 across batches (a) to (e). The FT-2 regressions are recorded as dependencies of those batches, not as other batches (:436-440, :1391-1394). FT-4 is a named, timeboxed task with an owner, inputs, output and a specific blocker, and it explicitly gives no invented range (:1579-1594). The register says "304 frozen for 071-01 review; 0 accepted" (:3, :28), status.md keeps Track 2 at "baseline pending" until reconciliation (status.md:33,37,73), and media, push and streaming stay counted as required. This was a static docs review only and is UNINDEXED: I did not use Scout. I did not re-count the 353 distinct IDs; I relied on the stated arithmetic (320+33=353, 47+2=49, 206+66+32=304), which is consistent.

SPECIFIC ISSUES:
- docs/delivery/gap-register.md:~446-450 — A garbled fragment: the sentence ending "network call)." is followed by "that need several assertions (E-04, E-27, …)", which has lost its start. The same "Counts" paragraph also still lists the retired parent labels E-19 and E-28 in its "14 RT" list, without the .x children the proof table uses. Editorial only; it does not change membership or placement.
- docs/delivery/gap-register.md:1302-1305 — This block is labelled "Historical tally … superseded", but it still contains to-dos that FT-3 has closed ("Review remaining tracker and subscriber public effects and whether E-28 needs separate … outcomes"). It should be cut or marked as resolved by FT-3. Minor.
- docs/delivery/gap-register.md:1591 — FT-4's output covers "1 to 5, proof batches a to e", but the closure plan says batch 6 (coordinator: applicability, identity, live) gates acceptance of everything (:1576-1577). The blocker row does name the live grant, but the output scope should either include batch 6 or say it is blocked. This does not affect AC4, which only requires a named bounded task.

RECONCILIATION NOTES:
- Progress is measured in outcome IDs (304: SR 206, E 66, S 32), while the 54 items remain the units for placement and ownership. Per-outcome ownership is inherited from the parent item; the SR-17.x and E-28.x tables have no owner column. Record this as a deviation from the row-level wording of AC1 to AC3.
- The 304 denominator is frozen for review only. Status Track 2 stays "baseline pending" and adopts the count only at 071-01 RECONCILED; the deviation log should say so.
- FT-4 is still open: no completion range exists, and the blocker is the missing STRM-01, PUSH-01 and function-value contracts plus the missing live grant. AC4 is met by the named task, not by an estimate.
- Earlier running totals (208 to 273) and "denominator pending" phrases are kept as history under one blanket header (:25-27) and per-section labels. FT-3 split E-28 into E-28.1 to E-28.5 and SR-17 into SR-17.1 to SR-17.28, and resolved SR-22.3; the crosswalk, push and function-value notes now agree with this.
