# Per-ID acceptance review (071-94)

Review date: 2026-12-16

> DRAFT: written by the slice author; an independent fresh review has not run yet. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8). The coordinator runs the review and stamps the review commit.

Per-ID review of the 1 row accepted by [slice 071-94](../specs/071-alloy-full-parity-completion/slice-94-stored-consent-in-cookie.md). The row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), from the redacted fixture derived offline from the preserved 071-92 live capture. Asserted in `test/adobe-071-93-or2-replay.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-94.md](offline-replay-evidence/run-record-071-94.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-27.2 | PASS | "071-94 SR-27.2 ..." | with a stored `general=in` consent cookie and `defaultConsent: "out"` on both arms, stock sends 1 interact and the chamber sends 1 interact in the same request order, and the send settles. |

Points for the reviewer: this is the owner-approved 5th Tier A product change, row-only (`q1_stored_yes_cookie=match`; ADR-0073 exception like E-17; trade-off in the ADR-0007 amendment: a cookie page script can write now opens the seam for a stored `in`). The change is in `connectors/alloy/consent.js` (`storedAlloyConsentIn`) and `adapters/eds/index.js` (applied after `host.init`, only when no page consent vector is given). Chamber-only tests keep a stored `out`, a missing, a malformed (`general=in2`, `garbage`) and an other-org cookie held. The earlier 064-18 stale-cookie test now passes an explicit `consent: {}` vector so it still pins the seal hold. "Page setConsent still overrides" is not replay-testable (the sink refuses an unrecorded `privacy/set-consent`); it rests on `applyVector` mutating the same live consent.

Count: **59 of 304** accepted; 140 open, 105 de-scoped (59 of 199 in scope); release closeout blockers 3 and 4 remain open.
