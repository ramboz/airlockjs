---
status: ready
frame_review: false
dependencies: [071-62]
last_verified: 2026-12-12
---

## Slice 071-64 — Re-acceptance after bug fixes 009, 010 and 011 (3 rows tried, 3 accepted)

**Goal:** Re-try the 3 rows SR-14.2, S-01 and SR-04.5, which the 071-60, 071-61 and 071-62 replays kept open because of product gaps, now that bug fixes 009, 010 and 011 are published, under the 071-56 rule: an executed, passed, row-bound, fixture-only, offline headless-Chromium replay under the network guard, plus an independent per-ID review. A row is accepted only if its test exercises the row's defining clause against recorded fixtures.

**Plain summary.** Three rows were open because airlock lost something stock keeps: a page's function options in `getLibraryInfo().configs` (SR-14.2), the server-given `SameSite` on a `state:store` cookie (S-01), and a per-event `edgeConfigOverrides` on the Edge request (SR-04.5). The bug fixes closed those gaps (owner decisions A and B, ADR-0071). Bug fixes never accept a row, so this slice adds one test file that replays the recordings again, runs the guarded replay once, and stamps the rows that pass. Main tradeoff: SR-04.5 is accepted as "carried when the host opts in" (default stays drop plus diagnostic, ADR-0071), not as "always carried".

**Decision record.** Owner decisions A (bug 010: allowlisted SameSite and Secure, `None` forces Secure, never Domain, form by `isSecureContext`) and B (bug 011, ADR-0071: host-only opt-in `allowEdgeConfigOverrides`, default drop plus diagnostic), relayed by coordinator C31. No live grants: no network or vendor call.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-64-row-replays.test.js` has one test per row; each title contains `071-64 <row>` and the row ID sits within two lines of its anchored assertion (R56-6).
2. **Defining clauses.** SR-14.2: the page's own functions appear as source text and differ from the recorded default, and every other `configs` entry equals the recording. S-01: the recorded `SameSite=None` reaches the page cookie with Secure, value and lifetime. SR-04.5: with the host opt-in the request's `meta.configOverrides` equals the recorded request; by default it is dropped with a diagnostic.
3. **Guarded run.** The final run (a rerun after review v1 added a host-only assertion to the S-01 test; the first run is disclosed and replaced) is one run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`), on a committed clean tree; the new file is in `REPLAY_FILES`; the run commit is an ancestor of the head. Totals 180 passed, 103 failed, 42 skipped (baseline 177/103/42; +3 is the new tests). The run record `docs/delivery/offline-replay-evidence/run-record-071-64.md` is committed.
4. **Evidence and restamp.** Each of the 3 rows has an evidence entry `passed` with `nonFixtureRequests` 0 and `syntheticFulfils` 0, and is stamped `accepted` with slice `071-64`.
5. **Checker.** `071-64` is an evidence slice in `test/helpers/acceptance-map-check.js`, and the map header cites `acceptance-review-071-64.md`.
6. **Honest count.** 29 of 304 accepted, consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md; release closeout blockers 3 and 4 remain open. The 071-61 DRAFT banners (map header, review file) are removed.
7. **ADR-0071.** Status changes from Proposed to Accepted, citing the fresh Opus review v3 PASS (SR-04.5 published at `1f5aea5e`) and owner decision B (sha256 `17d753fa24bf23b260c1cf3263a3e47a2e6abce4b95dab0c13dc863078e6a0c3`).
8. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-64` from a fresh Opus per-ID review.
9. **Verification.** `bash oracle.sh` composite 1.0000; the checker test passes.

## Development note

Review v1 also required an explicit-supersession R55-8 rule (lightweight decision 2026-12-12): each earlier FAIL (071-60, 071-61, 071-62) is superseded only by a later non-draft 071-64 PASS line that names it. Two development runs of the new test file under `AIRLOCK_OFFLINE=1` preceded the evidence run; the first failed on a wrong assertion in my own test (the recording has no `onBeforeLinkClickSend`), removed before the test commit.
