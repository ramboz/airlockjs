---
status: done
frame_review: false
dependencies: [071-73]
last_verified: 2026-12-16
---

## Slice 071-109 — a network failure is reported and re-thrown (E-11)

**Goal:** Turn 071-73's pinned SR-41.7 observation (the chamber's rejection equals stock's on the recorded `s8-blocked` failure) into a named E-11 replay. Review v1 found the third clause of E-11 (an observable `onRequestFailure` outcome) unproven, so the slice pins and E-11 stays open (partial, 79 of 304). E-12 stays open; this slice does not claim it.

**Plain summary.** When the network request fails, stock Alloy rejects `sendEvent` with "Network request failed ... Failed to fetch". The chamber runs stock Alloy, so its own lifecycle hooks (including `onRequestFailure`) run inside it and nothing has to cross the bridge. The test shows both arms reject with the same message, and the failure is the recorded one served by the sink, not a refused request. No runtime change, no live run and no new recording.

**Decision record.** [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (the sink serves the recorded error answer `s8-blocked`, which counts as recorded) and [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) (stock runs in the chamber). Owner decision, verbatim: "start_free = yes: start 071-97, 98, 99 and 109 now." The plan's section "### 071-109" carries the evidence route.

### Acceptance criteria

1. **E-11 (pinned, not accepted), same rejection.** With the sink serving the recorded `s8-blocked` answer, `sendEvent` on stock and on the chamber both reject, with the same message after the arm prefix is removed, and stock's message names "Network request failed" and "Failed to fetch".
2. **E-11, the recorded failure.** The failure comes from the recorded fixture (`s8-blocked.json` records "Network request failed"), the sink ledger shows only `recorded-failure` outcomes (the recorded count) and no `refused` request.
3. **Not claimed.** E-12 stays open (no malformed body is recorded); the SR-41.7 pin in `test/adobe-071-73-sink-response-batch.test.js` stays as it is.
4. **No runtime change.** Nothing under `adapters/`, `connectors/`, `core/` or `drivers/` changes; no new recording and no live run.
5. **Evidence.** (Row stays open; count stays 79 of 304.) The guarded offline run (`AIRLOCK_OFFLINE=1`) is regenerated as the last non-docs commit, failure set equal to the base by test id, 0 outbound. The CHANGELOG records the pin.
6. **Fresh review.** The head carries `Jig-Spec: 071-109`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Test first (`test/adobe-071-109-network-failure.test.js`): one real-Chromium pair on `s8-blocked`. Risk noted by the plan: a reviewer may want an observable `onRequestFailure` outcome of its own; 071-73 found the pre-hidden style restore not observable. If so, E-11 stays open with this pinning test.

### Review v1 outcome

The fresh review failed acceptance: the test shows the message and the re-throw only. Probe: with `prehidingStyle` set and `renderDecisions: true` on `s8-blocked`, the chamber removes the `alloy-prehiding` style after the rejection, while stock still has it 3.5 s later. The outcomes are not equal, so no acceptance claim; no runtime change was made. The test is renamed to say NOT accepted, and the map row is `open | partial`.

### Review v2 outcome

The divergence is now pinned by its own test (`prehidingStyle: "body{opacity:0}"`, `renderDecisions: true`): both arms add `#alloy-prehiding` before the rejection; 3.5 s after it stock still has the style and the chamber has removed it. No runtime change. If the chamber is ever aligned with stock, that pin goes red and E-11 can be re-reviewed. The checker test now builds its context once per `withComment` call; both timeouts are back to their original values (300 s and the 180 s default).

### Review chain

v1 FAIL (the test proved the message and the re-throw only), v2 FAIL (sha256 4ea632d3; the pin did not pin the divergence), v3 PASS (sha256 95a4618b; fresh Opus reviewer, no findings, tree 8442e878e07987503787f058e965835fbb2ba2ec). Review record commit `2c0665399682fb579ae2664a4affe315208ba7d3`. Nothing accepted; the count stays 79 of 304.
