# 072-05 live-run plan

**In short:** one scripted run, from this machine, of the EDS Target demo against the owner's development sandbox. It loads the demo page up to 9 times in fresh browser contexts. That captures both hero A/B arms, the XT offer with and without the `audience=vip` match, an Analytics page view and link click, and OpTel hits. The browser may reach only the Adobe Edge and the OpTel collector. Real IDs come from the owner's env file at run time and never touch the repo or the logs. The owner granted one run plus, after run 1 halted on a wrong stop rule, exactly one rerun ([Run 2](#run-2-the-one-rerun)); a failure is reported, not rerun again.

Slice: [slice-05-live-run.md](slice-05-live-run.md). Harness: [`probes/eds-target-live-072.mjs`](../../../probes/eds-target-live-072.mjs). Staging tests: [`test/adobe-072-05-live-run-staging.test.js`](../../../test/adobe-072-05-live-run-staging.test.js). Acceptance boundary: [ADR-0039](../../decisions/adr-0039-airlock-boundary-acceptance.md).

## Grant and gate

- Owner decisions (2026-12-18): "XT: yes add it" and "live run: ok". That is a grant for one live run.
- Gate: no live traffic until this plan, the code diff and its independent review have been routed through the vendor-adobe single writer (session "Alloy model retry") and it answers with a go-ahead. Coordinator29 is copied.
- Authority for the run is that go-ahead for one named head SHA. The harness refuses `--run` unless `HEAD` equals `AIRLOCK_072_GO_SHA` and the worktree is clean, and records the head in the summary.

## Scope

In scope: the demo page as built from this branch (`demos/eds-target`, airlock OpTel variant by default, the pinned Alloy 2.31.1 bundle). The owner's setup in org Sites Internal, sandbox `<AIRLOCK_DEMO_SANDBOX>` (real name only in the env file):

- datastream `airlock-072-demo` (Target + Analytics, property token set)
- report suite `airlock-072-demo-dev`
- A/B "airlock-072 hero A/B" on mbox `demo-hero` (50/50, form-based HTML offers)
- XT "airlock-072 offer XT" on mbox `demo-xt-offer`, audience "airlock-072 VIP" (page URL query contains `audience=vip`)

Out of scope: A4T (the tenant has no A4T; see the slice), the stock-arm comparison, report-count parity, any `customCode` or VEC activity, any other datastream, org or sandbox, and any deployment to `*.aem.page`/`*.aem.live`.

## Window and budget

- One attempt, started within 48 hours of the go-ahead. The script itself runs for about 2 minutes. No retries, no reruns.
- Page loads: at most **9**. That's up to 8 Target loads (a fresh browser context each, so a fresh visitor and an independent A/B draw), alternating `/?audience=vip` and `/`, stopping early once both hero arms and both audience cases are seen. Plus 1 OpTel load.
- Requests (hard caps enforced in the harness, which stops the run when a cap is hit): at most **48** Edge requests (about 3-4 per load: set-consent, proposition fetch, page view with display, plus one link click), and at most **20** OpTel requests.
- Expected: 2 Target loads are enough with probability 1/2, and 8 loads miss an arm with probability about 0.8%. A missing arm after 8 loads is recorded as a gap, not retried.

## Hosts contacted

| From | Host | Allowed |
|---|---|---|
| Browser | `https://edge.adobedc.net/ee/...` (including the cluster path the Edge assigns, e.g. `/ee/or2/v1/`) | Yes |
| Browser | `https://ot.aem.live` (OpTel hits and the RUM enhancer script) | Yes |
| Browser | `http://localhost:3112` (the page) | Answered in-process by the harness, no socket |
| Browser | anything else (including `*.demdex.net`) | Aborted, and the run stops |
| Node process | anything but loopback | Blocked by fetch/http guards installed first |

## How the page is served, and the origin

The harness serves the demo files from disk through Playwright request interception, at origin `http://localhost:3112`. No socket listens and nothing is deployed, so there's no preview to roll back. The Edge and OpTel see `Origin: http://localhost:3112`.

The datastream shouldn't need an approved origin: datastreams don't restrict origins unless one is configured, the owner's setup didn't add one, and earlier live runs from loopback (071-124) got 200s from `edge.adobedc.net`. If the Edge rejects the origin anyway, that's a non-2xx response, which is a stop condition. The fallback (an `*.aem.page` preview) would need a new plan.

## How the real IDs get in, without entering the repo or the logs

- The env file `~/.airlock/demo-072.env` (chmod 600) is loaded by Node itself: `node --env-file="$HOME/.airlock/demo-072.env" probes/eds-target-live-072.mjs --run`. The harness never opens the file.
- Only `AIRLOCK_DEMO_ORG_ID` and `AIRLOCK_DEMO_DATASTREAM_ID` are used in the page. The harness substitutes the repo placeholders in `scripts/demo-config.js` **in memory**, in the response that serves that file to the browser. The file on disk keeps its placeholders.
- `AIRLOCK_DEMO_SANDBOX`, `AIRLOCK_DEMO_REPORT_SUITE` and `AIRLOCK_TARGET_PROPERTY_TOKEN` aren't sent; the datastream carries them. They're only used as redaction needles in case the Edge echoes them.
- Console output prints env **names** and set/missing only. Error messages are cut and long tokens masked.
- Raw captures (unredacted HARs and screenshots) go to `rig/out/eds-target-live-072/raw/` (run 2: `rig/out/eds-target-live-072-run2/raw/`), which is git-ignored, and are deleted after the evidence review.

Full command, run from the worktree root:

```sh
AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> AIRLOCK_072_GO_SHA=<head SHA in the go-ahead> \
  node --env-file="$HOME/.airlock/demo-072.env" probes/eds-target-live-072.mjs --run
```

Before it: `node --env-file=... probes/eds-target-live-072.mjs --preflight` (no network; checks env names, the bundle, the build and that the run isn't spent) and a `--dry-run` (zero outbound; the same flow answered from fixtures).

## Capture matrix

| Load | Path | Captures |
|---|---|---|
| Target loads 1..n (n <= 8) | alternating `/?audience=vip` and `/` | HAR (Edge + OpTel entries), full-page screenshot, hero experience id, XT decision present or absent, DOM state (hero heading, offer title, `data-airlock-filled`), events sent (set-consent, propositionFetch, pageViews with the displayed scopes) |
| Target load 1 | `/?audience=vip` | plus one Analytics link click (`web.webinteraction.linkClicks`, sent through `martech.sendAnalyticsEvent`, because the demo has click collection off) |
| OpTel load | `/` | OpTel sampling forced on through the same `Math.random` seam as the 072-04 offline test; the OpTel hits to `ot.aem.live`, plus the same Target captures (not counted in the arm matrix) |

Expected per case: the VIP case renders the XT HTML offer in the reserved `main .offer` box and displays both `demo-hero` and `demo-xt-offer`. The non-VIP case gets no XT decision, keeps the control offer visible and displays `demo-hero` only. Each arm shows one page view with one display. Set-consent and interact answer 200 with an empty `errors[]`; `/v1/collect` answers 204 No Content (no body).

## Redaction

Everything staged for commit goes through the harness redactor, then a leak check, then gitleaks:

- the org id (with `@`, with `_`, and its bare form), the datastream id, and the three needles become `REDACTEDA`, `REDACTEDB` and so on (URL-encoded forms too)
- Target activity ids become `ACTA`/`ACTB`; proposition ids become `AT:redacted-proposition`; event tokens become `redacted-event-token`. Experience ids (0/1) stay, because they name the arm.
- ECIDs (38 digits) become stable fake values. Every value in the HAR `request.cookies[]`/`response.cookies[]` arrays, any `{name, value}` pair naming an Adobe cookie (`kndctr_*`, `AMCV_*`, `mbox`, `at_*`, `s_*`), `kndctr_*` values inside strings (including the escaped Edge JSON in HAR bodies), whole `Cookie`/`Set-Cookie` header values and JWT-shaped strings are replaced
- non-JSON response bodies (the OpTel enhancer script) are dropped from the HARs
- screenshots: the page shows no IDs. The harness checks the page text for every secret before it takes a screenshot, and a hit stops the run without a screenshot.

The leak check fails on any secret value, activity id, org-shaped id, unredacted proposition id, event token, ECID, identity cookie or Adobe cookie value, in plain or backslash-escaped JSON. Any finding, from the leak check or gitleaks, means nothing is committed. The redacted evidence and a run record go to `docs/delivery/live-run-072-05/`. The run record's presence makes `--run` refuse to start again.

## Stop conditions

The harness stops at the first of these: no more loads, and the evidence so far is staged and recorded.

- a browser request to any host or path outside the allowlist, or a Node request outside loopback
- any Edge response other than 200, except 204 on `/v1/collect` (the fire-and-forget endpoint the Edge answers with no content), so set-consent and interact still need 200 (a 207 with upstream `errors[]` included); any non-2xx OpTel response; or a non-empty Edge `errors[]` (an origin rejection included)
- the Edge (48) or OpTel (20) request cap reached
- a `customCode` item in any proposition
- no `demo-hero` decision on two loads in a row
- a page that doesn't finish booting in 30 s, or a failed link click
- a secret visible in the page text
- after the run: any leak-check or gitleaks finding (blocks commit)

The run is marked spent after the env, bundle, build and browser launch checks pass and before the first page load, with one marker in the worktree and one outside it. A crash mid-run therefore can't lead to a second run, and a setup failure doesn't spend it.

## After the run

1. Review the redacted evidence and the run record with an independent reviewer, then commit both.
2. Delete `raw/` and confirm it's gone.
3. Cleanup, listed for the owner or coordinator (I can't do these myself): **deactivate "airlock-072 hero A/B" and "airlock-072 offer XT"** in Target. Optionally disable the datastream if no later slice needs it.
4. Close the grant in the run record: one run used, the window closed, no rerun.

## Run 2: the one rerun

Run 1 ([record](../../delivery/live-run-072-05/run-record.md)) halted after load 1 because the stop rule above required 200 from every Edge call, and the Edge answers `/v1/collect` with 204 by design. The owner granted exactly one more run ("rerun", 2026-12-18, relayed by coordinator29 and recorded by the vendor-adobe single writer). The only rule change is the `/v1/collect` 204 exception above; every other stop condition, the hosts, the redaction, the budget (9 loads, 48 Edge and 20 OpTel requests) and the capture matrix are unchanged. Run 2 aims at run 1's gaps: hero arm B, the non-VIP XT case, the link click, OpTel and screenshots. Arm A and the VIP case may repeat.

- Offline proof: the dry run now answers set-consent with the identity and cluster cookies the real Edge stores (from the run 1 HAR), so Alloy sends the page view and link click to `/v1/collect` and gets 204, as live. With the old rule that dry run halts after 3 Edge requests, exactly like run 1; with the new rule it completes.
- Gate: a new go-ahead from the vendor-adobe single writer naming the head SHA, co-signed by coordinator29.
- Command: the one above plus `--attempt=2`. Attempt 2 has its own worktree marker (`rig/out/eds-target-live-072-run2/started.marker`), its own shared marker and its own committed record (`docs/delivery/live-run-072-05/run-2/run-record.md`). Run 1's markers stay. The harness knows only attempts 1 and 2, so once attempt 2 is marked, no third run can start.
- Run 1's record stays unchanged; run 2's redacted evidence goes to `docs/delivery/live-run-072-05/run-2/`, with the same leak checks and an independent evidence review before commit.

The record proves Analytics hit emission and Target decisioning and display notifications only. Target and Analytics reporting, A4T and count parity stay in the [reporting follow-up](../../releases/adobe-reporting-follow-up.md); the harness doesn't read any report.
