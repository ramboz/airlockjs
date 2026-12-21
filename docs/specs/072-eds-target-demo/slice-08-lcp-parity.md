---
status: IN_PROGRESS
dependencies: [072-07]
last_verified: 2026-12-19
---

## Slice 072-08 — Close the airlock LCP gap, with a fair comparison

**Goal:** Bring the airlock arm's personalized hero / LCP to parity with the direct arm, with no ADR change, and keep the comparison apples to apples.

**Why.** The owner, after 072-07 measured airlock about 1 s slower on mobile: "The whole point of this airlock initiative was to reduce the impact of INP by removing most of the logic from the main thread. the expectation is also mostly same LCP as direct instrumentation or better, and definitely not a 1s slowdown. this is not acceptable, so we need to address the issue. We also need to be objective and fair in the comparison. if we minify on one side, we need to do it on both sides. we have to compare apples to apples".

**Parity target** (revised by the owner, 2026-12-18: mobile gap accepted at about 150 ms for now): median gap of at most 50 ms on desktop and about 150 ms on mobile cold (warm loads: 100 ms mobile / 50 ms desktop). The original working number was 100 ms on mobile; getting there is a runtime size-reduction follow-up (docs/inbox.md). The 95% CI upper bound is at most twice the target.

### What changed (no ADR change)

