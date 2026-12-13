# Per-ID acceptance review (071-65)

Review date: PENDING

> DRAFT: written by the slice author; the independent Opus review is pending. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 2 rows accepted by [slice 071-65](../specs/071-alloy-full-parity-completion/slice-65-rec-2-local-recording.md) (12 rows tried), each replayed through Airlock against a local recording of the pinned stock Alloy 2.31.1 bundle (`boot:false`, zero outbound requests) or, for SR-13, a committed capture.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `2f31bed1afc2c44c0f45cd1fe49c40862fbb569a`; run record: [run-record-071-65.md](offline-replay-evidence/run-record-071-65.md). Anchor fixture: `test/fixtures/adobe-capture/local-recording-071-65.json`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-19.2 | PASS | "071-65 E-19.2 ..." | with consent pending, `appendIdentityToUrl` returns its options unchanged (`{ url }` as given), equal to the recorded stock result, with no outbound request. |
| SR-13 | PASS | "071-65 SR-13 ..." | `createEventMergeId` returns `{ eventMergeId: uuid }` (the recorded stock shape, a new id per call), and that id sent as `xdm.eventMergeId` is the id on the replayed request. |

Rows tried and kept open (each has a test that records the divergence or reachability finding): E-06.3 (partial: only the string type, from 071-63, is replayed through the chamber; the other six are not reachable or not forwarded), E-06.6 and E-06.9 (reachability re-check: not reachable through the forwarded configuration), E-15, E-16 and SR-22.3 (function values do not cross the airlock), E-18 and E-19.3 (Airlock cannot configure default `out`), SR-35.3 (no configuration-level `edgeConfigOverrides`). SR-27.2 was tried and not recorded: stock attempted a network request.

Points for the reviewer: SR-13's anchor binds the Airlock id to the replayed wire request, and the stock shape comes from the recording; the old reversal (UUID format only) is addressed because the new test asserts the id on the wire. E-19.2's Airlock arm uses `consentHold` undefined (pending posture); stock used `defaultConsent:"pending"`.

Count: **40 of 304** accepted once the review passes; 264 open; release closeout blockers 3 and 4 remain open.
