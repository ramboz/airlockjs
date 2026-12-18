# 072-03 guarded offline run record

- Final guarded run executed at commit `c64f436c3292fe0906e897789b354cb720727c66`, tree `7f2d31a3f64f2c5700ff333b18ee844d9e21c12e` (committed tree, no tracked changes at run time).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned bundle read in place> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (verified before each run; not copied or downloaded).
- Totals: 426 passed, 103 failed, 44 skipped. The failure set equals the base's 103; all 8 new 072-03 tests passed.
- Disclosed reruns (test-design failures, not infrastructure; every run's evidence was replaced by the next, the runner wipes the directory and earlier `run-record-*.md` files were restored from git):
  1. First run: 7 of the 8 new tests failed the guard because the Airlock-arm page's `/original.png` and `/swapped.png` were harness synthetic fulfils. Fixed by switching the scenarios to data-URI images and re-recording the local stock recording (0 outbound).
  2. Second run (commit `316ee4ba`): 7 passed, the SR-05.19 pin failed the guard because the chamber arm's browser fetches the inserted image URL (`https://images.example.invalid/hero.png`) after insertion, a synthetic-fulfil request. The independent review also found the SR-07 test too weak. Fixed: SR-07 now asserts the rendered DOM on stock, and the SR-05.19 pin no longer runs the chamber arm (SR-05.19 stays open).
- Outbound 0; no network, no downloads, no live capture. The recording is a local stock run: no recorded Adobe response carries a dom-action item, so the propositions are command arguments built by the test, not Adobe answers (disclosed in the review).