1. **Worker starts at first parse.** `adapters/eds/prestart.snippet.js` is inlined (nonce'd) in `index.html`'s head, before the stylesheet (an inline script after a pending stylesheet would wait for it). It creates the chamber `Worker` through its own Trusted Types policy (`airlock-prestart`, which only mints the exact worker path) and exposes a frozen, non-configurable `window.__airlockPrestart.claim(url)`. `bootAlloy` adopts the worker only for the exact resolved worker URL, once; otherwise it creates its own, as before. The boot message, config phase, seal and consent are unchanged. No blob worker; no main-thread interact.
2. **Cache warming.** Two `preload as=script` hints in the document (Alloy, chamber config) put the bytes in the HTTP cache, so the worker's two `importScripts` calls are cache hits (verified: `cached: true`, 0 bytes, 1 ms in the timeline).
3. **Symmetric minify.** `build.mjs` also writes `demos/eds-target/.min/` (gitignored): every demo and plugin script, and the Airlock bundles, minified by esbuild (already-minified Alloy/acdl left as they are). `perf-072.mjs --tree min` serves it. Both arms are measured plain-vs-plain and min-vs-min.
4. **Harness fix (both arms).** The offline TLS used `--ignore-certificate-errors`, and Chrome does not store responses served under a certificate error, so nothing could be cached. It now trusts the self-signed key by SPKI hash (`--ignore-certificate-errors-spki-list`). Re-running the 072-07 product code under both certificate modes (local runs, not committed) gave the same hero medians (about 2990 vs 2060 mobile), so the cache change does not move the baseline; it only lets the new preloads work.
5. **Harness additions.** Navigation-relative timeline (requests, worker creation, marks), `--tree plain|min`, `--warm` (a priming load, then the measured repeat visit).

### Fairness record (symmetric changes)

| Item | airlock arm | direct arm |
|---|---|---|
| Build treatment | plain tree or fully minified tree | same switch: the page scripts, the aem-martech plugin and its blocks are minified in `.min/` too |
| Alloy / acdl bytes | pinned `alloy.min.js` (already minified) | same file, byte-identical |
| Cache headers | `max-age=60, must-revalidate`, gzip | same server, same headers |
| Reveal / prehide | reserved boxes only plus the body-appear gate | unchanged: the same policy |
| Hints | preload Alloy and the chamber config; modulepreload martech and reserve; preconnect | preload plugin `index.js` and Alloy; preconnect (nothing in the direct arm's hints was removed) |
| Worker start | head snippet (airlock only; the direct arm has no worker) | n/a |

Asymmetries left standing, disclosed: the airlock arm ships the Airlock runtime (about 50 KiB gzipped `martech.js` plus a 12 KiB gzipped worker) where the direct arm ships a 3.8 KiB plugin; the worker CPU is unthrottled on mobile (072-07 bias, unchanged). The offline harness shapes all connections with one shared bandwidth bucket and no HTTP/2 prioritisation, which favours the arm with fewer bytes.

### Result (offline, Edge stubbed at 150 ms, 25 interleaved cold loads per arm per profile)

Personalized hero, median ms (95% CI of direct − airlock):

| Profile | Before (072-07 code) airlock / direct | After, plain tree | After, minified tree | Target |
|---|---|---|---|---|
| mobile | 2990 / 2062 (−928) | 2418 / 2066 (−352) | 2244 / 2080 (−163 [−174, −152]) | ≤~150 ms (was ≤100) |
| desktop | 949 / 731 (−219) | 792 / 730 (−61) | 773 / 731 (−42 [−49, −32]) | ≤50 ms |
| warm repeat, min tree (n=10, one load excluded) mobile / desktop | — | — | −22 [−25, 134] / −38 [−41, −34] | ≤100 / ≤50 |

LCP shows the same pattern (mobile −164 ms, desktop −40 ms). Main-thread busy time, long tasks, CLS and the INP proxy are unchanged or equal. **Desktop and warm loads meet parity. Mobile cold is 163 ms (CI upper bound 174 ms)**: slightly over the revised ~150 ms target on the hosted-like gzip setting (13 ms, accepted by the owner as "about 150"), and under it with brotli (142 ms, a sensitivity check, not hosted behaviour). It misses the original 100 ms goal.

**Attribution of the remaining mobile gap.** Consent is sent about 210 ms later (from local timeline traces, not committed) in the airlock arm (1583 vs 1373 ms from the document request). The whole chain now waits for bytes, not for round trips: before the worker script and `martech.js` land, the airlock arm needs about 120 KiB gzipped against about 63 KiB for the direct arm, which at 1.6 Mbps is the 200 ms. After consent, both arms take the same time to the hero (consent to interact 364 vs 375 ms, response to paint equal). So the shipped size of the airlock runtime on the critical path is the lever left. See the [report](../../delivery/perf-072-08/report.md) for the E1 attribution table.

### Lazy-split follow-up (measured upper bound, not built)

The coordinator asked for a lazy split of `martech.js`. Before refactoring the synchronous boot wiring, I measured the best case: a minified `martech.js` with the data layer, link-click collection and chamber link filter stubbed out entirely (so no lazy load would ever be paid for; 146 KiB → 127 KiB raw, 49.9 → 42.9 KiB gzipped), 25 interleaved cold mobile loads, same protocol. Result: personalized hero gap **−121 ms [−130, −109]** (LCP −120), against 163 ms and a 100 ms target ([table](../../delivery/perf-072-08/results/spike-lazy-upper-bound-mobile.md)). So even a perfect split of those modules misses the target. The renderer (12 KiB) and the boot machinery (`bootAlloy`, wrapped SDK host, bridge, about 90 KiB raw) are needed before the hero, and the data layer and renderer are called synchronously from `initMartech`/`bootAlloy`, so they cannot be deferred without a semantic refactor. The split was therefore not built. What drives the remaining ~120 ms: about 43 KiB gzipped of Airlock runtime plus a 12 KiB gzipped worker against a 3.8 KiB direct plugin, on a 1.6 Mbps shared link (about 3–4 ms per KiB). Trimming the worker and boot code is the remaining untested lever.

### Brotli on both arms (measured)

The coordinator expected the aem.live CDN to serve brotli, so the harness gained `--encoding br` (brotli level 6 for every text asset, both arms, same headers). Note: a check on 2026-12-18 showed `main--airlock-eds-demo--adobe-rnd.aem.page` answering gzip even when brotli is accepted, so this run is a sensitivity analysis, not what the hosted .page demo does (the `.live` host was not checked). 25 interleaved cold loads per arm per profile, minified tree ([table](../../delivery/perf-072-08/results/after-min-cold-brotli.md)): personalized hero gap **mobile −142 ms [−149, −139]** (gzip: −163), **desktop −37 ms [−41, −27]** (gzip: −42). Compressed JS on the main thread: airlock 101.0 KiB vs direct 58.7 KiB (Alloy is in both). Desktop meets the target; **mobile cold still misses (142 ms vs 100 ms)**: brotli shrinks both arms, but the airlock arm still carries about 42 KiB more compressed bytes on the 1.6 Mbps link, about 200 ms of transfer of which part overlaps with other waits.

### Next options (owner decision)

- Bundle Alloy into the worker script (ADR-0016/0074): not worth it now. The worker's Alloy import is already a cache hit, so it saves about 15 ms, not the remaining 65.
- Lazy-split the non-critical airlock modules: measured best case about 42 ms (163 → 121 ms), still above target; not built (see above).
- A full build system that bundles and minifies the whole airlock setup and chambers: parked (docs/inbox.md).

### Live run

One live run was made (102 loads, airlockjs `7251ca79`, hosted `eeb5e3e8`), see [live-report.md](../../delivery/perf-072-08/live-report.md). Direct minus airlock hero median: mobile about -381 ms [CI -433, -236], desktop about -57 ms [-104, -20]. Live parity is NOT met (targets: mobile ~150 ms, desktop 50 ms). The owner reopened 08 (decision record in the coordinator session files, sha256 prefix `0103101a`). Later the same day the owner kept 08 open: the lean loader is published as progress, and the hero gap closes only when logic moves to the worker (plan S0-S9 in the worker-move arch pass, pending ADR-0075). Hard limit: 20 KiB gzip of critical-path main-thread JS, target 8 KiB. Measure offline only; no live run without a new grant.

### Lean-loader acceptance criteria (owner decision 2026-12-19)

The owner: "44KB JS on main thread seems a lot… I assumed we would have a minimal/lean main thread loader and most of the logic then in the worker somehow." Decision (recorded in the coordinator session files, sha256 prefix `0103101a`): the lean-loader work is done inside this slice (the owner later kept 08 open; see above); hard limit 20 KiB gzip, target 8 KiB gzip; extra requests are accepted; measurement is offline only.

**Critical-path main-thread JS** is the JavaScript the browser must fetch, parse and run on the main thread before the page's first-paint reveal (`body.appear` in `scripts.js`):

- every inline `<script>` in the demo's `index.html` head (the worker prestart snippet), and
- the static-import closure of each module the eager phase `await`s before the reveal (esbuild bundle, minified, gzip level 9, bytes summed over the bundles).

Not counted: the chamber worker (off the main thread), Alloy (byte-identical on both arms, a worker `importScripts`), and anything imported with a dynamic `import()` that the page does not `await` before the reveal (it loads in parallel as an extra request, or after paint).

1. **AC1 (hard limit).** The critical-path main-thread JS is at most 20 KiB (20480 bytes) gzipped. A build check (`rig/critical-path-budget.mjs`, run by `demos/eds-target/build.mjs` and by `test/adobe-072-08-lean-loader.test.js`) fails the build above it.
2. **AC2 (target).** The target is at most 8 KiB gzipped. Missing the target does not fail the build; the slice record states whether it is met.
3. **AC3 (definition enforced).** The check measures exactly the modules `scripts.js` awaits before the reveal and the inline head scripts; a test fails if the eager phase awaits an `airlock/*.js` module that the check does not measure.
4. **AC4 (extra requests accepted).** Code moved off the critical path may load as additional requests (preloaded in parallel or deferred until after paint). No request-count budget applies.
5. **AC5 (airlock boundary preserved).** The main thread still only captures and enqueues. Consent, the seal, the reserved-hero fill and every existing test behave as before; the lean loader queues calls made before the full library is ready and replays them in order.
6. **AC6 (offline only).** Sizes come from the offline build. No live traffic, hosted push or live perf run; the spent markers stay spent and `probes/alloy-live-capture-126.mjs` is never run.
7. **AC7 (evidence current).** `docs/delivery/offline-replay-evidence` is regenerated by the offline replay procedure (never hand-edited) and the 071-56 acceptance checker passes.
8. **AC8 (closure).** The slice is `done` only when AC1 is met and verified. The record states the measured critical-path size before and after, whether the 8 KiB target is met, and the size of all Airlock JS the personalized hero needs (disclosed, not budgeted).

### Lean-loader result (offline measurement)

**Status: IN_PROGRESS.** The Opus review of 5bfb868c failed this slice as `done`. Owner decision (2026-12-19): 08 stays IN_PROGRESS; the loader is published as progress, and the hero gap closes only when logic moves to the worker (plan S0-S9; S4 and later wait for ADR-0075 acceptance). The result below does not close 08.

The metric is **Airlock JS awaited before the reveal** (not "all first-paint-blocking JS"):

| Airlock JS awaited before the reveal (gzip -9, minified) | Before | After |
|---|---|---|
| `martech.js` (page import) | 49,896 B (the whole library) | 575 B (the lean loader) |
| `reserve-personalization.js` | 1,822 B | 1,822 B |
| inline head scripts | 609 B | 609 B |
| **Total** | **52,327 B** | **3,006 B** |

- AC1 is met on that definition (3,006 B against 20,480 B, enforced by `rig/critical-path-budget.mjs`, run by `demos/eds-target/build.mjs` and `test/adobe-072-08-lean-loader.test.js`). The 8 KiB target is also met on it.
- **How.** `adapters/eds/martech-loader.js` is served as `martech.js` and forwards every `aem-martech` export; the full library (`adapters/eds/martech.js`) is served as `martech-core.js`. `scripts.js` does not await init, consent or eager before the reveal; they queue behind the library and replay in call order, and `loadLazy` awaits them before `martechLazy()`. After the library loads, calls go to it synchronously (review B1), so consent-then-push order holds; `test/adobe-072-08-loader-order.test.js` pins it.

**What this does not do (disclosed):**
- `martech-core.js` (about 49.8 KiB gzip) is `modulepreload`ed and imported as soon as the loader evaluates. It downloads concurrently with the awaited path and runs on the main thread right after; nothing defers it past paint.
- `eds.js` (airlock OpTel RUM, about 61.7 KiB gzip, the default arm) is also main-thread JS, imported before the reveal without an await. It is unchanged and outside the metric.
- The prehidden hero (the LCP element) still waits for the library: its fill needs init, consent and eager. Hero / LCP parity is not shown (no live or perf run, by decision).
- No logic moved to the worker. Total main-thread Airlock JS is unchanged.
- The lean loader exists only in the demo build. The product page-import paths (`rig/adobe-b5-martech.mjs`, `rig/adobe-demo-preflight.mjs` `servedAs: /martech/index.js`) still serve the full library.
- Sizes come from an esbuild rebuild of the sources, not from the files `build.mjs` writes (the review confirmed they match to within gzip header bytes). The default `--tree plain` is not measured by the check (about 4.2 KB, well within the limit).

**API drift of the served `martech.js`** (the library itself is unchanged): `DEFAULT_CONFIG`, `buildConsentObject` and `createMartech` are no longer exported from it (import `martech-core.js` for them). Before the library loads, `pushToDataLayer` / `pushEventToDataLayer` errors become an async `console.warn` and return `undefined`, where the library threw synchronously. `getAirlockHandle` and `installAdobeDataLayerProxy` throw a new "library is still loading" error before the load. A failure to load `martech-core.js` is sticky: the loader caches the rejected promise, so later calls keep failing until the page reloads.

- **Evidence:** `docs/delivery/offline-replay-evidence` regenerated by a real offline Chromium rerun (442 passed, 138 failed, 1 skipped, 0 per-test status diffs); the 071-56 acceptance checker passes.

### Worker-move progress (plan S0-S9; status stays IN_PROGRESS, the hero gap is not closed)

- **S0 (seal-bypass mechanism).** `core/seal-bypass.js` `sealBypass()` warns once per page per code through the diagnostics seam; the "Seal bypasses (SB-n)" registry is in `docs/refinement-todo.md` (empty: the four candidate bypasses were rejected; RUM's ungated path is a recorded decision, not an SB entry). `test/seal-bypass-registry.test.js` asserts zero call sites and the warn-once behaviour. No call site, so no bundle grows.
- **S1 (RUM sampling stub).** The demo's `eds.js` is now `adapters/eds/helix-rum-stub.js`: it reproduces the `bootHelixRum` sampling (weight, id, selection, unsampled return shape) and imports the real boot, `adapters/eds/eds-rum.js` (served as `eds-rum.js`, web-vitals still on the main thread), only on a sampled page. `adapters/eds/index.js` re-exports `bootHelixRum` from `eds-rum.js`; the optional `id` option is additive. `test/rum-sampling-stub.test.js` covers no `bootAlloy` in the bundles, an unsampled page loading only the stub, and sampling parity. Raw size of `eds-rum.js` still includes the static vendor imports in `core/airlock.js` until S2.
- **S2 (per-connector unload-mapper injection).** `core/airlock.js` no longer imports the vendor connectors. `createAirlock` takes an additive `unloadMapper(connectorConfig, {identityCache})` option; each connector ships its own `unload-mapper.js` (helix-rum, ga4 gtag, google-ads, floodlight, pixel) and the EDS adapter passes it. A mapped connector constructed without one logs a loud `console.error` instead of mis-mapping. `core/airlock.js` source shrinks 60235 to 57305 bytes. No frozen contract changes; `test/rum-unload-dispatcher.test.js` covers the injected-unload path and the missing-mapper error.

## Integrator note: opting in to the hub session (S6c-3c-3)

Two parts, both required: `martechConfig.airlock.hubSession: true` and `window.__airlockHubOptIn = true` set in an inline script before the head prestart snippet. Without the flag the snippet starts only the chamber (no hub worker, no extra request). With the config on and the flag missing, the old path runs and `window.__airlockHubFallback` carries the reason.
