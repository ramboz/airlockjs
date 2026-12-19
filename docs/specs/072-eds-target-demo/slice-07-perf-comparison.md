---
status: done
dependencies: [072-06]
last_verified: 2026-12-19
---

## Slice 072-07 — Performance comparison: airlock+alloy vs direct alloy

**Goal:** One measured answer to the owner's question "airlock+alloy vs. direct alloy for the same use case", on the hosted demo page, under a mobile and a desktop profile, with no claim beyond this page and these profiles.

**Why.** The owner asked, after 072-06 went live: "I also want to run a performance comparison at the end. airlock+alloy vs. direct alloy for the same use case".

### Variants (same hosted site, same CDN, picked by path)

| Arm | URL | What runs |
|---|---|---|
| airlock | `/index.html?rum=stock` | The 072-06 demo: Airlock martech library on the main thread, Alloy 2.31.1 in a dedicated-worker chamber. |
| direct | `/direct.html` | Stock aem-martech (`adobe-rnd/aem-martech@1aa3dee`, `index.js` and `acdl.min.js` SHA-pinned) with the same pinned Alloy 2.31.1 bytes on the main thread. |

Both arms share `demo-config.js` (same WebSDK config, martech config, datastream, decision scopes, consent and reserved boxes), `aem.js`, styles and blocks. `direct.html` differs from `index.html` only in title, canonical, the RUM-variant flag, the script it loads and the preload hints (test-enforced).

**Config diff of the direct arm against stock aem-martech (the fairness record).**

1. **Alloy bytes.** Stock ships its own `alloy.min.js` (also 2.31.1, a different build). The direct arm serves the pinned bundle the airlock arm uses (byte-identical, test-enforced), so the library under test is the only difference.
2. **Wiring and hints.** The direct arm follows the README's steps 1–2 verbatim: a static top-level `import * as martech from '../plugins/martech/src/index.js'`, and `<link rel="preload">` for `index.js` and `alloy.min.js` plus `preconnect` to `edge.adobedc.net`. The preloads carry `nonce="aem"`: the page's `strict-dynamic` CSP refuses an un-nonced script preload, which would have silently denied the direct arm its hints. The airlock arm gets the page-side equivalent: `modulepreload` for `martech.js` and `reserve-personalization.js` (dynamically imported, so the hint starts the same fetch a static import would) and the same preconnect. A document cannot preload a dedicated worker's own fetches (the worker script and the Alloy bundle it imports), so the airlock arm starts those later; that is a structural cost of the worker design, not a harness choice, and it counts against the airlock arm.
3. **Page sequencing.** Stock's README runs `body.appear` and `loadSection` in parallel with `martechEager`. Both arms here await martech eager, then reveal the body, then load the first section (the airlock demo's order), so the prehidden boxes behave the same.
4. **Reserved, prehidden boxes.** Stock has no reserve. The direct arm mirrors Airlock's `reserveSpace`: `min-height = max-height` from `RESERVE_CONFIG`, `overflow: clip`, `visibility: hidden`, and a 3 s reveal backstop.
5. **Named-scope fill.** Stock renders DOM actions only and leaves named-scope html-content-items to project code. The direct arm sets the item's HTML as `innerHTML` (no sanitizer; the airlock arm sanitizes) and marks the box filled the way Airlock does.
6. **Config values.** Stock defaults `debugEnabled` to true on `.page`; the shared config sets false. Stock adds its `context` defaults; left as stock.
7. **RUM.** Both arms use stock `sampleRUM` (the airlock arm via `?rum=stock`), so the Airlock RUM worker is not a confound. The direct arm's delayed phase calls `sampleRUM.enhance()` like the airlock arm's stock variant.

### Method

