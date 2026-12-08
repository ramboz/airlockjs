---
status: REVIEWED
frame_review: true
dependencies: []
last_verified:
# arch_review: true  # set to true when this slice changes module
#                    # boundaries, public contracts, or architecture-
#                    # shaped concerns (triggers arch-review pass).
# design_review: true  # set true when this slice's fidelity must be a HARD
#                      # gate: extract the mockup's design values (colours,
#                      # spacing, sizes, layout rules) into this slice's ACs,
#                      # then wire a servo `design-eval` as the done-condition
#                      # (attest-only at REVIEWED; ADR-0014, ADR-0022,
#                      # ADR-0049).
# owner_review: true  # set true when the owner wants to try this slice
#                     # themselves (real device / real UI) before it is
#                     # reconciled: their check then runs with the review
#                     # batch at REVIEWED, not in the DoD after
#                     # RECONCILED. Set false when they were asked and
#                     # said no. Leave commented until they answer
#                     # (absent = not asked; jig asks on UI-related
#                     # slices). ADR-0069.
claimed_by: airlock-delivery-coordinator
---

<!-- jig self-defining vocabulary (soft, forward-only): expand each acronym on
     first use and link the term to docs/memory/glossary.md (or jig's lexicon).
     See docs/workflow.md "Self-defining vocabulary". -->

<!-- jig grounding (spec 064-02 / ADR-0020): ground factual claims about
     runnable surfaces by probe first (run it / read source) or a citation,
     else mark them as assumptions in the spec's `## Assumptions` section —
     never assert an unverified claim as fact. -->

## Slice 071-01 — Gap register

**Goal:** Every open row of the frozen parity inventory and every required pinned behavior has a classification, placement, reason, regression check and single owner in one register, and the baseline mapping of the 123-row inventory to accepted required outcomes is reconciled.

**DoR:**
- ✅ The pinned Alloy 2.31.1 input (the closeout and report inventory) is available.
- ✅ [Spec 064](../064-adobe-parity-inventory/spec.md) inventory and the closeout record exist. Closed 064-15, 064-16, 064-32 and bug 008 stay closed.

**Acceptance Criteria:**

1. **Complete.** Each open or non-clean inventory row appears once, or is marked as already tracked by a named spec or bug (no duplicates).
2. **Placed.** Each row names one of: shared runtime, shared wrapped-SDK host, Alloy connector, EDS adapter, tooling outside the runtime, plus the reason.
3. **Checkable.** Each row names its regression check and one owner. Live-only rows are held open with their blocker.
4. **Classified, with a path.** Each row is classified as implemented and proven, implemented and unproven, missing or incompatible, reusing accepted work. Classification alone neither proves nor forbids acceptance. The register adds the dependency critical path, bounded closure batches, and either an evidence-based completion range with confidence or a named bounded feasibility task.
5. **Frozen denominator.** The register defines the accepted required outcomes used by the delivery status percentages. Compared-clean counts and differential rows are not counted as accepted. Required behaviors in excluded or unclaimed areas (media, push, streaming) and live-only rows count as required outcomes.

## Assumptions

- The 123-row inventory plus the pinned contract's excluded or unclaimed areas (media, push, streaming) can be mapped to required behaviors in the first working day. Unverified; if not, the register names a bounded feasibility task instead.

### Behavioral rules (optional)

For stateful or role-dependent behavior, make the implicit outcomes checkable.
Omit this section when it adds no value, or link an existing contract instead of
restating it. Rule IDs do not encode precedence: surface conflicting rules/ACs
for explicit resolution. A demo does not override the owning ACs. When using an
external reference, name its authority and revision.

| Rule | Operation/control | Actor | State/precondition | Outcome | Rationale | AC |
|------|-------------------|-------|--------------------|---------|-----------|----|
| BR-1 | _TODO_ | _TODO_ | _TODO_ | _Allowed/blocked/hidden or concrete response_ | _Why_ | _Owning AC_ |

### Verification scenario (optional)

Use when a runtime journey helps verify the ACs; omit when existing tests already
give adequate evidence. Reuse existing test/browser/service tools, not a new
runner. CLI, service, and UI scenarios use the same evidence shape.

**Preconditions:** _Environment, fixtures, access, and safe test accounts; no secrets._

**Invocation:** _Reproducible command or tool steps._

**Preserved behavior:** _Existing journeys or negative paths that must not regress._

**Code revision / dirty-change identity:** _Revision tested; identify any uncommitted
changes, for example with a saved diff and its digest. Evidence references are
durable paths, not ephemeral chat claims._

| Step | AC | Expected | Observed | Outcome | Evidence |
|------|----|----------|----------|---------|----------|
| 1 | _AC_ | _Observable result_ | _Actual observation after execution_ | _not-run_ | _Log/assertion/screenshot reference_ |

Outcomes: `pass`, `fail`, `not-run`, or `environment-error`. Not-run or an
environment-error is not a pass. If a required AC needs runtime verification,
missing evidence leaves it unverified; do not declare completion from a build,
a proposed script, or an unavailable environment.

**DoD:**
- [ ] All ACs pass; full test suite green (no regressions).
- [ ] Implementer test coverage exercises each AC with at least one
      fixture. Edge cases listed in the slice are covered explicitly.
- [ ] Each new test has been shown to fail when its feature is removed —
      the test is capable of failing, not vacuously green (mutate the
      feature, watch the test go red, restore).
- [ ] Reviewed by `reviewer` subagent. Reviewer prompt built by
      `review.py`.
- [x] Implementation review passed.
- [ ] Deviation log produced under this slice heading.
- [ ] Reconciliation sweep produced under this slice heading.
- [ ] Reconciliation review passed.
- [ ] `docs/refinement-todo.md` updated if any decisions were
      deferred during implementation.

### For `kind: spike` slices

When the slice's frontmatter has `kind: spike`, the body carries four
extra labelled blocks alongside the standard Goal / DoR / AC / DoD
scaffolding. Spike slices are timeboxed investigation, not feature
work — they reduce an unknown before committing to a design.

```markdown
**Question:** _One sentence stating the open question. Set at DRAFT._

**Time-box:** _Explicit budget — e.g., "1 day", "4 hours". Set at DRAFT._

**Findings:** _Bullet evidence collected during the spike. Filled
during IN_PROGRESS._

**Outcome:** _One of: `ADR-NNNN created` / `spec NNN-NN unblocked` /
`abandoned (reason)`. Multiple outcomes separated by `;`
(e.g., `ADR-0007 created; spec 030-02 unblocked`). Set at DONE._
```

`spec_lint.py` validates the `kind:` enum (allowed values: `spike`,
`feature`) and soft-warns when a `kind: spike` slice is missing any of
the four labels. Mid-flight spikes legitimately have empty Findings /
Outcome, so this is a warning, not a hard error.

See `skills/spec-workflow/SKILL.md` (Spike slices subsection) and
`docs/spec-workflow/spidr-primer.md` for the always-nested rule (spike
slices live inside a real spec, never as standalone `docs/spikes/`
artifacts) and the abandoned-outcome manual-reshape failure mode.

### Close-out (post-DONE)

These items can only be ticked AFTER the final `RECONCILED → DONE`
transition. Slice-land's `check_dod` (slice 009-01) excludes them
from the count.

- [ ] `docs/specs/README.md` regenerated by `workflow.py status-board`.
      Notes column receives any load-bearing per-slice invariant
      (it's preserved across regen).
- [ ] Primer hygiene per spec 025-01 rule: **if this slice closes the
      spec** (all non-deferred slices DONE), check `CLAUDE.md`,
      `AGENTS.md`, and scaffold templates when present, then **compress**
      the spec's Active-specs entry — drop facts derivable from the
      spec dir + status board, migrate load-bearing per-slice
      invariants to the status board Notes column, keep at most a
      one-liner only for cross-cutting facts. If the spec is still
      in flight (other slices DRAFT / READY / IN_PROGRESS), leave
      the entry. If this slice introduces a new skill, add or
      update its row in the Skills table.

**Anti-horizontal-phasing check:** The register is the reviewed work list every later fix lane uses, and it fixes the progress denominator.

### Deviation log (after reconciliation)

The original spec is preserved above. Implementation notes:

1. The register uses two levels: 54 items for placement and ownership and 304 independently
   checkable outcome IDs for progress. Outcome IDs inherit the owner of their mapped item.
   DS-02 records a server-side setting, not a separate client outcome. The live Launch,
   Assurance and URL-destination outcomes remain required and blocked on access.
2. The count does not equate historical lineage, a test file, or a compared-clean row with
   current acceptance. Track 2 adopts 304 only after reconciliation; the numerator is zero.
3. The pinned inputs were obtained once under separate authority and kept out of the repo.
   Static source enumeration froze membership; FT-4 is the bounded schedule-feasibility
   alternative to a date or range. Neither runtime nor live proof ran in this slice.
4. Review corrections aligned the canonical count, proof batches and supporting notes.
   Batch 3 tracks 069-04; Push, streaming and function-value placements are provisional
   where their contracts are not approved. No contract or new authority was granted.

### Reconciliation sweep

Record the drift-prone surfaces checked during reconciliation. The transition
gate only requires this subsection to exist; the reconciliation reviewer judges
whether coverage and rationales are honest.

| Artifact | Disposition | Rationale |
|----------|-------------|-----------|
| `README.md`, product vision and primers | `no-op` | No public capability or product direction changed; spec 071 remains active. |
| `docs/specs/README.md` | `updated` | Regenerated for the slice transition; the aggregate spec remains in progress. |
| Architecture and decisions | `no-op` | The comparisons record gaps and design candidates, not accepted interfaces or changes to runtime boundaries. |
| Inbox, refinement and project memory | `no-op` | Open items and their revisit gates live in the register; no decision or closed record was revised. |
| Delivery status, crosswalk and feasibility notes | `updated` | Aligned membership, stock outcomes and proof locations. Activation of the parity score follows reconciliation. |
