---
status: done
frame_review: false
dependencies: [071-65]
last_verified: 2026-12-13
---

## Slice 071-68 — Design-limit classification: intentional non-parity versus product change (docs only)

**Goal:** Classify each open row whose recorded reason is an unsupported callback or a config value not forwarded across the bridge, as `intentional non-parity` (keep the boundary, document the divergence) or `product change` (needs a bridge, seal, chamber-globals or callback-forwarding change), and hand the product-change candidates to the owner as a decision list.

**Plain summary.** Twenty-eight rows are sorted in [design-limit-classification.md](design-limit-classification.md): 14 product-change candidates in five owner questions, 2 intentional non-parity, and 12 that are not design limits (E-15, E-16, SR-21.x, SR-22.1/22.2, SR-23.x) because the bridge and the main-thread link filters already run the functions. Six command-reach and configure-state rows are listed as out of scope. This is framing only: no code changes, no acceptance-map row status changes, and no bridge or contract change without a separate owner decision. Main tradeoff: each product change unlocks a few rows but widens what crosses the airlock.

**Decision record.** Owner decision (sha256 2977aac88d098f0b219b8252b65387372ca93a42d292542bf72403aa261d4474): "(2) Classify the design-limit rows into intentional non-parity vs product change. Framing only; any bridge/contract change comes back to the owner as a decision. NOT authorized: product/contract changes without a separate owner decision."

### Acceptance criteria

1. **Scope.** The table covers E-06.3, E-06.6, E-06.9, E-15, E-16, E-18, E-19.2, E-19.3, SR-22.3, SR-35.3 and every other open row whose reason is an unsupported callback or a config not forwarded across the bridge (SR-02.1, SR-02.2, SR-25.2, E-03, E-04.5, E-06.1, E-06.4, E-05, SR-21.1 to SR-21.4, SR-22.1, SR-22.2, SR-23.1 to SR-23.4), under the inclusion rule stated in the document; command-reach (E-06.2, E-34, E-42) and configure-state (E-01, E-02, E-07) rows are listed as out of scope with the reason. Rows held open by R55-5 (SR-38/39/40, the 102 family) are excluded; see ADR-0072 and slice 071-67.
2. **Per row.** Each row records the current reason with `file:line` evidence, a classification, the concrete change needed, and the rows it unlocks.
3. **Owner decision list.** The document ends with numbered owner questions, each with a recommendation and tradeoff, grouped where one change unlocks several rows.
4. **No status change.** No row status in `docs/delivery/acceptance-map.md` or the gap register changes; no code changes.
5. **Verification.** `jig lint` passes, `bash oracle.sh` scores 1.0000, and the `test/adobe-071-*` checker tests pass.

The slice also edits the reason column of the 105 `de-scoped` rows in `docs/delivery/acceptance-map.md` to cite ADR-0072 ("De-scoped by ADR-0072; previously held open because: <original reason>"). No status or other row changes.

### Review record

Review date: 2026-12-13. Fresh independent Opus review of the slice commit `cd320a852eb9b1b31d36ab5be4d32730596cc9f9` (tree `b6ff2257d7ae706daae7c1581a68915913848fb0`): PASS (v3; v1 and v2 findings 68-1 to 68-8 resolved). The slice changes no row status; it classifies 28 rows and prefixes the reason of the 105 de-scoped rows with the ADR-0072 citation.
