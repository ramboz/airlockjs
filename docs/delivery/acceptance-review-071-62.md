# Per-ID acceptance review (071-62)

Review date: 2026-12-12

> Reviewed by an independent fresh Opus reviewer (coordinator C30), tree `57b7547cdf2b3b87207ae9b8f1427d6cdcbc0c75`; the verdicts below are the confirmed per-ID results. A row is accepted only with a `PASS` line and no `FAIL`.

Per-ID review of the 9 rows tried by [slice 071-62](../specs/071-alloy-full-parity-completion/slice-62-h3-replay-batch.md).
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `d1ac3692dd85001e736c0838446ab9cef531ab99` (a rerun; the first run at `043e74e5` is superseded, see the run record); run record: [run-record-071-62.md](offline-replay-evidence/run-record-071-62.md). Every entry below has status `passed`, nonFixtureRequests `0`, syntheticFulfils `0`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-03.1 | PASS | "071-62 SR-03.1 ..." | the s9-00 answer has no `personalization:decisions` handle and `propositions` is still `[]` (equal to the recorded step result); s1-base fills the same array with the 2 recorded `__view__` items. |
| SR-03.2 | PASS | "071-62 SR-03.2 ..." | s4-active-base with `renderDecisions: true`: of three propositions two are render-attempted, and `decisions` holds exactly the one that is not (equal to the recorded ids); s4-base, all rendered, gives `decisions` `[]`. |
| SR-41.4 | PASS | "071-62 SR-41.4 ..." | the same s4-active-base answer renders under `true` (2 interact requests, a display notification) and, for omitted and explicit `false`, returns 3 unrendered propositions with 1 request. |
| SR-04.1 | PASS | "071-62 SR-04.1 ..." | the page's custom xdm (`eventMergeId`, `_airlock064`) from the s3-base recording reaches `events[0].xdm` on the wire. |
| SR-04.5 | FAIL | "071-62 SR-04.5 ..." | the recording carries `meta.configOverrides`; the airlock request does not (the handle diagnoses `edgeConfigOverrides` as host-owned, `adapters/eds/alloy-bridge.js:308-309`). Row stays open; probable real gap. |
| SR-12.1 | PASS | "071-62 SR-12.1 ..." | the recorded set-consent response carries an `identity:result` handle, yet `setConsent` resolves with `{}` (equal to the recorded step result), exposing no ECID. |
| SR-12.2 | PASS | "071-62 SR-12.2 ..." | for s6-in (`y`) and s6-out (`n`) the set-consent request's `consent` array deep-equals the input and the recorded request. |
| E-19.1 | PASS | "071-62 E-19.1 ..." | with consent pending (s6-pending-in) two sends make no egress for 1 s; after `setConsent` both settle, in the recorded order set-consent, interact, interact. The map anchors the row to the real capture `s6-pending-in.json` (the checker ban was narrowed to the `PENDING-RERECORD` placeholder). |
| S-04.4 | FAIL | "071-62 S-04.4 ..." | the `Adobe.2.0` hash key is absent before and `eddc028c` (as recorded) after `setConsent`, but only that one `standard.version` key is recorded, so "for each key" is unproven. Row stays open. |

Count: **26 of 304** accepted; 278 open; release closeout blockers 3 and 4 remain open.
