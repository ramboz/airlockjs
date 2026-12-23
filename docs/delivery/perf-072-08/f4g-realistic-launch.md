# 072-08 f-4g: realistic Launch tiers (hub and flag-off Airlock vs Launch)

Status: measured, offline only, no live or hosted traffic. Raw data: `rig/out/perf-072/f4g` (gitignored; `runs.jsonl`, `tables.md`, `parity.json`, `meta.json`). Kill criterion 1 stays as published in f-4f; no ADR text changes. Packaging fixes F1/F2/F4 are held.

## Takeaway

The answer depends on container size and profile. On mobile, flag-off Airlock beats Launch from the medium tier up (hero shown -296 ms at M, -513 ms at L) and the hub beats Launch only at L (-217 ms). On desktop the hub is within noise of Launch only at L (+3 ms); flag-off Airlock crosses Launch at M. At the small tier Launch wins everywhere. The hub itself is always slower than flag-off Airlock (+300 ms mobile, +48 to +69 ms desktop cold, about +175 ms desktop returning) and ships about 38 KB more JS before interact.

Read the margins as an UPPER bound on Airlock's deficit and a LOWER bound on its advantage at the large end: the container is hand-built, its filler rules and extension modules have no Airlock counterpart, and the vendor scripts are synthetic stand-ins. The real gap may be smaller or reversed on a real container. Nothing here argues for or against the ADR-0075 kill criterion text.

## Setup

- Tree: `demos/eds-target/.min` (`--tree min`), built at commit `ac0737fa` (meta.head) plus the uncommitted f-4g fixtures that this change commits. 222 loads: 11 arms x cold and returning x mobile and desktop x 5 interleaved runs, 0 excluded, 0 parity mismatches.
- Command: `node demos/eds-target/perf/perf-072.mjs --mode offline --runs 5 --profiles desktop,mobile --label f4g --tree min --returning --arms vanilla,direct,launch@S,launch@M,launch@L,airlock-tags@S,airlock-tags@M,airlock-tags@L,hub-tags@S,hub-tags@M,hub-tags@L`.
- Load: 1/5/15-minute load 4.54/6.37/7.31 at start and 4.05/4.93/5.41 at end (meta.json). The host did not fall below 4 for hours, so this is not a low-load run. Arms are interleaved, so they saw the same load. Spreads are small, but absolute values may differ at low load.
- Same page, same pinned Alloy 2.31.1 and config, same decisions and propositions fixtures, same consent state per arm. Returning arms use the identity + consent jar from f-4d. Mobile: 4x CPU, 150 ms RTT, 1638 kbps; desktop: 1x CPU.
- Third-party hosts are stubbed locally (204 for beacons); the vendor scripts are served from local synthetic stand-ins.

| arm | what runs |
|---|---|
| vanilla | page with no martech (reference) |
| direct | Alloy alone (reference) |
| launch@S/M/L | Launch container (Web SDK extension, Core, ACDL, rules, data elements) plus the tier's third-party tags as vendor-shaped stand-in scripts |
| airlock-tags@S/M/L | flag-off Airlock + Alloy, the tier's tags through connectors where they exist |
| hub-tags@S/M/L | the hub (ADR-0075) + Alloy, same tags through connectors |

Tags per tier: S = GA4, Google Ads, Meta, heatmap recorder, consent banner. M adds LinkedIn Insight, Bing UET and a chat widget. L adds a video-analytics tag.

Where connectors exist (GA4, Ads, Meta, LinkedIn, Bing) the Airlock arms do not load the vendor script, by design. Tags with no connector (heatmap, consent banner, chat, video) run on the main thread in BOTH arms from the same stand-ins at the same moments. Floodlight is not run in either arm.

## Container composition

Built from one parameterised builder (`fixtures/launch/src/tiers.js`); each tier is a separate minified library served as `launch-demo-<tier>.min.js`.

| tier | rules | data elements | library min | library gzip |
|---|---|---|---|---|
| S | 30 | 27 | 176,528 B | 60,804 B |
| M | 80 | 70 | 253,862 B | 87,890 B |
| L | 200 | 150 | 381,776 B | 128,737 B |

Each library bundles the same pinned Alloy (about 50 KB gzip) and acdl, so the Launch-specific part (rules, data elements, extensions, runtime) is roughly 10 KB (S), 38 KB (M) and 78 KB (L) gzip. The critical-path budget is unaffected (4,492 B gzip).

