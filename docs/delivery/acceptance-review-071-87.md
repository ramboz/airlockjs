# Per-ID acceptance review (071-87)

Review date: 2026-12-15

> Reviewed by independent fresh reviews (review commit `53c7492d274e34e12cbfd2ca5cf5de656e3dd9a9`; content reviews v2 FAIL (fixed) 1c29b9b8…, v3 FAIL (fixed) 79fdc6a1…, v4 PASS 539e95a3…). A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 2 rows accepted by [slice 071-87](../specs/071-alloy-full-parity-completion/slice-87-edge-base-path.md). Each row replays the stock bundle and the airlock chamber in real Chromium and compares the two arms. SR-35.3 is served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)); SR-25.2 compares only the held request URL on both arms, and no response is served. Stock was recorded locally with no network (`test/fixtures/adobe-capture/local-recording-071-87.json`, 0 outbound) under the owner decision `/Users/ramboz/.copilot/session-state/96fe1bfb-d0f9-42f5-9699-126e459c263d/files/owner-decision-c41-batch2.md` (sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`), which grants local recordings for SR-25.2 and SR-35.3 only. Asserted in `test/adobe-071-87-edge-base-path.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-87.md](offline-replay-evidence/run-record-071-87.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-25.2 | PASS | "071-87 SR-25.2 ..." | with `edgeBasePath: "custom-ee"` every Edge request on stock and on the chamber starts with `/custom-ee/` (same pathnames), none with `/ee/`; the recorded default stays `ee`; both `getLibraryInfo` configs keep the value. supersedes acceptance-review-071-61 (its FAIL: the custom path is now recorded and forwarded). |
| SR-35.3 | PASS | "071-87 SR-35.3 ..." | a configuration-level `edgeConfigOverrides` that the host allows is kept verbatim in the chamber's `getLibraryInfo` configs and in the request `meta.configOverrides`, equal to stock; without the host allow it is dropped with a diagnostic (ADR-0071). |

Points for the reviewer: stock's interact at `/custom-ee/` is recorded in `local-recording-071-87.json` as a request that is held and never answered (`rig/adobe-local-recording.mjs`, zero outbound, no credentials), and no response is served or invented for it anywhere under `test/fixtures/adobe-capture` (a test guards this). The row proves where stock and the chamber send, not what Adobe returns. The chamber additionally refuses an `edgeBasePath` that is not one safe path segment (stock accepts any non-empty string); that is intentional, it keeps the egress ceiling closed.

Count: **78 of 304** accepted; 121 open, 105 de-scoped (78 of 199 in scope); release closeout blockers 3 and 4 remain open.
