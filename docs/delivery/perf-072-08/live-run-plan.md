# 072-08 live-run plan: airlock+alloy vs direct alloy, after the LCP fixes

**Status: executed once (spent).** Hosted `eeb5e3e8` was pushed (non-force, on 9373f891) and the run made 102 loads from airlockjs `7251ca79`; the spent markers exist and there is no retry. Result: [live-report.md](live-report.md). The text below is the plan as approved and is kept unchanged.

**Ask.** Approve about 100 cold page loads of the hosted demo (cap 200 including smoke and retries) against the `airlock-072-demo` datastream, to confirm the offline 072-08 result live: the airlock personalized hero within about 150 ms of direct on mobile and 50 ms on desktop (offline: 163 ms and 42 ms; the 072-07 live run measured about 1000 ms).

**Grant line.** `072-08 live perf run: ≤200 loads of https://main--airlock-eds-demo--adobe-rnd.aem.page/{index.html?rum=stock,direct.html} → airlock-072-demo datastream only; never 'EDS Airlock POC'; one operator machine; one session; outputs numbers only.`

## What changes on the hosted repo

- **Hosted commit (pushed after the GO):** `eeb5e3e81fedf6bc25bdb6022624654c88edfc18`, parent `9373f891868f2784efafc3d6a098e3db0abcf2e4`, generated from airlockjs@`e57e56ad` (earlier hosted 519a05d9 from 8cce203d differed only in `.airlock-generated`). Opus delta review: [hosted-delta-review.md](hosted-delta-review.md) (GO, two rounds). A separate 96fe GO naming this SHA, co-signed by coordinator29, is required before the push.

- The hosted copy is regenerated from this repo with `AIRLOCK_ALLOY_BUNDLE=<pinned alloy> node demos/eds-target/generate-hosted.mjs <dir> --tree min` (new `--tree min` option), so **both pages are served minified** (page scripts, aem-martech plugin and Airlock bundles). Alloy and acdl are the unchanged upstream bytes.
- `index.html` also carries the head prestart snippet (nonce'd, own Trusted Types policy) and two preload hints; `direct.html` is unchanged. Everything else is the symmetric 072-08 fairness record in [slice 08](../../specs/072-eds-target-demo/slice-08-lcp-parity.md).
- Push to `adobe-rnd/airlock-eds-demo` with `GH_TOKEN="$(gh auth token --user ramboz -h github.com)"` (never printed). Real IDs stay in `~/.airlock/demo-072.env` and appear only in the hosted `scripts/demo-config.js`. The delta review (Opus, done) covered the diff against hosted `9373f891`: CSP/nonce on the new inline snippet, the CSP `script-src`/preload allowance for the two preloads, the Trusted Types policy, and the ID/leak check.
- Hosted CSP note: the `.page` host answers gzip, so the live run measures gzip (the offline gzip numbers are the comparable ones, not brotli).

## What runs

- **Push smoke.** One load of `/index.html` and one of `/direct.html` with every Edge and OpTel request aborted: both must reach `__demo.done`, and the prestart worker must be adopted (no second worker). Nothing is sent to the datastream.
- **Run.** `AIRLOCK_PERF_072_LIVE_GRANT=1 AIRLOCK_072_GO_SHA=<GO head> node demos/eds-target/perf/perf-072.mjs --mode live --runs 25 --tree min --label live-072-08`. (`--tree min` only labels the results; live mode never reads the local tree.) The 2 smoke loads are part of this one invocation. 25 loads per arm per profile (mobile, desktop), 100 loads, interleaved, each in a fresh headless Chrome with a cold cache and no cookies, about 25 minutes from one machine.
- **Single attempt.** The 072-07 run is spent and keeps its own markers. This commit gives 072-08 its own (`rig/out/perf-072/live-072-08.started`, the shared `~/.airlock/perf-072-08-live.started` and `docs/delivery/perf-072-08/live-report.md`); the guard claims them atomically before the first load, so a second run is refused. The guard change is part of the commit the GO names.
- **Traffic per load.** One `set-consent` and two Edge calls (the personalization `interact`, and the page view). Stock `sampleRUM` sends OpTel on about 1 load in 100. At most 200 page views, 200 personalization requests and 200 consent calls reach `airlock-072-demo`.
- **No other datastream.** Both pages read the same `scripts/demo-config.js`, which holds only the `airlock-072-demo` datastream; 'EDS Airlock POC' is not referenced anywhere in the hosted repo.

## Guards (same rules as 072-07, 072-08 markers; tested in `test/perf-072-core.test.js`)

- Refuses without `AIRLOCK_PERF_072_LIVE_GRANT=1`, unless `HEAD` equals `AIRLOCK_072_GO_SHA` on a clean tree, if the plan (smoke included) exceeds 200 loads, or if the attempt is already spent.
- Host allowlist: `main--airlock-eds-demo--adobe-rnd.aem.page`, `edge.adobedc.net`, `adobedc.demdex.net`, `ot.aem.live` on 443 only.
- Stop rule: more than 10 failed loads in a row, or Edge errors on more than 20% of loads from the 10th.
- Outputs are numbers, booleans and the hero heading only; a leak scan plus `gitleaks` runs after the run and the report.

## Effect on the datastream

About 100 cookieless visitors land in the demo's Target activity and the Analytics report suite behind `airlock-072-demo`, so the demo's A/B split and reports will include this traffic. No datastream, activity or report-suite configuration changes.
