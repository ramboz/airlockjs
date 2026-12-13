# Per-ID acceptance review (071-65)

Review date: 2026-12-13

> Confirmed: written by the slice author and passed by a fresh independent Opus review. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 1 row accepted by [slice 071-65](../specs/071-alloy-full-parity-completion/slice-65-rec-2-local-recording.md) (12 rows tried), each replayed through Airlock against a local recording of the pinned stock Alloy 2.31.1 bundle (`boot:false`, zero outbound requests) or, for SR-13, the committed s3-base capture used for its request shape (the Airlock request is aborted, and its body is checked).
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `0e9dc15992925d213e3a4eb6d2032d593ff0b063`; run record: [run-record-071-65.md](offline-replay-evidence/run-record-071-65.md). Anchor fixture: `test/fixtures/adobe-capture/local-recording-071-65.json`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-13 | PASS | "071-65 SR-13 ..." | `createEventMergeId` returns `{ eventMergeId: uuid }` (the recorded stock shape, a new id per call), and that id sent as `xdm.eventMergeId` is the id on the replayed request. |

Rows tried and kept open (each has a test that records the divergence or reachability finding): E-19.2 (partial: stock with debug logging warns "Unable to append identity to url. Consent is pending."; Airlock matches the pending posture, the unchanged result and zero requests, but `debugEnabled` is not forwarded and `setDebug` is not a host command, so the warning cannot be observed), E-06.3 (partial: only the string type, from 071-63, is replayed through the chamber; the other six are not reachable or not forwarded), E-06.6 and E-06.9 (reachability re-check: not reachable through the forwarded configuration), E-15, E-16 and SR-22.3 (function values do not cross the airlock), E-18 and E-19.3 (Airlock cannot configure default `out`), SR-35.3 (no configuration-level `edgeConfigOverrides`). SR-27.2 was tried and not recorded: stock attempted a network request.

Points for the reviewer: SR-13's anchor binds the Airlock id to the replayed wire request, and the stock shape comes from the recording; the old reversal (UUID format only) is addressed because the new test asserts the id on the wire.

Count: **39 of 304** accepted; 265 open; release closeout blockers 3 and 4 remain open.

Deferred LOW (review v2): the title of the 071-56 checker test at line 35 says 40/2 but should say 39/1. That file is evidence-hashed, so it is left unchanged here and gets fixed at the next rerun that binds it.
