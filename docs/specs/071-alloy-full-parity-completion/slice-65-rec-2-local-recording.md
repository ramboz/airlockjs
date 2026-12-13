---
status: ready
frame_review: false
dependencies: [071-63]
last_verified: 2026-12-13
---

## Slice 071-65 — REC-2: second local recording batch (rows recorded from the pinned bundle with no network)

**Goal:** Extend the 071-63 local recording to the next bucket of rows that need no Edge response: E-06.3 (the six wrong types not yet replayed), E-15, E-16, E-18, E-19.2, E-19.3, SR-22.3, SR-27.2, SR-35.3 and SR-13, and re-check whether E-06.6 and E-06.9 are reachable through Airlock's forwarded configuration. Replay each row through Airlock and compare to the recording under the 071-56 rule. A row is accepted only if its test exercises the row's defining clause; otherwise it stays open with a reason.

**Plain summary.** Same method as 071-63: run the pinned stock tag with no network, record what it says and returns, and compare with what Airlock returns. Only one of the twelve rows ends up accepted: SR-13 (`createEventMergeId` returns an id that reaches the request as `xdm.eventMergeId`). E-19.2 was tried hard (stock recorded with debug logging on, so its pending-consent warning is captured) and stays open: Airlock matches the pending posture, the unchanged result and zero requests, but cannot show the warning. The rest stay open because Airlock does not forward the thing the row is about (function options, `defaultConsent`, a configuration-level `edgeConfigOverrides`), or needs an Edge answer. Main tradeoff: accepting fewer rows, each with a real match, rather than counting rows where Airlock only looks similar.

**Decision record.** Owner decision (verified, sha256 `696de1452982eabbe8f43a21fceb34956e5044ded1bbe0bc07cddba5795ba9d9`): "Slice 1: REC-2, the second local recording batch (bucket (a) local rows, plus the E-06.6/.9 reachability re-check). Same zero-outbound rule as 071-63." A second owner decision (sha256 `1393437b56d1472ede1af01cec2d31e6d276e71dd59770418992abf41bb1de46`) keeps the R55-8 named-supersession rule and is recorded in `docs/decisions/lightweight-decisions.md`.

### Recording

`rig/adobe-local-recording.mjs` gains a second scenario set (`--slice=071-65`) and writes `test/fixtures/adobe-capture/local-recording-071-65.json`; the 071-63 set and fixture are unchanged. The method, the network guard, the zero-outbound assertion, the pinned bundle (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`), the committed-harness provenance and the never-record-the-bundle-path rule are as in [slice 071-63](slice-63-rec-local-recording.md). Consent states are reached only through the configuration (`defaultConsent` pending or out), never through a `setConsent` request.

Tried and not recorded: SR-27.2. With a stored `general=out` consent cookie, stock still attempted an identity request (two requests, aborted and counted), so the scenario cannot be recorded with zero outbound requests; the row stays open and the scenario was dropped from the harness.

### Row findings

| Row | Result | Reason |
|---|---|---|
| SR-13 | accepted | Stock returns `{ eventMergeId: uuid }`, a fresh one per call; the Airlock id, used as `xdm.eventMergeId`, is the id on the replayed request. |
| E-19.2 | open, partial | Stock (`debugEnabled:true`, `defaultConsent:"pending"`) logs "Unable to append identity to url. Consent is pending." and returns `{ url }` unchanged. Airlock matches the pending posture (`defaultConsent` pending in the chamber), the result and zero requests, but `debugEnabled` is not forwarded (the chamber reports false) and `setDebug` is not a host command, so the warning is not observable. The row says the command warns, so it is not met. |
| E-06.3 | open, partial | Stock rejects boolean, callback, regexp, array and number (the integer case resolves); Airlock pre-rejects the boolean with its own text, defaults a non-array `context`, and does not forward callbacks, regexp, integer or number options. Slice-55 rule 4 needs all seven. |
| E-06.6 | open (reachability re-check) | `defaultConsent` is derived by the chamber (only `pending`); `autoCollectPropositionInteractions` goes to the renderer. Not forwardable. |
| E-06.9 | open (reachability re-check) | Only `orgId` reaches the chamber validator as a problem (stock does not validate `context` items; `edgeDomain` and the booleans are pre-rejected by `bootAlloy`), so a multi-problem message cannot be produced. |
| E-15, E-16 | open | `onBeforeEventSend` is a function and does not cross the airlock; `bootAlloy` emits `unsupported-callback` and the hook never runs. |
| E-18, E-19.3 | open | Airlock cannot configure `defaultConsent:"out"`; its declined state needs a set-consent request and an Edge answer. |
| SR-22.3 | open | `filterClickProperties` is refused as a function with a diagnostic and never reaches the config validator. |
| SR-35.3 | open | A configuration-level `edgeConfigOverrides` is not forwarded; only the per-event, host-gated path exists. |
| SR-27.2 | open | Not recorded (see above). |

### Acceptance criteria

1. **Row-bound tests.** `test/adobe-071-65-row-replays.test.js` has tests for the tried rows; each title contains `071-65 <row>` and the row ID sits within two lines of its anchored assertion (R56-6).
2. **Recorded and offline.** The tests replay `local-recording-071-65.json` under the guard; the Airlock arm aborts every request. The SR-13 replay loads the s3-base capture for its request shape only; the Airlock request is aborted and its body is read from the aborted request. The provenance asserts zero outbound requests.
3. **Defining clause or stay open.** Accepted rows compare Airlock against the recorded or captured stock behavior for the row's own clause; open rows have a test that pins the divergence.
4. **Guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1` and the pinned bundle, on a committed clean tree; the new test file is in `REPLAY_FILES`. Run record: `docs/delivery/offline-replay-evidence/run-record-071-65.md`.
5. **Evidence.** The accepted row's entry is `passed`, with `nonFixtureRequests` 0 and `syntheticFulfils` 0.
6. **Restamp.** Only a row that passed and cover their defining clause are stamped with slice `071-65`.
7. **Checker.** `071-65` is an evidence slice in `test/helpers/acceptance-map-check.js`, and the map header cites `acceptance-review-071-65.md`.
8. **Honest count.** 39 of 304, consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md; release closeout blockers 3 and 4 remain open.
9. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-65` from a fresh Opus per-ID review.
10. **Verification.** `bash oracle.sh` composite 1.0000; eslint clean.

## Development note

The 071-65 harness scenarios and the test file were run directly (no evidence, no network) while being written; those runs are not the evidence run. The SR-13 scenario of the checker test previously used SR-13 as its "open row" fixture; it now uses SR-04.2.
