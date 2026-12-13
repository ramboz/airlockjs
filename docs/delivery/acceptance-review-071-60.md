# Per-ID acceptance review (071-60)

Review date: 2026-12-12

Per-ID review of the 11 rows added by [slice 071-60](../specs/071-alloy-full-parity-completion/slice-60-h1-replay-batch.md). A row stays accepted only with a `PASS` line and no `FAIL`. Verdicts are those of the independent fresh Opus review (coordinator C29, v1, saved outside the repo).
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `e68725e04193b2e30670e7b63cfaec93393f415e`, tree `169219aa22ccacb30808a4ae4a7f70050c18c3ee`; run record: [run-record-071-60.md](offline-replay-evidence/run-record-071-60.md). Every entry below has status `passed`, nonFixtureRequests `0`, syntheticFulfils `0`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-25.3 | PASS | `test/adobe-071-60-row-replays.test.js`, "071-60 SR-25.3 ..." | replays s1-base and s8-non200 with a configured datastreamId; the interact URL `configId` equals it and the recording. |
| SR-27.1 | PASS | "071-60 SR-27.1 ..." | `defaultConsent` is `in`; only `/ee/v1/interact` leaves, no set-consent request. |
| SR-28.3 | PASS | "071-60 SR-28.3 ..." | `query.identity.fetch` is `["ECID","CORE"]`, as recorded; third-party cookies on. |
| SR-30.1 | PASS | "071-60 SR-30.1 ..." | `xdm.web` equals the recording for s1-base and s1-referrer. |
| SR-30.2 | PASS | "071-60 SR-30.2 ..." | `xdm.device` equals the recording for s1-base and s1-viewport. |
| SR-30.3 | PASS | "071-60 SR-30.3 ..." | `xdm.environment` equals the recording for s1-base and s1-viewport. |
| SR-30.4 | PASS | "071-60 SR-30.4 ..." | `placeContext` on the page-view event only (s1-base, s1-timezone); offset matches the timezone. |
| SR-30.7 | FAIL | "071-60 SR-30.7 ..." | only the default context list is replayed; no fixture narrows `context`, so "always collected, whatever is listed" is not proven. Row stays open. |
| SR-14.2 | FAIL | "071-60 SR-14.2 ..." | function-valued serialization is exercised only on Alloy's internal default; airlock does not forward page function options into the chamber (adapters/eds/index.js:1870-1880, alloy-bridge.js:14,292). Row stays open. |
| SR-14.3 | PASS | "071-60 SR-14.3 ..." | `libraryInfo.commands` equals the recording and is sorted. |
| SR-14.4 | PASS | "071-60 SR-14.4 ..." | `libraryInfo.components` equals the recording. |

Count: **11 of 304** accepted; 293 open; release closeout blockers 3 and 4 remain open.
