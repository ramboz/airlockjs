# Per-ID acceptance review (071-85)

Review date: 2026-12-16

> Reviewed: independent fresh review v9 (PASS, sha256 `71b4510433975f95e4b00f6f024669da5a0f0e4f175f92a6e91928bfec23217b`) covers content tree 6f584a8e40f49805572643c1fb999f190b81bd98; review commit `1ca7984674f1b533643f45f9b015f51f11aa8edd`.

Reviews, in order: v2 FAIL (`282f13a4f946d5dc3c2fe33ca3e7e594a8575bb06254a1444f61e04ec998c6d2`), v3 PASS (`30c8f2502b0c1ef4f1b62cf2aacd5f477abbd2c5943898a67429410a8cb5e2b0`), v4 PASS (`bee62b40ec8a624079579daf8eb63b2b6206f1b7ed147188d47a25e69945c2da`), v5 PASS (`912ece9e4667279f39bf3c820928828a9c0aa3cb1510f7682568c796d9cabd8e`), v6 FAIL (`dd90b36eaf1407726209019f588d9662aa0ba9cd22ef5bc4fd3b75711f05c3ac`), v7 PASS (`200907075a9bb6c61d688fe80a74415bdb67991948c685f6603b8b2149eb9f59`), v8 PASS (`77b45ac9295773eba10b4a5a72eb577143633f710bf84ac3623c955c657d3cf0`), v9 PASS (`71b4510433975f95e4b00f6f024669da5a0f0e4f175f92a6e91928bfec23217b`); each earlier finding was fixed before the next review.

Per-ID review of the 3 rows accepted by [slice 071-85](../specs/071-alloy-full-parity-completion/slice-85-debug.md). Each row replays the stock bundle (the local 071-63 and 071-65 recordings) and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), under the owner grant `/Users/ramboz/.copilot/session-state/96fe1bfb-d0f9-42f5-9699-126e459c263d/files/owner-decision-c41-batch2.md` (sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`). The existing local recordings were reused; no new recording was made.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-85.md](offline-replay-evidence/run-record-071-85.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-02.1 | PASS | "071-85 SR-02.1 ..." | `setDebug` resolves `{}` on stock and on the chamber; with it on, console lines appear, and after switching it off they stop. |
| SR-02.2 | PASS | "071-85 SR-02.2 ..." | with `debugEnabled` in the chamber file `getLibraryInfo` reports it and the log reaches the page console, as on stock; without it no log line appears. |
| E-19.2 | PASS | "071-85 E-19.2 ..." | with consent pending `appendIdentityToUrl` warns "Unable to append identity to url. Consent is pending." on the page console and returns its options unchanged, on stock and on the chamber. |

Points for the reviewer: stock reports `debugEnabled: false` from `getLibraryInfo` after `setDebug` (a recorded stock oddity); both arms are compared and match. E-03 stays open (stock's "List of available commands" text differs from the airlock refusal). `setDebug` is a separate ADR-0063 allowlist entry; the other five commands are unchanged.

Count: **69 of 304** accepted; 130 open, 105 de-scoped (69 of 199 in scope); release closeout blockers 3 and 4 remain open.
