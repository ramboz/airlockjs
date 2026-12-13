---
status: ready
frame_review: false
dependencies: [071-61]
last_verified: 2026-12-12
---

## Slice 071-62 — H3 replay batch: propositions / consent (9 rows tried, 7 accepted)

**Goal:** Try the 9 rows SR-03.1, SR-03.2, SR-41.4, SR-04.1, SR-04.5, SR-12.1, SR-12.2, E-19.1 and S-04.4 under the 071-56 rule: an executed, passed, row-bound, fixture-only, offline headless-Chromium replay under the network guard, plus an independent per-ID review. A row is accepted only if its test exercises the row's defining clause against recorded fixtures; otherwise it stays open with a reason.

**Plain summary.** These rows describe the `sendEvent` result (a `propositions` array, `decisions` for unrendered items, `renderDecisions` off by default), what the request carries (`xdm`, `edgeConfigOverrides`), `setConsent` (no returned value, the consent object on the wire, the consent-hash store) and a send held while consent is pending. The slice adds one test file that replays the recorded `s9-00`, `s1-base`, `s4-*`, `s3-base` and `s6-*` captures offline, then runs the guarded replay and restamps only the rows that pass and whose defining clause is covered. Main tradeoff: a row whose clause the recordings or the product do not cover (`edgeConfigOverrides` is not carried by the handle; one consent standard recorded) stays open, so the count rises by less than 9.

**Decision record.** Owner decision 53e0b66f, relayed by coordinator C30: GO on high-confidence replay batches only, run as serial slices, each with a fresh Opus review and the guarded publish gate. No live grants: no network or vendor call; replays are fixture-only.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-62-row-replays.test.js` has one test per row; each title contains `071-62 <row>` and the row ID sits within two lines of its anchored assertion (R56-6).
2. **Fixture-only and offline.** The tests replay `test/fixtures/adobe-capture/` fixtures (`s9-00`, `s1-base`, `s4-active-base`, `s4-base`, `s3-base`, `s6-in`, `s6-out`, `s6-pending-in`) under the guard; no network, no downloads.
3. **Defining clause or stay open.** SR-41.4 contrasts `renderDecisions: true` (rendered, display notification) with omitted and `false` (nothing rendered, no notification), so it does not pass on the default alone. SR-04.5 stays open: the replay shows the handle does not carry a per-event `edgeConfigOverrides` onto the wire (`adapters/eds/alloy-bridge.js:308-309` diagnoses it as host-owned), while the recording carries it in `meta.configOverrides`; a likely product gap, noted in the gap register. S-04.4 stays open: only the `Adobe.2.0` hash key is recorded, so "each `standard.version` key" is unproven.
4. **Guarded run.** Two runs were made: the first (test commit 043e74e5) was superseded after review v1 moved the SR-03.1 row comment, and the evidence comes from the second run at d1ac3692. Each was a run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`), on a committed clean tree; the new test file is in `REPLAY_FILES`. A run record `docs/delivery/offline-replay-evidence/run-record-071-62.md` is committed.
5. **Evidence.** For each accepted row the evidence entry is `passed`, with `nonFixtureRequests` 0 and `syntheticFulfils` 0.
6. **Restamp.** Only rows that passed and cover their defining clause are stamped `accepted` with slice `071-62`, test file, exact title, review commit and anchor; the others stay open.
7. **Checker.** `071-62` is an evidence slice in `test/helpers/acceptance-map-check.js`, and the map header cites `acceptance-review-071-62.md`.
8. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md; release closeout blockers 3 and 4 remain open.
9. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-62` from a fresh Opus per-ID review.
10. **Verification.** `bash oracle.sh` composite 1.0000; the SDK-free vitest suite shows only the known failures; eslint, build and gitleaks are clean.

## Development note

Before the evidence run, the test file and a scratch probe were run through `vitest` directly under `AIRLOCK_OFFLINE=1` (no network) while being written; those runs are not the evidence run. After review v1 the SR-03.1 comment moved and the checker ban was narrowed, so the guarded run was repeated once (disclosed in the run record). SR-04.5 failed in development because the handle does not carry `edgeConfigOverrides`; the test now records that and the row stays open.
