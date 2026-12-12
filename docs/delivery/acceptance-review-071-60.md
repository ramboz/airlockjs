# Per-ID acceptance review (071-60)

Per-ID review of the 11 rows added by [slice 071-60](../specs/071-alloy-full-parity-completion/slice-60-h1-replay-batch.md). A row stays accepted only with a `PASS` line and no `FAIL`. The verdict lines below are the slice author's draft; the independent fresh Opus review (coordinator C29) confirms or replaces them before the `Jig-Review` trailer is added.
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
| SR-30.7 | PASS | "071-60 SR-30.7 ..." | timestamp and implementationDetails on every sent event (s1-base, s3-base); a narrower context list is not claimed. |
| SR-14.2 | PASS | "071-60 SR-14.2 ..." | `libraryInfo.configs` equals the recorded `getLibraryInfo` step with the capture's `clickCollectionEnabled: false`. |
| SR-14.3 | PASS | "071-60 SR-14.3 ..." | `libraryInfo.commands` equals the recording and is sorted. |
| SR-14.4 | PASS | "071-60 SR-14.4 ..." | `libraryInfo.components` equals the recording. |

Count: **13 of 304** accepted; 291 open; release closeout blockers 3 and 4 remain open.
