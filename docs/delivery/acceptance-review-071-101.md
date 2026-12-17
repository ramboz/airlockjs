# Per-ID acceptance review (071-101)

Review date: 2026-12-16

> DRAFT: no independent review yet (review commit `PENDING-REVIEW-COMMIT`). A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 2 rows accepted by [slice 071-101](../specs/071-alloy-full-parity-completion/slice-101-per-call-fields.md). The test replays the stock bundle and the airlock chamber (through the page bridge) in real Chromium on the recorded s1-base and s6-in bodies, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two arms. No new recording, no live run.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-04.4 | PASS | "071-101 SR-04.4 ..." | a per-call `mergeId` on `sendEvent` is on the request as `events[0].xdm.eventMergeId`, equal to stock's, with no body difference. |
| SR-12.4 | PASS | "071-101 SR-12.4 ..." | with `allowEdgeConfigOverrides: true` a per-call `setConsent` `edgeConfigOverrides` is the request `meta.configOverrides`, equal to stock's; without the opt-in it is dropped (pinned by "071-101 SR-12.4 without the host opt-in ..."). |

**Honest note on SR-04.4.** SR-04.4 is test-only. Current product behavior already satisfied it through the page bridge, so no product change exists for it and there was no RED for SR-04.4 (commit f31439f3 only moved the harness onto the bridge). Only SR-12.4 has a product change and a RED->GREEN.

Not accepted: SR-35.2 stays open (local `getIdentity` override not forwarded). The "071-101 SR-35.2 (precedence ...)" test only reuses 071-97's setConsent precedence assertion.

Count: **82 of 304** accepted; 117 open, 105 de-scoped (82 of 199 in scope); release closeout blockers 3 and 4 remain open.
