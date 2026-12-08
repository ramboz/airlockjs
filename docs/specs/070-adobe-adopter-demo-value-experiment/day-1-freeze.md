> Status: Draft. Day 1 freeze record for [spec 070](spec.md), slice [070-01](slice-01-three-arm-journey.md). Written 2026-12-08 from repo records only. It changes no slice status, approves no band and grants no live access. Plan: [Alloy adopter value demo](../../releases/alloy-adopter-value-demo.md). Order and owners: [delivery plan](../../delivery/alloy-delivery-plan.md), [manifest](../../delivery/campaign-manifest.md).

# 070-01 Day 1 freeze: journey, access, baseline and rules

## In plain words

- **What this is.** The rules for the three-arm comparison, written before anyone runs it. Day 2 follows this file unchanged. A change after a comparative run starts needs a dated amendment here and voids earlier outcomes.
- **Main finding.** The existing offline lab does not measure the product an adopter would use. Its "Airlock" arm runs the stock `aem-martech` file over a command shim, not the Airlock martech library, and its journey is not phased. Day 2 needs a small new runner, derived from the lab, before it can measure the right thing.
- **Live access.** None exists. The 2026-12-05 hosted pair does not transfer to this source. The vendor confirmation (AC2) needs a new narrow grant, so the strong demo is blocked until one is given. Offline planning and the offline measurement still proceed.
- **What the owner must approve.** The numeric bands and decision rules in section 6 (recommended only) and, separately, each rung of the permission ladder in section 8. No browser, network or live permission is assumed by this record, including for the offline measurement.

## 1. Source identity (frozen)

| Item | Value |
|---|---|
| Base commit | `586d30a116ab003b18d561bd2ca10ab03bc0104a` (integration target `vendor-adobe`). The generated working-branch name is deliberately not part of the identity; commit and tree are. |
| Tree | `31dafa1cb3577bc89d18175bdec9017e7bfb882a` |
| Working tree at freeze | clean before this record was added |
| Pinned third party | Alloy 2.31.1, SHA-256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (closeout); `aem-martech` commit `1aa3dee3c4791636efa9ad2994342f861c8e149b`, `src/index.js` SHA-256 `e26eeb5ff4b54355e7170c4d7556bfc5d6198a2bbbf32525b62301367c2a032f`, `src/acdl.min.js` SHA-256 `c8d3a94761576569086cdc65e2bd9bbcfa6ccbf73fe1adf0709f815c684b778c` (`rig/adobe-b5-martech.mjs`) |
| Not used | The private notification candidate and its measurements. Nothing from it is claimed for this branch. |

Day 2 and Day 3 runs must stamp the then-current commit and tree, and a dirty tree invalidates a run. If the runner source changes after this freeze, the new commit and tree replace the ones above and the amendment is dated.

## 2. Actual product entry (read from source)

Adopters on EDS who use `aem-martech` today would adopt the **Airlock martech library**, `adapters/eds/martech.js` (spec [069](../069-airlock-martech-library/spec.md), ADR-0065). It exports the same calls (`initMartech`, `martechEager`, `martechLazy`, `martechDelayed`, `updateUserConsent`, `sendEvent`, `sendAnalyticsEvent`, `pushEventToDataLayer` and the rest) on top of the `bootAlloy` handle in `adapters/eds/index.js`, which hosts the unmodified SDK in the chamber through `core/wrapped-sdk-host.js`. No `window.alloy` exists. The page passes `airlock: { bundleUrl, workerUrl }` in the config, and the stock Alloy bundle is adopter-supplied (ADR-0016).

So the three arms for adoption purposes are:

| Arm | What loads |
|---|---|
| `none` | The page only. No SDK, no vendor request. |
| `stock` | Pinned `aem-martech` `src/index.js` and its ACDL, with unmodified Alloy 2.31.1 on the main thread, called in the phased way (section 4). |
| `airlock` | The product entry above: `adapters/eds/martech.js` (as bundled by `buildMartechLibrary()` in `rig/adobe-b5-martech.mjs`) over `bootAlloy`, called in the same phases. |

## 3. Reusable journey and runner (what exists, what does not)

