# Per-ID acceptance review (071-93)

Review date: 2026-12-16

> Reviewed: independent fresh review v4 (PASS, sha256 3150aa71009a93c484c79fa5f7d01ec90c821a5a3d13e74b4fc4db2ab5f41345) covers content tree 8140ba80d0cce6db2ad0f63392051bbd9b02a8d7; it supersedes v1 (b23902e6eca1721e115b00b50163165a4b1bb1ba27e5e53e89f4fc3b39771464), v2 (cfa24168f7223a84ff5f0ed065b7bd57cab5e8d689bf4470496f0ffdd8adf0ae) and v3 (9de8f9ba8fd086cd765b3e1674cb9e3fb7b38a46efc4562c52025884e155860a), all FAIL. Review record commit R: 9d8ea9a8b193cf5509bc1e2551f41c18a858e833.

Per-ID review of the 1 row accepted by [slice 071-93](../specs/071-alloy-full-parity-completion/slice-93-or2-offline-replay.md). Each row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), from redacted fixtures derived offline from the preserved 071-92 live capture. Asserted in `test/adobe-071-93-or2-replay.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-93.md](offline-replay-evidence/run-record-071-93.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-19.4 | PASS | "071-93 E-19.4 ..." | with the recorded `identity/acquire` failure served, `appendIdentityToUrl` resolves with the url unchanged on stock and on the chamber. |

Points for the reviewer: E-19.4 is accepted on the result; the wire differs (stock tries the demdex and the edge host, 2 acquires; the chamber seal holds the edge-host acquire, 1 acquire, `endpoint-ceiling` diagnostic). SR-12.5 stays open, partial: the chamber boots pending (the seam refuses `defaultConsent: "in"` since 071-86, `adapters/eds/index.js:1924`; `connectors/alloy/alloy-chamber.worker.js:592-608`), so it cannot fail the goes-pending clause and the arms are not configured alike; its test is a pin, not acceptance evidence. SR-12.6 and SR-27.2 stay open and are not reviewed here; SR-27.2 shows a real chamber divergence (the seam hold ignores the stored consent cookie) that needs an owner decision.

Count: **58 of 304** accepted; 141 open, 105 de-scoped (58 of 199 in scope); release closeout blockers 3 and 4 remain open.
