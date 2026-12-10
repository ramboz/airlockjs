# Remaining frontier: what is ready and what is gated

> Readiness and evidence receipt. The initial static read used `0d5e8ff9`; later isolated checks name
> their own revisions below. This is not a stock acceptance record.

Built on the [gap register](gap-register.md) (proof groups (a) to (e), closure batches 1 to 6, FT-4) and the
[status](status.md). It does not rebuild the inventory. Before this pass, three reviewed fixes were already settled
([071-02](../specs/071-alloy-full-parity-completion/slice-02-first-shared-gap-closure.md),
[071-04](../specs/071-alloy-full-parity-completion/slice-04-device-orientation-fallback.md),
[071-05](../specs/071-alloy-full-parity-completion/slice-05-egress-diagnostic-isolation.md)), the
[071-03](../specs/071-alloy-full-parity-completion/slice-03-config-forwarding-proof.md) characterization, the NET-01
residual screen and the real-page viewport hold. The SR-17 contract lane is separate.

A source-backed change is judged on the pinned source and a hermetic regression. A recorded stock comparison is
separate evidence and is **not** a readiness gate for implementation; it only advances acceptance.

## Implemented from this pass

**WIRE-01 / SR-30.3: a selected, retained environment group gives the hook `type: "browser"`.**

Implementation and independent review are complete; the stock comparison is not.

