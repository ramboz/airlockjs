# Per-ID acceptance review (071-102)

Review date: 2026-12-16

> DRAFT: not yet reviewed. A row is accepted only with a reviewed `PASS` line and no unsupported claim; the review commit and the fresh review verdicts are stamped here by the coordinator.

Per-ID review of the 1 row accepted by [slice 071-102](../specs/071-alloy-full-parity-completion/slice-102-one-time-referrer.md). The row replays the stock bundle and the airlock chamber in real Chromium on the recorded `s1-referrer` fixture, each arm served only the recorded bytes by the ADR-0073 sink, and compares the two arms. It rests on a row-only Tier A product change granted by owner decision OD-2, sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`; no new recording was made.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-102.md](offline-replay-evidence/run-record-071-102.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-30.6 | PENDING | "071-102 SR-30.6 ..." | with only `oneTimeAnalyticsReferrer` listed (no `web`), stock and the chamber both send the recorded referrer and the whole request bodies agree; with `web` also listed both still agree; without the group neither carries it, and the page URL and title do not cross on either arm |

Points for the reviewer: the product change is two lines in two files, the main-thread `web` filter in `adapters/eds/index.js` keeps `referrer` and the stock shim in `connectors/alloy/stock-shim.js` copies `document.referrer`, both only when `oneTimeAnalyticsReferrer` is listed. The 071-71 pin that said the chamber omitted the referrer was converted to expect agreement.

Count: **79 of 304** accepted; 120 open, 105 de-scoped (79 of 199 in scope); release closeout blockers 3 and 4 remain open.
