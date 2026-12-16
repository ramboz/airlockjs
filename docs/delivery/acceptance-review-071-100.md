# Per-ID acceptance review (071-100)

Review date: 2026-12-16

> Reviewed by independent fresh reviews (review commit `eb8aa69f85ea7f293e71dabd1f2da3de5492dae5`; content reviews v1 FAIL (fixed) 29753fbe…, v2 PASS ff626608…, v3 PASS 115381b2…). A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL`.

Per-ID review of the 1 row accepted by [slice 071-100](../specs/071-alloy-full-parity-completion/slice-100-edge-domain.md). The row replays the stock bundle and the airlock chamber in real Chromium and compares the two arms; only the host and path of the held request URL are compared, and no response is served. Stock was recorded locally with no network (`test/fixtures/adobe-capture/local-recording-071-100.json`, 0 outbound) under the owner decision "OD-1 = yes (a): one zero-outbound local recording for 071-100 (SR-25.1) only." (sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a). Asserted in `test/adobe-071-100-edge-domain.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-100.md](offline-replay-evidence/run-record-071-100.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-25.1 | PASS | "071-100 SR-25.1 ..." | with `edgeDomain: "edge.example.test"` every Edge interact on stock and on the chamber goes to `edge.example.test` (same host and pathname); the recorded default host stays `edge.adobedc.net`. |

Points for the reviewer: stock's interact to `edge.example.test` is recorded in `local-recording-071-100.json` as a request that is held and never answered (`rig/adobe-local-recording.mjs`, zero outbound, no credentials), and no response is served or invented for it anywhere under `test/fixtures/adobe-capture` (a test guards this). The row proves where stock and the chamber send, not what Adobe returns. The held scenario sets `thirdPartyCookiesEnabled: false` on both arms, because stock sends its first request (no ECID yet) to `adobedc.demdex.net` while third-party cookies are enabled; the custom host is the request host once that path is off.

Count: **79 of 304** accepted; 120 open, 105 de-scoped (79 of 199 in scope); release closeout blockers 3 and 4 remain open.
