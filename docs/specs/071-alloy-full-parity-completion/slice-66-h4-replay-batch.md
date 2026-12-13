---
status: done
frame_review: false
dependencies: [071-62, 071-63]
last_verified: 2026-12-13
---

## Slice 071-66 — H4 replay batch: rows on existing recorded fixtures (9 rows tried)

**Goal:** Try the 9 rows SR-01, SR-10.3, SR-12.5, SR-28.4, SR-41.1, SR-41.3, S-12.4, S-13 and SR-03.3 under the 071-56 rule: an executed, passed, row-bound, fixture-only, offline headless-Chromium replay under the network guard, plus an independent per-ID review. A row is accepted only if its test exercises the row's full defining clause against recorded stock or chamber evidence; a partly covered multi-part row stays `open | partial`.

**Plain summary.** These rows cover `configure` and its effective configuration, the default `getIdentity` namespace, the hold on other egress while `setConsent` is in flight, the identity fetch list with third-party cookies off, `renderDecisions: true` rendering and notifying, the `personalization` option, the empty beacon answer, the edge info on a beacon response, and the merge of return values. No new recordings are made: the tests replay `s1-base`, `s5-fresh`, `s6-in`, `s10-base`, `s4-base`, `s9-01`, `s13-*` offline. Main tradeoff: SR-41.3 (the `applyResponse` half has no capture), S-13 (no read-back of a merged region) and SR-03.3 (merge order is not observable in a one-response capture) are expected to stay open, so the count rises by less than 9.

**Decision record.** Owner decision (sha256 696de1452982eabbe8f43a21fceb34956e5044ded1bbe0bc07cddba5795ba9d9): "Slice 2: H4 replay batch on existing fixtures (bucket (a) fixture rows). If whether SR-41.3 applyResponse counts as synthetic needs a ruling, frame it and stop." No network or vendor call; replays are fixture-only.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-66-row-replays.test.js` has one test per row; each title contains `071-66 <row>` and the row ID sits within two lines of its anchored assertion (R56-6).
2. **Fixture-only and offline.** The tests replay `test/fixtures/adobe-capture/` fixtures under the guard; every fulfilled body is a recorded body at its recorded URL, so `syntheticFulfils` stays 0. A delay applied to a recorded answer (SR-12.5, S-12.4) does not change its body.
3. **Defining clause or stay open.** SR-28.4 contrasts third-party cookies off (`["ECID"]`, the recorded stock arm) with the default (`["ECID","CORE"]`, recorded); SR-41.1 compares the display notification to the recorded one. SR-12.5 stays open (`no-replay-assertion`: the recorded `s6-in` order is an initial pending-queue flush with the consent hold on, not a send during an in-flight `setConsent`; no recording covers that). S-12.4 stays open (`partial`: the beacon send resolves before the delayed 204, but that 204 is still relayed as a response). SR-41.3 stays open (the request half holds; the `applyResponse` half has no capture; owner ruling B). S-13 and SR-03.3 stay open (no merge read-back; merge order is unobservable).
4. **Guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`), on a committed clean tree; the new test file is in `REPLAY_FILES`. A run record `docs/delivery/offline-replay-evidence/run-record-071-66.md` is committed.
5. **Evidence.** For each accepted row the evidence entry is `passed`, with `nonFixtureRequests` 0 and `syntheticFulfils` 0.
6. **Restamp.** Only rows that passed and cover their defining clause are stamped `accepted` with slice `071-66`, test file, exact title, review commit and anchor; the others stay open.
7. **Checker.** `071-66` is an evidence slice in `test/helpers/acceptance-map-check.js`, and the map header cites `acceptance-review-071-66.md`.
8. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md; release closeout blockers 3 and 4 remain open.
9. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-66` from a fresh Opus per-ID review.
10. **Verification.** `bash oracle.sh` composite 1.0000; the replay, acceptance-map and 071-56 checker tests pass; eslint is clean.

## Development note

**Outcome.** 4 of 9 rows accepted (SR-01, SR-10.3, SR-28.4, SR-41.1); SR-12.5 (`open | no-replay-assertion`) and S-12.4 (`open | partial`) were reopened by the first independent review; SR-41.3 kept `open | partial` (owner ruling B, record sha256 `0d90e77c3f7c1b927ed2911dcdf14b139133a94961ed57318585feba63116e77`, no follow-up slice); S-13 and SR-03.3 kept open. Count 43 of 304 accepted, 261 open, accepted after the independent review. Guarded run at commit `93a02b61905b35bcdd34191228eea56d8082b286`, tree `ddaec2a9a0ada9c7e43cd371336e5e79dd8d40e2` (216 passed, 103 failed, 42 skipped; the 9 new entries all passed with 0 non-fixture requests and 0 synthetic fulfils); the first run at `7ef132f7` is superseded.

Before the evidence run, the test file was run through `vitest` directly (and once under the offline config) while being written; those runs are not the evidence run. During development SR-01 failed until the recorded `clickCollectionEnabled: false` was passed as the boot input (the recording keeps only effective configs), and the SR-28.4 and S-12.4 arms had to use the stock arm's `edge.adobedc.net` host (third-party cookies off) for the guard to classify the recorded answers as fixture-served.
