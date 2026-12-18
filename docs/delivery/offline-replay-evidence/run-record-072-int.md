# 072-integration guarded offline run record

- One guarded run, after the N2 change to `adapters/eds/martech.js` (guarded reserved fills, unreserved placements no longer serialized behind a pending reserve), at commit `e065eb72`, tree `096ebac3daa6a2198c041aa5fb6d8e704bd39350` (committed tree, no tracked changes at run time).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned bundle read in place> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`, verified before the run; not copied or downloaded.
- Totals: 426 passed, 103 failed, 44 skipped. The failure set equals the base's 103.
- The runner now removes only its own ledger and vitest report, so the earlier `run-record-*.md` files were kept.
- No network, no downloads, no live capture. The acceptance-map flips of 072-03 stay reverted (112 accepted), so this run changes no acceptance claim.