How it was composed: S is the f-4f container (Web SDK extension, Core, ACDL, consent, page-view, CTA and scroll rules). M and L add the tags above, filler data elements (cookie, storage, query, DOM and constant readers) and filler rules (housekeeping: page-type tagging, dataLayer pushes, A/B flags, scroll-depth marks), and `extModules` generated extension modules (helpers, templates, validators) that bring the library to the target size. All generated code is seeded and deterministic and contains no busy loops (checked by `test/launch-fixture-shape.test.js`).

Workload basis (what fires, and why): on load, the consent rule, the GA4/Ads/Meta page views and (M/L) the LinkedIn and Bing page views fire on dom-ready, and the chat and video loaders on window-loaded. On interaction, a click on `main a.cta` fires the lead conversions (Meta Lead, GA4 select_promotion, LinkedIn lead, Bing custom), and a scroll fires GA4 scroll beacons. Filler rules attach to data-element reads and page events but do no network I/O. Both arms send the same tag events, asserted per run (below).

### Size versus published containers

Typical Launch/Tags libraries are widely reported in the range of tens of KB gzip for a small property up to a few hundred KB for large ones with many extensions; the Web Almanac third-party chapters and the third-party-web dataset (patrickhulce/third-party-web) report the vendor figures below. These figures are recollected from public sources, NOT fetched or re-verified in this offline work: treat them as approximate. Our S/M/L (61/88/129 KB gzip with Alloy included, 10/38/78 KB without) sit in the small-to-middle part of that range. Likely understatements of a real container: no long tail of third-party extensions, no heavy custom-code actions, no large data-layer processing. Likely overstatements: filler rules and modules are inert code that a real container would also carry but would partly lazy-load; real containers often defer rule bundles. The eager fraction of vendor code is a chosen ratio.

## Vendor stand-ins

Synthetic, generated by `fixtures/vendor-gen` from a small real-shaped core (parse and compile weight from many generated units that build objects and closures, add listeners, read cookies and storage and build beacons; no busy loops). Gzip size per stand-in was calibrated by bisecting the unit count to a target taken from public figures (approximate, unverified here):

| vendor | stand-in gzip | public figure basis |
|---|---|---|
| Google tag (gtag.js) | 59.7 KB | about 58 KB gzip (third-party-web / Web Almanac, recollected) |
| Meta Pixel (fbevents.js) | 28.7 KB | about 28 KB |
| session recorder (Hotjar-class) | 25.9 KB | about 25 KB |
| LinkedIn Insight | 5.3 KB | about 5 KB |
| Bing UET | 15.5 KB | about 15 KB |
| chat widget (Intercom/Drift-class) | 51.2 KB | about 50 KB |
| video analytics | 20.5 KB | about 20 KB |

The real gtag.js, fbevents.js and others are neither committed nor fetched. Main-thread time is whatever this code costs to parse and run; it is not independently calibrated to published main-thread times.

## Per-run tag-event parity

Each tag-arm load must send the same tag events as the Launch arm of the same (profile, tier, returning) group. The reference is the most common Launch signature in the group; a mismatch marks the load failed, writes `parity.json` and exits non-zero. The Ads double-beacon from f-4f is gone (1 `ads:page_view` in every arm). Documented, unavoidable differences (`PARITY_ALLOWED`): `ga:scroll` (throttled by wall clock), `ga:user_engagement` (10 s timer), `heatmap` (recorder batches by wall clock) and `chat` (follow-up ping is timer-scheduled). Config pings and script fetches with no event name are not counted as events. This run: 0 mismatches.

## Headline (median of arm minus Launch, 95% bootstrap CI; positive = worse than Launch), cold

| comparison | profile | hero shown (ms) | main busy (ms) | JS before interact (B) | consent to interact (ms) |
|---|---|---|---|---|---|
| hub vs launch @S | mobile | +261 [250, 269] | -55 | +99,811 | -4 |
| hub vs launch @S | desktop | +90 [84, 105] | -20 | +32,671 | -2 |
| hub vs launch @M | mobile | +6 [-58, 18] | -96 | +72,724 | -6 |
| hub vs launch @M | desktop | +58 [45, 71] | -24 | -11,216 | -21 |
| hub vs launch @L | mobile | -217 [-229, -210] | -125 | +31,877 | -15 |
| hub vs launch @L | desktop | +3 [-3, 14] | -43 | -52,063 | -21 |
| airlock-tags vs launch @S | mobile | -38 [-47, -31] | -66 | +62,080 | +31 |
| airlock-tags vs launch @S | desktop | +28 [20, 47] | -16 | -11,816 | +6 |
| airlock-tags vs launch @M | mobile | -296 [-359, -281] | -102 | +34,993 | +31 |
| airlock-tags vs launch @M | desktop | -12 [-19, 8] | -51 | -60,453 | -13 |
| airlock-tags vs launch @L | mobile | -513 [-523, -505] | -137 | -5,854 | +22 |
| airlock-tags vs launch @L | desktop | -45 [-56, -33] | -39 | -101,300 | -8 |
| hub vs airlock-tags (any tier) | mobile | +296 to +302 | +6 to +12 | +37,731 | -35 to -37 |
| hub vs airlock-tags (any tier) | desktop | +48 to +69 | -4 to +28 | +44,487 to +49,237 | -8 to -13 |

