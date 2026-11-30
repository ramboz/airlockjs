---
slice: 064-32 — first push query edge cases match stock
pass: craft
verdict: pass
reviewer: Claude Opus 5.5 (claude-opus-5.5) 9798ccc1, FINAL craft on eb0314ca
reviewed_at: 2026-11-30T21:39:20Z
prompt_source: review.py pr-review (craft helper prompt), final round 11; the reviewer also read the scout-pr-review skill, which the helper did not record as applied_skill
substrate: not-shown
applied_skill: none
---

# Slice 064-32 final craft review (exact head eb0314ca)

- Head eb0314cabf6e26e2f9360f7fc9bd33e45ddc5798, tree f2112465a47ea533699eaa70243786c4ab673a41, checkout clean (0 porcelain lines).
- Base 06fcee01594db0234ddefa62e62cb6a6d14ab224. My own `git diff 06fcee01..eb0314ca` is 25 files, 2254 lines, 225558 bytes, sha256 5e1bd359673457cb3ea610af0723e3de8c184eee9879f39fd417faf150490ab3. That matches the delivered patch byte for byte.
- Rubric: the generated craft helper prompt (120 lines, read in full) plus scout-pr-review SKILL.md (850 lines, read in full). Findings are private here. Nothing was posted or staged on GitHub, and no PR exists.
- Model: Claude Opus 5.5 (claude-opus-5.5). I'm on the same provider as the earlier reviewers, so provider independence is not confirmed.

