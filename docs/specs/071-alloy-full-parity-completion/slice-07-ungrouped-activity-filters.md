---
status: IN_PROGRESS
frame_review: true
dependencies: [071-01, 064-25]
last_verified:
claimed_by: airlock-delivery-continuation
---

## Slice 071-07 — Ungrouped Activity Collector filters

**Goal:** Honor explicitly configured Alloy link filters in the existing
main-thread Activity Collector without changing the SDK or letting a filter
veto Target by returning `false`.

**DoR:** The [stock observations](../../delivery/remaining-frontier.md#contained-stock-click-filter-check)
establish the ungrouped mutation, precedence and cancellation cases. Pinned
source `a175b806` (`ActivityCollector/createGetClickedElementProperties.js:23–66`,
`createClickedElementProperties.js:162–210`, and `attachClickActivityCollector.js:22–43`)
defines the arguments, fallback and failure path. Airlock's collector already
combines the link and Target segments before enqueueing (`adapters/eds/link-click.js:85–119`).

**Acceptance Criteria:**

1. For grouping absent or explicitly disabled, use callable modern
   `clickCollection.filterClickDetails`; only fall back to callable top-level
   `onBeforeLinkClickSend` if no callable modern filter exists. Modern edits to `linkName`/`linkRegion`,
   `linkType`/`linkUrl`, and `pageName`/`pageIDType` map respectively to
   web interaction and Activity Map name/region, web interaction type/URL,
   and Activity Map page/ID type. The filter also sees the original DOM
   target. The legacy filter receives `{ clickedElement, xdm, data }`
   for an ordinary link before Target is merged; preserve edits and
   replacements of `xdm` and `data` subject to the existing data-only dispatch.
   Do not alias `filterClickProperties`; retain its boot warning. Do not warn
   that supported ungrouped functions are dropped. Ignore non-function values.
2. Literal `false` from either filter removes the Analytics link segment and keeps any independent
   Target interaction once. An accepted link with a Target interaction remains
   one merged event. Other returns (including replacements) do not cancel or
   replace callback inputs. A synchronous filter throw stops the entire event,
   including its Target segment, following the pinned source failure path;
   emit `click-filter-threw` through `onDiagnostic` or the adapter fallback
   without throwing from the listener. No functions or DOM nodes cross to the chamber.
3. With no supported filter, preserve existing output. Do not apply filters for
   Target-only non-links or when link collection is globally disabled (no added
   warning for that existing toggle). Check eligibility and non-empty link
   fields against the effective properties. If
   `clickCollection.eventGroupingEnabled === true`, leave existing output
   unchanged, do not run either filter, and warn that callable
   `filterClickDetails` and `onBeforeLinkClickSend` are unsupported in grouped
   mode. Grouping and session persistence stay open; do not
   add storage or alter consent, egress or Target policy.
   Test the real configured adapter and its listener through the queued output,
   using the existing fake worker and no browser, SDK or network. The checks
   prove implementation behavior only, not accepted stock parity.

## Assumptions

The synchronous throw outcome and literal-false check for both options follow the
retained source, not the contained run. Grouped-mode warning behavior is Airlock's
explicit scope limit, not a claim about stock behavior.

**DoD:** Witness red before green, lint touched code, complete focused
independent review, and record the remaining grouped path and evidence gap.
