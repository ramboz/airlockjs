# 072-07 live-run plan: airlock+alloy vs direct alloy

**Ask.** Approve about 100 cold page loads of the hosted demo (cap 200 including smoke and retries) against the `airlock-072-demo` datastream, to measure airlock+alloy against direct alloy on the same page.

**Grant line.** `072-07 live perf run: ≤200 loads of https://main--airlock-eds-demo--adobe-rnd.aem.page/{index.html?rum=stock,direct.html} → airlock-072-demo datastream only; never 'EDS Airlock POC'; one operator machine; one session; outputs numbers only.`

## What runs

- **Prerequisite.** The hosted repo commit that adds `/direct.html` (hosted `9373f891`, generated from `ramboz/airlockjs@e1267cb3`) is pushed only after its own Opus delta review and a 96fe GO naming that SHA.
- **Hosted receipt.** [hosted-delta-review.md](hosted-delta-review.md): NO-GO on `b18fe634` (CSP refused the direct arm's preloads), then GO on `9373f891`.
- **Push smoke.** After the push, one load of `/direct.html` with every Edge and OpTel request aborted checks that the code bus serves the page and it reaches `__demo.done`. It sends nothing to the datastream.
- **Run.** `AIRLOCK_PERF_072_LIVE_GRANT=1 AIRLOCK_072_GO_SHA=<GO head> node rig/perf-072.mjs --mode live --runs 25 --label live`. The 2 smoke loads (one desktop load per arm; stop unless both show a hero with no martech failure and no Edge error) are part of this one invocation.
  - That is 25 loads per arm per profile (mobile and desktop), so 100 loads, interleaved, each in a fresh headless Chrome with a cold cache and no cookies.
  - The run takes about 25 minutes from one machine.
- **Traffic per load.** One `set-consent` plus two Edge calls (the personalization `interact`, and the page view as `interact` or `collect`). Stock `sampleRUM` sends OpTel on about 1 load in 100. So at most 200 page views, 200 personalization requests and 200 consent calls reach `airlock-072-demo`.
- **No other datastream.** Both pages read the same `scripts/demo-config.js`, which holds only the `airlock-072-demo` datastream. The 'EDS Airlock POC' datastream is not referenced anywhere in the hosted repo.

## Guards (enforced in `rig/perf-072.mjs` and `rig/perf-072-core.mjs`, tested in `test/perf-072-core.test.js`)

- **Refusals before anything runs.** `--mode` must be `offline` or `live`. Live refuses without `AIRLOCK_PERF_072_LIVE_GRANT=1`, unless `HEAD` equals `AIRLOCK_072_GO_SHA` on a clean tree, if `--runs` is not a positive integer, if the plan (smoke included) exceeds 200 loads, or if the attempt is already spent.
- **Single attempt.** Worktree and shared session markers are claimed atomically (create-if-absent) before the first load, so a concurrent second run also stops. An unknown `--profiles` name is refused before anything else.
- **Host allowlist.** The proxy tunnels only `main--airlock-eds-demo--adobe-rnd.aem.page`, `edge.adobedc.net`, `adobedc.demdex.net` and `ot.aem.live` on 443; everything else gets a 403.
- **Stop rule.** More than 10 failed loads in a row (martech failures included), or Edge errors (failed, 207 or >= 400) on more than 20% of loads (from the 10th load): the run stops and reports, with no retry past the cap.
- **Outputs.** Numbers, booleans and the hero heading only, with no URLs, headers, bodies, IDs or error messages. A leak scan (local env values, ID, URL and path shapes) plus `gitleaks` runs after the run and after the report; any finding fails the command.

## Effect on the datastream

The hits look like ordinary visits, about 100 visitors with no cookies. They land in the demo's Target activity and in the Analytics report suite behind `airlock-072-demo`, so the demo's A/B split and its reports will include this traffic. Nothing changes in the datastream, the activity or the report suite configuration.
