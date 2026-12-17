# Per-ID acceptance review (071-103)

Review date: 2026-12-16

> Draft: written by the slice author; no independent review yet. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 1 row accepted by [slice 071-103](../specs/071-alloy-full-parity-completion/slice-103-stale-consent-hash.md). The row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two arms. Product change granted by the batch-3 owner decision, OD-2 (sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a, the whole batch-3 file, OD-1 to OD-5): "OD-2 = per slice, all three approved: 071-101 (SR-04.4, SR-12.4), 071-102 (SR-30.6) and 071-103 (S-04.3). These are Tier A exceptions 6 to 9, each limited to its own rows."

Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-103.md](offline-replay-evidence/run-record-071-103.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| S-04.3 | PASS | "071-103 S-04.3 ..." | with a stale stored consent hash and no identity cookie (neither cookie, or the consent cookie alone), the chamber clears the hash and sends the consent again, the same as stock; the identity-only case is pinned, not accepted; with both cookies present neither arm sends. Supersedes the 071-71 pin (its open row: the chamber kept the stale hash). |

Points for the reviewer: the fix is the storage shim listing its keys (`Object.keys`), which stock's namespace clear relies on; removals mirror to the seal as before. The ADR-0007 consent hold and the 071-94 seam are not touched.

Count: **96 of 304** accepted; 103 open, 105 de-scoped (96 of 199 in scope); release closeout blockers 3 and 4 remain open.
