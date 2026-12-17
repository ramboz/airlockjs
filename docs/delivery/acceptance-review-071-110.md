# Per-ID acceptance review (071-110)

Review date: 2026-12-16

> Reviewed by independent fresh reviews (review commit `8ce0ee677cdb5bed6f80b311387b6faa5c1ed87a`; content reviews v6 PASS c8dc82f2…, v7 PASS f75f4294…). A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 3 rows accepted by [slice 071-110](../specs/071-alloy-full-parity-completion/slice-110-subscribe-ruleset-items.md). Each row replays the stock bundle and the airlock chamber in real Chromium, both served the recorded `s1-base` bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two arms. The rows are owned by a differential item (CMD-12) and count under owner decision OD-3 = (b), sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`: pinned stock bundle, recorded real-tag request, zero outbound, no synthetic response. Asserted in `test/adobe-071-110-subscribe-ruleset-items.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-110.md](offline-replay-evidence/run-record-071-110.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-09.2 | PASS | "071-110 SR-09.2 ..." | the command resolves exactly `{ unsubscribe }` (a function); calling it twice stops delivery to that subscriber and leaves the other one called once; the whole result is equal on stock and the chamber. |
| SR-09.4 | PASS | "071-110 SR-09.4 ..." | a subscriber added after an emission is called once at registration with the last emission (`{ propositions: [] }`); one added before any emission is not called; the callback order and the result are equal on both arms. SR-09.4 is shown on an empty cached emission, so the replayed content is not verified. |
| SR-09.6 | PASS | "071-110 SR-09.6 ..." | with the default boot (no personalization or `onDecisions` wiring) the subscriber is still called once on a page-view send with `{ propositions: [] }`, equal to stock. |

Points for the reviewer: the recorded response carries no ruleset item, so every emission is empty. That is why SR-09.1 (grouping, filtering, collect helper), SR-09.3 (surfaces and schemas filters, all indistinguishable from no filter) and SR-09.5 (only the order against the send promise shows) stay open and are pinned by `NOT accepted` tests.

Count: **85 of 304** accepted; 114 open, 105 de-scoped (85 of 199 in scope); release closeout blockers 3 and 4 remain open.
