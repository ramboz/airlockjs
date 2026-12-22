# f-4d: returning-visitor arms (offline, minified tree, gzip 6)

Bug fixed first: a returning visitor's hub chamber removed the stored `kndctr_<org>_consent` cookie at start, so core's stored-grant read missed and the early session fell back. Main now drops that removal until Alloy has seen a plain consent choice (cold visits and stored refusals are unchanged; the cookie survives a fallback because the removal never reaches the jar).

Run: 5 runs per arm, `--tree min`, load 7.6 at start and 3.6 at end (above the target of 4 for most of the run). Every run adopted (0 excluded). Medians (p25-p75):

| profile | metric | airlock | direct | hub | airlock-returning | hub-returning |
|---|---|---|---|---|---|---|
| mobile | hero personalized ms | 2302 | 2050 | 2639 | 2303 | 2651 |
| mobile | consent to interact request ms | 364 | 340 | 331 | 362 | 330 |
| mobile | main JS KiB | 112.7 | 62.5 | 130.3 | 112.7 | 130.3 |
| desktop | hero personalized ms | 805 | 749 | 853 | 808 | 983 |
| desktop | consent to interact request ms | 216 | 205 | 203 | 216 | 327 |
| desktop | main JS KiB | 112.7 | 62.5 | 130.3 | 112.7 | 130.3 |

Raw: `rig/out/perf-072/f4d` (not committed). On mobile the hub-returning arm saves ~34 ms of consent to request but still pays the extra worker (+349 ms hero). On desktop it is slower than the cold hub arm (+130 ms hero, +124 ms consent to request); the cause is not diagnosed yet.
