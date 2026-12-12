---
status: ready
frame_review: false
dependencies: [071-57]
last_verified: 2026-12-12
---

## Slice 071-60 — H1 replay batch: 11 rows tried, 9 accepted by fixture-only offline Chromium replays

**Goal:** Try the 11 rows SR-25.3, SR-27.1, SR-28.3, SR-30.1, SR-30.2, SR-30.3, SR-30.4, SR-30.7, SR-14.2, SR-14.3 and SR-14.4 under the 071-56 rule: an executed, passed, row-bound, fixture-only, offline headless-Chromium replay under the network guard, plus an independent per-ID review.

**Plain summary.** These rows describe values already visible in the recorded `s1-*`, `s3-base` and `s8-non200` captures (the interact URL's `configId`, the consent and identity query, the default web/device/environment/placeContext context, timestamp and implementation details, and `getLibraryInfo`). The slice adds one test file that replays those fixtures offline and asserts each value against both the replay and the recording, then runs the guarded replays once and restamps only the rows that pass. Main tradeoff: the count moves from 2 to 11 of 304 (9 rows accepted; SR-30.7 and SR-14.2 stay open after review), and each narrow assertion says exactly what it proves and no more.

**Decision record.** Owner decision, relayed by coordinator C29: "GO on the 3 high-confidence batches only (about 31 rows). Run them as serial Sonnet slices, each with a fresh Opus review and the normal publish gate." No live grants: no network or vendor call; replays are fixture-only. The 11 rows were rated high by the step-0 mapping and its Opus review.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-60-row-replays.test.js` has one test per row; each title contains `071-60 SR-x.y` and the row ID sits on the line above its anchored assertion (R56-6).
2. **Fixture-only and offline.** The tests replay `test/fixtures/adobe-capture/` fixtures (`s1-base`, `s1-referrer`, `s1-viewport`, `s1-timezone`, `s3-base`, `s8-non200`) under the guard; no network, no downloads.
3. **Narrow assertions.** SR-30.4 asserts `placeContext` only on the page-view events that carry it (the two `decisioning.propositionFetch` events in `s10-*` do not). SR-30.7 asserts timestamp and implementation details on every sent event, not a narrower context list. SR-14.2 boots the replay with the capture's `clickCollectionEnabled: false` and compares the effective `configs` to the recorded `getLibraryInfo` step.
4. **Exactly one guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`), on a committed clean tree; the new test file is in `REPLAY_FILES`. A run record `docs/delivery/offline-replay-evidence/run-record-071-60.md` is committed.
5. **Evidence.** For each accepted row the evidence entry is `passed`, with `nonFixtureRequests` 0 and `syntheticFulfils` 0.
6. **Restamp.** Only rows that passed are stamped `accepted` with slice `071-60`, test file, exact title, review commit and anchor; any row that did not pass stays open.
7. **Checker.** `071-60` is an evidence slice in `test/helpers/acceptance-map-check.js`, and the map header cites `acceptance-review-071-60.md`.
8. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md; release closeout blockers 3 and 4 remain open.
9. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-60` from a fresh Opus per-ID review.
10. **Verification.** `bash oracle.sh` composite 1.0000; the SDK-free vitest suite shows only the known failures; eslint, build and gitleaks are clean.

## Review outcome

The independent Opus review passed 9 rows and failed two, which stay open: SR-30.7 ("always collected, whatever is listed": only the default context list is replayed, no fixture narrows `context`) and SR-14.2 (function-valued config entries are exercised only on Alloy's internal default; airlock does not forward page function options into the chamber, a probable real gap noted in the gap register). Their row-bound tests stay in the test file and the evidence; they do not count.

## Development note

Before the evidence run, the test file was run through `vitest` directly under `AIRLOCK_OFFLINE=1` (no network) while being written; that run is not the evidence run. SR-14.2 failed once, because the replay page booted Alloy with the default click collection while the capture configured `clickCollectionEnabled: false`; the test now boots the same option.
