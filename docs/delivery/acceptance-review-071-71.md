# Per-ID acceptance review (071-71)

Review date: PENDING

> DRAFT: written by the slice author; the independent Opus review is pending. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 4 rows accepted by [slice 071-71](../specs/071-alloy-full-parity-completion/slice-71-sink-request-batch-1.md) (10 rows tried). Each row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two requests.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `36e182bcb183c411c5988e2ff8604aedd222085b`; run record: [run-record-071-71.md](offline-replay-evidence/run-record-071-71.md); sink ledger: `offline-replay-evidence/sink-ledger-071-71.json` (11 received, 11 served, 0 refused).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-04.2 | PASS | "071-71 SR-04.2 ..." | `sendEvent` `data` is on the request as `events[0].data`, equal to the stock request's, and the two bodies differ only in generated fields. |
| SR-04.3 | PASS | "071-71 SR-04.3 ..." | `sendEvent` `type` is `events[0].xdm.eventType`, equal to the stock request's; bodies equal apart from generated fields. |
| SR-12.3 | PASS | "071-71 SR-12.3 ..." | every `setConsent` `identityMap` entry passed is in the consent request's `identityMap` for both stock and chamber, and the two consent bodies are equal. |
| SR-30.8 | PASS | "071-71 SR-30.8 ..." | with `context: ["web"]` neither request carries the device, environment or placeContext data, both carry `xdm.web`, and the bodies are equal. |

Rows tried and kept open: SR-04.4 (partial: stock sends `xdm.eventMergeId`, the chamber does not; option not forwarded), S-04.3 (partial: with a stale stored consent hash and no cookies stock sends the consent again, the chamber sends none), SR-25.1 (no recorded non-default edge host for the sink to serve), SR-30.5 and SR-30.6 (option not forwarded), SR-41.6 (no authoring mode in the chamber).

Points for the reviewer: the drop-outs at batch start follow ADR-0073 line 124 (option not forwarded, no product change). SR-30.8 asserts absence of the left-out groups on both sides; check the "whole clause" reading.

Count: **47 of 304** accepted once the review passes; 257 open; release closeout blockers 3 and 4 remain open.
