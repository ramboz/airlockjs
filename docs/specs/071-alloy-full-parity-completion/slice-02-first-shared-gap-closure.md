---
status: IN_PROGRESS
frame_review: true
dependencies: [071-01]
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
  client dimensions and includes values `>= 0`. Airlock's collector currently uses a
  truthy fallback; its existing shim maps the collected values back onto the document root.
- The legacy missing-root fallback is out of scope; the cited stock collector does not
  read `window.innerWidth` or `innerHeight`. The isolated regression checks the shared
  path, not behavior in the shipped stock bundle.
  No qualifying zero-dimension capture is known; keep the stock comparison pending.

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
- [ ] Implementation criteria pass and the manifest's isolated collector and shim suites are green.
- [ ] Recorded stock comparison disposition is explicit; it may remain pending at implementation closeout, with zero parity credit.
- [ ] Implementer test coverage exercises each AC with at least one
      fixture. Edge cases listed in the slice are covered explicitly.
- [ ] Each new test has been shown to fail when its feature is removed —
      the test is capable of failing, not vacuously green (mutate the
      feature, watch the test go red, restore).
- [ ] Reviewed by `reviewer` subagent. Reviewer prompt built by
      `review.py`.
- [ ] Implementation review passed.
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

**Anti-horizontal-phasing check:** Existing consumers receive the real measured zero.
This fix is tracked separately from acceptance of its parent register rows.

### Deviation log (after reconciliation)

The original spec is preserved above. Implementation notes:

_TODO: numbered sections covering deviations from the planned shape,
reviewer findings folded back in, doc updates, plan adherence._

### Reconciliation sweep

Record the drift-prone surfaces checked during reconciliation. The transition
gate only requires this subsection to exist; the reconciliation reviewer judges
whether coverage and rationales are honest.

| Artifact | Disposition | Rationale |
|----------|-------------|-----------|
| `README.md` | `no-op` | _TODO: why this slice did not affect the project front door, or summarize the update._ |
| `docs/specs/README.md` | `updated` | _TODO: regenerated by `workflow.py status-board`, or explain why deferred._ |
| `docs/product-vision.md` | `no-op` | _TODO: checked for behavior / scope drift._ |
| `docs/architecture.md` | `no-op` | _TODO: checked for module-boundary / public-contract drift._ |
| Primer surfaces: `CLAUDE.md` / `AGENTS.md` / scaffold templates | `no-op` | _TODO: primer hygiene checked; note compression or template updates if any._ |
| `docs/inbox.md` | `no-op` | _TODO: checked for items resolved by this slice._ |
| `docs/refinement-todo.md` | `no-op` | _TODO: checked for resolved items or new deferred decisions._ |
| `docs/memory/**` | `no-op` | _TODO: note memory-sync result or why nothing was worth capturing._ |
| `docs/decisions/README.md` / ADR index | `no-op` | _TODO: use `updated` when the slice touched ADRs; otherwise mark checked._ |
| Additional live prose / generated templates touched by this slice | `deferred` | _TODO: name owner or trigger when real cleanup remains; otherwise replace with `no-op`._ |
