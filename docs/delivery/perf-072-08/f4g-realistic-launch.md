# 072-08 f-4g: realistic Launch tiers (hub and flag-off Airlock vs Launch)

Status: measured, offline only, no live or hosted traffic. Raw data: `rig/out/perf-072/f4g4` (gitignored; `runs.jsonl`, `tables.md`, `parity.json`, `meta.json`). Kill criterion 1 stays as published in f-4f; no ADR text changes. Packaging fixes F1/F2/F4 are held.

## Takeaway

The answer depends on container size and profile. On mobile, cold, flag-off Airlock beats Launch at every tier (hero shown -46 ms at S, -312 at M, -523 at L; the S margin is small, CI [-68, -41]) and the hub beats Launch only at L (-228 ms; parity at M, -14 [-27, 8]; behind at S, +260). On desktop flag-off Airlock is at parity with Launch at M (-5 [-17, 2]) and ahead at L (-48 [-68, -34]); the hub is at parity at L cold (+11 [-9, 25]) and behind at S and M. At the small tier Launch wins on desktop for both Airlock arms. The hub itself is always slower than flag-off Airlock (+295 to +306 ms mobile, +50 to +59 ms desktop cold, about +170 to +190 ms desktop returning) and ships about 38 KB more JS before interact on mobile.

The direction of the bias is not one-sided. Launch-only filler rules and extension modules, which have no Airlock counterpart, inflate Launch's cost and so favour Airlock, more at M and L. The container also lacks the long tail of extensions and custom code a production library carries, which would favour Launch if added. The net effect is unknown, so these margins are neither an upper nor a lower bound on Airlock's advantage. The container is hand-built and the vendor scripts are synthetic stand-ins. Nothing here argues for or against the ADR-0075 kill criterion text. Main-thread cost is the weakest part: the stand-ins' parse and run cost is NOT calibrated to published main-thread times (only their gzip size is), so the main-thread columns and the Launch slope with tier are illustrative, not measured against real vendor code.

## Setup

- Tree: `demos/eds-target/.min` (`--tree min`), built from committed head `6e9bb8a8` (meta.head is the commit the `.min` was built from). `meta.treeSha256` is a sha256 over every file of the measured tree: `1b46b342…c99f` (full value in meta.json); a rebuild of `.min` from the same head must reproduce it. 220 loads were planned and run (11 arms x cold and returning x mobile and desktop x 5 interleaved runs; the 222 in `meta.plannedLoads` includes 2 smoke loads). 1 load was excluded by the parity check (`launch@M` desktop cold, seq 180, `heatmap: 1 vs 0`): in the raw row the heatmap `recorder.js` script failed to load, so that load ran without the tag; medians use 219 and leave it out. Earlier attempts are kept: `f4g2` (voided, 12 parity failures on `ga:user_engagement` presence) and `f4g3` (superseded: the Launch fixture fired the 30 s engagement rule at 10 s, so `ga:user_engagement` was 2 against 1; fixed in this run).
- Command: `node demos/eds-target/perf/perf-072.mjs --mode offline --runs 5 --profiles desktop,mobile --label f4g4 --tree min --returning --arms vanilla,direct,launch@S,launch@M,launch@L,airlock-tags@S,airlock-tags@M,airlock-tags@L,hub-tags@S,hub-tags@M,hub-tags@L`.
- Load: 1/5/15-minute load 11.56/12.38/12.07 at start and 25.38/17.62/14.60 at end (meta.json; the end figure includes other work on the host). Only the start and end load were recorded (both above 4, heavier than in f4g3), so this is not a low-load run. Arms are interleaved, so they saw the same load. Absolute values may differ at low load; expect the mobile Airlock-versus-Launch ordering, not the exact milliseconds, to carry over.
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
| S | 30 | 27 | 176,560 B | 60,821 B |
| M | 80 | 70 | 253,894 B | 87,900 B |
| L | 200 | 150 | 381,808 B | 128,749 B |

