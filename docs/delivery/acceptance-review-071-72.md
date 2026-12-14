# Per-ID acceptance review (071-72)

Review date: 2026-12-14

> Draft: written by the slice author; the independent review is pending. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 4 rows accepted by [slice 071-72](../specs/071-alloy-full-parity-completion/spec.md) (10 rows tried). Each row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two arms.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `9891fde758d3e97de3e4bb3027e429b3cfe3251f`; run record: [run-record-071-72.md](offline-replay-evidence/run-record-071-72.md); sink ledger: `offline-replay-evidence/sink-ledger-071-72.json` (20 received, 20 served, 0 refused).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-30.7 | PASS | "071-72 SR-30.7 ..." | with `context` `["device"]`, `["web"]` and `[]` both requests still carry `xdm.timestamp` and `xdm.implementationDetails` (equal across arms) and the bodies are equal; with `["web"]` neither carries `device`. This supersedes acceptance-review-071-60, whose FAIL found no fixture that narrows `context`. |
| SR-11.2 | PASS | "071-72 SR-11.2 ..." | `appendIdentityToUrl` on five URL shapes (`p`, `p?x=1`, bare `p?`, `p#frag`, `p?x=1#frag`): the separator is `?`, `&` or none and the fragment stays after the parameter; the results are equal on both arms (timestamp masked). |
| SR-12.5 | PASS | "071-72 SR-12.5 ..." | `setConsent` (consent response delayed 600 ms) and `sendEvent` issued together: on both arms the interact request is issued only after the consent response was served, and both calls resolve. |
| S-04.5 | PASS | "071-72 S-04.5 ..." | a first `setConsent` sends one consent request and stores the hash `eddc028c`; a repeat with the same consent sends none, so each arm sent exactly one and the stored hash is equal. |

Rows tried and kept open: SR-10.1 (partial: both arms return only the requested namespaces with equal results, but the recording always has both, so the `null` clause is not shown), SR-27.2 (partial: with `defaultConsent` in and a stored `general=out` cookie neither arm sends the event; the opposite direction needs an or2-host consent exchange that is not recorded), S-04.4 (partial: both arms store `eddc028c` under `Adobe.2.0`, but only that key is recorded), SR-12.6 (no servable replay: stock applies the consent cookie only with the identity cookie, which moves requests to the or2 host, and there is no consent exchange recorded there), SR-25.4 (partial: the cookie-naming clause needs a recording under another `orgId`; not re-tried), S-12.4 (partial: the served 204 is still relayed by the chamber; not re-tried).

Points for the reviewer: the sink serves in recording order, so S-04.5 uses the recorded first-consent exchange as its control (the first call sends, the repeat does not) instead of a stale-hash case; SR-12.5 measures request order with timestamps taken in the route handler; SR-30.7 reads "whatever is listed" as three lists, one without `device`.

Count: **52 of 304** accepted; 147 open, 105 de-scoped (52 of 199 in scope); release closeout blockers 3 and 4 remain open.

No row needed a product change. The Tier A product-change count stays at three rows (SR-04.4, SR-30.6, S-04.3), exactly at the ADR-0073 limit, not over it. The result shape for a declined consent (stock `{}`, chamber an empty propositions object, seen while exploring SR-27.2) is owned by E-17.1, E-17.2 and E-18, not a new row.
