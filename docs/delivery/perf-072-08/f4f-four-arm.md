# 072-08 f-4f: fair four-arm offline comparison (hub vs Launch)

Status: measured, offline only, no live or hosted traffic. Raw data: `rig/out/perf-072/f4f` (gitignored; `runs.jsonl`, `tables.md`, `meta.json`).

## Takeaway

The hub does not beat Launch + Alloy on this page. Hero-shown is slower by about 95 ms on desktop and 556 ms on mobile (cold), and it ships about 101-121 KB more JS before the interact. Flag-off Airlock is closer (+36 ms desktop, +253 ms mobile) but also slower. Kill criterion 1 stays MET as measured. The ADR-0075 text is unchanged and R22 is closed separately.

## Setup

- Tree: `demos/eds-target/.min` (`--tree min`), built from commit `ebb9f4a6` (meta.head; the later review fixes are not in this tree); 5 runs per arm, mobile and desktop, cold and returning (100 runs, 0 excluded).
- Command: `node demos/eds-target/perf/perf-072.mjs --mode offline --runs 5 --profiles mobile,desktop --arms vanilla,direct,launch,airlock-tags,hub-tags --returning --tree min --label f4f`.
- Load: 1/5/15-minute load 5.19/7.91/10.56 at start (16:11) and 6.27/5.02/7.02 at end (16:24) (meta.json). The host never fell below 4 in several hours, so this is not a low-load run. The arms were interleaved in one run, so they saw the same load. Spreads are small (most p25-p75 ranges are within a few ms), but absolute values may differ at low load.
- Same page, same pinned Alloy 2.31.1 and config, same decisions/propositions fixtures, same consent state per arm. Returning arms use the realistic identity + consent jar from f-4d.
- Per-run guards fail a run if tag traffic is missing or unexpected (`tagArmMismatch`). Third-party hosts are stubbed locally; beacons get a 204.

| arm | what runs |
|---|---|
| vanilla | page with no martech (reference) |
| direct | Alloy alone (reference) |
| launch | Launch container with the Web SDK extension, Core, ACDL and the rules below, plus the third-party tags |
| airlock-tags | flag-off Airlock + Alloy; GA4, Google Ads and Meta pixel through Airlock connectors |
| hub-tags | the hub (ADR-0075) + Alloy; same tags through connectors |

Tags with no connector (heatmap recorder, consent banner) run on the main thread in BOTH tag arms, from the same modules at the same moments. The Launch arm runs GA4, Ads and Meta as real vendor-shaped stub scripts; arms 4 run them through the connectors. No tag is omitted from arm 4.

## Headline: arm minus Launch (median difference, 95% bootstrap CI; positive = worse than Launch)

| comparison | profile | hero shown (ms) | LCP (ms) | TBT (ms) | main script eval (ms) | JS bytes before interact | interact sent (ms) | consent to interact (ms) |
|---|---|---|---|---|---|---|---|---|
| hub vs launch | mobile | +556 [549, 568] | +560 | 0 | +1 [0, 23] | +101230 | +563 | -5 |
| hub vs launch | desktop | +95 [79, 113] | +92 | 0 | 0 [-10, 7] | +120758 | +93 | +1 |
| airlock-tags vs launch | mobile | +253 [246, 265] | +260 | 0 | -8 [-12, -4] | +63488 | +230 | +32 |
| airlock-tags vs launch | desktop | +36 [29, 55] | +36 | 0 | -4 [-12, 6] | +76260 | +37 | +15 |
| hub-returning vs launch-returning | mobile | +590 [581, 595] | +596 | 0 | +8 [6, 14] | +101230 | +588 | -4 |
| hub-returning vs launch-returning | desktop | +225 [209, 240] | +224 | 0 | -1 [-9, 9] | +122189 | +220 | +128 [121, 132] |
| airlock-tags-returning vs launch-returning | mobile | +288 [275, 298] | +296 | 0 | -7 [-10, -4] | +63488 | +245 | +29 |
| airlock-tags-returning vs launch-returning | desktop | +43 [31, 59] | +44 | 0 | -3 [-8, 5] | +76260 | +43 | +16 |

Reference arms, cold: Alloy alone is 24 ms faster than Launch (mobile, hero shown) and 9 ms faster (desktop, CI crosses 0). Vanilla shows its static hero 1196 ms (mobile) and 517 ms (desktop) earlier than the Launch arm, because it has no personalization to wait for.

Medians of the personalized hero (ms), cold, mobile / desktop: direct 2058 / 745, launch 2082 / 754, airlock-tags 2335 / 790, hub-tags 2639 / 849. Returning: direct 2059 / 745, launch 2080 / 755, airlock-tags 2367 / 798, hub-tags 2670 / 980.

