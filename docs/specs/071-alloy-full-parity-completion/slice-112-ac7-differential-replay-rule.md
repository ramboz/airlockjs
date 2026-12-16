---
status: in-progress
frame_review: false
dependencies: [071-55, 071-56]
last_verified: 2026-12-16
---

## Slice 071-112 — AC7 differential replay rule (owner decision OD-3 = b)

**Goal:** Rule AC7 of slice 071-55 no longer bars every row owned by a differential item. Such a row counts only when its evidence meets the 071-56 replay conditions. The acceptance checker enforces it. This slice accepts no rows; the count stays at 78 of 304 and no row status changes.

**Plain summary.** Before, a row owned by a differential item (CMD-04, CMD-10, CMD-11, CMD-12, WIRE-02, PERS-01, LIFE-01, LAUNCH-01) could never be accepted. Now it can, but only with the same strict proof every replay row needs: the pinned stock bundle, a recorded or held real-tag request, zero outbound traffic and no synthetic response. Everything else keeps its bar. The owner decided this (owner decision OD-3 = (b), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a): "a differential-owned row counts only when it meets the 071-56 replay conditions: pinned stock bundle, recorded or held real-tag request, zero outbound, no synthetic response. Update the 071-55 AC7 rule and the checker accordingly." It unblocks 071-110, 071-104, 071-111 and 071-105.

### Acceptance criteria

1. **Rule text.** AC7 in `slice-55-acceptance-count.md` says a differential-owned accepted row must meet the four replay conditions. It is amended, not rewritten: the lightweight decision below cites the owner decision.
2. **Rejects without evidence.** The checker (R55-7) rejects a differential-owned row cited as accepted when any condition fails: no evidence slice, evidence not bound to the pinned bundle (`alloyBundleSha256`), no passed executed evidence entry, an entry with `nonFixtureRequests` or `syntheticFulfils` above zero, or an anchor that is not a recorded pinned capture.
3. **Accepts with evidence.** The same row passes when all four hold. Fixture-level tests cover both.
4. **Other bars unchanged.** Every other acceptance rule (rules 1-4 and 6, the SYNTHETIC-title ban, R55-3, R55-8) applies to these rows as before; a synthetic suite cannot accept a row.
5. **Counts unchanged.** 78 of 304; no row status changes; the checker passes on the current map.
6. **No Tier A, no live run, no new recording.**

### Development note

Tests first in `test/adobe-071-56-acceptance-checker.test.js` ("071-112 differential-owned rows"), RED at `3f417002`. The ban in `test/helpers/acceptance-map-check.js` (per-row R55-7 and the duplicate loop) is replaced by the replay-condition check. Evidence bindings are unchanged, so no offline-replay run is needed.
