# 072-05 live run 2 record

**Result: passed.** One run, 5 of 9 page loads, no stop. Run 2 covers both hero A/B arms, the XT offer with and without the `audience=vip` match, an Analytics page view and link click, an OpTel beacon to `ot.aem.live`, and screenshots of every load. Run 1's partial record ([run-record.md](../run-record.md)) is unchanged.

## Grant

- The owner granted one rerun ("rerun", 2026-12-18), recorded by the vendor-adobe single writer (grant record sha256 `bde8e9f1…`). The GO from session 96fe ("Alloy model retry") was co-signed by coordinator29 (958af7a6), for attempt 2 at head `e6f51a1ff524676498c0e69f6fd659fcfaf497e9`.
- Pre-run review: [slice-05-prerun-review.md](../../../specs/072-eds-target-demo/slice-05-prerun-review.md) (Run 2 section, PASS).
- The only rule change from run 1: Edge `/v1/collect` may answer 204. Set-consent and interact still had to answer 200 with an empty `errors[]`.
- Window: 2026-12-18T20:10:39.596Z to 20:11:03.996Z. `--preflight` and `--dry-run --attempt=2` were run first, both clean.
- Budget: 5 of 9 page loads (4 Target + 1 OpTel). The harness stops Target loads once both arms and both audiences are seen. Requests: 16 of 48 to Edge, 10 of 20 to OpTel. 0 aborted, 0 allowlist violations, `edgeErrors` empty.
- Serving: localhost:3112 through in-process Playwright route interception. Nothing was deployed. IDs were loaded only through `node --env-file` and injected in memory.
- **Grant closed** 2026-12-18 after the run. The attempt-2 markers (`rig/out/eds-target-live-072-run2/started.marker` and the shared marker) and this record make attempt 2 spent. The harness has no attempt 3.

## Loads

| Load | Path | Hero decision | XT decision | DOM | Edge requests |
|---|---|---|---|---|---|
| 1 | `/?audience=vip` | `demo-hero` exp 0 (A) | `demo-xt-offer` html-content-item | Hero A; "VIP offer: 20% off" in the reserved box | set-consent 200, interact 200, collect 204 (page view, display of `demo-hero` + `demo-xt-offer`), collect 204 (link click) |
| 2 | `/` | exp 0 (A) | none | Hero A; "Control offer", box not filled | set-consent 200, interact 200, collect 204 (page view, display of `demo-hero`) |
| 3 | `/?audience=vip` | exp 0 (A) | html-content-item | Hero A; VIP offer | set-consent 200, interact 200, collect 204 (display of both) |
| 4 | `/` | exp 1 (**B**) | none | "Hero B: personalized by Target"; "Control offer" | set-consent 200, interact 200, collect 204 (display of `demo-hero`) |
| 5 (OpTel) | `/` | exp 0 (A) | none | Hero A; "Control offer" | set-consent 200, interact 200, collect 204 |

- Set-consent and interact response bodies carry no `errors` key (treated as empty).
- Every proposition was `html-content-item`. No `customCode` items, no page errors, `martechFailed` null on every load.
- Each load sent exactly one page view, carrying the display notification for the scopes it rendered.

### OpTel

- Load 5 forced sampling through the `Math.random` seam. The page sent `POST https://ot.aem.live/.rum/100` with checkpoint `top`, weight 100. It went as a `sendBeacon`, so the HAR records it with status -1 (no response visible to the browser): the hit was emitted, but its receipt can't be observed.
- The RUM enhancer and its plugins loaded from `ot.aem.live` with 200 on loads 3 and 5. Load 3 was not force-sampled, and no beacon from it was captured.
- Later checkpoints (CWV, leave and so on) fire on page hide. The harness closes the context without a visibility change, so only `top` is captured.

## Acceptance against the slice (run 1 + run 2)

| AC | Outcome |
|---|---|
| 1 Grant, window, budget recorded and respected | Met (both runs) |
| 2 Both hero arms + XT matching/non-matching, HAR + screenshots, one display each, set-consent/interact 200, collect 204 | Met: arm A (loads 1-3, 5), arm B (load 4), VIP (1, 3), non-VIP (2, 4). Each has a HAR and a screenshot. |
| 3 Page view + link click; OpTel to `ot.aem.live` | Analytics met: page views on every load, link click on load 1 (`/collect` 204). OpTel **partial**: `top` beacon emitted to `ot.aem.live` on load 5; receipt not observed (sendBeacon). Enhancer fetches from `ot.aem.live` returned 200. |
| 4 No `customCode` | Met |
| 5 Cleanup | Open until the owner deactivates both Target activities (below). Local side done: browser closed; `raw/` and `staged/` deleted after the evidence review, before commit. |
| 6 Scope of the claim | Met. Proves Analytics hit emission, Target decisioning and display notifications only. No reporting, A4T or parity claim; those stay in the [reporting follow-up](../../../releases/adobe-reporting-follow-up.md). |
| 7 Offline XT path | Met offline, and now live on both audience cases |

## Redaction and leak checks

- The harness redactor ran over every HAR and the summary, and non-JSON bodies were stripped. The harness leak check found no leaks, and its gitleaks scan was clean.
- A second needle check covered all five env values (raw, URL-encoded, `@`→`_`, and the bare org prefix) across every committed file, including the PNGs: 0 hits. `gitleaks dir` on this folder: no leaks.
- Screenshots show only demo copy. The harness checked the page text for every secret before each screenshot.

## Owner cleanup actions

In Target, workspace "Airlock - Test", deactivate:

1. A/B activity "airlock-072 hero A/B" (mbox `demo-hero`).
2. XT activity "airlock-072 offer XT" (mbox `demo-xt-offer`).

Optional: archive the audience "airlock-072 VIP". Disable or delete the datastream `airlock-072-demo` once no follow-up run is planned.

## Evidence review

Independent Opus review (read-only; raw vs redacted diff, PNGs viewed): **PASS**. Non-identifying values kept: per-request random UUIDs, HAR page IDs, enhancer etags, the random 9-char OpTel `id`. Notes folded in: AC3 OpTel marked partial, AC5 kept open for owner cleanup, AC6 links the follow-up. The reviewer could not independently verify the grant hash or the co-sign.
