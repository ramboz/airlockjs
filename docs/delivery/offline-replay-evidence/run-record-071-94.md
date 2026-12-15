# 071-94 guarded offline run record

- Guarded run executed at commit `d67331828b10855b675fd32af99357e1a073d935`, tree `7e88da45bd3636b0221e01feb28a375d46a92141` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 267 passed, 103 failed, 42 skipped (071-93 baseline 263 passed). The failure set is identical to the base's by test id; the passed set differs only by the 4 new 071-94 Chromium tests (positive control, stored out, missing, malformed or other-org cookie); the plain `test/alloy-stored-consent-in.test.js` unit tests (6) run outside the guarded set; the SR-27.2 pin became the accepted parity test.
- A first run (before the 064-18 stale-cookie test was adjusted) showed 104 failures: that test pinned the old hold on a stored `in` cookie. It now passes an explicit page consent vector; the rerun above is the record, repeated once more after a comment-only test edit that binds the SR-27.2 anchor.
- Why rerun: 071-94 changed product code (`adapters/eds/index.js`, `connectors/alloy/consent.js`).
- Outbound 0; no network, no downloads, no live capture. The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- This record and the regenerated evidence are the only later changes.
- Review v1 fixes (M1, L2, L3): positive control in the held setup, the no-consent-input warning absent with a stored `in` and present when held (the stored `in` grant also sets `consentInputWired`), and the plain `storedAlloyConsentIn` unit tests. The warning test fails without the wiring line.
- Test-first evidence (L4): test and implementation share commit cf0dafd1; the test-first proof is the base pin in `test/adobe-071-93-or2-replay.test.js`, which asserted the chamber sent 0 interacts for the stored `in` cookie and so failed by assertion against the 071-92 stock count of 1 before the fix.
- Owner decision record `owner-decision-c40-batch1.md`, sha256 `633a5df28fb410c3c3eabf725aca898b3a9112e789950c6ea87c0c44f707d43e`.
- Review v2 (delta) found the `Jig-Spec` trailer separated from `Co-authored-by` by a blank line in the three review-fix commits; they were recreated with one contiguous trailer block (same tree 7e88da45bd3636b0221e01feb28a375d46a92141) and the guarded run repeated: 267 passed, 103 failed (identical by id), 42 skipped.
