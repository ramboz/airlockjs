---
status: done
frame_review: false
dependencies: [071-66]
last_verified: 2026-12-13
---

## Slice 071-69 — Sink design ADR: a local receiving sink as an ADR-0039 evidence layer (docs only)

**Goal:** Write [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md), the design of a local HTTP receiver that the pinned stock Alloy and the chamber post to instead of Adobe Edge, with 0 outbound traffic, used as an evidence layer under ADR-0039. No product code, no harness code and no row changes in this slice.

**Plain summary.** The owner authorized a local receiving sink with no outbound traffic (item 1, about 35 rows). This slice records how it would work before anything is built: when a sink-served answer counts as "recorded", how each answer is traced to a real recorded Edge body, how a run proves nothing left the machine, which rows it can and cannot move (with an estimate checked against recent yields), and a batch plan. Main tradeoff: the sink moves request-side rows well and response-side rows little, so the expected yield is about 13 rows against a ceiling of 32; rows that need a product or contract change are listed for the owner and not counted.

**Decision record.** Owner decision (sha256 `2977aac88d098f0b219b8252b65387372ca93a42d292542bf72403aa261d4474`): "(1) Local receiving sink with no outbound traffic, as an ADR-0039 evidence layer (~35 rows). NOT authorized: product/contract changes without a separate owner decision." The 105 R55-5 rows (SR-38/39/40 and the 102 family IDs, `slice-55-acceptance-count.md:66 (AC5 is at :62)`) are out of scope.

### Acceptance criteria

1. **ADR exists in the repo format.** `docs/decisions/adr-0073-local-receiving-sink-evidence-layer.md` has Status, Context, Decision Options Considered, Recommended Decision and Consequences, a plain-language summary, and an index line in `docs/decisions/README.md`.
2. **Recorded versus synthetic (a).** The ADR states the exact conditions under which a sink-served response counts as recorded under ADR-0039 and the 071-56 rule, and what is synthetic.
3. **Provenance and matching (b).** Every served body is traced to a fixture path, fixture and body sha256, capture date and a written request-matching rule; a request with no recorded match is refused, the row stays open, and nothing is synthesized.
4. **Offline-guard proof (c).** The ADR says how a run proves 0 outbound (resolver deny-all, per-test counters asserted 0, a sink receipt cross-check) and how that is recorded per run.
5. **Rows (d).** The ADR enumerates the candidate rows from `docs/delivery/acceptance-map.md`, each tier with its reason, excludes the 105 R55-5 rows, and gives an estimate checked against 071-63 (9 of 20), 071-65 (1 of 12) and 071-66 (4 of 9).
6. **Batch plan (e).** About 10 rows per batch, each with a per-batch check.
7. **No contract change (f).** The ADR changes no product contract (bridge, seal, chamber globals, callback forwarding); rows that would need one are listed under "needs owner decision" and not counted. The 12 hook and filter rows that 071-68 classifies as retry (E-15, E-16, SR-21.x, SR-22.1/2, SR-23.x) are owned by the 071-68 retry slice (which may reuse the sink's request capture) and not counted here.
8. **Reuse is cited.** Every reuse claim of existing harness or fixture code carries a `file:line` that exists on this head.
9. **Minimal edits.** Apart from the ADR, this slice file, the ADR index line, and one 071-69 row each in `spec.md` and `docs/specs/README.md`, no file changes; the acceptance map, gap register and status rows are untouched.
10. **Verification.** `python3 <jig> lint` reports no finding for this slice or ADR-0073; `bash oracle.sh` composite 1.0000; the scoped `test/adobe-071-*` vitest run passes.
11. **Fresh review.** The head carries `Jig-Spec: 071-69` and, after the coordinator's fresh Opus review, `Jig-Review: pass tree:<tree> <reviewer> covers:071-69`; the slice flips to `done` only at stamp time.

### Review record

Review date: 2026-12-13. Fresh independent Opus review of the slice commit `97ae4651fb084c535bd962b2abbb490b8c273a03` (tree `16e37c01dc868d7fd8fcdd26d19ea34adb19c5c6`): PASS (v8; findings of v1 to v7 resolved). The slice changes no row status and no product code; ADR-0073 is Accepted as a design, and no row counts until a batch (071-71 to 071-74) passes its own review.
