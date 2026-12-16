# Per-ID acceptance review (071-98)

Review date: 2026-12-16

> DRAFT: written by the slice author; no independent review yet. The coordinator records the independent fresh review commit and the content-review verdicts here; until then the rows cite `PENDING-REVIEW-COMMIT`. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 2 rows accepted by [slice 071-98](../specs/071-alloy-full-parity-completion/slice-98-id-migration.md). Each row replays stock Alloy 2.31.1 and the airlock chamber in real Chromium against the ADR-0073 local receiving sink, which serves only the recorded `s1-base` bytes. The chamber arm gets `idMigrationEnabled` only from the chamber config file (ADR-0074). `s5-fresh` adds a chamber-only check of the identity acquire, because stock sends a direct interact there that the fixture does not record.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-98.md](offline-replay-evidence/run-record-071-98.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-28.1 | PASS | "071-98 SR-28.1 ..." | with `idMigrationEnabled: false` and a seeded `AMCV_<org>` cookie, the request carries no `identityMap` ECID and the cookie is unchanged; with no cookie none is written; stock and chamber agree. |
| SR-28.2 | PASS | "071-98 SR-28.2 ..." | with `idMigrationEnabled: true` and a seeded cookie, `xdm.identityMap.ECID` is the seeded ECID on stock and the chamber; with no cookie both write one `AMCV_` cookie holding the same acquired ECID. The Domain attribute differs and is pinned: stock sets a Domain (`.host`), the chamber writes host-only; seeded, stock keeps the host-only seed and adds a Domain cookie while the chamber overwrites the seed in place. This is a known divergence, not a granted Tier A change, so the write is not claimed as "as on stock". |

Points for the reviewer: the chamber arm boots with `consentHold: false` and no `consent` option. Passing `consent` makes the chamber send a set-consent request that `s1-base` does not record, which blocks the interact, so the purposes (`analytics_storage`, `personalization`) are not granted through a consent call here; with the hold off the cookie is readable and writable, as the replays show. A reviewer who requires an explicit purpose grant needs a fixture that also records set-consent. With the option true the cookie jar is read through `context.cookies()` and the two arms are compared on name, value and domain; they differ only on the domain.

Count: **81 of 304** accepted; 118 open, 105 de-scoped (81 of 199 in scope); release closeout blockers 3 and 4 remain open.