| Piece | Where | Fit for this demo |
|---|---|---|
| Offline three-arm runner | `rig/adobe-path-budget.mjs` (`node rig/adobe-path-budget.mjs`; env `ADOBE_PATH_N`, `ADOBE_PATH_DELAY_MS`) with `rig/adobe-path-summary.mjs`, `rig/adobe-b1-replay.mjs`, `rig/alloy-queue-shim.mjs` | Reusable skeleton: interleaved arms, observers in the head, labelled synthetic offer and latency, sample validation. **Not the right arms**: its `chamber` arm serves the stock `aem-martech` `index.js` with an Alloy shim that attaches `createAlloyCommandBridge`, so it does not run `adapters/eds/martech.js`. Its journey calls `martechLazy` only, not `martechEager` or `martechDelayed`, and sends no revocation or failure case. |
| Phased library-vs-stock journey | `test/adobe-b5-martech.test.js` (`initMartech`, `martechEager`, `martechLazy`, `martechDelayed`; `airlock: { bundleUrl, workerUrl }`; uses `buildMartechLibrary()`) | Reusable call sequence and the stock-vs-library network equality checks. It is a test, not a measurement runner. |
| Hosted live pair | `probes/adobe-compatibility/hosted-pair/{runner,guard,compare}.mjs` (`node probes/adobe-compatibility/hosted-pair/runner.mjs --describe`, then `--live` with a readiness receipt) | Reusable guard, comparison and native-journey rules for the vendor confirmation. Its arms are stock Alloy vs the page's own Airlock bootstrap, driven through `window.airlock`, not `aem-martech` vs the library. |
| Offline checks to keep green | `npm test`, `npm run rig:alloy-decisions` | Coordinator runs. Not run for this freeze. |

**Smallest missing work (Day 2, PROPOSED paths, no code in this turn):**

1. One new offline runner, `rig/adobe-demo-value.mjs`, copied from `rig/adobe-path-budget.mjs` and changed in only these ways: (a) the `airlock` arm serves `buildMartechLibrary()` output and boots through the real entry instead of the shim; (b) the journey in both martech arms follows the phased sequence of section 4; (c) it adds the revocation and failure steps of section 5; (d) it adds the A/A calibration, throttling, block order and statistics of section 6. It reuses `adobe-path-summary.mjs` and `adobe-b1-replay.mjs`. No new framework or layer. This is the smallest option for the offline adapter experiment: it changes one arm and one journey in an existing runner rather than adding a harness. The existing scenario (the phased sequence in `test/adobe-b5-martech.test.js` and the S10-style page) may need a fidelity confirmation against section 4 before reuse, in particular that the pinned `aem-martech` really phases the way the journey assumes. Running any of it needs a browser and loopback server; no such permission is assumed here (section 8, rung 0).
2. One live journey mode for the vendor confirmation: either a `martech` journey mode in the hosted-pair runner, or a thin page that calls the phased sequence, with the existing guard and comparison rules unchanged. Which one is decided at Day 2 start by diff size. It is written but not run until a grant exists.
3. The page: a local copy of the S10 POC page structure (hero image as the LCP element, three blocks, one above-the-fold offer slot with a reserved height identical in all arms, one button). The hosted POC page (`aem-eds-airlock-poc`) is the target for the live step.

## 4. Journey contract and equal functionality

Every martech arm runs this sequence on the same page, with the same pinned inputs:

1. `initMartech` with `defaultConsent: "pending"`, `performanceOptimized: true`, `personalization: true`, `analytics: true`, `dataLayer: true`, one owned decision scope, `thirdPartyCookiesEnabled: false`. Same config object in both arms; the only extra key in the `airlock` arm is `airlock: { bundleUrl, workerUrl }`.
2. **Phased, as a competent adopter writes it.** `martechEager()` at eager load (page view and the personalization query), `martechLazy()` after the LCP element is painted, `martechDelayed()` after a fixed 3 s delay. The same call times in every arm. Consent is granted with `updateUserConsent({ collect: true, personalize: true, marketing: false, share: false })` once, before eager, in the primary condition; a delayed-grant condition (grant 1.5 s after eager) is the secondary condition from the existing test and is reported separately.
3. A real or labelled-synthetic Target offer for the owned scope is returned and **applied by each product's own path**. In both arms `martechEager` fetches propositions without rendering, then applies them with `applyPropositions`, which sends **no notification of its own** (`adapters/eds/martech.js` `applyPropositions`/`martechEager`; `adapters/eds/index.js` `applyPropositions`, "like stock it sends NO notification of its own"). The display is reported **by `martechEager`'s page-view step** (step 4): in the library arm the rendered proposition is bundled into the page-view event; in stock the pinned `aem-martech` sends it as a separate `decisioning.propositionDisplay` event after the page view (asserted by `test/adobe-b5-martech.test.js` AC8, run against the downloaded pinned file, not retained as a run record). The render-then-notify chain (`render` to `notifyDisplayed` to `displayNotificationXdm`, `notificationHandler` to `collect`) belongs to another hosted entry and is **not** this journey. The journey sends no harness-made display, calls no separate notification API and does not call the bare `applyPersonalization(viewName)` form; none is inferred.
4. One Analytics page-view event (`web.webpagedetails.pageViews`) through `martechEager`'s page-view step, which also carries or follows the display as in step 3 (`trackPageView: true`).
5. One **trusted** click that sends one data-layer link event (`web.webinteraction.linkClicks`).
6. Revocation and failure steps in section 5.

