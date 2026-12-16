# Per-ID acceptance review (071-97)

Review date: 2026-12-16

> Reviewed by independent fresh reviews (review commit `0bf45864b28de826486a1f16869f09961e1adf6f`; content reviews v1 FAIL (fixed) 8002fa3a…, v2 FAIL (fixed) 606ec688…, v3 FAIL (fixed) 7861e0a6…, v4 PASS b372b116…, v5 PASS d9f1aaa3…). A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 1 row accepted by [slice 071-97](../specs/071-alloy-full-parity-completion/slice-97-config-overrides-requests.md). The test replays the stock bundle and the airlock chamber in real Chromium on the recorded s1-base, s5-fresh and s6-in bodies, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two arms. No new recording, no live run.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-97.md](offline-replay-evidence/run-record-071-97.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-35.1 | PASS | "071-97 SR-35.1 ..." | with a global `edgeConfigOverrides` (and `allowEdgeConfigOverrides: true` on the chamber arm) the request `meta.configOverrides` of an event (interact), of getIdentity (identity/acquire) and of setConsent (privacy/set-consent) is the same on stock and on the chamber. |

Not accepted: SR-35.2 stays open, partial. A local override on `sendEvent` merges over the global one per top-level key and matches stock, but the chamber forwards no local override for `getIdentity` (stock sends the merged value, the chamber the global one only). The "071-97 SR-35.2 (NOT accepted ...)" test pins both sides. Forwarding it is a Tier A change; the owner decided (decision file sha256 4c8a381c) that no product-change exception is made for SR-35.2, so the row stays open. A getIdentity override fix needs its own later slice and a new owner decision.

Count: **80 of 304** accepted; 119 open, 105 de-scoped (80 of 199 in scope); release closeout blockers 3 and 4 remain open.
