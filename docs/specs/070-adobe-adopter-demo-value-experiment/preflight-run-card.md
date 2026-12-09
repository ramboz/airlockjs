# 070-01 offline fidelity preflight: run card (plan only)

**Status:** plan, not authorised, not run. 070-01 stays DRAFT. This card changes no lifecycle state, adds no code and starts no browser. It is the smallest runnable check that [the Day 1 freeze](day-1-freeze.md) names before any comparative sample (freeze sections 4, 5 and 10; the display selection rule and the proof-status wording live there and are not repeated here).

**Isolation feasibility, 2026-12-08:** The one separately approved local check observed a successful unconfined loopback connection and `EPERM` in a child of confined Node. Under the same deny-all network policy, Chromium failed before loading its blank page: it could not bind its local profile singleton socket. The process exited and no retry or SDK run occurred. This policy is not a runnable browser control. Any replacement must preserve the IP-network denial while supporting necessary local IPC, and be verified separately before the demo runs.

**Plain summary:** 10 offline page loads in local Chromium (5 stock, then 5 library) using local synthetic responses. Record what the arms sent and what the page showed, not how fast. Execution needs a reviewed runner, verified network isolation and separate browser approval (section 8).

## 1. What it answers (and what it does not)

Fidelity only: does the unchanged journey behave in each arm the way the freeze assumes? No timing, TBT, LCP, CLS or INP is reported, ranked or compared. Any timing a load happens to produce is discarded. Nothing here is a comparative outcome or approval of a number.

## 2. What exists, and what must not be run as is

| Existing piece | Use |
|---|---|
| `rig/adobe-b1-replay.mjs` `replayFixture` (+ `loadFixture`, `diffBodies`, `splitRequestUrl`), fixture `test/fixtures/adobe-capture/s10-base.json` | Reuse. Fresh browser context per load, request interception, recorded edge answers, `network` and `allHosts` records. |
| `rig/adobe-b5-martech.mjs` `buildMartechLibrary`, the pins at lines 13-20 | Reuse the library bundle (in memory) and the pin values. **Do not call `ensureMartechAsset`:** it downloads when the cache is empty. |
| `rig/adobe-b1-replay.mjs` `ensureAlloyBundle` | Only with `AIRLOCK_ALLOY_BUNDLE` pointing at a pre-seeded, hash-checked file. Without it, it downloads, so it is a no-go. |
| `test/adobe-b5-martech.test.js` `displayJourney`, `arm`, `both`, `withOffer`, `syntheticAnswer`, `AIRLOCK_BOOT` (about lines 398-493) | Reuse as the pattern: real `martechEager` / `martechLazy`, stock-only `fetch`/`sendBeacon` call-order probe, synthetic dom-action offer, one responder for both arms. These are the 069-05 display harness. |
| `test/adobe-b5-martech.test.js` `flowJourney` (line 66) | Pattern for `martechDelayed` and the `airlock: { bundleUrl, workerUrl }` boot path. |
| `rig/adobe-path-budget.mjs` | Reuse the page shell (`BODY`, `#offer`, `OFFER`, `offerAnswer`), head-script observer install, edge-call counting in `respond`, trusted `page.click`, and the sample record shape. **Do not run it as is:** its journey calls `sendEvent` / `sendAnalyticsEvent` by hand, not `martechEager`, and its `chamber` arm serves the stock `index.js` over a queue shim, not the adopter library. It is a fidelity gap, not a baseline. |

## 3. Minimal new code (one file, written only after authority)

`rig/adobe-demo-preflight.mjs`, roughly 150 lines, no change to any existing file:

1. A local-only loader: read the three pinned files from explicit absolute paths (read-only, outside the repo; no copy) and verify SHA-256 against the pins; exit 2 if missing or mismatched. It never calls a download path.
2. The journey from freeze section 4 as one page script shared by both arms: `initMartech(webSDKConfig, martechConfig)` with `dataLayer`, `analytics`, `personalization`, `performanceOptimized`, `trackPageView` all true and one owned scope; consent before eager; `martechEager`, then `martechLazy` after first paint, then `martechDelayed`; page-owned click handler calling `pushEventToDataLayer`; one trusted `page.click`.
3. Arm wiring: stock serves the pinned `index.js`, `acdl.min.js` and Alloy at `/martech/*` with `boot:false`; library serves the bundled `adapters/eds/martech.js` at `/martech/index.js` and boots through `martechConfig.airlock`.
4. A per-load evidence record (section 6), written to gitignored `rig/out/d70/`.