Equal functionality rule: the none arm has the same visible content and button and the same offer slot with its default content. Stock and `airlock` must produce the same consent state, the same offer in the slot, the same set of events by meaning (one page view, one display of the owned proposition, one link event) and no extra or missing vendor-visible behaviour. A difference is reported as a difference, never masked.

**One permitted packaging difference (display only).** Identical request kinds and count do not hold on the display, and that is within existing scope. [070-01 AC4](slice-01-three-arm-journey.md) requires equivalent *vendor semantics* between stock and Airlock, not identical request counts. Spec [069](../069-airlock-martech-library/spec.md) records the owner's acceptance of 069-05 AC8 (status line, 2026-11-23), and `test/adobe-b5-martech.test.js` lines 579 to 595 assert exactly this behaviour: stock sends the display as a separate `decisioning.propositionDisplay` event after the page view (two events), and the library bundles the proposition into the page-view event (one event). The permitted difference is **only** that packaging. It is not general parity and covers nothing else.

What stays strict, compared per arm on the real serialized dispatch under [ADR-0039](../../decisions/adr-0039-airlock-boundary-acceptance.md), with every difference reported and never masked:

- exactly one display of the owned proposition per arm, with the same proposition id, scope and `propositionEventType: {display: 1}`, never harness-sent, never duplicated;
- native chronology and the proposition reference (the display follows the render, and the page-view carrying or following it keeps the owned proposition reference);
- the raw request kinds, counts and ordering are recorded for both arms, and the packaging difference above is listed as the one expected difference; any other kind, count or ordering difference is a finding;
- routing (datastream, report suite, path), consent state, duplicate, revocation and failure controls, link event, and the offer in the slot.

**Test expectation versus this source's evidence.** The AC8 assertions are an expectation from a test (synthetic answers, pinned stock downloaded at test time). They are not measured evidence for this source and this journey. The packaging difference is accepted in principle; whether it actually appears this way on the frozen commit is shown only by a recorded run. Blockers before any comparative run or vendor confirmation: the exact pinned stock source verified by hash and a recorded run of it (section 10), numeric band approval (section 6), and the permission rungs (section 8).

Workload and device (identical in all arms, all conditions):

- One named machine, one pinned Chromium build recorded in the record, headless for the offline measurement, plugged in, no other heavy process.
- Mobile emulation 412 x 823 at device scale factor 2.625, CPU throttle 4x, no extra network throttle on loopback. The synthetic edge latency is applied by the harness and labelled.
- Fresh browser context per sample, empty cache, empty storage.
- Primary latency condition 100 ms synthetic. A 400 ms sensitivity condition is run on the same samples design and reported, not pooled.

## 5. Vendor confirmation, per ADR-0039

[ADR-0039](../../decisions/adr-0039-airlock-boundary-acceptance.md) puts acceptance at the governed boundary: actual serialized dispatch, governed consent and egress, and real response and rendering behavior. Downstream Adobe reporting (report availability, attribution, exports) is **not** required and is not prepared here ([follow-up](../../releases/adobe-reporting-follow-up.md)).

Strong-demo confirmation (AC2) needs, on an owned Adobe property, in the stock arm and the `airlock` arm only:

