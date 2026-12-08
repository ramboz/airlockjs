---
status: IN_PROGRESS
frame_review: true
dependencies: [071-01]
last_verified:
claimed_by: airlock-delivery-coordinator
---

## Slice 071-04 — Device orientation fallback

**Goal:** Correct the existing governed `device.screenOrientation` telemetry field when the
display's orientation property is missing or unusable. This changes event data, not the page.

**DoR:** 071-01 is done. The [manifest](../../delivery/campaign-manifest.md) records the
shared-core placement, owned paths and hermetic check. Independent frame review clears
before implementation dispatch. This is the WIRE-01 / SR-30.2 orientation subcase only.

**Acceptance Criteria:**

1. A string whose first hyphen-delimited segment is exactly `portrait` or `landscape`
   passes through unchanged and does not consult the fallback; `portraitX` is not
   recognized. Otherwise, when the display object exists and `matchMedia` is callable, use
   the first matching orientation query, portrait then landscape. If neither source can
   supply a value, omit the field; do not fabricate orientation from numeric dimensions.
   A missing/non-callable API is unsupported. A throwing or malformed fallback
   drops only orientation, preserves all other collected device fields, and emits a
   redacted warning without the input or exception value.
2. Tests in `test/stock-context.test.js` exercise the existing chamber shim and EDS
   event-hook helpers with a bare fallback value, without production edits to either.
   A disabled device group does not read the fallback, and a
   denylisted orientation does not cross the bridge. No new configuration, message,
   host grant, browser global in the chamber, or wire field.
3. Demonstrate red then green with fake page inputs. Cover unusable property,
   non-callable API, malformed and throwing query results, and group/field governance.
   Review the shared change
   independently and track it as implemented but unverified; the parent register
   rows and acceptance count do not change without recorded stock comparison.

## Assumptions

- Pinned Alloy 2.31.1 source `a175b806b3573d0c758ad6c8316c25f648500b56`,
  `packages/core/src/components/Context/injectDevice.js:15–48,67–72`, prefers a
  recognized orientation property, then checks the two media queries.
  `core/stock-context.js` only reads the property; the chamber's `matchMedia`
  stub always reports no match. The existing EDS projection maps a truthy
  non-portrait value to landscape.
- The display object above is `window.screen`.
- The new page read supplies only the already-governed field. It does not expose
  query results, media-query APIs, or another data class to the chamber. Real-page
  applicability and stock equivalence remain unverified; no browser is authorized.

**DoD:**
- [ ] Focused regression fails before the fix and passes on integrated code.
- [ ] Compliance, craft and reconciliation verdicts pass, and the board is regenerated.
- [ ] Any missing stock comparison is explicit in the register and rollup with zero parity credit.
