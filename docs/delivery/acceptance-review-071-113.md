# Per-ID acceptance review (071-113)

> DRAFT: written by the slice writer; the fresh review and the review commit are pending and are recorded by the coordinator.

Review date: 2026-12-16

Per-ID review of the 2 rows accepted by [slice 071-113](../specs/071-alloy-full-parity-completion/slice-113-assurance-validation.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-113.md](offline-replay-evidence/run-record-071-113.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-37 | PASS | "071-113 SR-37 ..." | on both arms the interact query carries `adobeAepValidationToken=<session>|<clientId>`; the session part equals the page `adb_validation_sessionid`, the client id is a uuid and equals the stored `localStorage` value, and the URL is the same apart from query values. |
| S-07 | PASS | "071-113 S-07 ..." | after load 1 the stock key `com.adobe.alloy.validation.clientId` holds a generated uuid on both arms; after load 2 on the same storage the value is unchanged and is sent again. |

Why the earlier premises no longer hold. ADR-0073 put SR-37 in Tier C (needs owner decision) and S-07 under "no sink-visible evidence". The token is a request query field and the client id is both a stored value and the second half of that field, so the ADR-0073 sink serializes it for the test to read. The session id is a URL parameter chosen by the test, like the config values of 071-100 (SR-25.1), the page storage of 071-99 (S-06) and the page-URL parameter of 071-99 (SR-41.6, `adobe_authoring_enabled`, accepted without an owner ruling); no response is invented (load 1 is the recorded s1-base body, load 2 is held and never answered).

R-22 in the compat report stays `synthetic` ("checked with SYNTHETIC page inputs only (064-22)") while SR-37 is accepted: R-22 is the 064-22 label for in-memory inputs with no two-arm Chromium run and no recorded response, and it is an under-claim; 071-113 adds the real-Chromium run on recorded s1-base bytes with only the session id test-chosen, so the map accepts the row and the report label is left unchanged on purpose.

The fresh review (v1, carried by v2) ruled that the test-chosen session id needs no owner ruling (OD-12), on the 071-99 SR-41.6 and 071-100 SR-25.1 precedents; both rows are accepted. No product change was made.

Count: **105 of 304** accepted; 94 open, 105 de-scoped (105 of 199 in scope); release closeout blockers 3 and 4 remain open.
