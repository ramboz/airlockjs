---
status: IN_PROGRESS
frame_review: true
dependencies: [071-01]
last_verified:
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

**DoD:**
- [ ] Record focused red and green results, independent review and reconciliation.
- [ ] Record implementation separately from stock acceptance.