| Check | Confirmed when |
|---|---|
| Real Target personalization | The query body carries the owned decision scope. The real edge answer contains the owned activity's non-empty proposition. The slot holds the owned content (hash compared). The same owned activity, experience, item and scope appear in both arms. |
| Display | Exactly one display of the owned proposition per arm, reported by `martechEager`'s page-view step, never harness-sent. Library arm: carried in the page-view event. Stock arm: a separate `decisioning.propositionDisplay` event after the page view. Same proposition id, scope and `propositionEventType: {display: 1}`, no errors. The packaging difference (separate event vs bundled) is the one permitted difference (section 4); it is recorded, not masked. |
| Real Analytics dispatch and response | One page-view event on the final wire routed to the owned report suite through the same datastream and path in both arms. The edge response is read for success and for the routing handle. Bytes are compared under the existing comparison policy (masked and incomparable fields listed, unknown never equal); the display packaging difference is listed explicitly, not masked. |
| Trusted interaction | One user-trusted click yields one link event on the wire in both arms. |
| Revocation | After revocation, no further vendor request leaves in either arm. |
| Failure governance | With the edge made to fail for one call (blocked or error response), neither arm sends an uncovered retry or an unconsented request, and the page keeps its default content. |

Pre-vendor gate, guard, spend ledger, cleanup and privacy handling follow the hosted-pair rules unchanged. No Analytics reporting UI or export is opened.

## 6. Preregistered measurement

**Metrics, with definitions.**

| Metric | Definition |
|---|---|
| Startup | (a) time from navigation start to `initMartech` resolved; (b) time to first edge request start; (c) main-thread blocking time (TBT) from navigation start to `martechLazy` resolved. |
| Main-thread work | TBT over the whole run (long tasks over 50 ms); long-task count; main-thread task and script duration from Chromium `Performance.getMetrics` at end of run. Worker CPU is off-thread and reported separately, never netted. |
| Interaction | Event Timing duration of the one trusted click sent while the journey runs. Durations under the 16 ms reporting floor are **censored**: reported as "under 16 ms" and compared by the share observed, never as zero. Throttling (4x) is chosen so values are expected above the floor. |
| LCP | `largest-contentful-paint` start time, with the hero image as the candidate. |
| CLS | Sum of layout shifts without recent input. The offer slot has a reserved height, equal in all arms. |
| Functional completeness | Share of the 9-item checklist passed per sample: consent, query with scope, offer returned, offer rendered in the slot (by `applyPropositions`, no notification of its own), exactly one display of the owned proposition reported by the page-view step (carried in the page view or sent as the separate display event, whichever the arm natively does; a harness-sent display never counts), page-view event, link event, revocation, failure handling. The display item does not require equal request kinds or count across arms (the permitted packaging difference, section 4); every other kind, count or ordering difference is recorded as a finding. `none` is scored on "no vendor request, same visible content" only. |
| End-to-end latency | Journey start to offer text in the slot, plus the parts: consent grant to query start, query response to offer in DOM, click to link event on the wire. |

**Repetitions, order and noise.**

- Calibration first: 30 A/A pairs (`stock` against `stock`) under the same design. They give the noise floor per metric (defined below). They are not used in any comparison and are not an outcome. Calibration may show a band cannot be judged, never move a band.
- Warm-up: 5 samples per arm, discarded.
- Measured: 30 harness-valid samples per arm per condition, in blocks of three arms. Order inside each block is a seeded random permutation (seed = first 8 hex characters of the run tree hash, recorded). One fresh context per sample. The browser process restarts every 10 blocks.
- A block whose pre-run load check fails (one-minute load average above 1.0) is rerun whole, at most twice, and every rerun is logged.
- No trimming of outliers. Reported: median, p75, min, max, and all raw samples in the record.

**Sample classes (fixed now; no survivor bias).** Every sample is exactly one of three:

| Class | Definition | Treatment |
|---|---|---|
| Harness-invalid | A harness-side signal, recorded in the log, shows the measurement apparatus failed before or independent of the arm's product code: browser crash or launch failure, CDP disconnect, loopback fixture server error, throttling or observer not installed, pinned-hash mismatch, load check failure. | Rerun in a fresh context for the same arm (at most twice per slot), logged with its reason, excluded from every denominator. More than 10 percent harness-invalid samples in any arm voids the run. |
| Product-incomplete | The harness was healthy and at least one of the 9 checklist items failed or the arm threw, timed out, sent a wrong or missing request, or rendered the wrong content. | **Retained**, never replaced, never voided, never relabelled as noise. Counts in the functional-completeness denominator and in the sample count. |
| Complete | Harness healthy and all applicable checklist items passed. | Counts everywhere. |