## 4. Launch, input and network envelope

- One command, local only: `node rig/adobe-demo-preflight.mjs`, desktop Chromium from the existing Playwright install. No install, no download, no build step beyond the in-memory `esbuild` bundle already used by `buildMartechLibrary`.
- Inputs: the pinned stock files, the repo's library source at the recorded HEAD, synthetic identity and consent responses shaped like the existing fixture, and one synthetic `dom-action` `setHtml` offer for `#offer`, identical bytes to both arms. The page is served by the harness. The block-decoration marker (`data-block-status="loaded"`) is set at one fixed point (`DOMContentLoaded`) identical in both arms, chosen once before load 1 and never changed after it (assumption A3).
- Egress, fail-closed, in two layers. DNS rules and a post-load `allHosts` check **cannot** guarantee no off-host traffic (numeric IPs, browser background or worker traffic), so they are corroboration only.
  1. **Required: an independently enforceable default-deny external egress control on the whole Node + Chromium process tree**, allowing loopback only if the harness needs it. It must live outside the runner and browser (OS or kernel level), so a runner bug cannot turn it off. **If no such control is available and verified, execution is blocked and no browser starts.**
  2. Inside the browser, as defence in depth: any HTTP(S) request not served by the harness is aborted and the load is marked failed (not answered with `204`); service workers blocked (`serviceWorkers: "block"`) and WebSocket connections refused where Playwright supports it, else recorded as a limitation; `replayFixture` fulfils the permitted requests itself.
  3. Corroboration: Chromium `--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"`; after each load `allHosts` must be a subset of the page origin and the fixture edge hosts; any other host, or any aborted request, is a no-go.
- **Control candidate, read-only status.** `/usr/bin/sandbox-exec` (macOS Seatbelt, deny `network*` except loopback) is present on this machine (file check only). It is **not yet demonstrated** to confine Chromium and its child processes: that needs a fresh-grant execution test (a local denied-connection probe) and Seatbelt is deprecated. Until that is shown, the control counts as unverified, and `pfctl` needs root and is not assumed. Execution stays blocked until one control is verified and named in the run record.
- **Fixture identity and consent data.** Reuse response shapes only. Construct synthetic identity and consent values, identical in both arms. Do not serve, log or commit recorded identifiers, cookies or raw captures.
- No credentials, real-session cookies, live datastream calls or vendor accounts. Pinned inputs are read by **explicit absolute paths to the three read-only pinned local files**, each hash-verified before use (section 5). The runner does not rely on shared `rig/out` custody copies and copies nothing, unless a separately authorised grant says otherwise.

## 5. Checks before Chrome starts (any failure means exit, nothing launched)

1. `git rev-parse HEAD` and tree equal the commit recorded in the run record; working tree clean; recorded.
2. SHA-256 of `index.js` (`e26eeb5f...`), `acdl.min.js` (`c8d3a947...`) and Alloy (`7dd09409...`) equal the pins at `rig/adobe-b5-martech.mjs:13-20` and `adobe-b1-replay.mjs:19`.
3. Synthetic fixture validates and its page origin is recorded.
4. The library bundle builds in memory; its SHA-256 is recorded.
5. The runner source contains no `fetch(`, no `ensureMartechAsset`, no unguarded `ensureAlloyBundle`.
6. No proxy variables set; Chromium executable already present (versions recorded, nothing installed).
7. The default-deny egress control (section 4) is verified and named; if not, exit, no browser.
8. The fixture identity and consent decision (section 4) is recorded.

## 6. Evidence per load, per arm