Each library bundles the same pinned Alloy (about 50 KB gzip) and acdl, so the Launch-specific part (library size minus about 50 KB for Alloy only; acdl is not subtracted) (rules, data elements, extensions, runtime) is roughly 11 KB (S), 38 KB (M) and 79 KB (L) gzip (gzip level 6, as the harness encodes; sizes re-measured from the final `.min` build). The critical-path budget is unaffected (4,492 B gzip).

How it was composed: S is the f-4f container (Web SDK extension, Core, ACDL, consent, page-view, CTA and scroll rules). M and L add the tags above, filler data elements (cookie, storage, query, DOM and constant readers) and filler rules (housekeeping: page-type tagging, dataLayer pushes, A/B flags, scroll-depth marks), and `extModules` generated extension modules (helpers, templates, validators) that bring the library to the target size. All generated code is seeded and deterministic and contains no literal spin patterns (a pattern check, not a proof; see `test/launch-fixture-shape.test.js`).

Workload basis (what fires, and why): on load, the consent rule, the GA4/Ads/Meta page views and (M/L) the LinkedIn and Bing page views fire on dom-ready, and the chat and video loaders on window-loaded. On interaction, a click on `main a.cta` fires the lead conversions (Meta Lead, GA4 select_promotion, LinkedIn lead, Bing custom), and a scroll fires GA4 scroll beacons. Filler rules attach to data-element reads and page events but do no network I/O. Both arms send the same tag events, asserted per run (below). The Launch "Engaged 10s" and "Engaged 30s" rules each fire once, on their own timer (a fixture bug fired both on every timer until f4g4).

### Size versus published containers

Typical Launch/Tags libraries are widely reported in the range of tens of KB gzip for a small property up to a few hundred KB for large ones with many extensions; the Web Almanac third-party chapters and the third-party-web dataset (patrickhulce/third-party-web) report the vendor figures below. These figures are recollected from public sources, NOT fetched or re-verified in this offline work: treat them as approximate. Our S/M/L (61/88/129 KB gzip with Alloy included, 11/38/79 KB without) sit in the small-to-middle part of that range. Likely understatements of a real container: no long tail of third-party extensions, no heavy custom-code actions, no large data-layer processing. Likely overstatements: filler rules and modules are inert code that a real container would also carry but would partly lazy-load; real containers often defer rule bundles. The eager fraction of vendor code is a chosen ratio.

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
- `PARITY_ALLOWED` holds only `heatmap`: the recorder sends a timer-scheduled follow-up, so it is 1 or 2 per load and may differ in count, but must be present in both arms. `ga:scroll` (4 in every tag-arm load) and `chat` (1 in every M/L load) are exact: a mutant that turns 4 scroll events into 1, or changes the chat count, fails.
- `PARITY_OPTIONAL` (`ga:user_engagement`) is presence-optional per load: it is timer/visibility driven, so a load may lack it, and the per-load comparison against the modal Launch signature skips it. It is checked separately, across every load of the (profile, tier, visitor) group: all non-zero counts must equal Launch's modal non-zero count (all-arm modal if Launch never sent it), so a 2-vs-1 or a lone load at 2 fails, even when the modal Launch signature lacks the key. `parity.json` also records per-arm presence (n present / n loads, `presence`), and the run fails (`armFailures`) if a tag arm never sends it while another arm does. The published `f4g4/parity.json` came from the earlier `6e9bb8a8` gate and has no `presence` or `armFailures`; it is left untouched. The figures here (present in 17 of 60 Launch, 15 of 60 airlock-tags and 12 of 60 hub-tags loads, and "only seq 180") come from re-gating the recorded rows offline with the final gate. Known limits: in a group where no Launch load has the key, equal wrong counts in both Airlock arms pass, and presence fails only at 0 of 60; a single Airlock arm alone with a wrong count also passes where Launch never sent the key; the rates differ somewhat by arm and we do not know the cause. The gate was replayed on copies of the raw rows as recorded: f4g3 (with the Launch double-fire) now reports 17 mismatches (it reported 0 before), and f4g4 reports only seq 180. A load whose vendor script request failed is now marked failed.

