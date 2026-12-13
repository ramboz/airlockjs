---
status: done
frame_review: false
dependencies: [071-55, 071-66]
last_verified: 2026-12-13
---

## Slice 071-67 — De-scope the 105 rows held open by R55-5 (ADR-0072)

**Goal:** Record the owner de-scope of the 105 R55-5 rows as ADR-0072 and apply it to the acceptance map, with a new `de-scoped` status and a denominator rule. Docs and checker tests only; no product code.

**Plain summary.** The 105 rows (SR-38, SR-39, SR-40 and the 102-ID media, push, conversation and streaming list) were forced open. The owner removed them from scope. The map now shows 43 accepted, 156 open and 105 de-scoped; the in-scope total is 199, so the measure reads 43 of 199 in scope (still 43 of 304 against all active IDs).

**Decision record.** Owner decision (sha256 2977aac88d098f0b219b8252b65387372ca93a42d292542bf72403aa261d4474): "(4) De-scope the 105 rows held open by R55-5. Record it as an owner decision/ADR in the acceptance map. NOT authorized: product/contract changes without a separate owner decision." See [ADR-0072](../../decisions/adr-0072-descope-r55-5-rows.md).

### Acceptance criteria

1. **ADR.** `docs/decisions/adr-0072-descope-r55-5-rows.md` records the decision and the denominator rule; the decisions index lists it.
2. **Status.** The 105 rows (SR-38, SR-39, SR-40 and the pinned `FAMILY` list) have disposition `de-scoped` in the map, keep their category and reason, and none is accepted or open.
3. **Denominator rule.** The map reads `Accepted on head evidence: N of 304`, `Open: M of 304`, `De-scoped: 105 of 304` and `In scope: N of 199`; accepted + open + de-scoped equals 304.
4. **Checker.** `test/helpers/acceptance-map-check.js` accepts the `de-scoped` disposition, asserts the 105 are de-scoped (not open), and checks the three-way total and the in-scope tally; `test/adobe-071-55-acceptance-map.test.js` and `test/adobe-071-56-acceptance-checker.test.js` pass.
5. **Consistency.** The map, gap register, status board, spec.md, specs README and CHANGELOG cite ADR-0072 and agree on 43 accepted, 156 open, 105 de-scoped, 199 in scope; release closeout blockers 3 and 4 remain open.
6. **No product change.** Only docs and checker tests change.
7. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> <reviewer> covers:071-67` from a fresh Opus review.
8. **Verification.** `bash oracle.sh` composite 1.0000; the two checker tests pass; `jig lint` passes.

### Review record

Review date: 2026-12-13. Fresh independent Opus review of the slice commit `c76072169d7ba55055373b2b4018d54a04fbb60a` (tree `5ed6492949d3977e242cdbbaec9a264f9b21d387`): PASS. Exactly 105 rows changed to `de-scoped`; 43 accepted, 156 open, 105 de-scoped; 43 of 199 consistent across the map, register, status, spec, README, CHANGELOG, ADR and slice; the checker rejects a reverted or extra de-scoped row. The slice accepts no rows, so it has no per-ID review file.
