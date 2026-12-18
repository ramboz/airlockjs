---
status: DRAFT
dependencies: []
last_verified:
arch_review: true
---

## Slice 072-02 — Martech library hero reserve pass-through

**Goal:** `adapters/eds/martech.js` accepts reserved placements and hands them to `bootAlloy`, so the eager-reserved hero and the library path work together.

**DoR:**
- ✅ `bootAlloy` already accepts `reservedPlacements`; `martech.js` does not reference it (grep, 2026-12-17).

**Acceptance Criteria:**

1. **Pass-through.** `initMartech` forwards `martechConfig.airlock.reservedPlacements` (shape as `bootAlloy`'s `reservedPlacements`: `Record<string, Promise<{fill}>>`) unchanged to `bootAlloy`. No other config key changes behaviour; stock `aem-martech` callers that omit it see no difference.
2. **Fills the reserved slot.** With a reserved hero and a decision for it, the hero is filled once through the reserve, with no second render from the eager DOM-action path.
3. **No lazy reserve.** A decision for a placement without a reserved handle is dropped, not lazily reserved (existing flicker rule), and a diagnostic is emitted.
4. **Contract note.** The `martechConfig.airlock` contract in spec 069-03 docs lists the new key; this is an additive change and the deviation is logged in spec 072.
5. **Tests.** Unit tests with the `opts.boot` seam assert 1 to 3, plus the omitted-key case.

**Check command:** `npm test -- test/adobe-072-martech-reserve.test.js` and `bash oracle.sh`.
