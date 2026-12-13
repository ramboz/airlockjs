---
status: Accepted
dependencies: [ADR-0038, ADR-0039, ADR-0061]
last_verified: 2026-12-13
frame_review: false
---

# ADR-0072: De-scope the 105 rows held open by R55-5 from the acceptance denominator

## Status

Accepted (2026-12-13). Owner decision, recorded outside this repository (sha256 2977aac88d098f0b219b8252b65387372ca93a42d292542bf72403aa261d4474 of the relayed text); verbatim: "(4) De-scope the 105 rows held open by R55-5. Record it as an owner decision/ADR in the acceptance map. NOT authorized: product/contract changes without a separate owner decision."

## Plain-language summary

Rule R55-5 of the acceptance count (slice 071-55) forces 105 rows open: SR-38, SR-39 and SR-40 (live-only) and the 102 media, push, conversation and streaming rows. The owner de-scoped them. They get a new map status, `de-scoped`, and leave the denominator. The count then reads 43 of 199 in scope (not 43 of 304), with 105 de-scoped. Nothing is accepted by this change and no product code changes; the rows are not proven, they are no longer required for this measure.

## Context

The acceptance map (`docs/delivery/acceptance-map.md`) gave every one of the 304 active IDs `accepted` or `open`. R55-5 pins the 102-ID family list (MED-01, PUSH-01, CONV-01, STRM-01 owners plus the mixed rows E-06.5, E-06.7, E-06.8, E-06.10 and S-12.1 to S-12.3) and the three live-only rows, and requires all 105 to stay open. They hold 105 of the 261 open rows and cannot be reached by offline replay, so the Adobe-first gate (ADR-0038) could never read as complete.

## Decision

1. The 105 rows (SR-38, SR-39, SR-40, plus the literal 102-ID list in `slice-55-acceptance-count.md`, pinned as `FAMILY` in `test/helpers/acceptance-map-check.js`) take the disposition `de-scoped` in the map. Their category and reason columns are kept as the record of why they were held open; evidence columns stay `-`.
2. **Denominator rule.** `accepted + open + de-scoped = 304`. The in-scope total is 304 minus the de-scoped rows. Today: accepted 43, open 156, de-scoped 105, in scope 199. The headline measure is "accepted of in scope" (43 of 199). The existing `N of 304` accepted figure is kept next to it so history and the 071-55 rule stay comparable. A de-scoped row never counts as accepted, and de-scoping never lowers the open count by acceptance, only by scope.
3. The set is closed: de-scoping any other row, or re-scoping one of the 105, needs a new owner decision.
4. A de-scoped row stays out of the product claim. It is not "supported"; release notes must not imply media, push, conversation, streaming or live-only parity. The gap-register entries stay as written.
5. Not authorized, and not done here: any product, bridge or contract change, and any change to the closeout blockers 3 and 4 wording. They remain open as the qualified caveat states.

## Consequences

- Map, gap register, status board and spec 071 cite this ADR; slice 071-67 carries the change.
- The checker (R55-5, R55-6, R55-7) asserts the 105 are `de-scoped`, the three-way total is 304, and the in-scope figures agree across the map, register and status.
- Open work shrinks to the 156 in-scope rows; the live capture, local sink and design-limit classification items continue under the same owner decision.
- Reversal is a new ADR that supersedes this one and restores the rows to `open`.
