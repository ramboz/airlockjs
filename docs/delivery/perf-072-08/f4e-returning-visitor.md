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

Did the early request fire at head time? Consent to interact is the interact start minus the `:init` mark; a value near 0 means the request went out at head time. Per run, hub-returning mobile: 333, 4, 336, 334, 4 (two runs fired at head time, three were held). Desktop: 330, 332, 330, 339, 332 (all held). Alloy's pending state holds the early request until it has seen stored consent, so A' fires at head time only when that race is won. The raw runs are in `rig/out/perf-072/f4e` (not committed).

Takeaway: the held runs show no consent-to-request saving, and the hub arm still costs the extra worker (+335 ms mobile hero, +181 ms desktop hero over airlock-returning). Desktop hub-returning is ~130 ms slower than cold hub; cause not diagnosed.
