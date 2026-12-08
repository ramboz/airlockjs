# Remaining frontier: what is ready and what is gated

> Status: Draft, planning only. Static read at base `0d5e8ff9`; nothing was run. This is not an acceptance
> record: nothing here changes a lifecycle state, a gate or the counts, and recorded stock credit stays zero.

Built on the [gap register](gap-register.md) (proof groups (a) to (e), closure batches 1 to 6, FT-4) and the
[status](status.md). It does not rebuild the inventory. Settled and not reopened: the three reviewed fixes
([071-02](../specs/071-alloy-full-parity-completion/slice-02-first-shared-gap-closure.md),
[071-04](../specs/071-alloy-full-parity-completion/slice-04-device-orientation-fallback.md),
[071-05](../specs/071-alloy-full-parity-completion/slice-05-egress-diagnostic-isolation.md)), the
[071-03](../specs/071-alloy-full-parity-completion/slice-03-config-forwarding-proof.md) characterization, the NET-01
residual screen and the real-page viewport hold. The SR-17 contract lane is separate.

A source-backed change is judged on the pinned source and a hermetic regression. A recorded stock comparison is
separate evidence and is **not** a readiness gate for implementation; it only advances acceptance.

## First ready item

**WIRE-01 / SR-30.3: the hook-visible `environment` always carries `type: "browser"`.**

| Field | Value |
|---|---|
| Pinned source | `components/Context/injectEnvironment.js`: the environment object is created as `{ type: "browser" }` and `browserDetails` is added only for non-negative integer dimensions, so `type` is present whatever the dimensions are. |
| Current behavior | `stockContextXdm` in `adapters/eds/before-event-send.js` builds `environment` only when at least one viewport dimension exists. A hook sees no `environment` even when its selected, governed environment group is present but empty. The pinned projection includes a browser label when the environment context runs without dimensions. |
| Why it is ready | One conditional in an existing pure function, no new field, group, bridge or capability. Context collection, the denylist, the group selection and the chamber path are unchanged: an untouched context field is already dropped before the event reaches the chamber, so only the hook-visible content changes. |
| Owned paths | `adapters/eds/before-event-send.js`; the regression goes in the existing `test/adobe-069-01-handle-results.test.js` (the `stockContextXdm` test, which already covers the positive-dimension projection). |
| Red then green | A present empty record gives the hook `environment` equal to `{ type: "browser" }`; a missing record or an excluded group still gives no environment. The untouched label does not leave the hook. See 071-06. |
| Selector | `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-069-01-handle-results.test.js test/stock-context.test.js` (the manifest's offline form; no browser, SDK or network). |
| Evidence class | Source-backed and hermetic. No recording exists or is needed to implement it. Stock credit stays zero, and the register disposition stays implemented-but-unverified. |
| Placement | [071-06](../specs/071-alloy-full-parity-completion/slice-06-hook-environment-projection.md) owns the EDS hook projection only. The parent WIRE-01 placement and shared core collector are unchanged. |

## Closure batches 1 to 6

| Batch | Already done (proof) | Ready now | Gate for the rest | Revisit trigger |
|---|---|---|---|---|
| 1 `shared-gap-1` | WIRE-01 viewport zero, orientation and NET-01/C7 diagnostics: implemented, unverified. WIRE-05 / SR-36 has retained recorded lineage (`x-adobe-edge`, identity edge), not current acceptance. NET-01 residuals screened against the pinned path. | The item above. | WIRE-03 client hints would change governed collection or bridge behavior; missing recorded values are a separate proof gap. STORE-01 getTld mirror: parity needs a two-arm real-browser comparison. STORE-01 consent-retry: check source readiness before scoping a slice. HND-01, WIRE-02, WIRE-04: recorded-only or browser-set, no failing behavior established. | Approved collection contract; fresh browser grant; an isolated consent-retry case. |
| 2 `shared-gap-2` | None as acceptance. CMD-04, CMD-10, CMD-12, PERS-01 and AUD-01 are differential or source-derived. | Nothing isolated to one layer. | CMD-11 needs the owner decision on site-callable `evaluateRulesets`. PERS-01 carries seven separate residuals that each need a failing test chosen first. AUD-01 pixels do not leave the chamber. | The CMD-11 decision, or one PERS-01 carry with a named failing assertion. |
| 3 `shared-gap-3` | 071-03 located the configuration drop; the three settings are not forwarded. | Nothing. | A function-value contract decision (CB-01 to CB-03, 069-04); a data-expression design or an owner disposition. | The decision lands; the SR-17 lane is its own thread. |
| 4 `shared-gap-4` | None. | Nothing. | MED-01, PUSH-01, CONV-01, STRM-01, ADV-01: approved contracts and, where noted, the ADR-0066 streaming question; coordinator owns placement. | Each contract approved. |
| 5 `shared-gap-5` | None. | Nothing. | Scoped tooling dispatch; live authority for the live-only A-11, A-13 and DS-12, which stay required and open. | A tooling dispatch and a live grant. |
| 6 `coordinator` | None. | Nothing. | Live grant, which does not exist; applicability re-verification of the 16 IP candidates; source and build identity. | A live grant. |

## Proof groups (a) to (e)

| Group | Already done | Ready now | Gate for the rest | Revisit trigger |
|---|---|---|---|---|
| (a) T-CFG, E-05, E-07 | Configuration drop characterized (071-03). | Nothing without a forwarding change. | Positive T-CFG proof needs a separately admitted forwarding change; E-05 and E-07 need pinned stock runtime proof. | That change is admitted. |
| (b) RT-ORDER, E-14, E-19.x, S-14 | None. | Nothing. | Reuses the (a) setup; hook-order assertions must fit the existing ordering contract. | (a) setup exists. |
| (c) S-05, S-07 | S-07: the existing two-load test and the synthetic Assurance request-side tests. Its run card is prepared. | S-05's hermetic probe contract (adapter probes grant-gated from the last label upward; the sync cookie cache runs the stock code). It proves the Airlock contract only, not stock parity. | S-07 run and S-05 parity need real Chromium, a verified isolation environment and a fresh narrow grant. | The grant. |
| (d) S-17 | None. | Nothing selected. | Uses the existing personalization test seam; a DOM case with a named failing assertion is needed first. | A chosen S-17 assertion. |
| (e) E-28.x, E-30, E-32, S-20, S-21, S-22 | None. | S-22 identity timer assertions only, with a fake clock. | E-28.x and E-30 and E-32 need Push and streaming contracts; S-20 needs the function-value design; S-21 needs STRM-01. | Those contracts. |

## What this changes and does not change

- No count, denominator, classification, lifecycle or gate changes. The numerator stays zero.
- Recorded real-tag evidence is still the acceptance route for each batch row; the viewport hold is unchanged.
- No runtime, browser, SDK, capture or live work was done to write this.
