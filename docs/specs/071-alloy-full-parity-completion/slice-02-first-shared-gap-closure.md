---
status: RECONCILED
frame_review: true
dependencies: [071-01]
last_verified: 2026-12-08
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

## Slice 071-02 — First shared-gap closure

**Goal:** Preserve measured zero document-root dimensions in the existing shared stock-context path
([WIRE-01 / SR-30.3](../../delivery/gap-register.md)). No new context group, field, or capability.

**DoR:**
- 071-01 is done. WIRE-01 places measurement collection in shared core.
- The [manifest](../../delivery/campaign-manifest.md) fixes the owned paths and local checks.
  Pinned source plus isolated regression evidence is enough to implement and review this
  one fix. Recorded stock evidence is still required for parity acceptance.

**Acceptance Criteria:**

1. **Keep the real measurement.** `core/stock-context.js` preserves numeric zero from
   `documentElement.clientWidth` and `clientHeight` independently, even when the window
   dimensions are positive. Nonzero measurements and the pre-existing fallback for
   an absent root or other falsy root values (`undefined`, `null`, `false`, `""`, `NaN`)
   stay unchanged, as do group selection and denylist behavior.
2. **Isolated regression.** Show red then green with a fake page object. The existing
   shim receives those same fields on `documentElement` and its existing `window`
   aliases. The existing EDS `onBeforeEventSend` context projection also preserves the
   zero in `xdm.environment.browserDetails`. Exercise both projections without production
   changes to either. No browser, SDK, network, new bridge or feature activation.
3. **Track verification separately.** Record the zero-dimension correction under
   WIRE-01 / SR-30.3 as implemented but unverified after review. The parent register
   rows do not change disposition. Only a scoped recorded stock request/response
   comparison that exercises the corrected case can advance parity acceptance. Local
   success is not stock equivalence and earns zero credit.

## Assumptions

- Pinned Alloy 2.31.1 source (`a175b806b3573d0c758ad6c8316c25f648500b56`),
  `packages/core/src/components/Context/injectEnvironment.js:15–34`, reads document-root
  client dimensions and includes values `>= 0`. Before the fix, Airlock used a
  truthy fallback; its existing shim maps the collected values back onto the document root.
- The legacy missing-root fallback is out of scope; the cited stock collector does not
  read `window.innerWidth` or `innerHeight`. The isolated regression checks the shared
  path, not behavior in the shipped stock bundle.
  No qualifying zero-dimension capture is known; keep the stock comparison pending.

### Verification

| Check | Result | Evidence |
|---|---|---|
| Zero dimensions on the pre-fix collector | Expected fail: 2 failed, 15 passed | Writer's test-first run on `c22d652e` with the initial regression: measured width was replaced by `1000` |
| Corrected collector and both existing projections | Pass: 69 tests across 3 files | Coordinator ran the [manifest command](../../delivery/campaign-manifest.md) on integrated code `6552858b`; zero, nonzero, legacy fallback and lazy reads covered |
| Scoped recorded stock comparison | Not run | No qualifying recorded comparison is known; zero parity credit |

**DoD:**
- [x] Implementation criteria pass and the manifest's isolated collector and shim suites are green.
- [x] Recorded stock comparison disposition is explicit; it may remain pending at implementation closeout, with zero parity credit.
- [x] Isolated tests cover the changed behavior and the preserved fallback. Show
      that the zero-dimension regression fails without the fix and passes with it.
      Preservation checks need not fail on the original code.
- [x] Reviewed by `reviewer` subagent. Reviewer prompt built by
      `review.py`.
- [x] Implementation review passed.
- [x] Deviation log produced under this slice heading.
- [x] Reconciliation sweep produced under this slice heading.
- [x] Reconciliation review passed.
- [x] No deferred design decision requires a refinement entry; recorded evidence is tracked in the gap register.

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

**Anti-horizontal-phasing check:** Existing consumers receive the real measured zero.
This fix is tracked separately from acceptance of its parent register rows.

### Deviation log (after reconciliation)

The original spec is preserved above. Implementation notes:

1. Production changes stayed in shared core. Both existing projections preserve zero
   without edits to the shim or EDS adapter. An integration correction retained lazy
   window fallback reads; the additional regression catches accidental eager reads.
2. The writer witnessed red; the coordinator ran all 69 targeted tests green on the
   integrated code. The both-zero assertion and getter control were kept as explicit
   checks. Legacy fallback and out-of-contract negative/non-numeric values were not
   changed to imitate stock.
3. Recorded stock proof remains pending. The [gap register](../../delivery/gap-register.md)
   and [scorecard](../../delivery/status.md) track this correction separately as
   implemented but unverified with zero parity credit. The implementation is reconciled;
   the slice stays `RECONCILED` so the spec board does not roll up full parity as `DONE`.

### Reconciliation sweep

| Artifact | Disposition | Rationale |
|----------|-------------|-----------|
| Project README, vision, architecture and primers | `no-op` | No new feature, boundary, public option, or parity claim. Spec 071 remains in progress. |
| Spec board | `updated` | Lifecycle board regenerated by `workflow.py`. |
| Delivery plan, manifest, gap register and delivery status | `updated` | Scoped implementation, evidence limits and frozen acceptance count remain aligned. The derived board owns slice state. |
| Inbox, refinement list, memory and ADR index | `no-op` | No new decision or reusable concept; the remaining evidence gap is in the register. |
