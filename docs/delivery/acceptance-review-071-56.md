# Per-ID acceptance review (071-56)

Independent semantic review of rows moved to `accepted` by the offline-replay rule
([slice 071-56](../specs/071-alloy-full-parity-completion/slice-56-offline-replay-acceptance.md),
[decision record](../decisions/owner-decision-offline-chromium.md)). A row is accepted only with a `PASS` line here and no `FAIL`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); the test passed, executed, with 0 non-fixture
requests and 0 synthetic fulfils in the guard ledger.

| ID | Verdict | Capture anchor and pin hash checked | Row text checked against test body |
|---|---|---|---|
| SR-13 | PASS | `test/fixtures/adobe-capture/s3-base.json`; `capture.alloy_loads[].sha256` = `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (the pin) | `adobe-b3-commands.test.js` runs `createEventMergeId` and `getLibraryInfo` worker-native on the replayed capture: asserts a UUID merge id, `libraryInfo.version` `2.31.1`, no error, and exactly one adobedc request (the recorded interact), so neither command reached the network. This is the register row's behavior. |

## Reclassified rows (not accepted)

The other 83 former-`unanchored` rows stay open:

- 64 `differential`: owned by PERS-01, CMD-04/10/11/12 or LIFE-01; only differential or compared-clean evidence exists.
- 4 `synthetic` (SR-03.1 to SR-03.4): the only replay tests are the 069-01 tests, which serve SYNTHETIC bodies; the guard fails them.
- 3 `partial` (S-12.1 to S-12.3): mixed rows forced open as WIRE-02 lineage.
- 12 `no-replay-assertion`: cited by a test or slice, but no passed offline replay asserts the row.

Known follow-up: SR-14.1 is asserted by the same test as SR-13 but sits outside the 84 rows 071-56 settles; it stays `no-evidence`.
