# Per-ID acceptance review (071-61)

Review date: 2026-12-12

> Reviewed by an independent fresh Opus reviewer (coordinator C29); the verdicts below are the confirmed per-ID results (an unreviewed-draft banner left in by mistake is removed by 071-64). A row is accepted only with a `PASS` line and no `FAIL`. S-01 was later re-tried by 071-64, see [acceptance-review-071-64.md](acceptance-review-071-64.md).

Per-ID review of the 11 rows tried by [slice 071-61](../specs/071-alloy-full-parity-completion/slice-61-h2-replay-batch.md).
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `9923f0364e0b50db42992be13aa75a9ed3e73004`; run record: [run-record-071-61.md](offline-replay-evidence/run-record-071-61.md). Every entry below has status `passed`, nonFixtureRequests `0`, syntheticFulfils `0`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-25.2 | FAIL | "071-61 SR-25.2 ..." | only the default `edgeBasePath` "ee" is recorded and the adapter does not forward a custom one; "whatever is configured" is not proven. Row stays open. |
| SR-25.4 | FAIL | "071-61 SR-25.4 ..." | no URL carries the org, but the cookie-naming clause is unproven: the kndctr names come from the recorded `state:store` keys and the fixture's own storage_after. Row stays open. |
| SR-25.5 | PASS | "071-61 SR-25.5 ..." | first request to `adobedc.demdex.net`; after the demdex request fails, the retry goes to `edge.adobedc.net` (s1-base, s8-blocked). |
| SR-25.6 | PASS | "071-61 SR-25.6 ..." | cluster cookie `or2` yields `/ee/or2/v1/interact`, matching the recording. |
| SR-36 | PASS | "071-61 SR-36 ..." | `getIdentity().edge` is `{regionId: 9}` from `x-adobe-edge` (s5-fresh); empty with no network call (s5-returning). |
| E-14 | PASS | "071-61 E-14 ..." | the demdex request fails, then the same requestId is retried against `edge.adobedc.net` (s8-blocked). |
| SR-10.2 | PASS | "071-61 SR-10.2 ..." | with the identity cookie seeded, `getIdentity` returns the ECID and no request leaves (s5-returning). |
| SR-11.1 | PASS | "071-61 SR-11.1 ..." | `adobe_mc` carries TS, MCMID and MCORGID, URL-encoded, matching the recording apart from the volatile TS. |
| SR-11.3 | PASS | "071-61 SR-11.3 ..." | cookie ECID lands in `adobe_mc` with no network request. |
| S-01 | FAIL | "071-61 S-01 ..." | value and lifetime are written, but the recorded `SameSite=None` is written as `Lax` (host write-back drops server attributes, adapters/eds/index.js:2091-2095). Row stays open; probable real gap. |
| S-03 | PASS | "071-61 S-03 ..." | the `AMCV_<org>` cookie holds `MCMID\|<ECID>` after the identity response. |

Count: **19 of 304** accepted; 285 open; release closeout blockers 3 and 4 remain open.