Returning visitors follow the same shape on mobile (hub vs launch: +284 / +60 / -152 ms at S/M/L; flag-off Airlock: -21 / -232 / -449). On desktop returning visits the hub pays an extra ~120 ms consent-to-interact (+118 / +98 / +117 vs Launch), the same f-4d returning behaviour seen in f-4f, so hub vs launch desktop returning is +214 / +176 / +140 ms. Full tables including every metric are in `rig/out/perf-072/f4g/tables.md`.

Crossover: flag-off Airlock passes Launch at M on desktop (CI crosses 0) and already at S on mobile. The hub passes Launch only at L on mobile; on desktop it reaches parity at L cold and stays behind when returning. The deficit of the hub against flag-off Airlock does not shrink with container size, because it comes from the extra worker and the bytes before interact, not from the tags.

Why Launch loses as it grows: its main-thread script eval rises from 216 ms (S) to 337 ms (L) on mobile and it shows one long task per load, while the Airlock arms keep tag code off the main thread; hero shown grows 2386 -> 2862 ms for Launch against roughly flat 2348-2349 ms for flag-off Airlock. Note the filler code is inert and has no Airlock counterpart, which exaggerates this slope.

### Medians, mobile cold (hero shown ms / main script eval ms / long tasks / JS before interact B)

| arm | S | M | L |
|---|---|---|---|
| launch | 2386 / 216 / 1 / 67,983 | 2642 / 289 / 1 / 95,070 | 2862 / 337 / 1 / 135,917 |
| airlock-tags | 2348 / 136 / 0 / 130,063 | 2346 / 172 / 0 / 130,063 | 2349 / 183 / 0 / 130,063 |
| hub-tags | 2647 / 151 / 0 / 167,794 | 2648 / 181 / 0 / 167,794 | 2644 / 197 / 0 / 167,794 |

References, mobile cold: vanilla hero 887 ms, direct (Alloy alone) 2061 ms. Desktop: vanilla 235 ms, direct 737 ms, launch S/M/L 760/800/843, airlock 788/788/798, hub 850/858/846. "JS before interact" counts bytes up to the first interact on that run, so it depends on how long the profile took to reach it; do not compare it across profiles.

## Hero timing versus main-thread work, and interaction latency

Hero timing and main-thread work are reported separately above (hero shown/LCP against main busy, script eval and long tasks). The hub's hero delay on mobile (about +300 ms over flag-off Airlock) is not main-thread work: main busy differs by only +6 to +12 ms. It is the extra worker start and the earlier JS before interact.

A scripted post-load interaction (scroll the CTA into view, a trusted click on `main a.cta`, then a 1500 px wheel scroll) ran after the trace ended so the whole-load metrics stay comparable to f-4f. Event Timing reports only events of at least 16 ms, so anything faster is recorded as 0 and the longest event reads 16 ms everywhere:

- Click and scroll event duration: median 16 ms in every arm and profile (the floor, not a measured value); input delay 0, processing 0 to 1 ms.
- Long tasks during the interaction: 0 in every arm.
- Main-thread script time around the interaction: 0 ms (vanilla, direct), 2-5 ms desktop and 7-14 ms mobile for the tag arms, similar between Launch and Airlock.

So there is no INP difference to report at this resolution: every arm answers the click under the 16 ms Event Timing floor. This does not show an INP gain for Airlock; it shows these rules and tags are too light on interaction to separate the arms.

## Assumptions and limits

- Container, filler and stand-ins are synthetic. Sizes are recollected public figures, not verified, and the doc does not claim the container is typical.
- Filler rules and extension modules have no Airlock counterpart; this favours Airlock. Eager fractions are chosen ratios.
- The run was not at low load (see Setup).
- Mobile Event Timing and the post-load interaction use a mouse path on a touch-emulated page; the click is verified to hit the CTA (`elementFromPoint`) and the lead events fire in every arm.
- Kill criterion 1 is unchanged from f-4f; F1/F2/F4 are held, R22 text untouched.