If a failure cannot be shown to be harness-side by a logged signal, it is product-incomplete (fail closed). The 30 samples per arm are 30 harness-valid ones, complete or not.

**Completeness and measured-perf eligibility.**

- Completeness per arm = checklist items passed divided by (9 x all harness-valid samples of that arm), and the all-pass share = complete samples divided by all harness-valid samples. Both are reported with raw counts.
- A metric is *measured* in a sample when its event occurred (LCP painted, click event timed, and so on). A block is eligible for a metric when that metric is measured in both `airlock` and `stock`. Eligible and ineligible block counts per arm are reported for every metric. Eligibility never depends on completeness elsewhere in the journey beyond that metric's own event.
- Survivor-bias sensitivity: every metric is analysed a second time with each missing measurement (product-incomplete, metric not measured) assigned the largest value observed for that metric in either arm. If that changes the metric's verdict, the metric is **inconclusive**.

**Analysis (fixed now).** For each metric: paired difference per eligible block, d = `airlock` minus `stock` (lower is better for every metric), Hodges-Lehmann estimate, bootstrap 95 percent interval [L, U] (10,000 resamples, recorded seed), plus the `none` arm for the cost of the SDK itself. One primary condition (100 ms, consent before eager). The 400 ms and delayed-grant conditions are secondary and cannot rescue a primary result.

**Censored interaction.** Event durations under the 16 ms floor are recorded as censored. Rules: (1) the interval is computed twice, once with censored `airlock` values set to 16 and censored `stock` values set to 0 (conservative against benefit), once with the reverse (conservative against regression); a benefit verdict needs the first, a regression verdict needs the second; (2) if at least 80 percent of samples in both arms are censored, the relative bands are not judged, no benefit and no regression is claimed from interaction, and the metric rests on the absolute gate only; (3) the absolute gate is `airlock` median at most 200 ms with censored values counted as 16, which is safe because censoring only hides values below 16.

**Recommended numeric bands, NOT approved.** The owner approves them before any comparative run. They are set from Web Vitals thresholds and the existing `rig/cwv-budget.mjs` bands, not tuned to the earlier offline lab result (TBT 0 ms both arms, journey about 92 ms longer, LCP +12 ms). B is the benefit margin and R the regression margin, in the metric's unit.

| Metric | B (benefit) | R (regression) | Absolute gate on the `airlock` median |
|---|---|---|---|
| TBT, main-thread work | max(50 ms, 25% of `stock` median) | 50 ms | none |
| Startup (c) | max(50 ms, 25% of `stock` median) | 50 ms | none |
| Interaction | 30 ms | 30 ms | at most 200 ms |
| LCP | 100 ms | 100 ms | none |
| CLS | 0.01 | 0.01 | at most 0.1 |
| End-to-end latency | 100 ms | 100 ms | none |

**Verdict per metric (fixed now, applied to [L, U] after the sensitivity and censoring rules).**

| Verdict | Rule |
|---|---|
| Benefit | U < -B. Implies non-regression. |
| Non-regression, no benefit | U <= +R and not Benefit. This is a one-sided directional non-inferiority claim, not two-sided equivalence. |
| Regression | L > +R. |
| Inconclusive | L <= +R < U (the interval straddles the regression margin), or the metric is not judgeable (next), or the sensitivity rule flipped it. |
| Gate failure | The absolute gate is exceeded. Counts as a regression whatever the paired verdict. |

**A/A noise floor and judgeability.**

- The floor of a metric is the half-width of the 95 percent bootstrap interval of its A/A paired differences (same method, same design), computed on eligible A/A pairs. The A/A run is **valid** only if at least 24 pairs are eligible for the metric and the absolute A/A point estimate is at most half of min(B, R). Otherwise the metric has no valid floor and is not judgeable (inconclusive).
- A metric with a valid floor is judgeable when floor <= 0.5 x min(B, R).
- **Zero floor.** If every eligible A/A difference is exactly 0, the floor is 0 and valid, but the metric is judgeable only if its measurement resolution (the smallest nonzero step the collector can report) is at most half of min(B, R); otherwise it is not judgeable. A zero floor on a censored metric is the censored case above.
- **No-threshold metrics** (startup (a) and (b), long-task count, task and script duration, worker CPU, the `none` arm cost, the parts of end-to-end latency, the 400 ms and delayed-grant conditions) have no B, R or gate. They are reported descriptively with their intervals, receive no verdict and never enter the outcome count.

