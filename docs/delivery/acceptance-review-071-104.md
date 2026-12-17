# Per-ID acceptance review (071-104)

Review date: 2026-12-16

> Reviewed by independent fresh reviews (review commit `45d25badffd29a94335bdb12cc41fe12f8a6ce81`; content reviews v3 PASS c677dc76…, v4 PASS 24cfbe94…). A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 8 rows accepted by [slice 071-104](../specs/071-alloy-full-parity-completion/slice-104-click-collection-keys.md). Each row clicks real links in real Chromium on the stock bundle and on the airlock chamber, and compares the two arms, including the click request. Stock was recorded locally with no network (`test/fixtures/adobe-capture/local-recording-071-104.json`, 0 outbound, requests held and never answered) under owner decision OD-3 = (b) / OD-4 = (a), sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`. The rows are differential-owned, so they count only on the 071-56 replay conditions (pinned stock bundle, held real-tag request, zero outbound, no synthetic response). Asserted in `test/adobe-071-104-click-collection-storage.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-104.md](offline-replay-evidence/run-record-071-104.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-26.1 | PASS | "071-104 SR-26.1 ..." | with `clickCollectionEnabled: false` stock and the chamber send no event for an internal or an external click; with it on, one exit link is sent. |
| SR-26.2 | PASS | "071-104 SR-26.2 ..." | `internalLinkEnabled: false` suppresses only internal links (the external click is still an exit link); on, the internal click is sent as `other`. |
| SR-26.3 | PASS | "071-104 SR-26.3 ..." | `externalLinkEnabled: false` suppresses only external links; on, the external click is sent as `exit`. |
| SR-26.4 | PASS | "071-104 SR-26.4 ..." | `downloadLinkEnabled: false` suppresses only download links; on, the pdf click is sent as `download`. |
| SR-26.5 | PASS | "071-104 SR-26.5 ..." | with `eventGroupingEnabled` off an internal click is sent at once; on, the click step sends nothing and the next page-view request carries the link; an external click is always sent at once. |
| SR-26.6 | PASS | "071-104 SR-26.6 ..." | with `sessionStorageEnabled` the saved click sits in sessionStorage under the click-data key with the same value as stock; off, no click key exists. |
| SR-26.7 | PASS | "071-104 SR-26.7 ..." | `downloadLinkQualifier` defaults to document extensions; a custom pattern matches the lowercased, query-trimmed URL and replaces the default. |
| SR-26.8 | PASS | "071-104 SR-26.8 ..." | a `download` attribute makes a link a download even when the qualifier does not match; an empty attribute does not. |

Points for the reviewer: S-09 is deliberately not accepted. Stock does not remove the stored click; after the next page-view event it overwrites the entry with the page name (`pageIDType` 1), while the chamber leaves the page URL (`pageIDType` 0); the test pins this as open. The page URL and key order are normalized (the replay page carries a capture query string), and the chamber's retried identical request bodies are deduplicated. No response is served or invented anywhere under `test/fixtures/adobe-capture`.

Count: **93 of 304** accepted; 106 open, 105 de-scoped (93 of 199 in scope); release closeout blockers 3 and 4 remain open.
