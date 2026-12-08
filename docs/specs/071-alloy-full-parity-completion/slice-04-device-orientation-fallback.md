---
status: RECONCILED
frame_review: true
dependencies: [071-01]
last_verified: 2026-12-08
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

### Verification

| Check | Result | Evidence |
|---|---|---|
| Regression against the pre-fix collector | Expected fail: 3 failed, 21 passed | Writer's test-first run at `ebeb57d4` |
| Correction guard with a temporary second `matches` read | Expected fail: 1 failed, 24 skipped | Coordinator's `once per query` selector returned `undefined` instead of `portrait`; mutation restored |
| Corrected collector, shim and EDS event-hook projection | Pass: 76 tests across three files | Manifest command run on integrated `854e4041` |
| Recorded stock comparison | Not run | Reviewed implementation only; no parity credit |

**DoD:**
- [x] Focused regression fails before the fix and passes on integrated code.
- [x] Compliance, craft and reconciliation verdicts pass, and the board is regenerated.
- [x] Any missing stock comparison is explicit in the register and rollup with zero parity credit.

### Deviation log

- The governed field now has a page-local fallback; recognized property values
  retain their suffix, with normalization remaining downstream. Unrecognized
  property values no longer project as a made-up landscape when neither query matches.
- A failing optional fallback warns locally and omits only orientation. The existing
  behavior for throwing getters on the original orientation property is unchanged.
  The integration correction reads the method and query result only once per access.
  The red regression for the additional getter guard is recorded separately above.
- The two projection consumers and their test suites remained unedited. The
  [gap register](../../delivery/gap-register.md) records implementation only;
  no new recorded stock evidence exists.

### Reconciliation sweep

| Artifact | Disposition | Rationale |
|---|---|---|
| Delivery manifest, gap register and scorecard | updated | Bounded scope, evidence and status are linked without changing parity membership or count. |
| Spec board | updated | Regenerated from records; no manual rollup change. |
| Architecture, ADRs, primers and public documentation | no-op | No UI, public contract, capability, message or domain vocabulary changed. |
| Inbox and refinement list | no-op | The remaining stock proof stays with the register; no separate decision was made. |