**Functional completeness verdict.** Regression if the `airlock` all-pass share is below the `stock` all-pass share. If it is below 100 percent but not below `stock`, it is a shortfall shared with stock: not a regression, but it blocks Continue. Completeness is never a benefit metric.

**Recommended outcome mapping for 070-02 (also not approved).** Let r be the number of metrics with a Regression verdict, a gate failure or the completeness regression; b the number with a Benefit verdict; i the number of primary metrics (TBT, startup (c), interaction, LCP, CLS, end-to-end latency) that are inconclusive. V is the vendor confirmation: *passed*, *failed* (a recorded failure of an AC2 check), or *not run* (no grant, or not yet executed). A *fix path* is a scoped change named in a repo record before the outcome is written. Apply the first matching row:

| # | Condition | Outcome |
|---|---|---|
| 1 | Run void (over 10% harness-invalid in an arm, dirty tree, bands not approved, runner changed without amendment) | **No outcome.** Rerun after a dated amendment. |
| 2 | r >= 2 | **Stop** |
| 3 | V failed, no fix path | **Stop** |
| 4 | r = 1, no fix path | **Stop** |
| 5 | r = 1, fix path | **Revise** (vendor status still reported) |
| 6 | V failed, fix path | **Revise** |
| 7 | r = 0, and i >= 1 or completeness below 100% | **Revise**: inconclusive or incomplete, more samples or a fix by dated amendment; no benefit or non-regression claimed for inconclusive metrics |
| 8 | r = 0, i = 0, completeness 100%, b = 0 | **Revise**: no benefit shown |
| 9 | r = 0, i = 0, completeness 100%, b >= 1, V not run | **Blocked**: offline benefit only, labelled synthetic; not Continue, not Stop |
| 10 | r = 0, i = 0, completeness 100%, b >= 1, V passed | **Continue** |

*Vendor not run* is never treated as failed or as passed: it can only produce Blocked (row 9) or leave rows 2 to 8 unchanged.

## 7. Existing evidence and its applicability (read, not re-run)

| Evidence | What it is | Applies to this demo? |
|---|---|---|
| Offline lab, [`adobe-compatibility-adobe-path.json`](../../releases/adobe-compatibility-adobe-path.json), commit `f9d5c7ad1e6dbfa8f5cfae1209fca30132c7fdc5` (tree `22be02eed35038e763fd2a4dbf1cbf9e164e5800`), N=5 | Synthetic offer, synthetic 100 ms latency, desktop, no throttle. | Source: `f9d5c7ad` is an ancestor of this HEAD, and `adapters`, `connectors`, `core` and `drivers` show no diff against it; only `rig/adobe-release-check.mjs` was added under `rig/`. **Design: not applicable.** Wrong `airlock` arm (shim, not the library), unphased journey, no throttle, N=5, LCP 16 to 28 ms and interaction censored in every sample. It stays a historical reference for expectations only. |
| Hosted pair of 2026-12-05 ([closeout](../../releases/adobe-compatibility-closeout.md)) | Real owned Target offer, six POSTs, stock Alloy vs Airlock, controller commit `04ef8fdac434b178d37481df12cb54eabcce620a`. | **Does not transfer.** That commit is in the object store but is not an ancestor of this HEAD (the fixes arrived as cherry-picks), it was run against deployed assets and a private controller, and it is stated as not rebound to the integration commits. Arms are stock Alloy vs `window.airlock`, not `aem-martech` vs the library. Private exact-source acceptance does not transfer either. In the repo today, `guard.mjs`, `runner.mjs` and `compare.mjs` hash to the closeout's SHA-256 values (`aafe257c...`, `222807bc...`, `db6a01d1...`), which shows only that the harness bytes match. |
| [`adobe-compatibility-budget.json`](../../releases/adobe-compatibility-budget.json) | Generic `cwv:budget`, commit `dcc13825...`. | Not applicable: generic worker path, not the Adobe journey. |

Conclusion: no existing evidence passes the source-applicability check for AC2 on this source and this entry.

## 8. Live-access feasibility (from records, nothing probed)

