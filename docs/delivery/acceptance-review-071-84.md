# Per-ID acceptance review (071-84)

Review date: 2026-12-17

> Reviewed by independent fresh reviews (v3 FAIL, fixed; v3b; v4 PASS on tree 4de8a44abeca52028da4387fac6dd94eee292e46). Review commit: `ae85c1e7a7a27b0d6ccbcd19dbb1570a0064b687`. Review sha256: v3 52f2aa7d4fb69c73c73c8642bdf9f37dda1947fee447e85b3a80b5fbc686fbc3 (FAIL, fixed); v3b c812bfd2a9e4ea1c11099103dd7904db87921c8ac901d7e90376d91f2c49a402; v4 353b989e1283fe695bf9bda39505b58b3626aab123ec566541b823460b70e365 (PASS).

Per-ID review of the 7 rows accepted by [slice 071-84](../specs/071-alloy-full-parity-completion/slice-84-link-filters-chamber.md). Each row clicks a real link in real Chromium with the link filter declared only in the chamber config file (the Airlock arm aborts every request and reads the wire event from the aborted body) and compares the result with the stock bundle's recorded run (`local-recording-071-75.json`, `local-recording-071-84.json`, both recorded locally, 0 outbound). Asserted in `test/adobe-071-84-link-filters.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-84.md](offline-replay-evidence/run-record-071-84.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-22.1 | PASS | "071-84 SR-22.1 ..." | a `filterClickDetails` returning `false` sends no request, as the recording; a returned Promise is not awaited, so the click is sent, as the recording; the filter's property keys equal the stock keys. |
| SR-22.2 | PASS | "071-84 SR-22.2 ..." | the link name and region the filter edits are on the wire event exactly as stock sent them. |
| SR-22.3 | PASS | "071-84 SR-22.3 ..." | stock never calls `filterClickProperties` (recorded calls 0, click unchanged, edit and drop scenarios); the chamber accepts it, never calls it and sends the same click. |
| SR-23.1 | PASS | "071-84 SR-23.1 ..." | the deprecated `onBeforeLinkClickSend` runs once as the fallback with the recorded argument shape and the click is sent. |
| SR-23.2 | PASS | "071-84 SR-23.2 ..." | the legacy hook returning `false` sends no request and runs once, as recorded. |
| SR-23.3 | PASS | "071-84 SR-23.3 ..." | the legacy hook's xdm and data edits are on the wire event as stock sent them (`activitymap.page` normalized). |
| SR-23.4 | PASS | "071-84 SR-23.4 ..." | with grouping on, request counts for no filter, legacy only, modern only and both equal the recordings; the legacy hook sends an internal link at once; with both set the modern filter runs once and the legacy hook does not. |

Points for the reviewer: the product change is the plain-data click copy sent to the chamber (`connectors/alloy/click-filter.js`, `adapters/eds/chamber-link-filter.js`). `clickedElement` is plain data, not a DOM node: an owner-accepted divergence (ADR-0074 lines 31, 175, 201), set aside for SR-22.1 and SR-23.1 because the recorded request counts, hook call counts, argument keys and wire events all match, so the chamber round trip is not observable against a recording. SR-22.3 rests on the one new local stock recording granted by the owner (`owner-decision-c41-batch2.md`, sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`). Check that the assertions are not vacuous: hook call counts come from the chamber worker's console, and the test fails 7 of 8 without the implementation. A ninth test (not tied to a row) clicks in the same task as the boot call and expects the chamber-file filter to suppress it; it failed (one request sent) before the click was held from the chamber's `init`, and passes now.

Count: **76 of 304** accepted; 123 open, 105 de-scoped (76 of 199 in scope); release closeout blockers 3 and 4 remain open.
