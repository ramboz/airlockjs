# 072-05 live-run record

**Result: partial. The run halted after load 1 of 9, and the one attempt is spent.** The evidence shows real Target decisioning for hero arm A and for the VIP XT case, rendered through Airlock's reserved placements, plus a page-view display notification. It does not cover hero arm B, the non-VIP XT case, the link click or OpTel. Per the GO, there is no rerun.

## Grant

- GO from session 96fe ("Alloy model retry"), co-signed by coordinator29 (958af7a6), for exactly one run at head `5e7fd7dd3b2a92b1fe46ea22d406762f77129733` (tree `052488e7`). An earlier GO named `72f791fb`, with the same tree. 96fe replaced it before any live call.
- Plan: [slice-05-live-run-plan.md](../../specs/072-eds-target-demo/slice-05-live-run-plan.md). Pre-run review: [slice-05-prerun-review.md](../../specs/072-eds-target-demo/slice-05-prerun-review.md).
- Window: 2026-12-18T19:52:47.590Z to 19:52:52.312Z. This is inside the 48-hour GO window.
- Budget: 1 of 9 page loads used (8 Target plus 1 OpTel planned). Requests: 3 of 48 to Edge, 0 of 20 to OpTel. 0 aborted, 0 allowlist violations.
- **Grant closed** 2026-12-18 after the halt. The one-run marker (`rig/out/eds-target-live-072/started.marker`) and this record mark the run as spent.
- Serving: localhost:3112 through in-process Playwright route interception. Nothing was deployed. IDs were loaded only through `node --env-file` and injected in memory.

## What was captured (load 1, `/?audience=vip`)

| Request | Status |
|---|---|
| `POST /ee/v1/privacy/set-consent` | 200 |
| `POST /ee/{region}/v1/interact` (`decisioning.propositionFetch`) | 200 |
| `POST /ee/{region}/v1/collect` (`web.webpagedetails.pageViews`, display for `demo-hero` + `demo-xt-offer`) | 204 |

- `demo-hero`: experience `0` (arm A), `html-content-item`. The DOM shows "Hero A: ship fast static sites".
- `demo-xt-offer`: `html-content-item` under the named scope, as the slice's code change assumed. It rendered into the reserved `main .offer` box: "VIP offer: 20% off".
- No `customCode` items. `errors[]` was empty. `martechFailed` was null.

Evidence: [load-1.har](load-1.har) (redacted) and [summary.json](summary.json).

## Why it stopped

The harness halted on `HTTP 204 from edge`. That rule comes from the plan's stop conditions ([plan](../../specs/072-eds-target-demo/slice-05-live-run-plan.md)) and treats any Edge status other than 200 as a stop. The slice's AC2 also says "all HTTP 200". But Edge's `/collect` endpoint returns **204 No Content** by design for a display notification with no response body. The rule was wrong, and the halt was not an Adobe-side failure.

A future run should fix both the plan and the harness to accept 204 on `/v1/collect`, and keep requiring 200 with an empty `errors[]` on `interact`. The harness is not changed here, because the GO forbids reruns and the run is spent.

## Acceptance against the slice

| AC | Outcome |
|---|---|
| 1 Grant, window, budget recorded and respected | Met |
| 2 Both hero arms + XT matching/non-matching, HAR + screenshots | **Gap.** Arm A and XT-matching only, with HAR. No arm B, no non-matching case, no screenshots (the harness stopped before capturing any). The "all HTTP 200" wording is wrong for `/collect`. |
| 3 Page view + link click; OpTel to `ot.aem.live` | **Gap.** Page-view display notification only. No link click and no OpTel load. |
| 4 No `customCode` | Met |
| 5 Cleanup | Local server stopped (the in-process browser closed). `raw/` deleted. Target deactivations are still owner actions (below). |
| 6 Scope of the claim | This record claims only Target decisioning, rendering and a display notification for one arm. It makes no reporting, A4T or parity claim. |
| 7 Offline XT path | Met offline earlier, and now confirmed live: real delivery is `html-content-item` on the reserved scope. |

## Redaction and leak checks

- The harness redactor ran over the HAR (cookies, headers, query strings, and JSON bodies including escaped JSON). Non-JSON bodies were stripped.
- The harness leak check found no leaks, and its gitleaks scan was clean.
- A second needle check covered all five env values (raw, URL-encoded and JSON-escaped) across the committed files: 0 hits. `gitleaks dir` on this folder: no leaks.
- `raw/` (the unredacted HAR) was deleted after staging and the leak checks, before the evidence review. So the reviewer checked the redacted output, not a diff against the raw capture. The git-ignored `staged/` copy was deleted after commit.
- `summary.json` normalizes request paths to `{region}`, but its `events` keep the `or2` region hint. That hint isn't sensitive.

## Evidence review

An independent fresh Opus reviewer (read-only) checked the HAR, summary.json, this record, the slice, the plan and ADR-0039: **PASS**. It found no real IDs (configId, cookie keys, ECID, activity and proposition IDs are redacted, and the cookie arrays are empty), confirmed the 204 diagnosis, and found this record consistent with the evidence. Its non-blocking notes (plan reference, grant-closed line, `staged/` disposition, raw-before-review order) are folded in above.

## Owner cleanup actions

In Target, workspace "Airlock - Test", deactivate:

1. A/B activity "airlock-072 hero A/B" (mbox `demo-hero`).
2. XT activity "airlock-072 offer XT" (mbox `demo-xt-offer`).

Optional: archive the audience "airlock-072 VIP". Disable or delete the datastream `airlock-072-demo` once no follow-up run is planned.
