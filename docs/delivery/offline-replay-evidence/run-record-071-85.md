# 071-85 guarded offline run record

- Guarded run executed at commit `7795ab57dcdd758e6983fb0b6eb205e1b5f107f7` (on vendor-adobe `c00206e6`, 071-95 published), tree `05cc77c5815154d14c3647355589dd229f107780` (committed tree, no tracked changes at run time).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, run with the gitignored `rig/out/b5` martech cache absent, as in the base run. `guardSha256` equals the base's.
- Totals: 296 passed, 103 failed, 44 skipped. The failure set is identical to the base's 103 by test id (0 extra, 0 missing).
- Outbound 0; no network, no downloads. The stock arm is served from the existing local 071-63 and 071-65 recordings through the ADR-0073 sink; no new recording was made. Owner grant `/Users/ramboz/.copilot/session-state/96fe1bfb-d0f9-42f5-9699-126e459c263d/files/owner-decision-c41-batch2.md` (sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`).
- The runner wipes the evidence directory; earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from `origin/vendor-adobe` afterwards (blob-identical).
- Rebase note: the scrub also redacts ECIDs inside encoded or glued values and kndctr identity cookie values; the debug-log relay forwards only Alloy's own `[alloy]` / `[alloy] [Component]` logger lines; a chamber-file hook's console output stays on the worker console, so the 071-83 hook tests keep their counts.
- Tested at commit `7795ab57`; the evidence commit and this record are the only later changes.
