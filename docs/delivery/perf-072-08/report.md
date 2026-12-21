# 072-08 report: closing the airlock LCP gap

**Target (owner-revised 2026-12-18):** mobile cold gap about 150 ms or less, desktop 50 ms or less. The original 100 ms mobile goal moves to a runtime size-reduction follow-up (docs/inbox.md). Result: mobile 163 ms with gzip (accepted as about 150), 142 ms with brotli (sensitivity check only: the hosted `.page` demo answers gzip); desktop 42 / 37 ms.

Offline only (Edge stubbed, 150 ms), Chrome 159, Apple M2 Max. Tables in [results/](results/). Full method and fairness record: [slice 08](../../specs/072-eds-target-demo/slice-08-lcp-parity.md).

## E1 attribution (mobile, ms from the document request, 072-07 code)

| Segment | Direct | Airlock | Gap |
|---|---|---|---|
| Plugin/runtime script (`index.js` vs `martech.js`, unminified) done | 996 | 1376 | +380 |
| Worker created | — | 1412 | worker waited for martech |
| Worker script fetch | — | 1412→1680 | +268 |
| Alloy fetch (direct: page; airlock: in the worker) done | 1262 | 2081 | +819 (worker chain starts late and runs serially) |
| Chamber config fetch | — | 2092→2252 | +160 |
| Consent sent | 1359 | 2262 | +903 |
| Consent → interact | 1696−1359 | 2618−2262 | equal (shared Alloy behaviour) |
| Hero personalized | 2042 | ~2969 | +927 |

The serial worker chain (script 268 + Alloy 400 + config 160 + gaps) is about 850 ms of the 927 ms: 92%. The rest is the main-thread hop (about 24 ms) and unminified bytes.

## After (25 interleaved cold loads per arm per profile; warm column n=10)

Before = 072-07 code; after = this slice. Direct − airlock median of the personalized hero.

| | mobile before | mobile after (min) | desktop before | desktop after (min) | warm min (mobile / desktop) |
|---|---|---|---|---|---|
| gap, ms (95% CI) | 928 (910–937) | 163 (152–174) | 219 (216–225) | 42 (32–49) | 22 / 38 (n=10, one load excluded) |
| target | | ≤100 | | ≤50 | ≤100 / ≤50 |

Desktop and warm meet the target. Mobile cold improved by 765 ms (82%), of which about 576 ms comes from the code changes (plain tree, 928 → 352) and about 189 ms from minifying both arms (352 → 163). It misses by 63 ms, bytes bound (see slice 08). Plain-tree after: mobile 352, desktop 61.

Note: the E1 timeline and the 120 vs 63 KiB estimate come from local timeline traces that are not committed (the harness `timeline` field is in each run's raw output under rig/out, gitignored); the 120 KiB figure is gzip transfer incl. worker script and unminified bundle of the 072-07 code, not the minified arm. `mainJsBytes` counts main-thread script bytes (Alloy now included through the preload).

## Re-measure after the 072-09 cache finding (25 cold loads, minified tree, gzip)

072-09 found that `--ignore-certificate-errors` disables Chrome's HTTP cache. The 072-08 harness already trusts the rig certificate by SPKI hash in both arms (commit `74c668d9`), so the earlier numbers were not affected. A fresh run with the same protocol confirms it (full table: `results/after-min-cold-recheck.md`):

| profile | hero airlock | hero direct | direct - airlock, 95% CI | earlier run |
|---|---|---|---|---|
| mobile | 2213 | 2052 | -161 [-167, -154] | -163 |
| desktop | 756 | 725 | -31 [-37, -26] | -42 |

Mobile is about 10 ms above the accepted ~150 ms target and desktop is inside 50 ms; the earlier gaps were not overstated.

## Brotli on both arms (25 cold loads, minified tree)

Mobile hero gap 142 ms [139, 149] (gzip 163), desktop 37 ms [27, 41] (gzip 42). Mobile cold still misses the 100 ms target; the airlock arm ships 42 KiB more compressed JS. See [results/after-min-cold-brotli.md](results/after-min-cold-brotli.md).

## Not done

- Lazy split: best case measured (modules stubbed out, mobile only, n=25): gap 163 → 121 ms, still over the 100 ms target, so it was not built. See [results/spike-lazy-upper-bound-mobile.md](results/spike-lazy-upper-bound-mobile.md) and slice 08.
- No Alloy-in-worker spike (would save about 15 ms now that the worker import is cached). No handshake pipelining (at most about 30 ms, touches seal/consent ordering). No lazy split.
- Live run: one was made after this report, see [live-report.md](live-report.md); parity was not met live (mobile about -381 ms, desktop about -57 ms).

## S6d: offline numbers for the hub session (opt-in)

Full table: [results/s6d-offline.md](results/s6d-offline.md). All hub runs took the hub path (no fallback marker; the harness now fails a run that does not).
Targets NOT met: before-interact shared-link bytes (worker script bodies counted) are 222.9 KiB vs base 180.3 (+42.6 KiB; main JS alone +16.3 KiB); interact is sent later (mobile 2843 ms vs 2332, desktop 897 vs 641); the hero gap is not closed (hub render is S7). Met: eager critical-path gzip 3511 B (target 8192), though that budget excludes martech-core.js and hub-start.js. Latency causes: a second serialized set-consent (about 320 ms), hub-start.js not preloaded (about 230 ms), reveal slip (about 125 ms); martech-core still gates interact at martech-loader.js:39. The path to target is in the results file.

## S6e: lazy RUM and hub-start preload

Full table: [results/s6e-offline.md](results/s6e-offline.md). Hub runs all on the hub path (10/10). Hub total before interact 200.3 KiB vs base 180.3 (+20.0; was +42.6 at S6d), but the whole improvement is the lazy `eds-rum.js`, which is not an ADR-0075 step and also helps the old path (160.9 KiB, -19.4 vs base). Interact: hub mobile 2641 ms vs base 2332, desktop 844 vs 641; hero not closed (render is S7). Eager critical-path 3616 B (met). ADR-0075 kill criterion 1 still holds; items 1 and 3 (core off the interact path, one set-consent) are S6f, see [s6f-design.md](s6f-design.md).
