---
status: done
frame_review: false
dependencies: [071-60]
last_verified: 2026-12-12
---

## Slice 071-61 — H2 replay batch: routing / identity / state (11 rows tried, 8 accepted)

**Goal:** Try the 11 rows SR-25.2, SR-25.4, SR-25.5, SR-25.6, SR-36, E-14, SR-10.2, SR-11.1, SR-11.3, S-01 and S-03 under the 071-56 rule: an executed, passed, row-bound, fixture-only, offline headless-Chromium replay under the network guard, plus an independent per-ID review. A row is accepted only if its test exercises the row's defining clause against recorded fixtures; otherwise it stays open with a reason.

**Plain summary.** These rows describe routing of the interact URL (base path, location hint, ID domain and its fallback), identity without a network call (cookie-supplied ECID, `appendIdentityToUrl`, the edge region) and cookies written from a response. The slice adds one test file that replays the recorded `s1-base`, `s2-base`, `s5-*` and `s8-blocked` captures offline, then runs the guarded replays (the first run, 9444bcf9, was superseded; the evidence comes from the second run at 9923f036) and restamps only the rows that pass and whose defining clause is covered. Main tradeoff: a row whose clause the recordings or the product do not cover (a custom `edgeBasePath`, a server-given `SameSite`) stays open, so the count rises by less than 11.

**Decision record.** Owner decision 53e0b66f, relayed by coordinator C29: GO on high-confidence replay batches only, run as serial slices, each with a fresh Opus review and the guarded publish gate. No live grants: no network or vendor call; replays are fixture-only. The 11 rows were rated high by the step-0 mapping and its Opus review.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-61-row-replays.test.js` has one test per row; each title contains `071-61 <row>` and the row ID sits within two lines of its anchored assertion (R56-6).
2. **Fixture-only and offline.** The tests replay `test/fixtures/adobe-capture/` fixtures (`s1-base`, `s2-base`, `s5-fresh`, `s5-returning`, `s8-blocked`) under the guard; no network, no downloads.
3. **Defining clause or stay open.** SR-25.2 asserts only the default `edgeBasePath` (`ee`), because no fixture records another value and the adapter does not forward a custom one; it stays open. S-01 asserts the cookie value and lifetime from `state:store`, but the host's cookie write-back drops the server-given `SameSite=None` (`adapters/eds/index.js:2091-2095`), so the row's "server-given attributes" clause is not met and it stays open; the likely product gap is noted in the gap register. SR-25.4 stays open too: no URL carries the org, and the `kndctr` cookie names come from recorded `state:store` keys, so its cookie-naming clause is unproven.
4. **Guarded run.** Two runs were made: the first (test commit 9444bcf9) was superseded after review v1 moved the E-14 anchor, and the evidence comes from the second run at 9923f036. Each was a run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`), on a committed clean tree; the new test file is in `REPLAY_FILES`. A run record `docs/delivery/offline-replay-evidence/run-record-071-61.md` is committed.
5. **Evidence.** For each accepted row the evidence entry is `passed`, with `nonFixtureRequests` 0 and `syntheticFulfils` 0.
6. **Restamp.** Only rows that passed and cover their defining clause are stamped `accepted` with slice `071-61`, test file, exact title, review commit and anchor; the others stay open.
7. **Checker.** `071-61` is an evidence slice in `test/helpers/acceptance-map-check.js`, and the map header cites `acceptance-review-071-61.md`.
8. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md; release closeout blockers 3 and 4 remain open.
9. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-61` from a fresh Opus per-ID review.
10. **Verification.** `bash oracle.sh` composite 1.0000; the SDK-free vitest suite shows only the known failures; eslint, build and gitleaks are clean.

## Development note

Before the evidence run, the test file was run through `vitest` directly under `AIRLOCK_OFFLINE=1` (no network) while being written; those runs are not the evidence run. S-01 failed once, because the first draft asserted the recorded `SameSite=None` and the replay wrote `Lax`; the test now asserts only value and lifetime and the row stays open.
