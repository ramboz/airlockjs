| profile | metric | airlock median (p25-p75) [n] | direct median (p25-p75) [n] | direct - airlock median, 95% CI |
|---|---|---|---|---|
| mobile | lcp | 2576 (2572-2584) [25] | 2456 (2444-2472) [25] | -120 [-128, -104] |
| mobile | fcp | 2576 (2572-2584) [25] | 2456 (2444-2472) [25] | -120 [-128, -104] |
| mobile | tbt | 0 (0-0) [25] | 0 (0-0) [25] | 0 [0, 0] |
| mobile | longTaskCount | 0 (0-0) [25] | 0 (0-0) [25] | 0 [0, 0] |
| mobile | longTaskMs | 0 (0-0) [25] | 0 (0-0) [25] | 0 [0, 0] |
| mobile | inpProxy | 9 (5-12) [25] | 10 (6-16) [25] | 1 [-3, 5] |
| mobile | eventTimingMax | 16 (16-16) [5] | 16 (16-16) [10] | 0 [0, 0] |
| mobile | cls | 0.000 (0.000-0.000) [25] | 0.000 (0.000-0.000) [25] | 0.000 [0.000, 0.000] |
| mobile | heroPersonalized | 2202 (2197-2205) [25] | 2081 (2073-2098) [25] | -121 [-130, -109] |
| mobile | heroShown | 2202 (2197-2205) [25] | 2081 (2073-2098) [25] | -121 [-130, -109] |
| mobile | mainJsBytes | 100.5 KiB (100.5 KiB-100.5 KiB) [25] | 62.5 KiB (62.5 KiB-62.5 KiB) [25] | -38.1 KiB [-38.1 KiB, -38.1 KiB] |
| mobile | workerJsBytes | 0.2 KiB (0.2 KiB-0.2 KiB) [25] | 0.0 KiB (0.0 KiB-0.0 KiB) [25] | -0.2 KiB [-0.2 KiB, -0.2 KiB] |
| mobile | requests | 21 (21-21) [25] | 17 (17-17) [25] | -4 [-4, -4] |
| mobile | edgeInteractMs | 338 (337-339) [25] | 340 (339-341) [25] | 2 [0, 2] |
| mobile | heroWorkerBound | 2268 (2262-2273) [25] | 2081 (2073-2098) [25] | -187 [-196, -174] |
| mobile | mainBusyMs | 193 (189-197) [25] | 207 (203-211) [25] | 14 [9, 19] |
| mobile | mainCpuMs | 187 (183-191) [25] | 200 (196-204) [25] | 13 [8, 17] |
| mobile | mainBusyToHeroMs | 184 (182-188) [25] | 194 (192-199) [25] | 10 [6, 14] |
| mobile | workerBusyToHeroMs | 28 (28-29) [25] | 0 (0-0) [25] | -28 [-29, -28] |
| mobile | workerCpuMs | 22 (22-22) [25] | 0 (0-0) [25] | -22 [-22, -22] |
| mobile | workerCpuToHeroMs | 22 (22-22) [25] | 0 (0-0) [25] | -22 [-22, -22] |
| mobile | mainParseCompileMs | 36 (35-37) [25] | 68 (66-69) [25] | 31 [30, 33] |
| mobile | mainScriptEvalMs | 106 (106-110) [25] | 122 (119-126) [25] | 15 [12, 20] |
| mobile | workerBusyMs | 28 (28-29) [25] | 0 (0-0) [25] | -28 [-29, -28] |
| mobile | workerParseCompileMs | 15 (15-15) [25] | 0 (0-0) [25] | -15 [-15, -15] |
| mobile | workerScriptEvalMs | 26 (25-26) [25] | 0 (0-0) [25] | -26 [-26, -25] |

Hero fill rate (personalized-hero rows above are conditional on a fill):

| profile | variant | loads | personalized hero | no fill (control at backstop) | fallback clicks |
|---|---|---|---|---|---|
| mobile | airlock | 25 | 25 (100%) | 0 | 0 |
| mobile | direct | 25 | 25 (100%) | 0 | 0 |

By hero arm:

| profile | variant | hero arm | n | LCP median | personalized hero median | TBT median | click-to-frame median |
|---|---|---|---|---|---|---|---|
| mobile | airlock | Challenger hero: personalized by Target | 25 | 2576 | 2202 | 0 | 9 |
| mobile | direct | Challenger hero: personalized by Target | 25 | 2456 | 2081 | 0 | 10 |

Excluded runs (not done or martech failed): 0
