# Per-ID acceptance review (071-95)

Review date: 2026-12-16

> DRAFT: written by the slice author; an independent fresh review has not run yet. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 1 row accepted by [slice 071-95](../specs/071-alloy-full-parity-completion/slice-95-sr-12-5-pending-boot-live-run.md). The row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), from a redacted fixture derived offline from the 071-95 live capture ([run record](live-capture-95/run-record.md)). Asserted in `test/adobe-071-95-pending-boot-replay.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-95.md](offline-replay-evidence/run-record-071-95.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-12.5 | PASS | "071-95 SR-12.5 ..." | on both arms booted `defaultConsent` pending, a `sendEvent` issued while the second `setConsent` is in flight leaves only after its response, with equal request order; a `suspend(){}` mutant leaks and is flagged. |

Points for the reviewer: the first `setConsent` (general in, awaited) moves the state out of pending so that the suspend of the second is the only thing holding the send (Alloy 2.31.1 `consent.suspend()` is `pending()`); the chamber arm is booted `consentHold: null`, which the worker configures pending. The chamber is not run live (stock-only capture, replay of both arms).

Count: **66 of 304** accepted; 133 open, 105 de-scoped (66 of 199 in scope); release closeout blockers 3 and 4 remain open.
