# 072-08 live run (one attempt, spent)

Run at airlockjs `7251ca79c5addd78b0053edeefca4046db85d94a` (clean checkout, GO SHA matched), hosted `adobe-rnd/airlock-eds-demo` `eeb5e3e8` (marker cites airlockjs `e57e56ad`, which the rebase dropped from this branch; the served bytes match the head per 96fe's check). Datastream `airlock-072-demo` only. 102 loads (2 smoke + 100 measured: 25 per arm per profile), cap 200, no retries. Chrome 159, Lighthouse mobile (4x CPU, 150 ms RTT, 1.6 Mbps) and desktop profiles, `--tree min`, gzip. Leak check 0 findings, gitleaks clean. Raw `runs.jsonl`/`smoke.jsonl` were deleted from the output directory after summarising; the table's sha256 is `a40d4a285be5451118d35a4c3838e7211bc8f99f8049723cdb0a8b61dc5a15b7`.

## Result: parity is not met live

Direct minus airlock, median with 95% CI. Negative means airlock is slower.

| profile | metric | airlock median | direct median | gap [95% CI] |
|---|---|---|---|---|
| mobile | personalized hero | 2336 ms (n=25) | 1954 ms (n=24) | -381 [-433, -236] |
| mobile | LCP | 2364 | 1988 | -376 [-432, -136] |
| desktop | personalized hero | 1025 ms (n=22) | 967 ms (n=22) | -57 [-104, -20] |
| desktop | LCP | 1036 | 976 | -60 [-104, -20] |

Targets: mobile at most ~150 ms, desktop at most 50 ms. Live mobile is about 380 ms (offline: 161 ms), and desktop is about 57 ms (offline: 31 ms). Desktop is near the bar; mobile is more than twice the accepted gap.

What the other metrics say:
- Main-thread busy time is equal or lower for airlock (mobile 221 vs 232 ms), and there are no long tasks or TBT on either arm. INP proxy is equal (5 ms).
- Edge `interact` time is equal (mobile 296 vs 292 ms), so the gap is not the Edge round trip itself.
- Airlock still ships 44.7 KiB more main JS (107.3 vs 62.6 KiB) and 4 more requests (22 vs 18). On a 1.6 Mbps link with 150 ms RTT that critical-path weight and the worker chain are the likely drivers; the live network lets those costs show where the offline stub did not. The live run did not attribute the gap to named segments, so that is a hypothesis.
- Worker-bound hero (airlock only) is 2399 ms mobile.

## Counts and caveats
- Edge errors: 1 of 100 measured loads (a mobile direct load that hit the control hero at its backstop, LCP 4292 ms). Hero fill: mobile airlock 25/25, mobile direct 24/25; desktop 22/22 on both arms.
- 6 measured loads were excluded as "not done or martech failed" (3 per arm, all desktop: n=22 of 25). The run did not record why; this is disclosed, not diagnosed.
- Smoke (Edge/OpTel requests refused): both arms done, 0 Edge errors. A separate post-push check with Edge blocked also reached done on both pages with 1 worker adopted on the airlock page and no CSP refusals.
- Hero A vs B arm split is uneven across arms, so the table above uses all loads; by-arm medians show the same ordering (mobile airlock B 2336 vs direct B 1963 ms; desktop airlock B 1048 vs direct B 971 ms).
- Offline numbers in `report.md` are unchanged. This live run is a single sample from one machine and one network path.

## Follow-up
The live mobile gap supports the existing follow-up in `docs/inbox.md` (runtime size reduction and critical-path request count). No retry was made.