This run: 1 mismatch over 220 loads (the `heatmap` presence case above), excluded from the medians and recorded in `parity.json`. Bodies are decoded per event, with the query `en` used for single-event hits; JSON bodies and a missing POST body (`hasPostData` without `postData`) are flagged as `json-body` / `body-missing` keys and so fail parity instead of being dropped.

## Headline (median of arm minus comparison arm, 95% bootstrap CI on hero; positive = worse than the comparison), cold

n=5 per cell, so the bootstrap intervals are optimistic; read a sign flip only when the CI clears 0 by a margin.

| comparison | profile | hero shown (ms) | main busy (ms) | JS before interact (B) | consent to interact (ms) |
|---|---|---|---|---|---|
| hub vs launch @S | desktop | +88 [68, 99] | -24 | +32,654 | -6 |
| hub vs launch @S | mobile | +260 [237, 267] | -52 | +99,794 | -4 |
| airlock-tags vs launch @S | desktop | +38 [18, 49] | -27 | -11,833 | +6 |
| airlock-tags vs launch @S | mobile | -46 [-68, -41] | -66 | +62,063 | +31 |
| hub vs airlock-tags @S | desktop | +50 [43, 61] | +2 | +44,487 | -12 |
| hub vs airlock-tags @S | mobile | +306 [294, 314] | +15 | +37,731 | -35 |
| hub vs launch @M | desktop | +47 [37, 69] | -11 | -11,226 | -23 |
| hub vs launch @M | mobile | -14 [-27, 8] | -116 | +72,714 | -5 |
| airlock-tags vs launch @M | desktop | -5 [-17, 2] | -21 | -60,463 | -14 |
| airlock-tags vs launch @M | mobile | -312 [-320, -287] | -114 | +34,983 | +32 |
| hub vs airlock-tags @M | desktop | +52 [49, 74] | +10 | +49,237 | -9 |
| hub vs airlock-tags @M | mobile | +297 [283, 306] | -3 | +37,731 | -37 |
| hub vs launch @L | desktop | +11 [-9, 25] | -41 | -52,075 | -19 |
| hub vs launch @L | mobile | -228 [-265, -212] | -153 | +31,865 | -16 |
| airlock-tags vs launch @L | desktop | -48 [-68, -34] | -43 | -101,312 | -9 |
| airlock-tags vs launch @L | mobile | -523 [-560, -508] | -152 | -5,866 | +22 |
| hub vs airlock-tags @L | desktop | +59 [48, 72] | +2 | +49,237 | -10 |
| hub vs airlock-tags @L | mobile | +295 [288, 306] | -2 | +37,731 | -38 |

Returning visitors follow the same shape on mobile (hub vs launch: +289 / +62 / -157 ms at S/M/L; flag-off Airlock: -10 / -231 / -473). On desktop returning visits the hub pays an extra ~100-120 ms consent-to-interact (+122 / +103 / +104 vs Launch), the same f-4d returning behaviour seen in f-4f, so hub vs launch desktop returning is +222 / +188 / +131 ms. Flag-off Airlock vs Launch on desktop returning: +36 [26, 48] / -1 [-36, 8] / -38 [-63, -13] ms at S/M/L (Launch ahead at S, parity at M, Airlock ahead at L). Full tables including every metric are in `rig/out/perf-072/f4g4/tables.md`.

Crossover: on mobile flag-off Airlock is ahead of Launch at every tier when cold (marginally at S); returning at S it is at parity (-10 [-22.5, 12.8]), ahead at M and L. On desktop it is at parity at M (-5 [-17, 2]) and ahead only at L (-48 [-68, -34]). The hub passes Launch only at L on mobile; on desktop it reaches parity at L cold and stays behind when returning. The hub's deficit against flag-off Airlock does not shrink with container size, because it comes from the extra worker and the bytes before interact, not from the tags.

Why Launch loses as it grows: its main-thread script eval rises from 223 ms (S) to 363 ms (L) on mobile and it shows one long task per load, while the Airlock arms keep tag code off the main thread; hero shown grows 2391 -> 2872 ms for Launch against roughly flat 2345-2349 ms for flag-off Airlock. The Launch-only filler code is inert and has no Airlock counterpart, which exaggerates this slope in Airlock's favour. The stand-ins' main-thread cost is not calibrated to published figures (their gzip size is; the eager fraction is a chosen ratio), so the absolute eval numbers are illustrative only.

