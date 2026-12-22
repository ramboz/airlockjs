# f-4e: returning-visitor arms with a realistic jar (offline, minified tree, gzip 6)

Supersedes f4d. The f4d "hub removes consent" finding was a fixture artifact: the arm seeded only `kndctr_<org>_consent`, and stock Alloy clears consent when no identity cookie exists. The guard that dropped that removal was reverted. The head's `storedGrant` now follows the stock rule (identity and consent cookies both present, `general=in`), the same rule core uses, so head and core agree by construction and the hub never touches the jar.

Fixture: identity + consent `general=in`. The identity value is **invented** (Alloy-shaped); no recorded real pair exists for the demo org.

Run: 5 runs per arm, `--tree min`, load 5.96 at start and 4.68 at end (above the target of 4). 0 excluded runs; every run adopted, none fell back. Medians (min-max):

| profile | metric | airlock | direct | hub | airlock-returning | hub-returning |
|---|---|---|---|---|---|---|
| mobile | hero personalized ms | 2303 (2302-2307) | 2042 (2038-2045) | 2634 (2631-2640) | 2316 (2315-2317) | 2669 (2669-2684) |
| mobile | consent to interact ms | 365 | 340 | 330 | 367 | 333 (4-334) |
| mobile | main JS KiB | 112.7 | 62.5 | 130.2 | 112.7 | 130.2 |
| desktop | hero personalized ms | 808 (804-812) | 752 (740-752) | 861 (852-862) | 802 (801-808) | 989 (987-989) |
| desktop | consent to interact ms | 217 | 203 | 202 | 218 | 332 (330-332) |
| desktop | main JS KiB | 112.7 | 62.5 | 130.2 | 112.7 | 130.2 |

Timing of the first interact, hub-returning, per run (ms from navigation start; init = core's `:init` mark; sent = interact request start):

| run | profile | init | sent | sent - init |
|---|---|---|---|---|
| 1 | mobile | 1990 | 2323 | 333 |
| 2 | mobile | 1982 | 1986 | 4 |
| 3 | mobile | 1980 | 2316 | 336 |
| 4 | mobile | 1989 | 2322 | 334 |
| 5 | mobile | 1982 | 1985 | 4 |
| 1-5 | desktop | 448-452 | 780-788 | 330-339 |

Reading: a value near 4 ms means the request left ~4 ms after core init, not at head time (a real head-time fire would read hundreds of ms negative). Runs 2 and 5 only show that the request was released right after core's init; the three others waited ~333 ms. The cause of the ~333 ms hold (Alloy's pending state until it has seen stored consent) is a **hypothesis**, not measured. Chamber-side timestamps (early fire, Alloy send, request out) are not recorded by the perf script; only the request-out time above is. The identity cookie value is invented, so the realistic-jar claim is limited to the cookie names and the stock rule. The raw runs are in `rig/out/perf-072/f4e` (not committed).

Takeaway: the held runs show no consent-to-request saving, and the hub arm still costs the extra worker (+353 ms mobile hero, +187 ms desktop hero over airlock-returning). Desktop hub-returning is ~130 ms slower than cold hub; cause not diagnosed.
