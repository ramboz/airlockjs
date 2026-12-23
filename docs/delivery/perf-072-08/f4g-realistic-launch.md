# 072-08 f-4g: realistic Launch tiers (hub and flag-off Airlock vs Launch)

Status: measured, offline only, no live or hosted traffic. Raw data: `rig/out/perf-072/f4g3` (gitignored; `runs.jsonl`, `tables.md`, `parity.json`, `meta.json`). Kill criterion 1 stays as published in f-4f; no ADR text changes. Packaging fixes F1/F2/F4 are held.

## Takeaway

The answer depends on container size and profile. On mobile, flag-off Airlock beats Launch from the medium tier up (hero shown -294 ms at M, -539 ms at L; at S it is within noise, -40 [-63, 45]) and the hub beats Launch only at L (-242 ms; parity at M, +3 [-14, 18]). On desktop flag-off Airlock is at parity with Launch at M (+4 [-10, 9]) and ahead at L (-49 [-79, -36]); the hub is at parity at L cold (+7 [-23, 23]) and behind elsewhere. At the small tier Launch wins on desktop and on mobile for the hub. The hub itself is always slower than flag-off Airlock (+294 to +297 ms mobile, +48 to +56 ms desktop cold, about +175 ms desktop returning) and ships about 38 KB more JS before interact.

The direction of the bias is not one-sided. Launch-only filler rules and extension modules, which have no Airlock counterpart, inflate Launch's cost and so favour Airlock, more at M and L. The container also lacks the long tail of extensions and custom code a production library carries, which would favour Launch if added. The net effect is unknown, so these margins are neither an upper nor a lower bound on Airlock's advantage. The container is hand-built and the vendor scripts are synthetic stand-ins. Nothing here argues for or against the ADR-0075 kill criterion text.

## Setup

- Tree: `demos/eds-target/.min` (`--tree min`), measured at committed head `82de9943` (meta.head); `meta.treeSha256` records a sha256 over every file of the measured tree (`cc322cb3…`) so the run can be matched to the commit. 220 loads: 11 arms x cold and returning x mobile and desktop x 5 interleaved runs (the 222 in `meta.plannedLoads` includes 2 smoke loads), 0 excluded, 0 parity mismatches. An earlier full attempt (`f4g2`) was voided: 12 loads failed parity only because `ga:user_engagement`, a timer-driven event, was required in both arms; it is now optional (see parity).
- Command: `node demos/eds-target/perf/perf-072.mjs --mode offline --runs 5 --profiles desktop,mobile --label f4g3 --tree min --returning --arms vanilla,direct,launch@S,launch@M,launch@L,airlock-tags@S,airlock-tags@M,airlock-tags@L,hub-tags@S,hub-tags@M,hub-tags@L`.
- Load: 1/5/15-minute load 5.42/4.65/5.96 at start and 13.16/12.06/11.25 at end (meta.json; the end figure includes other work on the host). The host never fell below 4, so this is not a low-load run. Arms are interleaved, so they saw the same load. Spreads are small, but absolute values may differ at low load.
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

