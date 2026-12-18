---
status: blocked
dependencies: [072-01]
last_verified:
---

## Slice 072-03 — Offline acceptance of the demo's actions

**Blocked (owner decision, 2026-12-17).** The five row flips (SR-05.1, SR-05.3, SR-05.4, SR-05.5, SR-07) were reverted: the map is back to 112 accepted, 87 open in scope. The replay tests stay in `test/adobe-072-03-action-replays.test.js` as regression coverage only. Their propositions are test-built, not Adobe-sent, so the rows need recorded real-tag propositions under OD-3 (b). That recording is deferred until after the live run (072-05). AC1, AC4 and AC5 are therefore not met; AC2 and AC3 hold for the regression tests only.

**Goal:** Recorded-fixture real-Chromium replays close the acceptance-map rows for the actions the demo uses, so they stop being `open/differential` (071-56 rule: compared-clean is not acceptance).

**DoR:**
- ✅ Coordination: checked at start (`origin/vendor-adobe` @ 7dedcaa7, no new commits; none of the targeted rows accepted or claimed in the map, remaining-frontier or campaign-manifest). Before starting, re-read [acceptance-map.md](../../delivery/acceptance-map.md) and claim only rows still `open`; record any dropped row in the deviation log.

**Rows targeted** (ids per the [gap register](../../delivery/gap-register.md)):

- `SR-05.1` setHtml, `SR-05.3` setText, `SR-05.4` setAttribute, `SR-05.5` setImageSource.
- `SR-05.17` re-apply renders again (shared row spanning 11 actions in the gap register; claimed only if the replay covers the shared outcome as the row states, else it stays open and the shortfall is logged), `SR-05.19` image preload for inserted or swapped content.
- `SR-07` `applyPropositions` (the call the martech eager path makes).
- `SR-41.1`, `SR-41.2`, `SR-41.4` are already accepted; this slice reuses them for display/interact and does not re-claim them. `SR-41.7` (un-hide on request failure, partial) only if the demo's prehiding path needs it, else left open.
- Not targeted: `SR-05.2` (`customCode`, refused by design), `SR-05.6` to `SR-05.16`, `SR-05.18`, `SR-05.20` to `SR-05.27`.

**Acceptance Criteria:**

1. Each targeted row has a replay test in real Chromium from a recorded (not synthetic) fixture of the pinned Alloy 2.31.1 stock behaviour, with a map entry naming test file, test name, fixture and commit, in the same format as the accepted rows.
2. Each replay asserts the stock outcome in the gap-register wording (for example `setHtml` empties then appends; `setImageSource` leaves a non-image container unchanged).
3. A `SR-07` replay shows `applyPropositions` renders and sends the expected display notification, and an interact notification carries scope and `__view__`.
4. Per the 071-56 rule, each row carries executed-evidence binding (test, fixture, commit hash) and an independent per-ID review, like [acceptance-review-071-56.md](../../delivery/acceptance-review-071-56.md); no status changes before both exist.
5. The acceptance map and its counts are updated by the existing generator or procedure, and no row outside the list above changes status.
6. Row overlap with 071 is resolved before the first row is claimed; no row is claimed twice.

**Check command:** the targeted replay test files, then `bash oracle.sh` (acceptance-map consistency check included).
