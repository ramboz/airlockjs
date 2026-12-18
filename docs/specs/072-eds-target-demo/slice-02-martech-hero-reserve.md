---
status: ready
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
2. **Routing is specified and tested.** Today the eager request uses `renderDecisions: false` and renders through `applyPropositions`, while `bootAlloy` fills reserved slots only on rendering calls, so the handle alone cannot fill the hero. The slice picks and documents one mechanism (for example, propositions whose placement matches a reserved key are delivered to the reserve fill, all others stay on `applyPropositions`) and logs the choice in the spec deviation log. The reserved hero is filled exactly once, with no second render from the eager DOM-action path.
3. **Unreserved placements keep working.** The XT content block has no reserve and still renders through `applyPropositions` on block load. The never-lazily-reserve rule (drop plus diagnostic) applies only to a decision aimed at a hero-style placement that was meant to be reserved but has no handle.
4. **Contract note.** The `martechConfig.airlock` contract in spec 069-03 docs lists the new key; this is an additive change and the deviation is logged in spec 072.
5. **Tests.** Unit tests with the `opts.boot` seam assert 1 and 3 and the omitted-key case; 2 is asserted against the real adapter (`bootAlloy` with fixtures), since the seam alone cannot prove the fill.

**Check command:** `npm test -- test/adobe-072-martech-reserve.test.js` and `bash oracle.sh`.
