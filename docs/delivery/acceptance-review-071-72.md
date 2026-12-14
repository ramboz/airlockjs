# Per-ID acceptance review (071-72)

Review date: 2026-12-14

> Confirmed: written by the slice author and passed by a fresh independent Opus review. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 3 rows accepted by [slice 071-72](../specs/071-alloy-full-parity-completion/spec.md) (8 of 10 rows tried, SR-25.4 and S-12.4 not tried again). Each row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two arms.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `d84edeaca69e94e82619073fd875042bdf42f518`; run record: [run-record-071-72.md](offline-replay-evidence/run-record-071-72.md); sink ledger: `offline-replay-evidence/sink-ledger-071-72.json` (20 received, 20 served, 0 refused).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-30.7 | PASS | "071-72 SR-30.7 ..." | with `context` `["device"]`, `["web"]` and `[]` both requests still carry `xdm.timestamp` and `xdm.implementationDetails` (equal across arms) and the bodies are equal; with `["web"]` neither carries `device`. This supersedes acceptance-review-071-60, whose FAIL found no fixture that narrows `context`. |
| SR-11.2 | PASS | "071-72 SR-11.2 ..." | `appendIdentityToUrl` on five URL shapes (`p`, `p?x=1`, bare `p?`, `p#frag`, `p?x=1#frag`): the separator is `?`, `&` or none and the fragment stays after the parameter; the results are equal on both arms (timestamp masked). |
| S-04.5 | PASS | "071-72 S-04.5 ..." | a first `setConsent` sends one consent request and stores the hash `eddc028c`; a repeat with the same consent sends none, so each arm sent exactly one and the stored hash is equal. |

Rows tried and kept open: SR-12.5 (partial: both arms issue interact after the delayed consent response, but on a fresh profile the identity cookie hold already orders the requests that way, so the consent hold is not isolated; isolating it needs an or2-host consent exchange that is not recorded, a recording limit like SR-12.6; the test is a non-acceptance pin), SR-10.1 (partial: both arms return only the requested namespaces with equal results, but the recording always has both, so the `null` clause is not shown), SR-27.2 (partial: with `defaultConsent` in and a stored `general=out` cookie neither arm sends the event; the opposite direction needs an or2-host consent exchange that is not recorded), S-04.4 (partial: both arms store `eddc028c` under `Adobe.2.0`, but only that key is recorded), SR-12.6 (no servable replay of the queue-empty cookie re-read; the pin shows only that with the consent cookie alone both arms still send the consent request), SR-25.4 (partial: the cookie-naming clause needs a recording under another `orgId`; not re-tried), S-12.4 (partial: the served 204 is still relayed by the chamber; not re-tried; an owner-decision item, a Tier B product change).

Points for the reviewer: the sink serves in recording order, so S-04.5 uses the recorded first-consent exchange as its control (the first call sends, the repeat does not) instead of a stale-hash case; SR-30.7 reads "whatever is listed" as three lists, one without `device`.

Count: **51 of 304** accepted; 148 open, 105 de-scoped (51 of 199 in scope); release closeout blockers 3 and 4 remain open.

No row is a new Tier A product-change candidate (S-12.4 is Tier B, an owner decision). The Tier A product-change count stays at three rows (SR-04.4, SR-30.6, S-04.3), exactly at the ADR-0073 limit, not over it. The result shape for a declined consent (stock `{}`, chamber an empty propositions object, seen while exploring SR-27.2) is owned by E-17.1, E-17.2 and E-18, not a new row.

**Review record.** Fresh independent Opus reviews (`opus-fresh-reviewer`), identified by review id in the coordinator's session files:
- v1 FAIL, sha256 `3dcb73cf85c2873d9e9c5fcda0e17eaae91f98da8d8773e69815d0ec434a9a32` (SR-12.5 confounded by the identity hold; S-12.4 and SR-12.6 wording).
- v2 FAIL, sha256 `8362c507ec4a5c464d04689e702561be4651ffed6e17c6e0c36c245dfdbc32cf` (a stale open count and tier and tried-count wording).
- v3 PASS (delta), sha256 `2732756eb65d59d34f1ae390593c4faf229da9d6f9577279527fba90de99a1c6`: no content findings.

The `Jig-Review: pass tree:1272954d5e14a7e6ca35c5092b479d447e4fd57f opus-fresh-reviewer covers:071-72` trailer is on commit `b7660987d5837c3044e91580aa62fb0b6f4690b8`, the review commit (R), which is also the Review commit of the three accepted rows in the map.
