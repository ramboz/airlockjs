# Remaining frontier: what is ready and what is gated

> Status: Draft, planning only. Static read at base `0d5e8ff9`; nothing was run. This is not an acceptance
> record: nothing here changes a lifecycle state, a gate or the counts, and recorded stock credit stays zero.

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
| Owned paths | `adapters/eds/before-event-send.js`; the regression goes in the existing `test/adobe-069-01-handle-results.test.js` (the `stockContextXdm` test, which already covers the positive-dimension projection). |
| Red then green | A present empty record gives the hook `environment` equal to `{ type: "browser" }`; a missing record or an excluded group still gives no environment. The untouched label does not leave the hook. See 071-06. |
| Selector | `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-069-01-handle-results.test.js test/stock-context.test.js` (the manifest's offline form; no browser, SDK or network). |
| Evidence class | Source-backed and hermetic. No recording exists or is needed to implement it. Stock credit stays zero, and the register disposition stays implemented-but-unverified. |
| Placement | [071-06](../specs/071-alloy-full-parity-completion/slice-06-hook-environment-projection.md) owns the EDS hook projection only. The parent WIRE-01 placement and shared core collector are unchanged. |

## Closure batches 1 to 6

| Batch | Already done (proof) | Ready now | Gate for the rest | Revisit trigger |
|---|---|---|---|---|
| 1 `shared-gap-1` | Viewport zero, orientation, C7 diagnostic isolation and the EDS browser label are implemented, unverified. WIRE-05 / SR-36 has retained recorded lineage, not current acceptance. NET-01 residuals screened; S-05 adapter control completed. | No further bounded implementation established. | WIRE-03 client hints would change governed collection or bridge behavior; missing recorded values are a separate proof gap. STORE-01 getTld mirror: parity needs a two-arm real-browser comparison. The consent-retry carry lacks a concrete isolated failure; the report puts post-settlement retry outside the current guarantee. HND-01, WIRE-02, WIRE-04: recorded-only or browser-set, no failing behavior established. | Approved collection contract; fresh browser grant; an isolated consent-retry case within the existing contract. |
| 2 `shared-gap-2` | None as acceptance. CMD-04, CMD-10, CMD-12, PERS-01 and AUD-01 are differential or source-derived. | Nothing isolated to one layer. | CMD-11 needs the owner decision on site-callable `evaluateRulesets`. PERS-01 carries seven separate residuals that each need a failing test chosen first. AUD-01 pixels do not leave the chamber. | The CMD-11 decision, or one PERS-01 carry with a named failing assertion. |
| 3 `shared-gap-3` | 071-03 located the configuration drop; the three settings are not forwarded. | Nothing. | A function-value contract decision (CB-01 to CB-03, 069-04); a data-expression design or an owner disposition. | The decision lands; the SR-17 lane is its own thread. |
| 4 `shared-gap-4` | [SR-17 tracker characterization](../specs/071-alloy-full-parity-completion/function-value-contract-options.md#sr-17-tracker-helpers-characterization-against-the-option-split) and its follow-on manager/cache read independently reviewed; no product acceptance. | No implementation admitted. | MED-01, PUSH-01, CONV-01, STRM-01, ADV-01: approved contracts and, where noted, the ADR-0066 streaming question. SR-17 needs a choice about synchronous tracker state and late reads. | Implementation contract approved; recorded comparisons still separate. |
| 5 `shared-gap-5` | Capture state S11 has browser-gated replay cases, not a located applicable receipt. S12 is a partial reference; S13 is a recorded reference pair. | Fixture-only check of the S13 report's response-field claim. | S11 replay needs browser authority; S12 has no full input. Live-only A-11, A-13 and DS-12 stay required and open. | S13 fixture check; qualifying input or a separate grant for the remaining proof. |
| 6 `coordinator` | None. | Nothing. | Live grant, which does not exist; applicability re-verification of the 16 IP candidates; source and build identity. | A live grant. |

## Proof groups (a) to (e)

| Group | Already done | Ready now | Gate for the rest | Revisit trigger |
|---|---|---|---|---|
| (a) T-CFG, E-05, E-07 | Configuration drop characterized (071-03). | Nothing without a forwarding change. | Positive T-CFG proof needs a separately admitted forwarding change; E-05 and E-07 need pinned stock runtime proof. | That change is admitted. |
| (b) RT-ORDER, E-14, E-19.x, S-14 | Historical S6 replay and Airlock pending-consent flush coverage, not current stock proof. | No separate Airlock implementation target identified. | Hook order, retry classification/delay and `appendIdentityToUrl` results run in stock. They require the (a) setup and approved stock execution. | Applicable stock evidence or fresh narrow grant. |
| (c) S-05, S-07 | S-05: existing grant-negative case and a new [positive fake-jar control](../../test/eds-boot-alloy.test.js). S-07: historical two-load test and synthetic Assurance request checks. | No further hermetic case selected. | S-07 and S-05 stock proof need real Chromium, verified isolation and a fresh narrow grant. The fake jar does not establish real browser policy or chamber mirror visibility. | Applicable evidence or fresh narrow grant. |
| (d) S-17 | None. | No known adapter path for stock in-app iframe insertion. | The existing personalization seam does not establish an approved in-app iframe action. Do not equate generic DOM rendering with the stock action. | Identify an existing approved action or decide the renderer capability boundary; then scope its DOM proof. |
| (e) E-28.x, E-30, E-32, S-20, S-21, S-22 | SR-17 tracker behavior has static evidence, not timer proof. | S-22 has fake-clock assertions on paper, not a reachable Airlock path. | E-28.x needs the Push contract; E-30 and E-32 need the conversation transport; S-20 needs a tracker contract; S-21 needs STRM-01. S-22 belongs to ADV-01, which is not exposed by `bootAlloy`; the pinned stock side cannot run under the current authority. | Applicable contract or a scoped stock execution grant. |

## What this changes and does not change

- No count, denominator, classification, lifecycle or gate changes. The numerator stays zero.
- Recorded real-tag evidence is still the acceptance route for each batch row; the viewport hold is unchanged.
- No runtime, browser, SDK, capture or live work was done to write this.

**S-05 control receipt:** independent source review passed and
`AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js` passed all 67 tests
on integrated `3b05130e`. No production change or parity credit.
