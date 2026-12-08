---
status: RECONCILED
frame_review: true
dependencies: [071-01]
last_verified: 2026-12-08
claimed_by: airlock-delivery-coordinator
---

## Slice 071-06 — Hook environment projection

**Goal:** Give the existing before-send hook the stock browser environment
label when the selected, governed environment group has no dimensions.

**DoR:** [WIRE-01 / SR-30.3](../../delivery/gap-register.md) owns the context
outcome. Shared core owns collection; the existing EDS projection owns this
hook-only extension of the same outcome. Scope is limited to
`adapters/eds/before-event-send.js` and `test/adobe-069-01-handle-results.test.js`.

**Acceptance Criteria:**

1. A selected environment group present in the governed snapshot exposes
   `{ type: "browser" }` to the hook when both measurements are absent. When
   either measurement is present, preserve the current `browserDetails` shape.
   Do not recreate an absent group, including one removed by governance, or
   project the group when it is not selected.
2. The real hook helper still removes untouched generated context before
   dispatch. Caller-supplied values and hook edits still survive its merge
   and stripping rules. No collector, governance, chamber or wire change.
3. Witness red before green with isolated helper tests. Use the real context
   governance helper to remove both measurements or the whole group. Also test
   no snapshot and explicit group exclusion. Assert what the hook sees, that
   the unchanged label does not leave it, and that page values and hook edits
   survive. No browser, SDK, capture or network work. Recorded stock evidence
   still gates parity credit.

## Assumptions

- Pinned Alloy `a175b806`, `packages/core/src/components/Context/injectEnvironment.js:15–35`,
  merges the browser label independently of either measurement. This is static
  evidence for the hook projection, not a recorded comparison.
- `collectStockContext` emits an empty record for a selected group with no
  values, while `governStockContext` can remove the group entirely. The existing
  hook helper takes the collected snapshot before applying its group selection.

### Verification

| Check | Result | Evidence |
|---|---|---|
| Test-first against the original hook | Expected fail: 2 failed, 66 passed | Writer at `48ad8bc0` with only the first test changes |
| Guard control against the first implementation | Expected fail: 1 failed, 43 skipped | Coordinator temporarily used the first projection with the final tests; the excluded getter threw |
| Caller-supplied empty environment against the guarded projection alone | Expected fail: 1 failed, 1 passed, 44 skipped | Coordinator temporarily used `8df3e755` with the final tests; the empty page value disappeared |
| Final integrated selector | Pass: 71 tests across two files | Coordinator restored and tested `ab2a0264` |
| Recorded stock comparison | Not run | Isolated hook and collector checks only; zero parity credit |

**DoD:**
- [x] Record focused red and green results, independent review and reconciliation.
- [x] Record implementation separately from stock acceptance.

### Deviation log

- The projection checks selection and ownership before reading the group. It
  ignores inherited dimensions and invalid records. These checks do not change
  the collector's plain-data snapshot, or the pre-existing acceptance rule for
  a dimension value that is present.
- The label remains visible to the hook but is stripped if untouched. On the
  new label-only path, explicitly supplied empty page XDM is preserved if the
  hook leaves it untouched. Removing the field in the hook still removes it;
  the prior measured-context behavior is unchanged. An empty environment
  assigned by the hook is stripped on the label-only path, as on the
  measured path, whether or not the page supplied an empty value.
- Tests exercised the existing helper and real context governance with synthetic
  data. They did not execute stock or establish parity.

### Reconciliation sweep

| Artifact | Disposition | Rationale |
|---|---|---|
| EDS hook projection and focused regression | updated | Bounded to the existing hook path and its tests. |
| Campaign manifest, gap register, frontier and scorecard | updated | Record implementation and its evidence separately from stock acceptance. |
| Slice, review records and derived board | updated | Record readiness, verification and independent review. |
| Architecture and public docs | no-op | No new module boundary, capability, message or public contract. |
