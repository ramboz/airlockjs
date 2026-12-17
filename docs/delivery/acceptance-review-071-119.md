# Per-ID acceptance review (071-119)

> DRAFT: not yet reviewed by a fresh reviewer.

Review date: 2026-12-16

Per-ID review of the 1 row accepted by [slice 071-119](../specs/071-alloy-full-parity-completion/slice-119-get-identity-overrides.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-119.md](offline-replay-evidence/run-record-071-119.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-35.2 | PASS | "071-119 SR-35.2 a local getIdentity override merges over the global ..." | stock and the chamber, both served only the recorded s5-fresh bytes by the ADR-0073 sink, send the same per-top-level-key replaced (no deep merge) `meta.configOverrides` on identity/acquire |

Note: the 071-97 "lost" pin was a harness artifact (the rig's own recorded getIdentity acquired the identity first). The row-only product change (OD-9) is the host vetting of a per-call getIdentity override; the allow-list, no-opt-in and no-override cases are asserted in the same file.
