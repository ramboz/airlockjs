# Per-ID acceptance review (071-86)

Review date: 2026-12-16

> Confirmed: written by the slice author and passed by a fresh independent Opus content review (review-07186-v1, sha256 `e8dfe92171c7d1c815ba310c2099f145e074da2d4c489676c28297c1a3f593c0`; delta review-07186-v2, sha256 `68d73b230efa35e09c1af5626cd7e4ea073074d23a65ef5791a3797ce5906ef0`, covers content tree 0f4273aa). A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 2 rows accepted by [slice 071-86](../specs/071-alloy-full-parity-completion/slice-86-default-consent-out.md). Each row replays the stock bundle (the local 071-65 recording of the declined path) and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two arms. Asserted in `test/adobe-071-86-default-consent.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-86.md](offline-replay-evidence/run-record-071-86.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-18 | PASS | "071-86 E-18 ..." | with a page `defaultConsent:"out"` a send resolves `{}` on stock and on the chamber and no interact leaves before the grant; after `setConsent` in exactly one interact is sent per arm (the earlier send is dropped, not queued and flushed). |
| E-19.3 | PASS | "071-86 E-19.3 ..." | with default `out` `appendIdentityToUrl` returns its options unchanged on stock and on the chamber and no request reaches the sink from either arm. |

Points for the reviewer: E-06.6 stays open (the multi-problem clause is not met). The page `"in"` is refused rather than honoured (ADR-0074 D2), and so is `"out"` with `consentHold: false` and no `consent` (nothing could ever lift it; review minor, fixed test-first).

Count: **57 of 304** accepted; 142 open, 105 de-scoped (57 of 199 in scope); release closeout blockers 3 and 4 remain open.
