# 072-07 report: airlock+alloy vs direct alloy on the EDS Target demo

**Verdict.** On this page and these two profiles, direct Alloy on the main thread shows the personalized hero sooner than airlock+alloy, by about 1.0 s on mobile (median 2.0 s vs 3.0 s) and 0.3 s on desktop (0.96 s vs 1.26 s), with the same main-thread busy time and no long tasks, blocking time or layout shift in either arm.

## What was run

- **One live attempt**, 2026-12-18, airlockjs `98a26b41`, hosted demo commit `9373f891`, Chrome 159 headless on one Apple M2 Max. It ran under the owner's grant (receipt sha256 `ccb4bf9f…`) with a 96fe GO and coordinator29's co-sign; see [live-run-plan.md](live-run-plan.md) and [hosted-delta-review.md](hosted-delta-review.md).
- **102 loads, inside the 200-load cap:** 2 smoke loads (both passed) and 100 measured loads, 25 per arm per profile, interleaved and cold (fresh browser and profile per load). The stop rule did not fire. Counts are in [results/run-record.json](results/run-record.json).
- **Arms:** `airlock` is the 072-06 demo with stock RUM (`/index.html?rum=stock`); `direct` is stock aem-martech with the same pinned Alloy 2.31.1 bytes (`/direct.html`). Same site, CDN, config, datastream and reserved, prehidden hero. The fairness record (the direct arm's diff against stock aem-martech) is in the [slice](../../specs/072-eds-target-demo/slice-07-perf-comparison.md#variants-same-hosted-site-same-cdn-picked-by-path).
- **Profiles:** mobile is 150 ms RTT, 1.6 Mbps down, 4x main-thread CPU; desktop is 40 ms RTT, 10 Mbps, 1x CPU. The network is shaped by a local proxy, so page and worker traffic are both shaped.
- **Outputs** are numbers, booleans and hero headings only. The leak check found nothing and gitleaks was clean on both the run output and these results. Raw per-load files were deleted after the report was built.

## Results

Medians, with p25–p75 in the full table. Negative "direct − airlock" means direct is lower (faster or smaller).

| profile | metric | airlock | direct | direct − airlock (95% CI) |
|---|---|---|---|---|
| mobile | personalized hero visible | 3013 ms | 1981 ms | −1032 ms [−1105, −901] |
| mobile | LCP (the hero) | 3040 ms | 2008 ms | −1032 ms [−1104, −896] |
| mobile | TBT / long tasks | 0 / 0 | 0 / 0 | 0 |
| mobile | click to next frame | 5 ms | 5 ms | 0 [−2, 1] |
| mobile | CLS | 0.000 | 0.000 | 0 |
| mobile | main-thread JS / worker JS | 84.9 / 50.0 KiB | 71.0 / 0 KiB | −13.9 / −50.0 KiB |
| mobile | main-thread parse+compile | 40 ms | 67 ms | +27 ms [24, 29] |
| mobile | main-thread busy | 209 ms | 211 ms | +2 ms [−10, 12] |
| mobile | requests | 20 | 18 | −2 |
| mobile | Edge `interact` (context) | 277 ms | 300 ms | +23 ms [3, 36] |
| desktop | personalized hero visible | 1258 ms | 961 ms | −297 ms [−358, −258] |
| desktop | LCP (the hero) | 1268 ms | 970 ms | −298 ms [−354, −258] |
| desktop | TBT / long tasks | 0 / 0 | 0 / 0 | 0 |
| desktop | click to next frame | 9 ms | 8 ms | −1 [−6, 4] |
| desktop | CLS | 0.000 | 0.000 | 0 |
| desktop | main-thread parse+compile | 9 ms | 16 ms | +6 ms [6, 7] |
| desktop | main-thread busy | 53 ms | 54 ms | +1 ms [−2, 7] |
| desktop | Edge `interact` (context) | 151 ms | 148 ms | −3 ms [−20, 14] |

![Medians with p25–p75, per profile and arm](results/chart.svg)

The hero arm (Target A/B) doesn't change the picture: within Hero A and within Hero B, direct is ahead by about the same margin (see "By hero arm" in [results/tables.md](results/tables.md)). Fill rate was 100% except one airlock mobile load.

## Why

The airlock arm's hero waits for the worker: starting it, then fetching Alloy inside it on the shaped network before it can call Edge. The worker's wall time to the hero is about 650 ms on mobile and 256 ms on desktop, but its CPU time is only about 23 ms on both, so nearly all of that is waiting on the network, not evaluating Alloy. A page can't preload a dedicated worker's own fetches, so the direct arm's `preload` of Alloy has no airlock equivalent. Moving Alloy off the main thread does save main-thread parse and compile (direct spends 27 ms more on mobile, 6 ms more on desktop), but total main-thread busy time comes out equal, and on this page Alloy produced no long tasks in either arm, so there was no blocking time to save.

## Exclusions and anomalies

- **6 desktop loads never finished** (3 per arm): 7–8 requests each, with 2–5 page-asset requests failing before martech ran and no Edge request among them. These look like network or CDN fetch failures, they split evenly, and they are left out of the tables.
- **1 airlock desktop load had martech fail**; its hero appeared at 10.8 s. Excluded.
- **1 airlock mobile load got an Edge error** (Target failed), so no personalization; the control hero showed at 4.6 s. It is kept in "hero visible" and counted as a no-fill.

## Limits

- **Worker CPU on mobile is not throttled** (CDP throttling doesn't reach workers). This favours the airlock arm, but only slightly: the worker uses about 23 ms of CPU before the hero, so the bound for a 4x-throttled worker (`heroWorkerBound`) is 3077 ms, 64 ms over the measured 3013 ms.
- **The click comes after the hero paints**, so the INP proxy measures input latency in the lazy and delayed phases, not during the critical load.
- **Live internet:** loads crossed the real network to the CDN and Edge. Interleaving spreads drift over both arms; Edge timing is reported as context and was similar.
- **The harness refuses Chrome's own background hosts** (9–13 connects per load, both arms alike); these are not page requests.
- **Scope:** one page, two profiles, one machine, cold loads only. No claim about other pages, devices, warm loads or field data.