- **State.** No grant exists. The V19 hosted attempt failed its first identity check, its grant is spent, and the cause is unverified. Four live POST histories are consumed and no live budget remains ([closeout](../../releases/adobe-compatibility-closeout.md)). The Target activity used on 2026-12-05 was deactivated.
- **Feasibility.** The hosted POC page, the owned property, the readiness-receipt flow and the guard exist in records, so a **narrow new grant is feasible** in principle. Whether the property, activity and page still match is unverified and stays so until the owner grants a check.
- **Why V19 matters.** The unknown cause of the first-identity-check failure is the main risk for the live step. The first live action under any new grant must be the identity check alone, and a repeat failure stops the live step.
- **If no grant is given.** AC2 is unmet and the demo is blocked (V *not run*). The offline measurement, once its own permission exists, is labelled controlled, synthetic and not a vendor confirmation.

**Permission ladder (a request, not a grant; each rung is granted separately by the owner, and no rung is assumed).**

| Rung | Scope | Entry condition |
|---|---|---|
| 0. Offline | Nothing granted by this record. Running the offline measurement needs a browser and a loopback server; that permission is requested separately and is not assumed. | None |
| 1. Identity only | The first identity check on the one owned development property, using the readiness-receipt flow, and nothing else: no deploy, no activity change, no vendor request beyond that check. The outcome, including the V19 cause if it can be read, is recorded. A failure stops the ladder. | Owner grants rung 1 separately |
| 2. Verify prerequisites | Read-only confirmation that the property, datastream, report suite, activity (inactive) and hosted POC page still match the records. | Rung 1 succeeded and the owner grants rung 2 |
| 3. Deploy, activity, wire | Deploying the journey page, toggling the one activity, and vendor requests for the stock and `airlock` arms (consent, query, display, page-view event, one trusted click, revocation, one induced failure). Request counts, attempts and window are set in that later grant from the verified prerequisites; none are proposed here. | Rung 2 verified and a new, explicit grant |

Limits that apply at every rung: one property, `stock` and `airlock` arms only (`none` makes no vendor traffic), no Analytics reporting UI or exports, no other property, no field traffic, no paid services, no SDK acquisition outside the pinned hashes. Any rung that changes state ends with cleanup: deactivate the activity and read it back twice, roll the page back to the disabled baseline, disconnect clients, keep raw-body hashes in private custody and out of the repo. Until rung 3 is granted and run, V is *not run* in the outcome mapping.

## 9. Checklist, AC by AC

| AC | Freeze state |
|---|---|
| 1 Pinned contract | **Frozen** (sections 1, 2, 4), with the display packaging difference permitted under AC4 and 069-05 AC8. The journey needs no bare-notification form and no harness-sent display. |
| 2 Genuine vendor confirmation | **Specified and blocked** (sections 5, 7, 8). Needs a new narrow grant. |
| 3 Preregistered measurement | **Frozen except approval** (section 6). Bands are recommended, not approved. |
| 4 Equivalent arms | **Frozen** (sections 2, 4). Synthetic offer and latency are labelled in the offline measurement only. |
| 5 Frozen record | Fields fixed: commit and tree of the run, counts, seeds, rules. No secrets or private paths. Produced on Day 2. |
| 6 Claim limit | Stated below. |

Open items for the coordinator and owner: **obtain the hash-verified pinned stock source and a recorded run of it (section 10), which block any measurement**; approve or change the bands, verdict rules and outcome mapping; decide which permission rungs in section 8 to grant, separately; decide, at Day 2 start, the smaller of the two live-journey options in section 3.

## 10. Limits of this record

This freeze is not field data, not full Alloy parity and not a verdict on the whole product. It reports no comparative outcome, ran no browser, network or SDK step, made no product edit, and changed no lifecycle status. Unverified from here: the exact phasing and display behaviour inside the pinned `aem-martech` `index.js`. The file is hash-pinned (`rig/adobe-b5-martech.mjs`) but is not cached in this checkout (`rig/out` is absent) and no retained run output exists, so the stock-path claims in section 4 rest on the AC8 test assertions in source, not on a hash-verified local copy or a recorded run. Before any measurement, the pinned file must be present and match its SHA-256 (acquisition is outside this turn and needs its own permission), and the stock display packaging must be shown by a recorded run, not inferred. Also unverified: the current state of the owned property and POC page, and the cause of the V19 failure.