| Item | Stock | Library |
|---|---|---|
| Request kinds and order on the wire (`network`) | yes | yes |
| Display placement (bundled or separate), proposition id, scope, `propositionEventType` | yes | yes |
| Target response fixture and render: the answer read by the call, then the `#offer` content hash after apply | yes | yes |
| Default scope: is `__view__` present in the `propositionFetch` body next to the owned scope | yes | yes |
| ACDL: the early link event reaches the wire after `martechLazy`; ordering vs ACDL load; no ACDL file on the main thread in the library arm | yes | yes |
| Reveal: `body.style.visibility` at eager end and at final state, and who cleared it | yes | yes |
| Transport per analytics event: `sendBeacon` vs fetch (stock: the `fetch`/`sendBeacon` order probe; library: the bridge `beacon` flag in the host's recorded requests), identity-established flag, and whether the call read the fixture response body. This records transport and fixture-read only; it does not say a fixture answer is a real vendor response | yes | yes |
| Errors and diagnostics, edge call count, `allHosts` | yes | yes |

Each item is recorded as observed. The freeze's selection rule and permitted-difference wording decide what is acceptable; this card only collects.

## 7. Sequence, stop limits and no-go predicates

Order: strict 5 stock loads, then 5 library loads, fresh context each, no warm-up load kept and none interleaved. For this narrow grant: **zero retries and zero reruns**, so packaging is chosen from exactly these 5+5 loads. Stop at the first invalid load (harness-invalid or no-go) and record it; any rerun needs a new grant. 20 minutes of wall time. A product failure (missing display, no render, wrong scope) is a result, recorded as such.

No-go, with no Chrome started or the run stopped and recorded:

- any check in section 5 fails; no verified default-deny egress control; any aborted or off-allowlist request or host (section 4);
- a load needs a download or a live call to proceed;
- the 5 stock loads disagree on display placement (freeze section 4 rule: stop and record);
- the journey cannot run without editing product code or the pinned files;
- the library arm needs a fixture or option not in this card.

## 8. Prerequisites and authority (none granted by this card)

1. **Owner approval of this card** after an independent frame review; the next jig step for 070-01 is chosen by the coordinator. No spec status changes in the card.
2. **Browser permission** for local offline Chromium (not assumed anywhere in this subtree).
3. **Read access to the three pinned files at their explicit local paths.** No copy and no further acquisition unless separately authorised; nothing is committed.
4. **Ordinary scoped offline-runner coding** (the one script, section 3) needs a real Jig Definition of Ready for its own slice and its own review. It is distinct from item 2: executing a local browser needs a **fresh grant** that also names the verified egress control. Neither widens enrollment beyond this card.
5. Output stays in gitignored `rig/out/d70/`. A short, secret-free summary note is committed only by an authorised session.

## 9. Assumptions

- A1: synthetic identity and consent responses shaped from the fixture are adequate to drive the native journey. All responses are labelled synthetic, including `propositionFetch`.
- A2: Chromium's `sendBeacon` accepts a small POST offline-resolved; if it returns false, Alloy falls back to fetch (freeze section 5 predicates) and that is recorded, not corrected.
- A3: the decoration timing in section 4 matches the journey page in 070-01; if the journey page defines another, it replaces A3 before load 1.
- A4: `adobe-path-budget.mjs` or its summary tooling may need fidelity confirmation against this card before any Day 2 comparison reuses its scenario; this card does not edit it.

## 10. Readiness receipt, 2026-12-08 (appended to published card revision 889c56d1)

Sections 1 to 9 above are the published card unchanged. This receipt only separates four things that are easy to blur. It grants nothing, changes no spec or board status, and is not a result.

| Gate | State | Basis |
|---|---|---|
| Independent frame review | Passed for the 070-01 frame at `a7597e0` (verdict `pass`, `reviews/slice-01-frame-critique.md` at 889c56d1). | It certifies the frame only: no run, no band approval, no permission, no readiness. It does not review this card's runner or isolation. |
| Runner coding readiness | Not ready. | 070-01 DoR (`slice-01-three-arm-journey.md:39-40`): the Day 1 freeze item is unchecked and the live-access item is unchecked. Section 8 item 4 also needs a real Jig DoR for the runner's own slice. Not started. |
| Isolation check already spent | Spent, failed for Chromium. | The one approved check showed confined Node denied (`EPERM`) but Chromium exited before a blank page because the profile singleton socket bind was denied (Isolation feasibility paragraph above). The same deny-all policy is not a browser control. No retry is implied. |
| New browser grant | Not requested, not assumed. | Section 8 item 2 and 4: a fresh grant that names a verified egress control. |

**Evidence a separately provisioned offline runner needs before any new browser grant** (all must exist and be recorded; none is produced by this card):

1. A named default-deny external egress control for the whole Node + Chromium process tree, outside the runner, with its provisioner and version.
2. Proof from a separately authorised check that, with the control on, Chromium starts and loads a blank page (exit 0), and that numeric IPv4, IPv6 and UDP connects from the process tree are denied. Loopback and local IPC are allowed only as the control needs.
3. The runner reviewed against its own DoR, with the section 5 pre-Chrome checks failing closed when the control is absent.
4. The three pinned files readable at explicit paths with matching hashes, and a synthetic fixture validated (section 5).
5. The 070-01 DoR items satisfied, including the Day 1 freeze record.

**The one actionable owner dependency if no verified control exists:** the owner provisions or names an isolated environment that already enforces default-deny external egress for a browser process tree (for example a network-isolated machine, VM or container the owner controls), or explicitly decides to hold the offline preflight. Without it the preflight stays blocked and no browser is launched. This receipt does not propose another policy attempt.

## 11. Local-fixture authority and smoke receipt, 2026-12-08

The later local-fixture grant allowed browser runs after whole-process
external egress denial was verified. The Linux container passed that check
and the [one-load-per-arm adopter smoke](../../delivery/remaining-frontier.md#contained-adopter-smoke)
passed. The earlier macOS check still failed. The smoke used cached tools
that differ from the release lock and did not run the ten-load procedure.

The formal runner is still unimplemented. It needs its own readiness and
review, a frozen journey and procedures, and authority covering the formal
run. The value experiment also needs approved measurement bands and real
vendor confirmation. The local grant did not authorize live calls,
deployment, activation, or measurement.

## 12. Authoring choices closed from source (docs only, no runner code)

This section fixes what the source already settles, so a runner can be written without guessing. It adds no code, grants nothing and is not a result. The smoke in section 11 is local-fixture evidence, not acceptance. Paths below are repo paths. The three pinned inputs are named by role and hash only.

### 12.1 Three phases, kept apart

| Phase | What it is | What it needs |
|---|---|---|
| A. Fidelity authoring | Writing the offline runner and its SDK-free tests. No Chromium. | A real Jig DoR for the runner slice (section 8 item 4) and review. |
| B. Fidelity preflight | The 5 stock loads, then 5 library loads of section 7. Opens Chromium. | Phase A done, a verified egress control and a fresh browser grant naming it. |
| C. Performance experiment | The comparative samples of the freeze, section 6. | A passed preflight, approved bands and the live-access rungs of the freeze, section 8. |

Phase A can start once its own DoR is real. The 070-01 DoR items for the freeze and live access stay unchecked until their owners check them. Nothing here checks them. Phases B and C do not follow from A.

### 12.2 Journey input and synthetic fixture (frozen)

- Replay base: the recorded `s10-base` fixture, read only, through `replayFixture` in `rig/adobe-b1-replay.mjs` with `event: null`, `skipSteps: true`, a `serve` map and a `respond` hook. Viewport and locale come from the fixture. No viewport change.
- Offer target, one pre-run choice: the freeze (section 3, item 3) fixes a separate `#offer` slot with a reserved height, and the hero image stays the LCP element. The 069-05 test targets a `#hero` block instead. This preflight follows the freeze: the page has one `main`, a hero image, a `#offer` block with default text and a reserved height, and the dom-action `setHtml` targets `#offer`. The test's `#hero` is a pattern only. The choice is made once, before the first load, and a later change restarts the selection rule (freeze section 4, rule 5). The page adds the `data-block-status="loaded"` marker at the decoration point the freeze section 4 names. The harness never adds it.
- Offer answer: the test's `OFFER` shape and scope, returned only by the offer row of the response matrix in section 12.4c, one matrix for both arms. Identity, consent and request ids are labelled synthetic in the evidence record. No recorded identity value is replayed.
- Config, stock arm: stock `initMartech` with the test's `webSDKConfig` and `martechConfig`, through the pinned `index.js`.
- Config, library arm: the real product entry only. `initMartech(webSDKConfig, martechConfig)` from `adapters/eds/martech.js` with `martechConfig.airlock = { bundleUrl, workerUrl }` and no `handle`. The library maps `webSDKConfig` to boot options itself (`adapters/eds/martech.js:355-372`). The runner does not pre-boot a chamber, does not pass `AIRLOCK_BOOT` or a handle, and does not change the spec freeze. The test's pre-booted `boot: true` path with `placements` is a different entry and is not this journey.
- Order: consent is set before `martechEager`. `martechLazy` follows first paint. `martechDelayed` runs at 3 s and is a no-op without `launchUrls`.
- Unresolved runnable assumption (for frame review): `martechConfig.airlock` accepts only `bundleUrl` and `workerUrl` (`adapters/eds/martech.js:341-347`). Whether the library renders a dom-action into `#offer` through that entry without a separate placement declaration is not proven in source. The contained smoke ([receipt](../../delivery/remaining-frontier.md#contained-adopter-smoke)) used a retained script with SHA-256 `2eff23d3ef6d03b32ea46ede91eef11e15f7fdd098bafd1e3ee0d52e9f5441fb`, which matches the public receipt. The script was read, not run. Its lines 26 to 28 define the offer, lines 37 to 39 set `boot: false` and a `#hero` page, lines 40 to 52 are the responder, lines 57 to 65 call `initMartech` and the eager and lazy phases, and line 63 passes `airlock: { bundleUrl, workerUrl }` for the library arm only. So the smoke used the same real product entry with no extra placements and rendered `#hero`. Its responder always answered synthetically: a 204 with CORS headers for any non-`POST`, and for a `POST` a fixed 200 with a `state:store` handle for the consent path and a decisions handle when the body carried `propositionFetch`. It never fell back to a recorded answer. The smoke does not prove the strict finite matrix of section 12.4c or the full `#offer` journey. What stays unverified is that matrix's adequacy for the full journey and the `#offer` timing and geometry (reserved height, hero image as LCP). If the library cannot render into `#offer` through the entry, the preflight stops and records it. It does not add a placement key or a handle to make the arm pass.
- Interaction: one trusted click on a page-owned link whose handler calls `pushEventToDataLayer('web.webinteraction.linkClicks', xdm)`. It follows `martechLazy` in the stock arm.
- Not used as is: `ensureMartechAsset` and `ensureAlloyBundle` download on a cold cache. `rig/adobe-path-budget.mjs` hand-calls `sendEvent` and uses a shim arm. The runner reads pinned local files and fails when one is missing.

### 12.3 Equivalence predicates

Each is checked per arm from the recorded network list and page state. A miss is a product or harness finding and never a quiet pass.

1. One offer fetch, one render of the `#offer` change, one page view, one display report.
2. Display packaging follows the single selection rule of the freeze section 4. Stock bundled means the library must bundle. Stock separate is the accepted 069-05 AC8 case (`test/adobe-b5-martech.test.js:579-595`). Any other pairing stops the run and is recorded.
3. The display reference carries the native proposition identity of the offer. The harness builds none.
4. Request count and kind may differ only as predicate 2 allows. Ordering, routing and the decision scope are compared as the freeze requires.
5. The Analytics beacon or fetch branch follows the transport predicates of the freeze section 5. A synthetic 204 or an admitted beacon is recorded as that and is not a vendor response.
6. Body visibility is recorded at the end of each load. Stock never restores it on the performance-optimized path and the library does. Record it and do not equalise it.

### 12.4 Minimal harness interfaces

One new file, `rig/adobe-demo-preflight.mjs`, written only in phase A. It adds no dependency and keeps three small parts.

- `loadPins()` returns the three pinned inputs from explicit local paths given by environment variables. It checks each SHA-256 against `rig/adobe-b5-martech.mjs:13-20` and the Alloy pin in `rig/adobe-b1-replay.mjs:18-19`, and throws on any gap. It never calls a download path.
- `runArm(browser, arm, pins, offer)` uses the strict adaptation of section 12.4b (not the stock `replayFixture` fallbacks) with the serve map of section 12.2 and returns one evidence record. The record holds the ordered request list with kind, host and a body digest, the display packaging, the rendered `#offer` text, the call order from `window.__sdkCalls` for the stock arm, the final body style and every host seen.
- `main()` runs the pre-Chrome checks, then 5 stock arms, then 5 library arms, with zero retries. It stops at the first invalid sample and writes one JSON record with no timings.

The runner does not copy the pinned inputs into the repo and does not print private paths.

### 12.4a Observations per arm

The preflight records the display placement for all 5 stock loads and all 5 library loads. Within each arm all 5 must agree, or the run stops and records it. The stock result is frozen first by the freeze section 4 rule. The library result is then checked against it with the existing permitted difference only: stock-separate with library-bundled (069-05 AC8), or matching native placements. Stock-bundled with anything but library-bundled holds the comparison. No new difference is allowed here.

### 12.4b Strict local replay adaptation (smallest change, written in phase A)

`replayFixture` (`rig/adobe-b1-replay.mjs:119-205`) is not safe as is for this runner. It fulfils any unknown host with a 204, it answers a vendor host from the recorded capture when no override is given, and it reuses the last recorded answer when it runs past the list. The adaptation is a runner-local route handler, or a small opt-in flag on the helper, that:

1. Treats vendor hostnames as logical intercepted hosts. They are answered locally and never reach a real network. This is separate from actual external egress, which the process-tree control of section 4 denies.
2. Answers an intercepted vendor request only from the fixed, finite response matrix of section 12.4c, shared by both arms. Never from the recorded capture, never from the last recorded answer, never with a default 204. A request the matrix does not classify aborts before any answer is chosen.
3. Aborts any other host and marks the sample invalid and the run failed.
4. In strict mode the default answers are unreachable by construction: no branch fulfils an unknown host with a 204, no branch reads the recorded capture or its last answer, and the route handler ends in an abort. A request the handler did not expect is aborted, recorded and fails the sample.
5. Records every request before answering: method, host, path, a body digest, whether it was intercepted, aborted or answered, and the order.
6. Keeps `boot: false` for the stock arm. For the library arm it does not pre-boot (section 12.2).

The helper change stays opt-in so existing tests keep their behaviour. A smaller alternative is a copy of the route logic inside the runner file, with no helper change. Either is a phase A decision under the runner DoR.

### 12.4c Fixed synthetic response matrix (both arms)

One finite table, first match wins, classified by behaviour (method, path suffix and what the body contains), never by request index. It applies on the logical vendor host `edge.adobedc.net` only. Rows come from source or from frozen fixture evidence. The frozen `s10-base` capture records exactly: a `POST` to `/ee/v1/privacy/set-consent` (200), a `POST` to `/ee/<region>/v1/interact` (200) and `POST`s to `/ee/<region>/v1/collect` (204, resource type `ping`). The retained smoke script adds a non-POST row.

| # | Request kind | Match | Answer |
|---|---|---|---|
| 1 | Consent | `POST`, path ends `/privacy/set-consent` | 200, fixed request id, one `state:store` handle carrying the synthetic consent cookie `general=in` |
| 2 | Offer interact | `POST`, path ends `/v1/interact`, body parses as JSON and its structure carries a `propositionFetch` query (the `events[].query.personalization` path the product emits) whose `decisionScopes` are exactly the owned frozen decision scope, once, or that scope plus `__view__`, once (order-independent, regardless of arm); at most one such offer query per sample | 200, fixed request id, one `personalization:decisions` handle with the synthetic offer |
| 3 | Non-offer interact | `POST`, path ends `/v1/interact`, body parses as JSON and carries no personalization query at all (page view, display, link event) | 200, fixed request id, empty `handle` |
| 4 | Collect or beacon | `POST`, path ends `/v1/collect` | explicit matched 204, as the capture recorded. This is a matrix row, not a fallback |
| 5 | CORS preflight | `OPTIONS`, only for the path of a listed `POST` row (1 to 4), with `Access-Control-Request-Method: POST` and request headers inside the allowed set below | explicit matched 204 with the common header set below |

Classification rules. The set of scopes must be the owned scope alone or the owned scope plus `__view__`, each listed once. Whether `__view__` is present is recorded per arm as the section 6 default-scope observation. The body is not normalized and the record does not call a difference between arms acceptable. A missing owned scope, a duplicate, a wrong or unknown scope, and any other scope abort. A body that does not parse, or that carries a malformed personalization query or a second query, is not row 3. It matches no row and aborts. Only a body with no personalization query at all reaches row 3. An `OPTIONS` for any other path, method or header aborts. Row 1 answers the consent request the product sends, so it shows locally supported consent only. Revocation and failure behavior is not covered by any row here and stays a 070-01 control to be proved later. No row waives it.

Common header set. Every matched vendor response (rows 1 to 5, including the 204s) carries the same fixed headers, attached by the matrix and never by the page:

- `access-control-allow-origin`: the exact approved fixture origin, and only that. A request from any other origin, or with none, aborts. No wildcard and no echo of an arbitrary origin.
- `access-control-allow-credentials`: `true`, because the product sends credentialed cross-origin requests.
- `access-control-allow-methods`: `POST, OPTIONS`.
- `access-control-allow-headers`: the explicit list of request headers the product sends (frozen from source when authoring), no `*`. A preflight asking for anything else aborts.
- `content-type: application/json` on the 200 JSON responses only. The 204s carry no body and no content type.
- `vary: origin`.

The retained smoke script attached one such header object to every answer, preflight and POST alike (lines 41 to 42, digest `2eff23d3…41fb`). That script echoed the request origin or `*`, allowed `*` headers and allowed `GET`. This card is stricter on purpose and the smoke does not prove it.

A missing or malformed harness response (header set absent, wrong origin value, bad JSON body) is harness-invalid. It stops the run and is never scored as a product negative.

Not in the matrix, because neither source nor the frozen fixture names them for this journey: a standalone identity request and any `GET`. They abort. A `POST` whose path or body the table cannot classify, a second offer query in one sample, an unparseable body and every other host also abort before any answer is chosen. If a later source reading shows the real journey needs another row, that is a recorded stop and a frame-review change, not a runtime addition.

Whether this finite matrix is adequate for the full journey (consent, query, offer, page view, display, link event, revocation, failure) is not proven. It is a named assumption. A real request outside it stops the run and is recorded. It grants nothing and is not acceptance.

SDK-free attestation: the strict handler, the host policy and the evidence record are unit-tested against stubbed request objects. No pinned SDK file, Chromium or network is loaded. The tests show the abort and no-fallback rules by construction.

### 12.5 Pre-Chrome checks, in order

Section 5 items 1 to 8 stand. This list makes them exact. All must pass before any browser process starts.

1. The named egress control is present and reports itself active for the process tree. Absent means stop.
2. The working tree is clean and the runner revision is recorded.
3. The three pinned files exist and match their hashes.
4. The `s10-base` fixture matches the digest in the [contained adopter smoke](../../delivery/remaining-frontier.md#contained-adopter-smoke).
5. The library bundle is built from committed source and its hash is recorded. Toolchain versions are recorded and compared with the release lock. A mismatch is a deviation and stops formal use.
6. No proxy variable is set and no download path is reachable from the runner.
7. The synthetic offer, identity and consent values carry the synthetic label.
8. The expected host set is the page origin, the loopback server and the logical vendor hosts that section 12.4b item 1 intercepts and answers locally. Those intercepted hosts never reach a real network. Any other host, at any time, aborts the run and fails it.

### 12.6 SDK-free negative test matrix

These run without Chromium, the SDK or the network, against stubbed inputs. They show the checks fail closed.

| Case | Expected |
|---|---|
| A pinned file has a wrong hash | `loadPins` throws before launch |
| A pinned file is missing | throws, no download attempted |
| Environment path unset | throws |
| Egress control absent or reports inactive | stop before launch |
| Proxy variable set | stop |
| Working tree dirty | stop |
| Fixture digest differs | stop |
| Offer or identity lacks the synthetic label | stop |
| Request to a host outside the expected set (stubbed) | aborted, sample invalid, run stops, no retry |
| Vendor-host request the matrix cannot classify (unknown path, `GET`, identity, unparseable body, second offer query) | aborted before any answer, sample invalid, run stops |
| One request per matrix row of section 12.4c, both arms | the row's answer, never a recorded or default one |
| Matrix rows are the only 204 source | a 204 appears only from rows 4 and 5 |
| Exact header policy asserted on every row (1 to 5) | the common header set of section 12.4c, exactly |
| Foreign origin, missing origin, wildcard or non-listed preflight header or method | aborted, no answer |
| `OPTIONS` for a path no `POST` row lists | aborted |
| Malformed JSON, wrong-scope or malformed `propositionFetch` | aborted, never falls through to row 3 |
| Offer query with the owned scope only; with the owned scope plus `__view__` (both orders) | admitted once, row 2 answer, `__view__` presence recorded, body not normalized |
| Offer query with a missing owned scope, a duplicate scope, an unknown scope or `__view__` alone | aborted |
| Missing or malformed harness response or header set | harness-invalid, not a product negative |
| Library arm config carries a handle, `AIRLOCK_BOOT` or an extra `airlock` key | stop before launch |
| Stock arm loads disagree on placement, or library arm loads disagree | recorded and stopped |
| A second sample would follow an invalid one | not started |
| Stock and library disagree on display packaging outside predicate 2 | recorded and stopped |

### 12.7 Clean admission path

1. A runner slice is written under its own spec with a real DoR. This card and the 070-01 slice are not that slice.
2. Phase A authoring happens under that DoR and is reviewed independently.
3. The owner checks the 070-01 DoR items for the freeze and live access, or leaves them open.
4. A separate grant names the verified containment, the locked toolchain and the one preflight run of 5 and 5. Without it nothing opens Chromium.
5. The performance experiment waits for approved bands and the freeze rungs.

Steps 1 and 2 are complete for [070-03](slice-03-offline-preflight-runner.md).
That closes runner authoring only. Steps 3 to 5 are separate.

### 12.8 Strongest open prerequisite

A matched, locked toolchain (Chromium and esbuild at the release lock) inside a verified containment. The smoke ran on cached tools that differ from the lock, so no existing run can stand as formal evidence.

### 12.9 Input provenance handoff

**Fixture checked without the SDK or browser.** On clean revision
`59a6e91a3a595e1541a4be8f8df84e37c9693b54`, the committed
`test/fixtures/adobe-capture/s10-base.json` (blob `b9edf9e823822f1d38061048656f24e172916a75`)
matched disk and the frozen SHA-256
`344fb5517e3a5a371e15598c5821b76ff1f67c8b33f7c60bca2c75df9b15a12d`.
The first probe passed the full JSON object as `manifest` and failed the shape
check. The corrected probe took `.manifest` from the same hashed bytes and
returned a `1280 × 800` viewport and screen, with locale `en-US`.

For formal execution, get the bytes with `git show <admitted-commit>:test/fixtures/adobe-capture/s10-base.json`.
Hash the whole file, parse those same bytes, and pass
`{ sha256: digest, manifest: parsed.manifest }` to the runner. Do not hash the
extracted object or feed the recorded URL or responses to the browser. The
runner uses the approved loopback origin and the synthetic matrix.

To check the checkout and fixture in advance, run
`node rig/adobe-demo-preflight-check.mjs --expect-commit <full-commit-id>`
from the root of that checkout on macOS or Linux with Git 2.36 or newer.
Use the intended commit ID from the delivery record. The command emits one
JSON receipt with `launchAuthority: false`. `tree-dirty` can include files
hidden by global Git ignores. Move unrelated files outside the checkout or
exclude expected local logs in the checkout's repository-local exclude file.
The check ignores Git replacement refs and disables Git transports. It
doesn't read the pinned SDK files, open Chromium or run the build.

The checked fixture does not establish the rest of the launch inputs. The
operator must take the Git revision and cleanliness from the actual checkout,
use the frozen pins against the retained files, and build `BUILD_PLAN` from the
admitted commit. The expected library and worker digests must come from a
separate reference build of the same commit and plan with the locked toolchain.
Do not construct the lock from the outputs it is meant to check. Record the
commit, plan digest, tool versions and both artifact digests. Stop if any input
is missing or disagrees.

The current blocker is an environment with verified process-tree isolation,
local IPC and the exact Chromium `151.0.7922.34` and esbuild `0.28.1`.
Provision that environment and bind the real build inputs before seeking the
separate section 8 grant for one ten-load run. The fixture check did not open
Chromium, load pinned SDK assets, run the journey or earn acceptance credit.