| Field | Value |
|---|---|
| Pinned source | `components/Context/injectEnvironment.js`: the environment object is created as `{ type: "browser" }` and `browserDetails` is added only for non-negative integer dimensions, so `type` is present whatever the dimensions are. |
| Before and after | The hook used to get no environment when the selected, governed snapshot was present but empty. It now gets the stock browser label in that case, without restoring an absent or excluded group. |
| Scope shipped | The existing EDS projection changed; collection, denylist and chamber behavior did not. Untouched generated context is still removed before dispatch. |
| Owned paths | `adapters/eds/before-event-send.js` and the existing `test/adobe-069-01-handle-results.test.js`, which now covers the no-dimension projection as well. |
| Red then green | A present empty record gives the hook `environment` equal to `{ type: "browser" }`; a missing record or an excluded group still gives no environment. The untouched label does not leave the hook. See 071-06. |
| Selector | `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-069-01-handle-results.test.js test/stock-context.test.js` (the manifest's offline form; no browser, SDK or network). |
| Evidence class | Source-backed and hermetic. No recording exists or is needed to implement it. Stock credit stays zero, and the register disposition stays implemented-but-unverified. |
| Placement | [071-06](../specs/071-alloy-full-parity-completion/slice-06-hook-environment-projection.md) owns the EDS hook projection only. The parent WIRE-01 placement and shared core collector are unchanged. |

## Closure batches 1 to 6

| Batch | Already done (proof) | Ready now | Gate for the rest | Revisit trigger |
|---|---|---|---|---|
| 1 `shared-gap-1` | Viewport zero, orientation, C7 diagnostic isolation and the EDS browser label are implemented, unverified. WIRE-05 / SR-36 has retained recorded lineage, not current acceptance. NET-01 residuals screened; S-05 adapter control completed. | No further bounded implementation established. | WIRE-03 client hints would change governed collection or bridge behavior; missing recorded values are a separate proof gap. STORE-01 getTld mirror: parity needs a two-arm real-browser comparison. The consent-retry carry lacks a concrete isolated failure; the report puts post-settlement retry outside the current guarantee. HND-01, WIRE-02, WIRE-04: recorded-only or browser-set, no failing behavior established. | Approved collection contract; fresh browser grant; an isolated consent-retry case within the existing contract. |
| 2 `shared-gap-2` | None as acceptance. CMD-04, CMD-10, CMD-12, PERS-01 and AUD-01 are differential or source-derived. | Nothing isolated to one layer. | [ADR-0063](../decisions/adr-0063-host-command-entry.md) explicitly keeps CMD-11 rig-only. PERS-01 needs an isolated failing case within the approved renderer contract. AUD-01 pixels do not leave the chamber. | Explicit reconsideration of ADR-0063, an approved pixel capability, or an isolated PERS-01 case. |
| 3 `shared-gap-3` | 071-03 located the configuration drop; the three settings are not forwarded. | Nothing. | A function-value contract decision (CB-01 to CB-03, 069-04); a data-expression design or an owner disposition. | The decision lands; the SR-17 lane is its own thread. |
| 4 `shared-gap-4` | [SR-17 tracker characterization](../specs/071-alloy-full-parity-completion/function-value-contract-options.md#sr-17-tracker-helpers-characterization-against-the-option-split) and its follow-on manager/cache read independently reviewed; no product acceptance. | No implementation admitted. | MED-01, PUSH-01, CONV-01, STRM-01, ADV-01: approved contracts and, where noted, the ADR-0066 streaming question. SR-17 needs a choice about synchronous tracker state and late reads. | Implementation contract approved; recorded comparisons still separate. |
| 5 `shared-gap-5` | Contained S11 day-2 replay passed on the local toolchain; it is not a day-1/day-2 drift comparison. S12 is a partial reference. S13's fixture test checks equal field paths on the one body-bearing response pair. | No further fixture-only claim established. | S11 has no release-applicable replay receipt; S12 has no full input. Live-only A-11, A-13 and DS-12 stay required and open. | Qualifying input or a separate grant for the remaining proof. |
| 6 `coordinator` | The upstream source and bundle digests were verified at intake. No applicable release build or live result was compared. | No final release re-verification can start on a candidate that is not yet cut. | A-11, A-13 and DS-12 need fresh live authority. The 16 applicability candidates need the final source/build identity and qualifying evidence on that build. | A release candidate with the required evidence or a separate live grant. |

## Proof groups (a) to (e)

| Group | Already done | Ready now | Gate for the rest | Revisit trigger |
|---|---|---|---|---|
| (a) T-CFG, E-05, E-07 | 071-03 located the configuration drop. Contained stock runs characterized the `edgeConfigId` alias and synchronous validation rejection. The separate `sendEvent.datasetId` option now reaches the SDK command under a narrow owner decision. | No paired config-forwarding case is admitted. | Positive T-CFG needs a separately admitted forwarding change. E-07 needs a rejection after stock stores the configure promise; its attempt cap is spent. | Admit a separate configuration change. No E-07 retry. |
| (b) RT-ORDER, E-14, E-19.x, S-14 | Contained synthetic comparison covered fallback, one `Retry-After` delay, pending send release and the three unchanged URL results. | No separate Airlock implementation target identified. | Cross-component hook order still lacks comparable instrumentation; not all retry cases or warning surfaces were checked. | Comparable hook fixture or release-applicable recorded evidence. |
| (c) S-05, S-07 | S-05: [fake-jar control](../../test/eds-boot-alloy.test.js) and contained stock/Airlock real-browser cleanup. S-07: contained two-load synthetic persistence passed on both arms. | No further applicable fixture case selected. | S-05 still lacks chamber mirror timing and release applicability; S-07 still lacks applicable recorded evidence. | A targeted mirror observation or release-applicable input. |
| (d) S-17 | None. | No known adapter path for stock in-app iframe insertion. | The existing personalization seam does not establish an approved in-app iframe action. Do not equate generic DOM rendering with the stock action. | Identify an existing approved action or decide the renderer capability boundary; then scope its DOM proof. |
| (e) E-28.x, E-30, E-32, S-20, S-21, S-22 | SR-17 tracker behavior has static evidence, not timer proof. | S-22 has fake-clock assertions on paper, not a reachable Airlock path. | E-28.x needs the Push contract; E-30 and E-32 need the conversation transport; S-20 needs a tracker contract; S-21 needs STRM-01. S-22 belongs to ADV-01, which is not exposed by `bootAlloy`. The local-fixture grant did not admit activation or any of these missing Airlock paths. | Applicable contract and a comparable fixture. |

## What this changes and does not change

- This receipt changes no count, denominator, evidence class or acceptance gate. The numerator stays zero; slice lifecycle is tracked in the spec board.
- Recorded real-tag evidence is still the acceptance route for each batch row; the viewport hold is unchanged.
- The contained checks below ran the browser, SDK and Airlock with local inputs only. No new capture, live work or demo measurement was run.

**S-05 control receipt:** independent source review passed and
`AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js` passed all 67 tests
on integrated `3b05130e`. No production change or parity credit.

**S13 reference receipt:** `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-compat-report.test.js -t 'S-13 egress pair'`
passed both checks. The matching interact response has 26 field paths per capture; the page GET
has no recorded body. The check does not compare field values or array cardinality. The unfiltered
suite still rejects the historical Adobe-path measurement because its measured source files differ
from the current tree. The same two tests failed before the S13 change. No evidence gate was changed.

## Contained local-fixture verification (2026-12-08)

The offline grant covered local-fixture comparisons, including the bounded
adopter smoke below. The earlier macOS profile-socket failure still stands.
The grant did not lift the real-page viewport hold or admit live calls,
deployment, activation, or demo measurement.

**Boundary:** Docker Engine 28.5.1, Linux amd64 image
`sha256:fc91d4eb11e53b9534e67bcfacf446c641f54de99e55fce2dcc65cdf84e288ae`.
Each actual run used `--pull=never --network none --cap-drop ALL
--security-opt no-new-privileges --read-only` with read-only inputs and temporary
profile storage. No host socket or proxy was mounted. Before Node loaded Alloy,
the same container had no active non-loopback interface or IP routes; a child
process got `ENETUNREACH` on IPv4 and IPv6 TCP and UDP. Chromium loaded a served
loopback fixture and failed numeric non-loopback navigations on both families.
Page routing served the comparison fixtures, not the containment boundary.

**Identities:** Airlock `e5797842c55c98ed42fc7ca1fbf91590559cbbe3`
(tree `f368f6cf2cb163dc811d45975a1e72505bb1914d`); Alloy 2.31.1 bundle SHA-256
`7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
Node 22.23.5 and Playwright 1.62.1; cached Chromium 157.0.8103.38 and esbuild 0.27.7
substituted for the locked Chromium 151.0.7922.34 and esbuild 0.28.1. Adapter and
rig worker SHA-256 values were respectively
`a6d432f3197e46dfe82f9ab4ad0450a7657c37dad3edfbc86d832992cc1133c0` and
`ca06e2734d5714e6f2b9fb26fac250e4f0cc381f950e5b2331d897e18e3c1687`.
These are local observations, not the release oracle.

The coordinator ran isolated `node /check.mjs` with modes `storage`, `transport`,
`transport pending-release`, `config`, and `config failed-config` (and without a
mode for the initial cases) over the existing [`replayFixture`](../../rig/adobe-b1-replay.mjs) harness after
the boundary probe. The links below identify corresponding prior cases, not
Vitest commands run in the container. Two-arm probes used synthetic or empty
initial state; raw response contents and token values were not logged.

| Case | Input (fixture SHA-256) | Result and limit |
|---|---|---|
| S11 day-2 recorded replay ([B2](../../test/adobe-b2-egress.test.js)) | `s11-s1` `820ffb1e9374025f467a6172a3f29fa7fa7197893b7da1907ce1df83fd15e2cf`; `s11-s3` `1c0441104514a417c8beec741829604fd374ee47bbba4404afae4a7a9c5fee4a` | Both matched endpoint, request body under the existing generated-field rules, fetch init, selected browser headers and the `x-adobe-edge` response header. Replay only, not day-one drift. |
| Consent refusal ([064-34](../../test/adobe-064-34-consent-refusal-chromium.test.js)) | `s4-base` `6e7a48fac2fa7c1a6504162e6f65be39f0a79051abefc5e27e03b595f75db4ce`; synthetic response | Both arms fulfilled the single refusal and the two same-tick refusals, emitting the expected bodies in order. Does not resolve broader consent-retry behavior. |
| S-07 Assurance persistence ([064-27](../../test/adobe-storage-grant.test.js)); S-05 apex cleanup | `s1-base` `e4da26251b69efe5fb72da4ba3ac5d8856701f8ab414c3a677c6a8c1a5515019`; synthetic session, cookies, responses and apex hostname | Both arms stored and reused their own generated client ID over two loads. On `a.b.example.com`, both wrote and expired the `example.com` probe and left no probe cookie; Airlock first tried `com`, stock did not. No chamber mirror timing or broad browser-policy conclusion. |
| E-14 and S-14 transport | Same `s1-base`; intercepted abort or synthetic 503 with `Retry-After: 1` | Both switched from demdex to the edge host after an aborted interact. Both retried the 503 once on the same host and received a 200; observed request gaps were 983 ms stock and 1,080 ms Airlock. One case per rule, not timer equivalence. |
| E-19 consent and identity | Same `s1-base`; synthetic successful consent state and 400 identity response | After pending consent, each arm sent one queued interact after the grant. `appendIdentityToUrl` returned the input URL while pending, after decline and after a failed identity fetch; only the last case dispatched identity. Warnings were not asserted. |
| E-05 and E-07 stock configuration | Same `s1-base`; synthetic typed config and response | Legacy-only `edgeConfigId` and equal old/new fields warned and chose the expected `configId`; conflicting fields rejected without an interact. `datasetId` was not exercised. E-07 did not pass: the invalid config and subsequent `getLibraryInfo` both rejected. This exercises synchronous validation; the registered pending-promise branch needs a rejection after stock stores the configure promise. The successful control resolved normally. |

Preserved failures: the first replay container could not mount a script inside
the read-only source tree; the second could not resolve Playwright's ESM
dependency; the third lacked the staged consent driver and `web-vitals`.
The succeeding run mounted the script separately and used local packages and
committed source. Storage preparation hit an archive pipe exit and shell syntax
error before the fixture hash check and successful run. Pending-consent release
initially timed out with an empty synthetic consent response. The targeted
retry passed using the [existing grounding rig](../../rig/alloy-consent-pending.mjs)
pattern: a synthetic `state:store` consent handle. No download or weakened
control was used to recover. E-07 stopped after three attempts; the last
distinguished the rejected command from an unsettled command. No result was
reclassified as a pass.

### Contained adopter smoke

The [069-05 eager/lazy display pattern](../../test/adobe-b5-martech.test.js)
ran once per arm on `c99005edcefbff6dff9dfc7b1e2da131a1c5da60` (tree
`18595999265d15b59418dfbd3b2c5b142ef1e920`). The same Linux image and
tool versions above were used. In each container the SDK-free boundary probe
passed before `timeout 100 node /smoke.mjs`. The script used the existing replay
and library bundling helpers with empty starting state and a synthetic consent
answer and `setHtml` offer. All three pinned input hashes were checked before
loading the SDK.

Both arms fetched the offer once, rendered it, emitted one page view and
reported one display for that offer. Stock sent a separate
`decisioning.propositionDisplay` event. Airlock carried the display on
`web.webpagedetails.pageViews` and did not publish `window.alloy`. The first
attempt failed at the immediate stock DOM assertion and did not reach Airlock.
The second used a bounded DOM wait in both arms. Both receipts were kept.

| Input or artifact | Identity |
|---|---|
| `s10-base` fixture | SHA-256 `344fb5517e3a5a371e15598c5821b76ff1f67c8b33f7c60bca2c75df9b15a12d` |
| Stock martech `index.js` at `1aa3dee3c4791636efa9ad2994342f861c8e149b` | SHA-256 `e26eeb5ff4b54355e7170c4d7556bfc5d6198a2bbbf32525b62301367c2a032f` |
| ACDL `acdl.min.js` | SHA-256 `c8d3a94761576569086cdc65e2bd9bbcfa6ccbf73fe1adf0709f815c684b778c` |
| Pinned Alloy, adapter and rig worker | Same SHA-256 values as the comparisons above |
| Airlock martech library bundle | SHA-256 `2dfc01707372d12c33588df034d05dfa31579790ffccab45ccec8b898cb2cb88` |
| Boundary probe and passing smoke entry | SHA-256 `e6c7d92ad01355bb4b33468ad115b505e2650c53c121646932e038962e1ed161`, `2eff23d3ef6d03b32ea46ede91eef11e15f7fdd098bafd1e3ee0d52e9f5441fb` |

The locked Chromium 151.0.7922.34 and esbuild 0.28.1 are installed on macOS,
where containment is unverified after the profile-socket failure. The three
cached Linux images checked had Chromium 157, 148, or 127 and esbuild 0.27.7
or 0.21.5. The inspected npm cache had no Linux esbuild 0.28.1 tarball.
No matched toolchain was found in the checked containment options. Nothing
was downloaded.

The smoke establishes a local functional path on the cached toolchain. It
does not establish wire equivalence, timing, real vendor behavior or release
acceptance. The separate [070 run card](../specs/070-adobe-adopter-demo-value-experiment/preflight-run-card.md)
still needs a frozen journey and procedures, an admitted and reviewed runner,
and scope for the formal ten-load run. The later value experiment also needs
approved bands and real vendor confirmation.

### Contained stock datasetId check

The pinned stock SDK treats `sendEvent.datasetId` differently from
`configure.edgeConfigId`. With debug logging enabled, a non-empty dataset ID
warns and maps into `meta.configOverrides.com_adobe_experience_platform.datasets.event.datasetId`.
When the explicit event override set a different ID, the deprecated input won
and the Analytics override alongside it survived. An empty string mapped
nothing and did not warn. A number rejected without a request. The four calls
produced three local fixture requests and two deprecation warnings. No Airlock
comparison was run: [069-03 AC6](../specs/069-airlock-martech-library/slice-03-martech-library.md)
already specifies the diagnostic and drop under the config pin.

The coordinator ran `timeout 100 node /dataset.mjs` after the SDK-free boundary
probe passed in the same `--network none` container above. Inputs were
Airlock `43a7690630ffb54740a87f69a540ff07311b9d5c` (tree
`10defa03e14de4c3eb87b0349533eeb16d89f9a4`), the same pinned Alloy bundle and
empty-state `s1-base` fixture, with synthetic responses on Chromium 157.0.8103.38.
Script SHA-256: `c31eeab2cab8ed88cb4209873938f7e541718941e0e7625461e6f541f776187d`.
This corrects the register's route attribution. It adds no required outcome,
does not reopen E-07 and earns no release credit.

**Later decision:** The [dataset option decision](campaign-manifest.md#items)
replaces that drop for `sendEvent.datasetId` only. The implementation has
SDK-free command-boundary evidence. General overrides are still dropped and
there is no accepted Airlock wire comparison.

### Contained stock click-filter check

Pinned stock accepted `clickCollection.filterClickProperties` without invoking
it in this fixture. A trusted click sent the original link name. The deprecated
`onBeforeLinkClickSend` ran when it was the only active filter, and its mutation
reached the wire. With both active filters configured, only `filterClickDetails`
ran: its in-place mutation reached the wire and the returned replacement object
did not. Returning `false` from the modern filter suppressed the click request.
An independent control event dispatched in each case.

The coordinator ran `timeout 100 node /click.mjs` after the SDK-free boundary
probe passed in the same container configuration. Inputs: `a9b6cf5445ddd96b7e2ecb592b87e1f797e42862`
(tree `794db570a31553188a3b6657d4aa33dc5b5aaf6a`), the same pinned Alloy bundle and
empty-state `s1-base` fixture, with synthetic responses on Chromium 157.0.8103.38.
Script SHA-256: `0d0d9df1334b44f9cbf417b24a11ebdd89f34c4fbd04201712d7036d270fab54`.
This is a stock-only SR-22/SR-23 characterization with grouping disabled.
It does not prove that `filterClickProperties` is unused on every path or
approve an Airlock implementation or exclusion.

## Chromium 157 candidate qualification (2026-12-09)

Under the Chromium 157 owner decision, fresh comparisons may use the cached
Chromium 157 toolchain. Chromium 151 stays unverified. Earlier receipts above
keep their own identities and are not relabeled. Local synthetic evidence only:
no live call, capture, demo measurement or viewport work, and no release credit.

**Candidate build (host):** `ba52a6b07b60ebe00c04e1366b51585b338399f5`
(tree `9bae2649c0460d8f6ac5f334a9c923f8b67b23bd`, from `git archive`). Built SDK-free with the pinned host
esbuild 0.28.1. The built adapter is
`14c3c9b825a1ce31167c686d69cb0c4bd538e350decbc4a107c95ea243552934` and the
chamber worker is `ae59d4ceaa4c11a34e2acc6c942b367778a6de710a1e1f0e2fb718cae656901a`.
The outputs were set read-only and mounted at `/host`.

**Execution:** same image, flags and boundary probe as the 2026-12-08 section.
The run used Node 22.23.5, Chromium 157.0.8103.38 and the same Alloy 2.31.1
bundle (`7dd09409…da32e8`). In every container the order was the same: probe,
then an asserting byte-match gate, then the check. The gate script is SHA-256
`60361f6e7cb351d6a75d1d97f2e8384715a432caf2039496a242cf2e7f2a1c64`. It
compared the container's `buildArtifacts()` output from esbuild 0.27.7 with the
host outputs and exited non-zero on any difference. The SDK loaded only after
both passed. Every run matched both hashes, so the exercised artifacts are the
host-built candidate.

| Check | Result |
|---|---|
| Existing `offline-fixture-check.mjs` (unchanged, `65bd0044…dde2`), no mode | PASS: S11 day-2 replay (`s11-s1`, `s11-s3`), single and same-tick consent refusal. |
| Same, `storage` | PASS: S-07 two-load persistence, S-05 apex cleanup. |
| Same, `transport pending-release` | PASS: E-19.1. |
| Same, `transport` | PASS: E-14 and the three E-19 `appendIdentityToUrl` cases. **FAIL S-14:** the Airlock retry gap was 742 ms against a threshold of at least 950 ms. Stock's gap was 1,123 ms. |
| Narrow per-case grouping pair (`s4-base`; existing `replayFixture` and `diffBodies`; strict body equality) | PASS G-1 to G-5 (attempt 5). |

**S-14 diagnosis:**
- This is a check limitation, not a product defect. The synthetic 503 sends
  `Retry-After` without `Access-Control-Expose-Headers`, so neither arm's
  cross-origin fetch can read it.
- Both arms therefore fall back to stock's default delay: 1,000 ms ± 30%
  jitter on the first retry, i.e. 700–1,300 ms. Both observed gaps are inside
  that range.
- Separating the two arms requires editing the check's response. Harness
  changes remain paused, so the case stays failed and was not re-run. The
  2026-12-08 pass stays as recorded.

**Grouping cases** (`eventGroupingEnabled: true`, matching stock
configuration):
- **G-1:** a saved internal link merges into the next page view (071-08 AC2, AC5).
- **G-2:** a Target click item sends a Target-only interact now. The link is
  recalled on the next page view (071-08 AC4, AC5; 064-25 AC1).
- **G-3:** a sent-now exit link clears the saved internal link (071-08 AC3).
- **G-4:** an `onclick` element recalls link plus activity-map data. Stock
  treats it as a same-host link at the page URL (071-08 AC5, 071-09 AC4).
- **G-5:** the saved link survives a same-tab reload with
  `sessionStorageEnabled` (071-10 AC2, AC3).

**Grouping attempts:**
- Attempt 1 failed because the stock arm omitted `renderDecisions` on its
  second send.
- Attempts 3 and 4 failed on the check's own expectations, not on a stock and
  Airlock difference:
  - Stock does not treat `<button type=button>` as clickable.
  - The first G-4 expected map-only data, but stock recalls link data for an
    `onclick` element.
  - The G-5 stock arm re-ran without the grouping configuration after the reload.
- No assertion was relaxed. Each fix aligned the case with pinned stock, and
  strict equality was kept throughout.

**Session-preserved script SHA-256 values:**
- Runner: `645b1772c994da4440e5012f7991000ee474dc6525e9072f39a82c4d20beb760`.
- Passing grouping check: `eefb16648080dc25c2ce6a6b6af22c6eb9952037df9074176980ce86570e7bcd`.
- Logs:
  - Fixture: `c3bc3f9afb89113dfd073fdbc3f48681148aa754a05a7a00baa58091ca13f22d`.
  - Storage: `4113e7f03afff6fbaeb3d733cccd91332aa7c5c36113c6db649beb29ede950c3`.
  - Pending-release: `820d88ae204b9c43ece79656c301c1d8d696a652b536e4bc0924da23ac3a4d4e`.
  - Transport: `357db38290c35e277c63913eb52ce2e6c6aaa98831355cadd9e1e58128324ebd`.
  - Grouping attempt 5: `f8cd0e6e6251b8f9d82b256b7beb8904de327e8a8e71923fbed1cdfba25ecd7e`.

**ADR-0039 classification:**
- These cases have real SDK and chamber dispatch, strict request comparison and
  consent refusal controls on a fixed candidate build.
- The evidence is local and synthetic. It is not live and is not batch-6
  release re-verification.
- Passing a first set of cases is not full parity. No count, denominator or
  gate changes.
- Open items: S-14 needs a harness change, and E-07 remains stopped.

### Chromium 157 follow-through (2026-12-09)

Same candidate (`ba52a6b0`), browser 157.0.8103.38, Alloy `7dd09409…32e8`,
containment and pre-SDK byte match as above. These entries add to the section
above and leave its rows and failures unchanged.

**Correction to the open item above:** the S-14 corrected-input case did not
need a harness change. The existing `replayFixture` `respond` input carries
response headers. The original S-14 failure stays recorded as it was.

**Build and gate (v2):**
- The pinned host esbuild 0.28.1 also built the martech bundle:
  `4afeb56330933fadfac56b960f3a22fd508ff223b46194b8c1c4358aa42d6960`.
- The rebuilt adapter and worker hashes reproduced exactly.
- Gate v2 (`bba157ed19ade03fc437d00e469eb8bb2fcb4835a5511ecdc6544bb8b1957857`)
  also asserts that the container's `buildMartechLibrary()` output equals the
  mounted host output, before any SDK load.
- Runner v2: `b2eee7d37a53523c383283baf4a1b97245b6d7fb7330ba0c6b5f9b272686b914`.
- Inputs: `index.js` `e26eeb5f…032f`, `acdl.min.js` `c8d3a947…778c`.

**069-05 adopter smoke: PASS on attempt 1.**
- Ran the existing `offline-adopter-smoke.mjs` unchanged (`2eff23d3…41fb`).
- Fixture s10: `344fb551…a12d`. Martech commit: `1aa3dee3c4791636efa9ad2994342f861c8e149b`.
- Both arms showed 1 offer, rendered, 1 display and 1 page view.
- Stock exposes `window.alloy`. Airlock does not, and carries its display on the
  page-view event.
- Log: `372080ca653e0496d78d2d48bf1c7ae99a25badc773f49a3b40fe31681b1be52`.
- This is not 070 demo acceptance.

**S-14c corrected-input Retry-After: PASS on attempt 1.**
- A separate check (`13772c003c0cc028532ff5b5de6473214e94dab39383d69d3e5bd829f8a77e3b`).
- Its one input change: the synthetic 503 also sends
  `access-control-expose-headers: retry-after`, identically on both arms.
- Same ≥950 ms assertion, one run per arm, no sampling.
- Measured delay: stock 1,024 ms, Airlock 1,030 ms.
- Log: `f6e16166399e672023a6af7c61c731bc56b8fc5acb740c74027493e1dcb943a1`.

**G-6/G-7 071-09 map-only grouping: PASS on attempt 1.**
- A separate check (`93fdf02fe0e10f57604b67da227015d71b6990cb186664bde62d9c648f725e75`).
  G-4 stays classified as link plus activity-map recall.
- Both arms use the same modern `filterClickDetails`, which deletes `linkType`
  and `linkUrl` and keeps `linkName`.
  - It is configured through the existing `headHtml` page input, as adopter
    page code would do.
  - This is needed because `bootOptions` is serialized as JSON and cannot carry
    a function. No rig change.
- G-6, internal link: no click event is sent. The next page view recalls only
  `activitymap {page, link, region, pageIDType}`, with no `webInteraction`.
- G-7, Target click item:
  - Exactly one immediate `propositionInteract`, without `webInteraction`.
  - The same data-only recall afterward.
- Strict body equality on both cases.
- Log: `f61a608e501134454d2311dd05b46227170b18993b4e042e6fc30668ece527b7`.
- An assertion was fixed before the first run, because the data path had been
  guessed. It now uses G-4's established `activitymap` match.

**Grouping attempt ledger:** `10d9105c06a22c4069a43592a67ea65f618a8054fad2a502f5efe896f53bbad5`.
The three-non-improving stop was not reached.

**Classification:** these results are local and synthetic. They are not live
evidence, not batch-6 release verification and not a Chromium 151 claim. Full
parity is not claimed, and E-07 remains stopped.

#### DS-12 / SR-40 governed image bridge (2026-12-08, base `255ed8da`)

**Synthetic governed-bridge proof: PASS.**
- Chamber IMG `src` loads are now a GET through the existing intercepted-fetch seam: consent seal,
  endpoint ceiling, diagnostics, timeout and `caps.egress.dispatch`.
  - An ok dispatch fires `onload`.
  - A hold, denial, timeout, failure or non-ok response fires `onerror`. Exactly one callback fires.
- Not changed: SCRIPT/IFRAME `not-bridged` tags, the `hideReferrer:true` path, the cookie
  write-back path, the ceiling, consent law, `contracts/` and `rig/`.
- Commits: `2f86fedf` (bridge), `15b2316f` (single-callback fix from the independent review; the same
  reviewer's narrow follow-up on the fix and final source: APPROVE) and a later comment-only relabel of
  the ID-sync test comments from DS-12 to DS-30.
- Red was behavioral: 5 failures on the missing bridge, then green. The SDK-free affected set is
  13 files / 455 tests. Lint and build are clean.
- The real-Chromium expectations in `test/adobe-b6-surface.test.js` and `test/adobe-b2-egress.test.js`
  were updated and not run.

**Boundary (governing-law check, 2026-12-08).**
- The in-ceiling address in the tests is synthetic. Nothing here proves real URL-destination delivery.
- DS-12 (Audience Manager URL destinations, S9-04): the corpus has no recorded `activation:push` URL
  destination; S9-04 reports no response change. This is missing input, not a policy question. Under
  ADR-0061 point 1 the missing state needs a settings-state capture (an owner session). A recorded
  destination joins the frozen inventory and is covered by ADR-0062 point 7. Customer partner
  destinations outside the frozen inventory stay held (ADR-0061 point 11).
- DS-30 (third-party ID sync, S9-05) is a separate row, not DS-12 evidence. `s9-05.json` (SHA256
  `2c1468de…17b0`) records ID-sync image requests to `https://cm.everesttech.net/cm/dd?…` and
  `https://dpm.demdex.net/ibs:dpid=…&dpuuid=…`. The capture log (spec 064 slice-04:88, reconciliation
  R7) says the chamber egress list must cover them. ADR-0062 point 7 and its owner answer 3 (:140) say
  the default allowlist covers every destination the stock tag contacts in its frozen inventory. So these
  hosts already have an existing allowance; they are not a new endpoint-policy choice.
  `ALLOY_STOCK_ENDPOINTS` (`connectors/alloy/connector.js:33-44`) omits them today, which is an
  implementation gap against existing law. This slice did not add them, so both are held at the seal.
  - `cm.everesttech.net/cm/dd` fits the existing exact origin+path mode (query dropped; checked with
    `checkEndpointCeiling`).
  - `dpm.demdex.net/ibs:dpid=…&dpuuid=…` carries per-user values in the path after `ibs:`. No existing
    match mode fits it: exact mode would need the per-user path, and the ADR-0025 prefix mode is `;`-only.
    Covering it needs an ADR-0025-style match-mode amendment (an architecture change), not a ceiling
    widening.
- The 2026-11 comparison-policy owner decision (identity-cookie echo, consented baseline) has no
  endpoint scope and grants nothing here.

**Classification:** local and synthetic. Not live, not parity, no Chromium 151 claim. DS-12 live
confirmation stays open.

#### DS-30 recorded cm/dd ID-sync stock-default entry (2026-12-09, base `e6eb13d5`)

**Stock-default completion under ADR-0062 point 7: PASS.**
- `a707c968` adds the exact entry `https://cm.everesttech.net/cm/dd` to `ALLOY_STOCK_ENDPOINTS`.
  - Exact origin+path mode, query dropped. A path extension, a lookalike host or `http` is still held.
  - Consent purposes (`analytics_storage`, `personalization`), dispatch, narrowing and host policy are
    unchanged.
  - Configured-ceiling seam tests: red 1 failed / 29 passed, then green 30/30.
- `8d9e6da0` updates the hosted-pair guard's static `EXPECTED_CONTROLS.endpointCeiling` pin.
  - It adds the same literal as the last entry. Exact equality is kept; nothing is derived at runtime.
  - Scope is limited by the owner's direct approval (native record `d5f17a8f…f4e0`, response
    `2150e25b`, 2026-12-09T13:52:29Z).
  - Without the update, the guard refused the corrected build: 18 hosted-pair tests failed (red
    witnessed on `589d02b8`).
  - It also fixes two stale comments.
- `589d02b8` proposes ADR-0068, a typed tail token for dpm `/ibs:`. It is Proposed only, with no dpm
  source change.
- Full suite on `8d9e6da0`: 3696 passed, 241 skipped. The only failures are the 2 known
  `adobe-compat-report` failures. Lint, build and `git diff --check` are clean.
- Independent reviews (Opus): the whole diff had no blocking findings; the pin delta was approved.

**Contained Chromium 157 S9-05 fixture check.**
- Same container, gate v2 and probe as above. Runner v3: `b3f8ea01…7688832`.
- Base `e6eb13d5`, check v1 (`5c3eea79…d053`): **FAIL as expected**. Stock sent one GET to
  `cm.everesttech.net/cm/dd`; Airlock sent nothing, with an `endpoint-ceiling` hold.
  - Check v1 also asserted a dpm hold that this replay never triggers. That assertion was wrong.
    Check v2 removes it and does not edit v1.
  - Log: `13e5af14…581a`.
- `589d02b8`, check v2 (`f3ad7968…c286`): **PASS on attempt 1**.
  - Fresh host builds: adapter `e793c4fc…`, worker `c6d8b780…`, martech `d0db83e0…`, all byte-matched.
  - Browser 157.0.8103.38, Alloy `7dd09409…`, S9-05 `2c1468de…17b0`.
  - Stock and Airlock each sent exactly one GET to `cm.everesttech.net/cm/dd`; the Airlock diagnostics
    were empty.
  - Log: `e064680c…0b6a`.
  - Since this run, `8d9e6da0` changed only a source comment, the probe pin and a test comment.
- Neither arm contacts `dpm.demdex.net` in this replay, so dpm parity cannot be shown through the
  unchanged replay API.

**Part C: dpm `/ibs:` admitted through the ADR-0068 typed `{id}` token (base `f28aa5a9`): PASS.**
- Frontdoor accepted ADR-0068 Option A as a technical representation of an already-approved stock
  destination under ADR-0062 (review `871cf499…0386`). This is not a new human policy grant.
- `91bf3906` adds the `{id}` matcher to `core/endpoint-ceiling.js`.
  - Exactly one `{id}`, in the final position. The origin and prefix are escaped literals and the
    match is fully anchored. The id is exactly `[A-Za-z0-9_-]{1,64}`.
  - A malformed token is held, with no fallback. A malformed stock entry raises the existing
    invalid-entry `TypeError`. Legacy modes and query/fragment removal are unchanged.
  - It appends `https://dpm.demdex.net/ibs:dpid=411&dpuuid={id}` as the last stock entry. The static
    guard pin gets the same literal under the owner pin approval (`d5f17a8f…f4e0`).
  - Red: 5 behavioural failures. Green: 98/98.
- `6e80d8a1` restores the ADR-0067 index line, which `91bf3906` had wrongly changed.
- `ed562b9c` adds the review's resolver coverage (moved, doubled and longer tokens; a space in the id)
  and fixes stale wording.
- Full suite on `91bf3906`: 3734 passed, 241 skipped. The only failures are the 2 known
  `adobe-compat-report` failures. Lint, build and `git diff --check` are clean (log `bf224113…`).
  On `ed562b9c`, the affected 4 files pass 119/119; lint, build and diff check are clean.
- Contained C157 S9-05 check v2 on `91bf3906` (fresh builds: adapter `68e8bd8a…`, worker `1f17986e…`,
  martech `4a06bde1…`, all byte-matched): **PASS on attempt 1**.
  - cm/dd matches stock (one GET each). Airlock diagnostics are empty. dpm: 0 in both arms.
  - Log: `d82efa65…`.
  - The later commits change only docs, comments and tests.
- Independent Opus review of the final diff: CHANGES REQUIRED (only missing resolver rows), then
  APPROVE on `ed562b9c`.
- Coverage limit: neither replay arm emits dpm. The dpm admission is proven only by the unit tests and
  the configured-ceiling seam tests, not by fixture parity.

**Still open:**
- DS-12 `activation:push` (S9-04) is still unrecorded. No Audience Manager setup is available, so the
  recording and live confirmation stay unverified. This is not a waiver.

**Classification:** local and synthetic. Not live, not parity, no Chromium 151 claim.

## SR-09 grouped ruleset emission and current admissions (2026-12-09)

Reconciles the closure table above with work published after it. Implementation and local evidence only; no required outcome is accepted (304 required, 0 accepted).

| Item | Current state | Receipt | Hold |
|---|---|---|---|
| SR-40 / DS-12 governed image bridge | Implemented (`2f86fedf`, `15b2316f`), synthetic proof | [DS-12 receipt](#ds-12--sr-40-governed-image-bridge-2026-12-08-base-255ed8da) | S9-04 `activation:push` is unrecorded; live confirmation needs authority and an Audience Manager recording (missing input) |
| DS-30 cm/dd ID-sync | Admitted to `ALLOY_STOCK_ENDPOINTS` (`a707c968`); C157 S9-05 check v2 passes | [DS-30 receipt](#ds-30-recorded-cmdd-id-sync-stock-default-entry-2026-12-09-base-e6eb13d5) | Contained and synthetic; not live |
| DS-30 dpm `/ibs:` | Admitted via the typed `{id}` token (ADR-0068; `91bf3906`) | same receipt, Part C | Neither replay arm emits dpm: unit and seam tests only, no fixture parity |
| SR-09 grouped emission (071-11) | Implemented (`0ade5a49` red, `64f36ae2`, `7ba6a361`); one callback per emission | [071-11](../specs/071-alloy-full-parity-completion/slice-11-sr09-grouped-ruleset-emission.md) | No stock comparison; recorded differences below |

SR-09 differences left open (contract or evidence holds): d3 async main-thread timing (structural: the page callback is mediated across the airlock, ADR-0063:38 / 064-19 AC2), d4 the `decisions` wiring precondition (a host wiring choice, `adapters/eds/index.js` arch #3, not a capability grant: ADR-0010:47 and :115 only define `decisions.deliver`; ruleset items on an unconfigured boot are closed by 071-19 (C8); real decisions on unconfigured boots are delivered as `sendEvent` result data by 071-20 (C9); an explicit per-call render there is resolved by 071-21 (owner decision), the boot option stays non-rendering; a 033-03 slice choice, not a law) and the `collectEvent` resolved value (d5: the SR-03 `sendEvent`-result alias, no new gap and no acceptance credit; since 071-18 it also carries `destinations`). Throw handling (d1) is resolved by 071-17 (C7; DONE, source `ac8b516c`, published on `vendor-adobe`, per the owner decision `cba397f7`). Validator parity (d2) is closed by 071-16 (C6, an ordinary correction, no new law; DONE, source `2b4ecc99`, published on `vendor-adobe`): the options validator matches stock text and ordering, and `alloy("subscribeRulesetItems", options)` now routes to the handle on the main thread with the ADR-0063 five-command chamber allowlist unchanged. The d6 `minimalXdm: true` difference is explicitly non-stock opt-in configuration, not a default-parity blocker. The `Promise<{unsubscribe}>` return and the second `collectEvent` argument were implemented by 071-15 (C5, source `5f3e0196`, 2026-12-09, no acceptance, published at `8f4e574f`; a stock-shape change that kept the existing `sendEvent` route, no new bridge). Explicit `[]` semantics were implemented by 071-14 (`2b4f6b05`, published at `42a0394b`; the b4 conflict was control-edit authority, resolved by owner approval). Snapshot fan-out is implemented in 071-13, and shared nested item objects are intentional and stock-retained, so neither is an open difference.

Zero-survivor callback (071-12), empty producer emission and same-handle replay (071-13) are no longer in that list: they are implemented, locally validated and independently reviewed at `6541248c`, and DONE as lifecycle records (state below).

## Readiness at the SR-09 stop frontier (2026-12-09)

This section is a pointer summary from the frontier above and the [manifest](campaign-manifest.md#what-can-start-now). It rediscovers nothing and claims no parity (304 required, 0 accepted).

**State.** 071-12 (zero-survivor callback) and 071-13 (empty marker, same-handle replay, snapshot fan-out, deferred atomic activation) are implemented and locally validated at `6541248c` (54 SR-09 and 214 combined tests) over the published base `0d398cc7`. After the `106c86a4` compliance findings and the coordinator's stop, the owner approved one bounded exception (not a reset). Its repair passed: compliance PASS for both slices and a combined craft PASS that explicitly clears the 071-12 craft blocker ([071-13](../specs/071-alloy-full-parity-completion/slice-13-sr09-empty-emission-replay.md#repair-outcome-and-review-2026-12-09)). Source is cleared. Docs reconciliation history, kept in Git and in the 071-12 and 071-13 reconciliation reviews (2026-12-09). The combined reconciliation at `4f0bd608` returned NEEDS-CHANGES. One batched docs correction followed under front-door guidance: the campaign register `docs/delivery/gap-register.md` SR-09.1 and SR-09.4 got dated source-fact notes, both sweeps named that register, the frontier open list dropped snapshot iteration and nested sharing (stock-retained), the options note labeled the sharing intentional and stock-retained, and the nonblocking notes were fixed. The one authorized docs recheck at `bfa708f6` then returned NEEDS-CHANGES for both slices. Its findings: `status.md:70` wrongly said explicit-empty semantics (C4) was implemented (only empty producer emissions are; C4 stays held); `campaign-manifest.md:102` still listed shared item objects as a held difference; `function-value-contract-options.md:47` called the sharing a remaining stock difference and also not one; the `gap-register.md:717` SR-09.1 status cell had duplicated text; the 071-13 heading-date correction needed a deviation-log disclosure. The `430c4f7c` record stopped the lane there, with no loop and no publication. That stop honored the owner exception's terms and does not claim the original three-attempt rule triggered. The owner then approved one more documentation-only correction by a fresh writer and one independent recheck (summary record `sr09-docs-closeout-owner-approval.json`, sha256 `a47a2ab3`, a faithful summary of a native ask_user answer, not a native event export, and not a reset). That correction, `6033f982`, fixed the five findings with product and test bytes unchanged from `6541248c`. The independent recheck passed for both slices (2026-12-09). Both slices are now DONE as lifecycle records. They publish together; the publication receipt is the verified remote commit.

**Held at this frontier:**

| Hold | What it needs | Source |
|---|---|---|
| SR-09 slices 071-12/13 publication | The 071-12 and 071-13 slices are DONE and their reconciliation PASSED. They are published on `vendor-adobe` at `c1620789` (coordinator-guarded). The earlier stop is history, a stricter judgment than the original rule of three consecutive non-improving attempts on one issue | [071-13 outcome](../specs/071-alloy-full-parity-completion/slice-13-sr09-empty-emission-replay.md#repair-outcome-and-review-2026-12-09) |
| C4 explicit `[]` filters | Implemented by [071-14](../specs/071-alloy-full-parity-completion/slice-14-sr09-explicit-empty-filters.md) at source `2b4f6b05`, published on `vendor-adobe` at `42a0394b` (no acceptance). The earlier "contract decision" label was wrong: the actual basis was authority to edit the one gated b4 control, resolved by owner approval (sha256 `4f3edde7…c14a9`); it is not a no-filter policy. The b4 edit is RED-BY-INSPECTION only and was never run | gap-register SR-09.3 |
| C5 public API shape | Implemented by [071-15](../specs/071-alloy-full-parity-completion/slice-15-sr09-subscribe-return-collect-event.md) at source `5f3e0196` (`Promise<{unsubscribe}>` return, `collectEvent` second argument, `SuppressDisplay` notification; no acceptance, published at `8f4e574f`). Retained differences d1-d6 are recorded in the slice and the [options note](../specs/071-alloy-full-parity-completion/function-value-contract-options.md) | [071-15](../specs/071-alloy-full-parity-completion/slice-15-sr09-subscribe-return-collect-event.md) |
| C6 subscribe options validator and bridge route | Implemented by [071-16](../specs/071-alloy-full-parity-completion/slice-16-sr09-subscribe-validator-bridge.md) (source `2b4ecc99`, published on `vendor-adobe`, no acceptance; DONE). Closes d2; two retained non-blocking differences (null-options engine wording, exotic-input raw errors) are named in the slice | ordinary correction, no new law |
| C7 callback-throw parity and validator residuals | Implemented by [071-17](../specs/071-alloy-full-parity-completion/slice-17-sr09-subscribe-throw-parity.md) (source `ac8b516c`, published on `vendor-adobe`, no acceptance; DONE). Resolves d1 per the owner decision (`cba397f7`) and both 071-16 validator residuals (null-options engine text, exotic-input wrapping). Only retained difference: no-effect `schemas: null` vs absent | ordinary correction under the owner decision, no new law |
| C8 `sendEvent` `destinations` and result key-set guard | Implemented by [071-18](../specs/071-alloy-full-parity-completion/slice-18-sr03-send-event-destinations.md) (RED `0885031a`, FIX `ccacc8a5`, published on `vendor-adobe` at `b53aedd4`, no acceptance). Resolves SR-03.4 for `sendEvent`, `collectEvent` and notifications, configured and unconfigured boots; guards SR-03.3. Push destinations stay out (DS-12); consent `{}` edge stays held | ordinary correction, no new law |
| C8 `subscribeRulesetItems` on unconfigured boots (SR-09.6 / d4) | DONE (published at `669453682a14f655c11df5893b4d34775b9df22c`): [071-19](../specs/071-alloy-full-parity-completion/slice-19-sr09-ruleset-unconfigured.md) (RED `119518dc`, FIX `d458205b`, no acceptance). Ruleset items now reach page subscribers without personalization wiring; real decisions on unconfigured boots are addressed by 071-20 (next row) | ordinary correction, no new law |
| C9 Target decisions in the `sendEvent` result on unconfigured boots (SR-03.1/.2, SR-09.6 residual) | DONE (published at `f2fe24c5bcd1d4bf5e1b5f7e17955d15288aca0d`): [071-20](../specs/071-alloy-full-parity-completion/slice-20-sr03-decisions-unconfigured.md) (RED `78931522`, FIX `d95ee736`, `d0ff8cda`; product change only, no acceptance). Real propositions and decisions reach the result as data with no diagnostics. Residuals: R1 render boundary (per-call half resolved by 071-21), R2 warm-view-cache data not guaranteed, R3 no live claim | ordinary correction, no new law |
| C10 Per-call `renderDecisions: true` on unconfigured boots (SR-03, Open decision 7 per-call half) | DONE (published at `60448f931e2154648c45936a37d22a89d59d8878`): [071-21](../specs/071-alloy-full-parity-completion/slice-21-sr03-per-call-render-unconfigured.md) (RED `1e874400`, FIX `69a7da06`, RED10 `2272c2d4`, FIX2 `1f5d640e`; product change only, no acceptance). Residuals: R2 cached-view data on later omitted/false view events, R3 no live claim, 069-01 bare `{viewName}` widening declared (difference stays OPEN), fetch-path cache fill ordinary correction, `web://…#frag` view scopes stay data, `sendDisplayEvent:false` still displays, configured-boot redirect pick admits any scope or view | ordinary correction, owner decision for the per-call half |
| C11 Cached-view data on later view events, unconfigured boots (R2) | DONE (published at `3965904eec597cf590cb8b5fe65a65ab680d64c2`): [071-22](../specs/071-alloy-full-parity-completion/slice-22-r2-cached-view-data-unconfigured.md) (RED `c0d6a714`, FIX `e9f4b8d2`, recon `47800fe2` PASS after RC1 fold; supersedes 071-21 U6; product change only, no acceptance). Residuals: 069-01 bare `{viewName}` widening stays OPEN, configured-boot default render from the boot option (stock default false), failed-first-fetch same as stock, `web://…#frag` view scopes stay data, `sendDisplayEvent:false` still displays, configured-boot redirect pick (addressed by 071-23), no live claim | ordinary correction, no new law |
| C12 Configured-boot redirect pick (page-wide or current view only, page-wide first) | DONE (published to `vendor-adobe` at `91e864576983b2641e724dee284ef6c9c8313f49`): [071-23](../specs/071-alloy-full-parity-completion/slice-23-configured-redirect-pick.md) (RED `41d64b79`, FIX `d65ae4df`, recon PASS after RC1-RC3 fold; product change only, no acceptance). Residuals: other-view propositions appear in the fetch result (stock caches only), named configured proposition renders dom-actions only without a redirect, refused page-wide redirect lets a current-view redirect through, 069-01 bare `{viewName}` widening stays OPEN, configured-boot default render from the boot option, `web://…#frag`, `sendDisplayEvent:false`, no live claim | ordinary correction, no new law |
| C13 Per-call `decisionContext` forwarding (SR-41.5) | DONE (published to `vendor-adobe` at `9005e8aadbf71c331cae2a7fc99cc60af33cc433`): [071-24](../specs/071-alloy-full-parity-completion/slice-24-per-call-decision-context.md) (RED `2a54ef8f`/`6f4a07ee`, FIX `43490c9d`; claim stops at the options handed to the real Alloy `sendEvent`). SR-41.7 (failed first fetch, extra `__view__` query) moved to [071-25](../specs/071-alloy-full-parity-completion/slice-25-failed-query-cache-warmth.md); R-A `includeRenderedPropositions`, R-B SR-08.3 `evaluateRulesets`, R-D notification branch. Queued ordinary corrections: redirect N2/N3/N4, other-view propositions in the fetch result (stock caches only), configured-boot default render, 069-01 bare `{viewName}` | ordinary correction, no new law |
| C14 Failed first query still starts the cache (SR-41.7) | DONE (published to `vendor-adobe` by the guarded fast-forward that carries this commit): [071-25](../specs/071-alloy-full-parity-completion/slice-25-failed-query-cache-warmth.md) (RED `bed7d038`/`f60c4cd8`/`9cda29ef`, FIX `07c4d419`; claim stops at the chamber boundary; suppresses cold only). Residuals: stock starts the cache but airlock stays cold on consent held/out, `onBeforeEventSend` false/throw and a failed apply; connector `:451` mapping unpinned; plus R-A, R-B, R-D, 069-01 bare `{viewName}`, configured-boot default render, redirect N2/N3/N4, other-view propositions in the fetch result; see the slice for the full list | ordinary correction, no new law |
| C15 Selection-only redirect (N3: a refused redirect with content still wins) | DONE: [071-27](../specs/071-alloy-full-parity-completion/slice-27-redirect-selection.md) (RED `675e5876`, FIX `5c737195`, final source review PASS `f8f5ad43`; refused URLs still not followed; closes the 071-23 refused-page-wide residual). Residuals: renderer-level paths (`withViewDisplay`, `finishEvent`, `applyPropositions`), `renderAttempted` false vs stock true, redirect N2/N4, configured-boot default render (owner hold); no acceptance credit, 304 required / 0 accepted unchanged | ordinary correction, no new law |
| C16 Configured-boot direct calls render only on explicit `renderDecisions:true` | DONE: [071-28](../specs/071-alloy-full-parity-completion/slice-28-configured-direct-render-default.md) (RED `65c205a3`, FIX `84ee2006`; owner decision; omitted/false is zero DOM mutations; automatic capture unchanged; not byte-identical). Residuals: renderless-notification null-context falls back to the boot default, reserved boxes hidden until prehide timeout, b4/rig/hosted-pair encode the old default; no acceptance credit, 304 required / 0 accepted unchanged | owner decision recorded, no new law |
| C17 Non-boolean per-call personalization flags reject as in stock (R-F connector subset) | REVIEW: [071-29](../specs/071-alloy-full-parity-completion/slice-29-personalization-flag-validation.md) (RED `54f4264d`, FIX `432a36f5`; claim stops at the options handed to Alloy's `sendEvent`; fail-closed). N2/N4 closed as non-defects (frame 82ecd346, review PASS). Residuals: R-G, R-D(b), R-E held (bridge/egress/protocol), R-F remainder (bridge, pure-notification path); no acceptance credit, 304 required / 0 accepted unchanged | ordinary correction, no new law |
| Closure batches 1 to 6 | Their named gates stay as listed in the [batch table](#closure-batches-1-to-6): an approved collection or renderer contract, ADR-0063 reconsideration, a function-value contract (CB-01 to CB-03, 069-04), approved MED/PUSH/CONV/STRM/ADV contracts, qualifying recorded input, or a release candidate | batches 1 to 6 |
| Live-only outcomes (A-11, A-13, DS-12; S9-04 Audience Manager recording) | Fresh live authority and a recording | batch 6, DS-12 receipt |
| Stock comparison for the SR-09 slices | Applicable contained comparison or live authority. The b4 control was neither changed nor run, so any replay it sees is reasoned | manifest |

**Owner review (071-13): `owner_review: false`.** The owner skipped the personal trial of 071-13 (faithful ask_user summary, sha256 `b12a1c68729f20378ad84e8da06b67d32cf97b95b35535db7d7dc4c5edc51889`). This removes only the trial hold. Independent review, parity acceptance, live acceptance and every other hold stay in force. 071-12 has no owner-review answer on record, and none is inferred.

This lane found no further bounded product-code candidate in the enumerated SR-09 and closure-batch tables above. It did not rescreen the docs-only items the [manifest](campaign-manifest.md#what-can-start-now) still lists (`demo-value`, `parity-map`), so it makes no claim that no action remains anywhere. Publication of 071-14 and 071-15 to `vendor-adobe` stays with the coordinator.
