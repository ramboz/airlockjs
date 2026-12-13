# Per-ID acceptance review (071-64) — DRAFT

Review date: 2026-12-12

> **DRAFT.** Not yet reviewed. The verdicts below are the writer's proposal; the independent fresh Opus review (coordinator C31) replaces this file's verdict column and this banner. A row stays accepted only with a non-draft `PASS` line and no unsuperseded `FAIL`. A `FAIL` in an earlier review is superseded only by a later non-draft review whose `PASS` line for the same ID names it ("supersedes acceptance-review-071-NN"); a draft file (this one, until the independent review replaces the banner) counts only while the row's map cell is `PENDING-REVIEW-COMMIT`, never once it holds a commit SHA (acceptance gate R55-8, see lightweight-decisions 2026-12-12).

Per-ID review of the 3 rows re-tried by [slice 071-64](../specs/071-alloy-full-parity-completion/slice-64-reacceptance-bug-fix-rows.md) after bug fixes 009 (SR-14.2), 010 (S-01) and 011 (SR-04.5).
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `adb48c7a51b2a683796d98089f33edc0f8172977` (a rerun after the S-01 host-only assertion; the first run at `02bce2c4` is replaced, see the run record); run record: [run-record-071-64.md](offline-replay-evidence/run-record-071-64.md). Every entry below has status `passed`, nonFixtureRequests `0`, syntheticFulfils `0`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-14.2 | PASS | "071-64 SR-14.2 ..." | with a page `onBeforeEventSend` (configured through the bridge) and boot `onBeforeLinkClickSend`, `getLibraryInfo().configs` holds those two functions as their exact source text, which differs from the recorded Alloy default; every other entry equals the recorded s1-base `configs`. supersedes acceptance-review-071-60. |
| S-01 | PASS | "071-64 S-01 ..." | both recorded `state:store` entries carry `SameSite=None`; the page cookie jar holds each cookie with that SameSite, Secure (which `None` requires; owner decision A), the recorded value and the recorded `maxAge` lifetime. Domain is never carried (decision A) and none is recorded. supersedes acceptance-review-071-61. |
| SR-04.5 | PASS | "071-64 SR-04.5 ..." | with the host boot option `allowEdgeConfigOverrides: true` the interact request's `meta.configOverrides` equals the recorded s9-00 request and the result equals the recorded step; by default (owner decision B, ADR-0071) it is dropped with an `unsupported-option` diagnostic. The row is accepted as "carried under the host opt-in". supersedes acceptance-review-071-62. |

Count: **29 of 304** accepted; 275 open; release closeout blockers 3 and 4 remain open.