- **Harness location.** After the live run the harness moved from `rig/` to `demos/eds-target/perf/` with no logic change except the shared marker path, which moved from the session folder to `~/.airlock/perf-072-07-live.started` (the existing marker was copied there, so the attempt stays spent), so it no longer counts as product under the 071-56 offline-evidence binding (`PRODUCT_DIRS` includes `rig`). The gate receipts (`live-run-plan.md`, `hosted-delta-review.md`) keep their original `rig/` paths and hashes; the live run used the code at 98a26b41.
- **Harness:** `demos/eds-target/perf/perf-072.mjs` drives Chrome 159 headless over raw CDP, one fresh browser and profile directory per load (cold HTTP cache, no cookies). Runs are interleaved: every round runs each arm once per profile in a seeded random order, and profiles alternate.
- **Why not Lighthouse.** Measured on Chrome 159: CDP `Emulation.setCPUThrottlingRate` and `Network.emulateNetworkConditions` do not reach dedicated workers (a worker busy loop stayed at 94 ms while the page's went to 390 ms; the worker session answers "Not supported"). Lighthouse uses the same mechanisms, so it would give the airlock arm's worker an unthrottled network. Instead:
  - **Network:** a local CONNECT proxy shapes every connection, page and worker alike: half the RTT added per direction, one shared bandwidth bucket per direction, one RTT per connection setup. QUIC is off.
  - **CPU:** CDP throttling, which slows the main thread only. The airlock worker runs at native speed on mobile.
- **Profiles.** Mobile: 150 ms RTT, 1.6 Mbps down, 675 kbps up, 4x CPU, 412x823 at DPR 1.75, mobile UA. Desktop: 40 ms RTT, 10 Mbps, 1x CPU, 1350x940.
- **Runs.** 25 per arm per profile (100 loads) live. Report median, p25–p75 and the bootstrap 95% interval of the median difference, per profile and within each hero arm (the h1 text).

**Metrics per load.** LCP and its element; FCP; CLS (worst session window); long tasks and TBT (Lighthouse's sum over 50 ms, from FCP to the end of capture rather than to TTI); time to personalized hero (the hero is filled and visible, from a MutationObserver); an INP proxy (one trusted click on the page body once the hero has painted, measured from the event's timestamp to the next frame; Event Timing's max duration as a second reading); main-thread and worker JS bytes (encoded, from both CDP sessions); request count; Edge `interact` duration; and, from the trace, main-thread and worker busy time (wall and thread CPU), parse/compile and script evaluation.

**Disclosed biases and limits.**

- **Worker CPU on mobile is unthrottled,** which favours the airlock arm's hero timing on mobile. Main-thread metrics are the fair read. Bound: `heroWorkerBound` = hero time + 3 × worker CPU before the hero (what a 4x-throttled worker would add if all its CPU were on the critical path).
- **The click comes after the hero paints,** not mid-load: an earlier input stops LCP reporting before the personalized hero paints. It measures input latency during the lazy and delayed phases. On a load with no fill, the click waits for the control hero the backstop reveals; if neither paints by half the cap, the click is flagged `clickFallback` and kept out of the INP proxy.
- **Loads with no personalized hero are not dropped.** "Personalized hero visible" is conditional on a fill, so the report gives the fill rate per arm and profile next to it, and "hero visible" (`heroShown`: personalized, or the control after the 3 s backstop) covers every load.
- **Network noise:** live loads cross the real internet to the CDN and Edge; interleaving spreads drift over both arms, and the Edge `interact` duration is reported as context.
- **Scope:** one page, two profiles, one machine (Apple M2 Max), cold loads only. No claim about other pages, devices or warm loads.

**Offline dry run (Edge stubbed, nothing leaves the machine).** `node demos/eds-target/perf/perf-072.mjs --mode offline --runs 3` serves `demos/eds-target` gzipped (as the CDN does) at a fake host and answers Edge and OpTel from the recorded-shape fixtures with 150 ms delay. 12 of 12 loads completed, both arms filled the hero and the offer every time, and every metric was populated. It is a harness check, not a result.

### Result

One live attempt on 2026-12-18 (airlockjs `98a26b41`, hosted `9373f891`): 102 loads (2 smoke, 100 measured), no stop, 0 leak findings, gitleaks clean. Direct alloy showed the personalized hero sooner by about 1.0 s on mobile and 0.3 s on desktop, with the same main-thread busy time and no long tasks or blocking time in either arm. See [the report](../../delivery/perf-072-07/report.md).

### Live run (gated)

About 100 loads, plus smoke and retries (cap 200). Each cold load sends one `set-consent` and two Edge calls to the `airlock-072-demo` datastream, as a visitor would: the eager personalization `interact` and the page view (an `interact` on a cookie-less load, a `collect` otherwise). So at most 200 page views, 200 personalization requests and 200 consent calls. Never the 'EDS Airlock POC' datastream. Before any live load:

1. The live-run plan and grant line go to the vendor-adobe single writer (96fe) and the coordinator (cc coordinator29) for a GO.
2. The owner approves the traffic.
3. The hosted repo gains `/direct.html` and `plugins/martech/` through an Opus delta review and a 96fe GO naming the SHA.

The harness enforces the gate in code (`demos/eds-target/perf/perf-072-core.mjs`, unit-tested and spawn-tested in `test/perf-072-core.test.js`):

- **Refusals, before any marker, browser or traffic.** `--mode` must be `offline` or `live`, and every `--profiles` name must be a known profile. Live refuses without `AIRLOCK_PERF_072_LIVE_GRANT=1`, unless `HEAD` equals `AIRLOCK_072_GO_SHA` on a clean tree, when `--runs` is not a positive integer, when the plan (2 smoke loads included) exceeds 200 loads, or once the attempt is spent.
- **One attempt.** A worktree marker and a shared session marker are claimed atomically (create-if-absent) before the first load, so two concurrent runs cannot both go, so a crash still spends the attempt; a written `report.md` also counts as spent.
- **Host allowlist.** The live proxy tunnels only `main--airlock-eds-demo--adobe-rnd.aem.page`, `edge.adobedc.net`, `adobedc.demdex.net` and `ot.aem.live` on 443, and answers 403 to anything else. Each row counts its refused connects; offline these are Chrome's own background hosts (Google accounts, gstatic, optimization guide), not page requests.
- **Smoke.** One desktop load per arm first; the run stops unless both show a hero with no martech failure and no Edge error.
- **Stop rule.** The run stops after more than 10 failed loads in a row (not done, errored, or martech failed), or once Edge errors (a failed Edge request, a 207 Multi-Status, which is how Edge reports a Target failure, or status >= 400) reach more than 20% of loads, judged from the 10th load.
- **Outputs.** Numbers, booleans and the hero heading only; no URL, header, body, error message or ID (live errors are kept as their class; trace dumps are offline only). After every run and every report, the outputs are scanned for the values in the local env file, UUID, org, URL, local-path, JWT and ECID shapes, plus `gitleaks`; any finding fails the command.

**Acceptance Criteria:**

1. `/direct.html` is a fair baseline. Its page differs from `index.html` only as listed, and it is wired as the stock README says (static import, preload and preconnect). It uses stock aem-martech files at a pinned SHA and the same Alloy bytes. In real Chromium with the recorded-shape fixture, it fills the hero and the VIP offer and sends one page view with both scopes shown. The config diff above is reviewed against stock aem-martech by an independent reviewer.
2. The harness's pure parts (stats, schedule, TBT, CLS, trace summary, chart) are unit-tested. The offline dry run completes for both arms and profiles with no live traffic.
3. No live load happens before the plan has a GO from 96fe (cc coordinator29) and the owner's approval. The hosted push carries an Opus review and a 96fe GO naming the SHA. The live guards above are enforced in code and tested offline.
4. The report in `docs/delivery/perf-072-07/` has the method, the disclosures above, a table, a chart and a one-sentence verdict scoped to this page and these profiles.
5. This repo contains no real ID; the 072-01 and 072-06 placeholder and leak tests still pass.

**Check command:** `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_ALLOY_BUNDLE=$PWD/rig/out/b1/alloy-2.31.1.min.js npx vitest run test/perf-072-core.test.js test/adobe-072-demo-site.test.js test/adobe-072-06-hosted-generator.test.js`, plus `node demos/eds-target/perf/perf-072.mjs --mode offline --runs 3`.