Each tag-arm load must send the same tag events as the Launch arm of the same (profile, tier, returning) group. Events are counted per event, not per request: batched GA4 POST bodies are decoded one `en=` line at a time (Airlock's GA4 coalescer sends same-cycle hits as one POST), and script fetches and config pings with no event name are not counted. The reference is the most common Launch signature in the group; a mismatch marks the load failed, writes `parity.json` and exits non-zero. The Ads double-beacon from f-4f is gone (1 `ads:page_view` in every arm).

- Exact counts are required for everything else (page views, conversions, custom events).
- `PARITY_ALLOWED` keys (`ga:scroll`, `heatmap`, `chat`) may differ in count but must be present in both arms; dropping one entirely is a mismatch. Reasons: scroll depth marks depend on how far the scripted scroll goes before the read; the heatmap recorder and chat widget send timer-scheduled follow-ups.
- `PARITY_OPTIONAL` (`ga:user_engagement`) may be absent in any load: it is timer/visibility driven. Presence is even across arms in this run (present in 14 of 60 Launch, 13 of 60 airlock-tags and 8 of 60 hub-tags loads), so it is not an arm effect.

This run: 0 mismatches over 220 loads.

## Headline (median of arm minus comparison arm, 95% bootstrap CI on hero; positive = worse than the comparison), cold

n=5 per cell, so the bootstrap intervals are optimistic; read a sign flip only when the CI clears 0 by a margin.

| comparison | profile | hero shown (ms) | main busy (ms) | JS before interact (B) | consent to interact (ms) |
|---|---|---|---|---|---|
| hub vs launch @S | desktop | +84 [79, 101] | -18 | +32,671 | -7 |
| hub vs launch @S | mobile | +254 [230, 266] | -64 | +99,811 | -7 |
| airlock-tags vs launch @S | desktop | +35 [21, 50] | -11 | -11,816 | +6 |
| airlock-tags vs launch @S | mobile | -40 [-63, 45] | -62 | +62,080 | +31 |
| hub vs airlock-tags @S | desktop | +48 [43, 63] | -6 | +44,487 | -13 |
| hub vs airlock-tags @S | mobile | +294 [209, 310] | -2 | +37,731 | -38 |
| hub vs launch @M | desktop | +60 [46, 73] | -41 | -11,216 | -19 |
| hub vs launch @M | mobile | +3 [-14, 18] | -93 | +72,724 | -9 |
| airlock-tags vs launch @M | desktop | +4 [-10, 9] | -39 | -60,453 | -9 |
| airlock-tags vs launch @M | mobile | -294 [-311, -262] | -102 | +34,993 | +30 |
| hub vs airlock-tags @M | desktop | +56 [43, 72] | -3 | +49,237 | -10 |
| hub vs airlock-tags @M | mobile | +297 [265, 314] | +10 | +37,731 | -39 |
| hub vs launch @L | desktop | +7 [-23, 23] | -13 | -52,063 | -19 |
| hub vs launch @L | mobile | -242 [-265, -120] | -130 | +31,877 | -15 |
| airlock-tags vs launch @L | desktop | -49 [-79, -36] | -29 | -101,300 | -8 |
| airlock-tags vs launch @L | mobile | -539 [-562, -493] | -154 | -5,854 | +22 |
| hub vs airlock-tags @L | desktop | +56 [46, 74] | +16 | +49,237 | -11 |
| hub vs airlock-tags @L | mobile | +297 [264, 419] | +25 | +37,731 | -37 |

Returning visitors follow the same shape on mobile (hub vs launch: +289 / +60 / -159 ms at S/M/L; flag-off Airlock: +2 / -230 / -474). On desktop returning visits the hub pays an extra ~100-120 ms consent-to-interact (+118 / +102 / +98 vs Launch), the same f-4d returning behaviour seen in f-4f, so hub vs launch desktop returning is +229 / +168 / +121 ms. Full tables including every metric are in `rig/out/perf-072/f4g3/tables.md`.

Crossover: on mobile flag-off Airlock is at parity with Launch at S, ahead at M and L. On desktop it is at parity at M and ahead only at L (-49 [-79, -36]). The hub passes Launch only at L on mobile; on desktop it reaches parity at L cold and stays behind when returning. The hub's deficit against flag-off Airlock does not shrink with container size, because it comes from the extra worker and the bytes before interact, not from the tags.

Why Launch loses as it grows: its main-thread script eval rises from 233 ms (S) to 351 ms (L) on mobile and it shows one long task per load, while the Airlock arms keep tag code off the main thread; hero shown grows 2395 -> 2888 ms for Launch against roughly flat 2349-2356 ms for flag-off Airlock. The Launch-only filler code is inert and has no Airlock counterpart, which exaggerates this slope in Airlock's favour. The stand-ins' main-thread cost is not calibrated to published figures (their gzip size is; the eager fraction is a chosen ratio), so the absolute eval numbers are illustrative only.

### Medians, mobile cold (hero shown ms / main script eval ms / long tasks / JS before interact B)

| arm | S | M | L |
|---|---|---|---|
| launch | 2395 / 233 / 1 / 67,983 | 2644 / 300 / 1 / 95,070 | 2888 / 351 / 1 / 135,917 |
| airlock-tags | 2356 / 151 / 0 / 130,063 | 2350 / 183 / 0 / 130,063 | 2349 / 189 / 0 / 130,063 |
| hub-tags | 2649 / 153 / 0 / 167,794 | 2647 / 186 / 0 / 167,794 | 2645 / 207 / 0 / 167,794 |

References, mobile cold: vanilla hero 888 ms, direct (Alloy alone) 2066 ms. Desktop: vanilla 229 ms, direct 732 ms, launch S/M/L 760/783/832, airlock 796/788/783, hub 844/844/839. "JS before interact" counts bytes up to the first interact on that run, so it depends on how long the profile took to reach it; do not compare it across profiles.

## Hero timing versus main-thread work, and interaction latency

Hero timing and main-thread work are reported separately above (hero shown/LCP against main busy, script eval and long tasks). The hub's hero delay on mobile (about +295 ms over flag-off Airlock) is not main-thread work: main busy differs by only -2 to +25 ms. It is the extra worker start and the earlier JS before interact.

A scripted post-load interaction (scroll the CTA into view, a trusted click on `main a.cta`, then a 1500 px wheel scroll) ran after the trace ended so the whole-load metrics stay comparable to f-4f. Event Timing reports only events of at least 16 ms, so anything faster is recorded as 0 and the longest event reads 16 ms everywhere:

- The longest event of any type is 16 ms in every group. That is the smallest value Event Timing reports (durations round to 8 ms and only events of 16 ms or more are reported), so it is a floor, not a measurement. The click's own duration median is 0 ("under 16 ms") in most groups (non-zero in only 11 of 44 variant-profile groups). Input delay medians are under 1 ms; the largest processing median is 3.5 ms (launch@S returning, mobile).
- Long tasks during the interaction: 0 in every load of every arm.
- Main-thread script time around the interaction: 0 ms (vanilla, direct), 2-6 ms desktop and 7-14 ms mobile for the tag arms, similar between Launch and Airlock.

So there is no INP difference to report at this resolution: every arm answers the click under the 16 ms Event Timing floor. This does not show an INP gain for Airlock; it shows these rules and tags are too light on interaction to separate the arms.

## Assumptions and limits

- Container, filler and stand-ins are synthetic. Sizes and vendor figures cited from memory (third-party-web, HTTP Archive / Web Almanac third-party chapters, public Launch library sizes) are recollected, NOT verified against a pinned release or URL; pin them (dataset release, Web Almanac year, URL) at the next step that has network access. The doc does not claim the container is typical.
- Filler rules and extension modules have no Airlock counterpart; this favours Airlock at M and L. The missing long tail of extensions and custom code would favour Launch. The net direction is unknown. Eager fractions are chosen ratios; main-thread cost of the stand-ins is not calibrated to published figures.
- The run was not at low load (see Setup). n=5 per cell, so bootstrap CIs are optimistic.
- Mobile Event Timing and the post-load interaction use a mouse path on a touch-emulated page; the click is verified to hit the CTA (`elementFromPoint`) and the lead events fire in every arm.
- Kill criterion 1 is unchanged from f-4f; F1/F2/F4 are held, R22 text untouched.
