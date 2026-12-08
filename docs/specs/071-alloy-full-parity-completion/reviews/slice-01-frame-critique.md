---
slice: 071-01 — Gap register
pass: frame-critique
verdict: pass
reviewer: scout-explore (Claude Opus 5.5)
reviewed_at: 2026-12-08T16:52:52Z
prompt_source: review.py frame-critique 071-01; targeted re-review at a7597e0; draft frame only
---

VERDICT: pass

REASONING:
The corrected register no longer rests on the assumption I flagged, that folding the 123 inventory rows gives a fixed count of every required pinned Alloy 2.31.1 behavior. The 54 items are now labelled an inventory-mapped subtotal, "not frozen, not a baseline and not a schedule input", and the denominator is explicitly pending (`docs/delivery/gap-register.md:3`, `:9-12`, `:214`). FT-1 (the task to list options, results, errors and callbacks from the pinned source) is honestly recorded as blocked on missing hash-verified material, with the smallest unblock named (`:57-69`). The clash with ADR-0061, the definition-of-done record, is held for an owner decision rather than settled quietly (`:71-82`, `:266-269`), so it can support DRAFT planning. As you asked, AC5 acceptance, the scope decision and implementation readiness stay unresolved; the register itself withholds all three (`:21-22`, `:260-264`, `:268-270`).

SPECIFIC ISSUES:
- **The flagged assumption is now handled honestly.** The register no longer treats the 54 inventory-mapped items as the denominator:
  - **Counting grain:** it proposes one grain, a "functionally verifiable behavior". Evidence records attach to units and are not counted as units. It admits the current 54 mix grains and are not final units (`:26-31`).
  - **Additions:** new findings go into a dated change-log entry. Anything outside the frozen scope is routed to the next version under ADR-0061 point 3 only after the owner resolves the conflict (`:32-35`).
  - **Estimates removed:** the percentage, the 0-of-54 ratio and the 6–10 week range are gone, and the change log records why (`:14-16`, `:260-264`, `:280-282`).
  - **No back-filling:** FT-1 did not fill the list from memory or from the inventory (`:68-69`).
- **Note, not blocking:** the slice text still states the old assumption, and these are left for the author to deal with at reconciliation or the AC5 decision:
  - AC5 is still titled **"Frozen denominator"** (`docs/specs/071-alloy-full-parity-completion/slice-01-gap-register.md:48`).
  - The day-one mapping assumption, still marked "Unverified", has now in effect failed: the register reports FT-1 blocked with no enumeration done. Its fallback, naming a bounded feasibility task, has fired, but the slice text was not updated (`:52`).
  - The DoR item that says the pinned input is available (`:39`) means the closeout and report inventory. It does not mean the 2.31.1 bundle or source that FT-1 needs, which the register says are not in this checkout (`docs/delivery/gap-register.md:62-65`). A reader could take it as the bundle being present.
  - None of this is a wrong frame for DRAFT planning, but AC5 cannot be accepted as written until it is renamed or the denominator is resolved.

Provenance: I read the corrected sections through Scout with `reread: true` (`docs/delivery/gap-register.md:1-84`, `:206-290`; slice `:34-53`). For the claim that this text matches `a7597e0` and source state `f8203a8f…`, I am relying on your `ensure_fresh` receipt, which I did not re-run. I did not reread ADR-0061 itself; the clause quoted at `:73-75` matches the lines I read earlier (`adr-0061…:45-46`). I did not re-check the 123-row map or the item rows (`:84-205`).
