# 072-07 live-run plan: airlock+alloy vs direct alloy

**Ask.** Approve about 100 cold page loads of the hosted demo (cap 200 including smoke and retries) against the `airlock-072-demo` datastream, to measure airlock+alloy against direct alloy on the same page.

**Grant line.** `072-07 live perf run: ≤200 loads of https://main--airlock-eds-demo--adobe-rnd.aem.page/{index.html?rum=stock,direct.html} → airlock-072-demo datastream only; never 'EDS Airlock POC'; one operator machine; one session; outputs numbers only.`

## What runs

- **Prerequisite.** The hosted repo commit that adds `/direct.html` (generated from `ramboz/airlockjs@72994da8`) is pushed only after its own Opus delta review and a 96fe GO naming that SHA.
- **Smoke.** Before the run, 2 loads (one per arm) check that both pages fill the hero.
- **Run.** `AIRLOCK_PERF_072_LIVE_GRANT=1 node rig/perf-072.mjs --mode live --runs 25 --label live`.
  - That is 25 loads per arm per profile (mobile and desktop), so 100 loads, interleaved, each in a fresh headless Chrome with a cold cache and no cookies.
  - The run takes about 25 minutes from one machine.
- **Traffic per load.** One `set-consent` plus two Edge calls (the personalization `interact`, and the page view as `interact` or `collect`). Stock `sampleRUM` sends OpTel on about 1 load in 100. So at most 200 page views, 200 personalization requests and 200 consent calls reach `airlock-072-demo`.
- **No other datastream.** Both pages read the same `scripts/demo-config.js`, which holds only the `airlock-072-demo` datastream. The 'EDS Airlock POC' datastream is not referenced anywhere in the hosted repo.

## Guards

- **Grant flag.** `--mode live` refuses to start without `AIRLOCK_PERF_072_LIVE_GRANT=1`, and any mode value other than `offline` or `live` exits.
- **Outputs.** The outputs (`rig/out/perf-072/live/`, then `docs/delivery/perf-072-07/`) hold numbers, booleans and the hero heading only. They contain no URLs, headers, bodies, IDs or error messages.
- **Stop rule.** If more than 10 loads fail in a row, or Edge returns errors on more than 20% of loads, stop and report rather than retry past the cap.

## Effect on the datastream

The hits look like ordinary visits, about 100 visitors with no cookies. They land in the demo's Target activity and in the Analytics report suite behind `airlock-072-demo`, so the demo's A/B split and its reports will include this traffic. Nothing changes in the datastream, the activity or the report suite configuration.
