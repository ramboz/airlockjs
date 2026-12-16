---
status: in-progress
frame_review: false
dependencies: [071-81, 071-82]
last_verified: 2026-12-16
---

## Slice 071-98 — idMigrationEnabled from the chamber config file (ADR-0074)

**Goal:** Prove that `idMigrationEnabled`, set only in the chamber config file, behaves as on stock Alloy for the legacy `AMCV_<org>` cookie. Closes acceptance rows SR-28.1 (false: the legacy cookie is neither read nor written) and SR-28.2 (true: an existing legacy ECID cookie becomes the identity). No runtime change: the option is a file key handed to stock `configure` (ADR-0074 section 2), and the chamber already grants the `AMCV_` cookie prefix (`connectors/alloy/connector.js`, `ALLOY_COOKIE_NAMES`).

**Plain summary.** Stock Alloy can reuse an ECID that an older Adobe Visitor tag stored in the `AMCV_<org>` cookie. A site turns that off with `idMigrationEnabled: false`. Airlock takes the option from the chamber file. This slice runs stock and the chamber side by side against the local receiving sink, with the cookie present and absent and the option true and false, and compares what each one sends and stores.

**Decision record.** [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) (the option is file-side) and [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (sink-served evidence). Owner decision of 2026-12-16: "start_free = yes: start 071-97, 98, 99 and 109 now." No Tier A change, no live run and no new recording; the sink serves only existing fixtures.

### Acceptance criteria

1. **Chamber file.** `idMigrationEnabled` true and false are each accepted from the chamber config file (rig stand-ins `rig/alloy-id-migration-on-config.js` and `rig/alloy-id-migration-off-config.js`) and reach stock `configure`.
2. **SR-28.1, false.** With the option false and a seeded `AMCV_<org>` cookie, the request on stock and on the chamber carries no `identityMap` ECID, and the seeded cookie is left unchanged. With no cookie and the option false, no `AMCV_` cookie exists after the run.
3. **SR-28.2, true.** With the option true and a seeded `AMCV_<org>=MCMID|<ecid>`, the request on stock and on the chamber carries that ECID in `xdm.identityMap.ECID`. With no cookie and the option true, an `AMCV_` cookie holding the acquired ECID is written on both arms with the same value, read from the browser cookie jar (`context.cookies()`, so the Domain attribute is visible). **Known divergence, pinned, not a granted Tier A change:** stock writes it with a Domain (`.host`), the chamber host-only; with a seeded host-only cookie, stock keeps the seed and adds a Domain cookie, the chamber overwrites the seed in place. With the option false both arms leave an identical jar.
4. **Both fixtures.** The rows are accepted on the `s1-base` interact, stock against the chamber. `s5-fresh` is chamber-only corroboration of the identity acquire (stock sends a direct interact that fixture does not record), run with the default cookie settings, and its sink records are labelled `s5-fresh-corroboration`. Each arm is served only recorded bytes by the sink.
5. **Consent.** The chamber arm boots with `consentHold: false` and the stock arm with `defaultConsent: "in"`, so the `analytics_storage` and `personalization` purposes that the `AMCV_` grant needs are open on both arms.
6. **Evidence.** The guarded offline run is regenerated as the last non-docs commit, failure set equal to the base by test id, 0 outbound. Acceptance map, status, gap register, spec, README and CHANGELOG count 82 of 304 accepted.
7. **Fresh review.** The head carries `Jig-Spec: 071-98`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-98-id-migration.test.js`). The option is only a file key, so the test is expected to pass on first run if the chamber matches stock; it is mutation-checked by swapping the chamber file to the opposite value, which must fail the comparison. If the chamber diverges on something the row claims, the row stays open with a pinning test and the divergence is reported as a Tier A question. A divergence outside the row's claim (here the cookie's Domain attribute) is pinned in the test and reported, and does not block acceptance.
