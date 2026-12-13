---
status: ready
frame_review: false
dependencies: [071-65]
last_verified: 2026-12-13
---

## Slice 071-68 — Design-limit classification: intentional non-parity versus product change (docs only)

**Goal:** Classify each open row whose recorded reason is an unsupported callback or a config value not forwarded across the bridge, as `intentional non-parity` (keep the boundary, document the divergence) or `product change` (needs a bridge, seal, chamber-globals or callback-forwarding change), and hand the product-change candidates to the owner as a decision list.

**Plain summary.** Fifteen rows are sorted in [design-limit-classification.md](design-limit-classification.md): 2 intentional non-parity, 11 product-change candidates in five owner questions, and 2 (E-15, E-16) that are not design limits because the bridge already runs the hook. This is framing only: no code changes, no acceptance-map row changes, and no bridge or contract change without a separate owner decision. Main tradeoff: each product change unlocks a few rows but widens what crosses the airlock.

**Decision record.** Owner decision (sha256 2977aac88d098f0b219b8252b65387372ca93a42d292542bf72403aa261d4474): "(2) Classify the design-limit rows into intentional non-parity vs product change. Framing only; any bridge/contract change comes back to the owner as a decision. NOT authorized: product/contract changes without a separate owner decision."

### Acceptance criteria

1. **Scope.** The table covers E-06.3, E-06.6, E-06.9, E-15, E-16, E-18, E-19.2, E-19.3, SR-22.3, SR-35.3 and every other open row whose reason is an unsupported callback or a config not forwarded across the bridge (SR-02.1, SR-02.2, SR-25.2, E-03, E-04.5). Rows held open by R55-5 (SR-38/39/40, the 102 family) are excluded.
2. **Per row.** Each row records the current reason with `file:line` evidence, a classification, the concrete change needed, and the rows it unlocks.
3. **Owner decision list.** The document ends with numbered owner questions, each with a recommendation and tradeoff, grouped where one change unlocks several rows.
4. **No status change.** No row status in `docs/delivery/acceptance-map.md` or the gap register changes; no code changes.
5. **Verification.** `jig lint` passes, `bash oracle.sh` scores 1.0000, and the `test/adobe-071-*` checker tests pass.
