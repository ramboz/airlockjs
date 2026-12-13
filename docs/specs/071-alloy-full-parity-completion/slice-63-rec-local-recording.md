---
status: ready
frame_review: false
dependencies: [071-62]
last_verified: 2026-12-12
---

## Slice 071-63 — REC: local recording batch (rows recorded from the pinned bundle with no network)

**Goal:** Record, from the pinned stock Alloy 2.31.1 bundle running in real Chromium with `boot:false`, the in-page outputs (console lines, thrown messages, validator errors) of the rows that need no Edge response: SR-02.1, SR-02.2 and the E-rows E-01 to E-07, E-10, E-41, E-42. Replay each row through Airlock and compare to the recording under the 071-56 rule. A row is accepted only if its test exercises the row's defining clause against the recording; otherwise it stays open with a reason.

**Plain summary.** These rows are about what the stock tag says on its own: the wording of its validation errors, its configure errors, its debug log lines. None needs the Edge. The slice adds a recording harness that runs the pinned bundle with a network guard (any non-local request or WebSocket is aborted and counted, and the recording fails unless the count is zero), writes the results as a fixture with provenance, and adds one test file that replays each row through Airlock. Main tradeoff: Airlock owns `configure` and the command surface, so rows about `configure` twice, commands before `configure`, unknown commands, `setDebug` and `debugEnabled` stay open with a recorded reason; only the rows where Airlock's chamber runs the stock validator or config check and returns its text are accepted.

**Decision record.** Owner decision (GO item 2, verified), relayed by coordinator C30: local recording for the E-rows and SR-02.x in their own slice and review: pinned local Alloy bundle, `boot:false`, sha pin verified, network-guarded, zero outbound calls, provenance recorded. No other live grants. Any row whose stock behaviour needs an Edge or vendor response stays open with the reason; no network call is ever made to get it.

### Recording

`rig/adobe-local-recording.mjs` loads the pinned bundle (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`, verified before use) under the stock queue stub (instance name `alloy`, the name the chamber also uses) in a fresh page per scenario. The harness serves the page and bundle from memory, aborts and counts every other request and WebSocket, uses Chromium launch args that map every host to NOTFOUND, and fails the recording unless the outbound count is zero. The fixture `test/fixtures/adobe-capture/local-recording-071-63.json` holds, per scenario, the rows it serves, each command's result (resolved value, rejection message and name, or pending), the console lines and the outbound list, plus a provenance block (bundle sha and version, harness file and commit, date, `zero_outbound_asserted`). The harness refuses to write the fixture unless the harness file is committed, so the provenance names a real commit. The bundle path is never recorded.

Rows left out of the recording because stock would have to attempt a network call to show them: E-20 (identity cookie not found: an identity acquire response), E-21 (legacy opt-in declined: stock sends the identity request first), E-33 (advertising identity failures: needs the Advertising component and responses), E-34 (not command-reachable) and E-39 (ECID decode failure: the identity acquire request is attempted first). They stay open with that reason.

### Acceptance criteria

1. **Row-bound tests.** `test/adobe-071-63-row-replays.test.js` has one test per tried row; each title contains `071-63 <row>` and the row ID sits within two lines of its anchored assertion (R56-6).
2. **Recorded and offline.** The tests replay `test/fixtures/adobe-capture/local-recording-071-63.json` under the guard; no network, no downloads. The recording provenance asserts zero outbound requests.
3. **Defining clause or stay open.** Each accepted row compares Airlock's text against the recorded stock text for the row's own clause. Rows where Airlock legitimately differs stay open with a precise reason: E-01, E-02, E-03, E-05 (conflict half), E-06.1 (datastream half), E-06.4, E-07, SR-02.1 and SR-02.2 have a test that records the divergence; E-04.5, E-06.2, E-06.6, E-06.9 and E-42 are unreachable through Airlock's command surface and are noted only.
4. **Guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1` and the pinned bundle, on a committed clean tree; the new test file is in `REPLAY_FILES`. A run record `docs/delivery/offline-replay-evidence/run-record-071-63.md` is committed. A rerun happens only if a bound test changes, and is disclosed.
5. **Evidence.** For each accepted row the evidence entry is `passed`, with `nonFixtureRequests` 0 and `syntheticFulfils` 0.
6. **Restamp.** Only rows that passed and cover their defining clause are stamped with slice `071-63`; the others stay open.
7. **Checker.** `071-63` is an evidence slice in `test/helpers/acceptance-map-check.js`, and the map header cites `acceptance-review-071-63.md`.
8. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md; release closeout blockers 3 and 4 remain open.
9. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-63` from a fresh Opus per-ID review.
10. **Verification.** `bash oracle.sh` composite 1.0000; the SDK-free vitest suite shows only the known failures; eslint is clean.

## Development note

Before the evidence run, the harness scenarios and the test file were run directly (no `AIRLOCK_OFFLINE` evidence, no network) while being written; those runs are not the evidence run. The recording showed one register correction: after a failed `configure`, stock rejects later commands with "The library must be configured first" instead of leaving them pending, so E-07's "never resolve" wording does not match the pinned bundle.
