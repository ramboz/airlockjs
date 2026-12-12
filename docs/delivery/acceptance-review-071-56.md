# Per-ID acceptance review (071-56)

Independent semantic review of rows moved to `accepted` by the offline-replay rule
([slice 071-56](../specs/071-alloy-full-parity-completion/slice-56-offline-replay-acceptance.md),
[decision record](../decisions/owner-decision-offline-chromium.md)). A row is accepted only with a `PASS` line here and no `FAIL`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); the test passed, executed, with 0 non-fixture
requests and 0 synthetic fulfils in the guard ledger.

| ID | Verdict | Capture anchor and pin hash checked | Row text checked against test body |
|---|---|---|---|
| (none) | - | - | No row accepted. |

## Reclassified rows (not accepted)

All 84 former-`unanchored` rows stay open:

- 64 `differential`: owned by PERS-01, CMD-04/10/11/12 or LIFE-01; only differential or compared-clean evidence exists.
- 4 `synthetic` (SR-03.1 to SR-03.4): the only replay tests are the 069-01 tests, which serve SYNTHETIC bodies; the guard fails them.
- 3 `partial` (S-12.1 to S-12.3): mixed rows forced open as WIRE-02 lineage.
- 13 `no-replay-assertion` (each with its own reason in the map), including SR-13: the review reversed the first PASS because the b3 test checks only a UUID format and uses a hardcoded merge id; its `libraryInfo.version` anchor asserts SR-14.1, not SR-13.

Known follow-up: SR-14.1 is what that b3 assertion covers, but it sits outside the 84 rows 071-56 settles; it stays `no-evidence`.
