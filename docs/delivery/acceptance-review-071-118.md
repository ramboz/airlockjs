# Per-ID acceptance review (071-118)

> DRAFT: written by the slice writer; the coordinator's fresh review rules on it and replaces this banner.

Review date: 2026-12-16

Per-ID review of the 1 row accepted by [slice 071-118](../specs/071-alloy-full-parity-completion/slice-118-stored-click-page-name.md), under owner decision OD-8 (Tier A for S-09 only: `adapters/eds/link-click.js`). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-118.md](offline-replay-evidence/run-record-071-118.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| S-09 | PASS | "071-118 S-09 after the next page-view event the stored click entry carries the page name, as on stock" | a link click is stored, a second page-view event with a page name follows, and the stored click entry on the chamber is compared with the stock one from the 071-104 local recording: both hold one record with the page name and `pageIDType` 1, and neither removes the key. |

Note: the register wording is corrected to "stored, then overwritten with the page name" (OD-8). E-35 (`link-click.js:175-191`) is not changed and stays pinned open by `test/adobe-071-111-click-failure-logged.test.js`.

Count: **101 of 304** accepted; 98 open, 105 de-scoped (101 of 199 in scope); release closeout blockers 3 and 4 remain open.
