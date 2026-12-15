# Per-ID acceptance review (071-83)

Review date: 2026-12-17

> Reviewed by independent fresh reviews (v1 FAIL, v2 PASS, v3 FAIL, v4 PASS on tree 6511b27206a84758fa9b53e598f96e44aa3871a1). Review commit: `108d7584ac16341f8ca669a55f5932fa3433bf17`. Review sha256: v1 986fc50834f194b78bba49cb2e3e16f5be09f84ef68520f7754d4796b483f3d4; v2 fd0c8e457d8a522bb2e451e96cb3639d1f9d778e75bd02f94e056882300b8d37; v3 d180fb0eaa6b34ec1ca5b63b819ed7e3bbdb868e1acac412ec57aba644c0ae21; v4 40ffcf28b757af9ae295995f8831fb6ae677f276bc80cbddb6943db3cb120ad2.

Disclosure: `local-recording-071-83.json` (the Q6 recording) is a local-only stock recording made under ADR-0074's 071-83 plan: the recorder replaced the page's own fetch and sendBeacon with an in-page stub that records the request and never sends it, behind a route guard that aborts and counts anything leaving the page origin (rig/adobe-local-recording.mjs:240-243, :319-325), with 0 outbound requests and no credentials.

Per-ID review of the 6 rows accepted by [slice 071-83](../specs/071-alloy-full-parity-completion/slice-83-onbeforeeventsend-chamber-file.md). Each row runs an `onBeforeEventSend` declared in the chamber config file through the real chamber in real Chromium (the Airlock arm aborts every request and reads the wire event from the aborted body) and compares the result with the stock bundle's recorded run (`local-recording-071-65.json`, `-071-75.json`, `-071-83.json`, all recorded locally, 0 outbound). Asserted in `test/adobe-071-83-chamber-hook.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-83.md](offline-replay-evidence/run-record-071-83.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-15 | PASS | "071-83 E-15 ..." | a hook that throws makes `sendEvent` reject with the recorded stock error text, the hook ran once and no request is sent. |
| E-16 | PASS | "071-83 E-16 ..." | a hook that returns `false` makes `sendEvent` resolve (no error), the hook ran once and no request is sent. |
| SR-21.1 | PASS | "071-83 SR-21.1 ..." | the xdm fields the hook sets, and the collected context around them, match the recorded stock wire event; a collected field the hook deletes is absent; a reassigned xdm is exactly what stock sent. |
| SR-21.2 | PASS | "071-83 SR-21.2 ..." | a hook that empties `xdm` sends no `xdm` on both arms; the chamber does not add the collected context back. |
| SR-21.3 | PASS | "071-83 SR-21.3 ..." | the hook's mutation of `data` is on the wire exactly as the recorded stock `data`; reassigning `data` sends exactly the reassigned object. |
| SR-21.4 | PASS | "071-83 SR-21.4 ..." | a return of `true`, `undefined` or `0` sends the event as stock does; only the literal `false` cancels (that is E-16). |

Provenance: `local-recording-071-75.json` is copied verbatim from commit 2529eb02 (harness 5ba06bb6, local branch `071-75-retry-slice`), recorder unchanged; `local-recording-071-83.json` names harness commit 38201588, which is 7e4a9b7d after the rebase (recorder identical). The Q6 pair also runs through `initMartech` (b5 harness).

Points for the reviewer: no product change was needed, the tests passed on their first run, so the review should check that each assertion is not vacuous (the hook-call counts come from the chamber worker's console, and the deleted-field test also asserts the recorded stock event lacks the field). E-16: stock resolves `{}`, the chamber handle resolves `{ propositions: [], decisions: [], destinations: [] }`, its usual empty result shape; the test pins both and the row is accepted on "resolves, nothing sent". The Q6 pair (a hook writing `data.__adobe.analytics` without creating `data.__adobe`) matches stock but is not a row. The path-budget chamber arm and the two AC2 known-failure lines are untouched (see the slice residuals).

Count: **65 of 304** accepted; 134 open, 105 de-scoped (65 of 199 in scope); release closeout blockers 3 and 4 remain open.