### Medians, mobile cold (hero shown ms / main script eval ms / long tasks / JS before interact B)

| arm | S | M | L |
|---|---|---|---|
| launch | 2391 / 223 / 1 / 68,000 | 2660 / 313 / 1 / 95,080 | 2872 / 363 / 1 / 135,929 |
| airlock-tags | 2345 / 141 / 0 / 130,063 | 2348 / 185 / 0 / 130,063 | 2349 / 192 / 0 / 130,063 |
| hub-tags | 2651 / 159 / 0 / 167,794 | 2645 / 188 / 0 / 167,794 | 2644 / 199 / 0 / 167,794 |

References, mobile cold: vanilla hero 884 ms, direct (Alloy alone) 2067 ms. Desktop: vanilla 233 ms, direct 743 ms, launch S/M/L 752/792/833, airlock 790/787/784, hub 840/840/843. "JS before interact" counts bytes up to the first interact on that run, so it depends on how long the profile took to reach it; do not compare it across profiles.

## Hero timing versus main-thread work, and interaction latency

Hero timing and main-thread work are reported separately above (hero shown/LCP against main busy, script eval and long tasks). The hub's hero delay on mobile (about +295 ms (+297 at M, +306 at S) over flag-off Airlock) is not main-thread work: main busy differs by only -3 to +15 ms. It is the extra worker start and the earlier JS before interact.

A scripted post-load interaction (scroll the CTA into view, a trusted click on `main a.cta`, then a 1500 px wheel scroll) ran after the trace ended so the whole-load metrics stay comparable to f-4f. Event Timing reports only events of at least 16 ms, so anything faster is recorded as 0 and the longest event reads 16 ms everywhere:

- The longest event of any type is 16 ms in every group. That is the smallest value Event Timing reports (durations round to 8 ms and only events of 16 ms or more are reported), so it is a floor, not a measurement. The click's own duration median is 0 ("under 16 ms") in most groups (non-zero in only 4 of 44 variant-profile groups). Input delay medians are under 1 ms; the largest processing median is 3.1 ms (airlock-tags@L, mobile).
- Long tasks during the interaction: 0 in every load of every arm.
- Main-thread script time around the interaction: 0 to 1 ms (vanilla, direct), 2-4 ms desktop and 7-14 ms mobile for the tag arms, similar between Launch and Airlock.

So there is no INP difference to report at this resolution: every arm answers the click under the 16 ms Event Timing floor. This does not show an INP gain for Airlock; it shows these rules and tags are too light on interaction to separate the arms.

## Assumptions and limits

- Container, filler and stand-ins are synthetic. Sizes and vendor figures cited from memory (third-party-web, HTTP Archive / Web Almanac third-party chapters, public Launch library sizes) are recollected, NOT verified against a pinned release or URL; pin them (dataset release, Web Almanac year, URL) at the next step that has network access. The doc does not claim the container is typical.
- Filler rules and extension modules have no Airlock counterpart; this favours Airlock at M and L. The missing long tail of extensions and custom code would favour Launch. The net direction is unknown. Eager fractions are chosen ratios; main-thread cost of the stand-ins is not calibrated to published figures. The busy-work guard in `test/launch-fixture-shape.test.js` only rejects literal spin patterns (`while(true)`, `for(;;)`, clock-polling loops); it is a pattern check, not a proof that no wasted work exists.
- The run was not at low load (see Setup). n=5 per cell, so bootstrap CIs are optimistic.
- Mobile Event Timing and the post-load interaction use a mouse path on a touch-emulated page; the click is verified to hit the CTA (`elementFromPoint`) and the lead events fire in every arm.
- Kill criterion 1 is unchanged from f-4f; F1/F2/F4 are held, R22 text untouched.

- Tests: three tests need `AIRLOCK_ALLOY_BUNDLE` (the pinned Alloy bundle) and are skipped or fail without it; no CI change is needed. Full-suite counts are reported both with and without it in the hand-off.
