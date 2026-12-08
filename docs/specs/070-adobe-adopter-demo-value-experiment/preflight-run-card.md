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
