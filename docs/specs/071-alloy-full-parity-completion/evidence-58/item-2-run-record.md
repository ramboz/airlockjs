# Item 2 run record: S4 cold notification

- Commit: `d79aacb4473f2f04718c2d27f00f594daa5c0c64`
- Tree: `33c29a934528aec4545ac2d64ae46ef8bc263fd4`
- UTC start: 2026-12-12T16:35:36Z
- UTC end: 2026-12-12T16:35:37Z
- Command (secrets are read by `--env-file`; none appear here): `AIRLOCK_ALLOY_BUNDLE=/Users/ramboz/.copilot/session-state/3cd088c9-5972-448e-8966-66f8ad393994/files/alloy-2.31.1.min.js AIRLOCK_OFFLINE=1 node --env-file=.env probes/alloy-step3-live-batch.mjs --item 2`
- Outcome: **fail** (cause: the runner's equality test (JSON.stringify of propositions equals JSON.stringify of decisions) cannot be satisfied, because the adapter strips renderAttempted from decisions; the AC14 condition (decisions match propositions by ID, per slice-49) was not observed because no IDs were recorded, so this is a missing observation under AC3, not a product mismatch. Any future rerun needs a runner fix and a fresh review first)
- Redacted evidence: `docs/specs/071-alloy-full-parity-completion/evidence-58/item-2-evidence.json`