TBT is 0 in every arm; Launch alone shows one long task of about 76 ms on mobile (the rule engine), which neither Airlock arm shows. Main-thread script eval is within noise of Launch for both Airlock arms (the work moved to a worker is small: worker busy 32-48 ms).

Reading: the cost is not main-thread work, it is the path to the first interact. Airlock arms send the interact about 230 ms (flag-off) and 563 ms (hub, mobile) later than Launch because they download and start more JS before it (`jsBeforeInteract` +63 KB and +101 KB on mobile, +76 KB and +121 KB on desktop). The hub has the extra worker and its duplicated modules (review-f4c-v1 F1, F2, F4: duplicated main-thread host stack about 13-15 KB gzip, copied shared modules about 8-10 KB gzip, personalization-render before interact about 4 KB gzip). Those packaging fixes were NOT shipped in this step; they would shrink the gap but this run does not claim they would close it. The airlock-tags arm also includes the consent-banner and heatmap main-thread modules, identical to Launch.

Consent to interact is the same within a few ms in the cold arms (hub -5 / +1 ms). The +128 ms returning-desktop outlier for the hub is a visible gap: the hub interact starts later after consent for that profile. It is reported, not explained.

## The Launch container (hand-built, and how it was composed)

No recorded Launch library exists in the repo or rig, so one was built (`demos/eds-target/fixtures/launch/src/*`, bundled by `build.mjs`):

- Size: 171757 B minified, 59352 B gzip.
- 30 rules and 27 data elements (asserted by `test/launch-fixture-shape.test.js`, which also forbids busy loops).
- Extensions: Web SDK (the same pinned Alloy, bundled), Core, ACDL / data layer, and GA4 / Google Ads / Meta pixel tags loaded as scripts from local stubs.
- Rules cover page view, offer CTA and hero clicks, navigation, outbound and download links, mailto/tel, form submit, scroll depth, engagement timers and error tracking. Logic is realistic and has no artificial delays.
- Sources of the data elements: DOM, cookies, query string, the data layer and custom code.

### Representativeness

I did not fetch anything live. From general knowledge (not verified here, treat as an estimate), published Launch libraries are commonly in the tens to a few hundred KB gzip depending on extensions, with a typical enterprise container well above a small one. This container, at 59 KB gzip with Alloy bundled, is Alloy plus about 9 KB gzip, and the vendor scripts are 1-2 KB stubs, so it is lean next to a real enterprise container. The Airlock-vs-Launch margins here are therefore an UPPER bound on Airlock's deficit; the real gap may be smaller or reversed.

Where it likely UNDER-states a real container:

- Vendor tag stubs are far smaller than real gtag.js (about 100 KB raw) and fbevents (about 60 KB raw), so real Launch would pay more for those.
- Real containers usually have more rules, more extensions and more custom code.

Where it likely OVER-states it or favors Launch:

- The Launch container bundles the same Alloy and ACDL as the other arms, so there is no second copy or version skew.
- Arm 4 uses a leaner trigger layer than Launch's rule engine, a legitimate Airlock-side advantage, already counted.

Because the vendor stubs under-state Launch, the real hub-vs-Launch gap on a production container may be smaller than measured. It was not measured.

## Kill criterion 1

Basis: the hub against flag-off Airlock with the same tags (same page, same stubs), which is the cost the extra worker adds. On mobile the hub ships about 38 KB more JS before interact (167760 vs 130018 B) and shows the hero 304 ms later; on desktop it ships about 44 KB more (189479 vs 144981 B) and shows the hero 59 ms later (medians of 5 runs, runs.jsonl). The hub replaces no bytes, so criterion 1 is MET as measured. The packaging fixes F1/F2/F4 (about 25-29 KB gzip) would not on their own close that gap. The Launch numbers above are context, not the basis: the container is small, so they are an upper bound on Airlock's deficit and the real gap may be smaller or reversed. The verdict is for this fixture and does not settle the design. The ADR-0075 text is not changed.

## Notes

- The perf arms were measured on the tree built before the review-v1 R27/R30/R31 fixes of the R22 slice. Those change only `storedAlloyGrantIn` (first identity cookie wins, which the realistic jar does not exercise), the stub host list in the harness (the Google Ads beacon host now gets the stub's 204 instead of whatever the old list did; the tag-traffic guards passed in all 100 runs, but this could shift the Ads arm slightly and was not re-measured), and gating `?tags=1` to the offline harness host or localhost.
- Hero deltas of the earlier f4e doc read +353 / +187 ms (corrected in `bc1654ea`).
