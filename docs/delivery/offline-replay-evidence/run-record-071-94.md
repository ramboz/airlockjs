# 071-94 guarded offline run record

- Guarded run executed at commit `a3ecc264f4ca1ff53842e50e952f6ae9558bea3e`, tree `eb3d835cd91b7666ca7bc3f1fef19bc3ef4435d2` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 266 passed, 103 failed, 42 skipped (071-93 baseline 263 passed). The failure set is identical to the base's by test id; the passed set differs only by the 3 new 071-94 held-case tests (stored out, missing, malformed or other-org cookie); the SR-27.2 pin became the accepted parity test.
- A first run (before the 064-18 stale-cookie test was adjusted) showed 104 failures: that test pinned the old hold on a stored `in` cookie. It now passes an explicit page consent vector; the rerun above is the record, repeated once more after a comment-only test edit that binds the SR-27.2 anchor.
- Why rerun: 071-94 changed product code (`adapters/eds/index.js`, `connectors/alloy/consent.js`).
- Outbound 0; no network, no downloads, no live capture. The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- This record and the regenerated evidence are the only later changes.