```
VERDICT: pass

REASONING:
I read the full 2254-line diff. The runtime change is small and does what ADR-0066 and the amended slice say.
- The chamber posts `result` and `fatal` through `postInOrder` (connectors/alloy/alloy-chamber.worker.js 617-620), so they follow the bridge requests the event reserved.
- The adapter no longer credits requests to entries. Each push entry carries one `issued` promise. Settlement (runEntry finally), a consent-ring drop and dispose all resolve it. `navigationGate` races that set against the existing 250 ms cap (adapters/eds/index.js).
- The redirect `navigate()` is once-guarded (adapters/eds/personalization-render.js 347-361). So the timer path and the settle-then-gate path can't navigate twice.
- No seal, consent, allowlist or core path changed. The only core-touching mutation (M6) is test-side. That fits the product-vision rule that the main thread only captures and enqueues. The new hold is a bounded wait on the main thread, not new egress.
- Query and warmth rules share one predicate, `carriesPersonalizationQuery` (connectors/alloy/connector.js ~497), used by both host and chamber. Warmth comes from call order (`calledWarm`, `appliesIssued`), and the host strips page-supplied `viewCacheWarm`/`viewCacheCold`. `accepted` and `warmed(stored)` hooks keep rejected applies and failed stores from counting.

The tests are not vacuous.
- The hermetic T2, T3, T5, T5p, T5r, T6 and T9 cases assert both "not navigated yet" and "navigated after the named event". The real-Chromium T1, T2f, T4 and T8 cases assert order on the actual bridge.
- On clean 5dc79364, M1 to M6 each turned at least one test red (3, 1, 2, 5, 1, 1) and the restore was green (19/19 hermetic, 5/5 real). I checked that source, tests, rig and package are byte-identical between 5dc79364 and eb (`git diff 5dc79364 eb0314ca` on those paths is empty; only 3 doc files differ).
- CI 46475962013 attempt 1 on eb is green on both jobs, with 18/18 GATING steps in browser-oracle. The servo gate on 5dc79364 is composite 1.0 / threshold 1.0, exit 0.
- The scoped test-quality signals are all false.

The docs are honest about what isn't proved: the owner-approved T5 ring-drop limit, the parked-fetch cap, T9 retries, the `-t navigationGate` selector that matches nothing, and the undiagnosed earlier CI failure (not called a flake). I found no current defect that warrants a blocker.

SPECIFIC ISSUES:
- [nit][impl] Duplicated query predicate. The same `clean` predicate is written twice (connectors/alloy/connector.js:416 and :481). This was carried since round 3, and a drift between the two copies would split host and chamber behavior. A shared helper next to `carriesPersonalizationQuery` would fix it.
- [nit][impl] Index churn. The decisions index regeneration (docs/decisions/README.md) dropped dates and the ADR-0031 to ADR-0037 renumbering pointer, and it reworded several summaries. The slice records this as deliberate helper output (Round 11 final compliance section). docs/decisions/renumbering-2026-11.md still exists, so nothing is lost on disk, but the index no longer links to it. Worth a follow-up in the helper, not in this slice.
- [nit][impl] Wall-clock bounds. The hermetic timing assertions (`< 150` ms, `> 200` / `< 500` ms, test/adobe-apply-response-queue.test.js:315, 338, 349, 362, 392, 411) are wall-clock bounds under a shared CI runner. They passed at eb. Under load they are the likeliest new flake source, and this branch already has one undiagnosed timing failure.
- [nit][impl] Fixed sleep in T1. T1 ends on a fixed `page.waitForTimeout(1500)` (test/adobe-b4-personalization.test.js:1340) where the rest of the file moved to event polling (`until`). It's bounded and passed, but it's the same pattern earlier rounds removed.
- [nit][spec] Stale contract heading. The heading "Regression contract (frozen on ADR-0066 acceptance, round 9; not yet implemented)" (docs/specs/064-adobe-parity-inventory/slice-32-first-push-query-edge-cases.md:57) reads as current. Rounds 10 and 11 below it say it's implemented. It's dated, so it's not a canon conflict, but a reader skimming headings gets the wrong state.
- [nit][impl] Rig patches persist. The test-only rig commands patch `Array.prototype.entries` and `Blob.prototype.text` in the chamber worker for the life of the page (rig/b1-chamber-entry.js:47-61). `failBatchOnce` restores itself only when the marked event arrives. That's fine in rig code with one page per test, but a test that never sends the marker would leave the patch in place.
- [strength][impl] Mechanism replaced. Request attribution was dropped, not tuned. Settlement-only release plus `postInOrder` removes the whole same-type and untyped crediting class that failed rounds 6 to 8. T2, T3 and T9 pin that it stays gone.
- [strength][impl] Real red witnesses. Every mutation in the contract (M1 to M6) has a red witness on a source-identical commit, including M2, which round 10 could not reach until T2f added a real `drive()` catch.
- [strength][spec] Limits stated plainly. Residuals are written as observed limits with owner decisions cited, not as closure claims.

RECONCILIATION NOTES:
- Compliance already passed eb. I didn't re-grade the ACs.
- ADR-0066:13 ("ADR-0063 stays byte-unchanged") and :90-91 (open questions) are dated, conditional text. The approved, dated ADR-0063 amendment fulfils them, so I treat them as historical, not as conflicts. A back-pointer from ADR-0066 to that amendment would help readers. That's optional.
- The CHANGELOG Round 7 sentence is now marked "(superseded by ADR-0066)", so the last compliance finding is answered at eb.
- spec.md status lines (the 064-32 row at 555 and the clarification at the end) still describe the fb239b2c compliance state. That's accurate as dated history until the slice transition records the eb reviews.
- I didn't infer a push-before-navigation guarantee or an origin-ID requirement. The tests assert only "display before navigation intent" and "push sent once with stock's body", which match the governed guarantees.
- The in-diff review records (slice-32-compliance, -craft, -reconciliation, -frame-critique, -history, adr-0066-frame-critique) are audit records. I read them in full for fidelity, not as current claims. Their withdrawn and superseded findings are labelled as such.
```

## Evidence gaps

- Scout `ensure_fresh` reported `verified_current` at eb with 0 gap files, but status was degraded. Graph catch-up was memory-deferred (629 pending paths) and derived views were not verified. So I didn't rely on call-graph or impact answers.
- `review_pr` returned 0 symbols and whole-file roots for all 25 files. Its test rows were filename noise (322 omitted). Dead-code completeness is unknown. I did a manual full read instead.
- No local lint or suites (prohibited for this pass). Test results come from the coordinator's raw CI, gate and mutation outputs, which I read as data.
- I didn't read the pinned Alloy 2.31.1 bundle. Stock behavior claims rest on the delivered differentials.
- The earlier CI failure (46448213112 attempt 1) stays undiagnosed. Three passing diagnostic runs don't show it was a flake.
- No PR threads exist (Phase 0 not applicable). Independence from the earlier reviewers' provider is not confirmed.
