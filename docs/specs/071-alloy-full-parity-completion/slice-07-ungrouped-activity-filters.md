---
status: RECONCILED
frame_review: true
dependencies: [071-01, 064-25]
last_verified: 2026-12-08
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

**Entry point:** The configured `boot` Alloy connector and `bootAlloy`.
`initMartech` has a separate Web SDK option allowlist; this slice does not
change it or the stock-shaped command bridge's `configure` behavior.

## Assumptions

The synchronous throw outcome and literal-false check for both options follow the
retained source, not the contained run. Grouped-mode warning behavior is Airlock's
explicit scope limit, not a claim about stock behavior.

**DoD:** Witness red before green, lint touched code, complete focused
independent review, and record the remaining grouped path and evidence gap.

### Verification

| Revision | SDK-free affected suites | Finding |
|---|---|---|
| `564d0dad` | 83 passed, 88 browser-gated skips | Baseline |
| `bf9c25eb` | 12 failed, 82 passed, 88 browser-gated skips | Test-first red: filters were not invoked and Target remained merged after a cancellation |
| `943cabc8` | 2 failed, 92 passed, 88 browser-gated skips | Embedded clicked target survived payload copying; the globally disabled test also counted the unrelated consent-hold warning |
| `48651188` | 1 failed, 95 passed, 88 browser-gated skips | Real configured Target path passed. One legacy test incorrectly expected a blank XDM link name to override a populated Activity Map link name |
| `ab7a5ec3` | 203 passed, 88 browser-gated skips | Corrected copy-back precedence and retained custom fields in the merged Target event |
| `601ccaa2` | 1 failed, 79 unrelated skips | A throwing accessor on the modern filter result incorrectly lost the Target interaction |
| `76d7a2e5` | 204 passed, 88 browser-gated skips; scoped ESLint passed | Invalid modern results now produce an explicit diagnostic and keep the Target interaction |

### Deviation log

- Copy-back keeps legacy XDM/data edits, including custom data without Activity
  Map fields. For eligibility, a populated Activity Map link or region takes
  precedence over the corresponding legacy XDM value. Independent Target
  notification fields remain authoritative when the two segments are merged.
- Malformed filter results drop the link segment and report
  `click-filter-invalid-result`, leaving any Target interaction intact. Nested
  non-data values are removed (represented by `null` in arrays). A throw
  *from the callback* still stops the whole event with `click-filter-threw`.
- The frontdoor coordinator opted out of an optional hands-on check under the
  existing automated scope. This is not a direct owner answer, a manual test,
  or permission to run the browser.

### Reconciliation sweep

- Updated the adopter guidance, live callback options and campaign status.
  Kept the frozen 064 inventory and report generator unchanged.
- Existing no-filter collection, consent and egress use the same path.
  No SDK, storage, or chamber changes.
- Grouping, session persistence, the separate `initMartech` option surface,
  and a qualifying stock comparison remain open. No parity credit.
