---
slice: 064-32 — first push query edge cases match stock
pass: arch
verdict: pass
reviewer: Claude Opus 5.5 (claude-opus-5.5) 9dd0f816, FINAL architecture on eb0314ca
reviewed_at: 2026-11-30T18:44:38Z
prompt_source: review.py arch-review (arch helper prompt) plus arch-review skill, final round 11, applied as written (coordinator29)
substrate: not-shown
applied_skill: none
---

# Architecture Review: slice 064-32 (ADR-0066 settlement-ordered navigation gate)

Exact head eb0314cabf6e26e2f9360f7fc9bd33e45ddc5798, tree f2112465a47ea533699eaa70243786c4ab673a41, base 06fcee01594db0234ddefa62e62cb6a6d14ab224. Own checkout verified clean at that head. Delivered diff: 25 files, 2254 lines, 225558 bytes, sha256 5e1bd359673457cb3ea610af0723e3de8c184eee9879f39fd417faf150490ab3. It is byte-identical to the coordinator patch (cmp equal) and was read in full.

Skill applied: installed arch-review (ADR / system-evolution mode), normalized to the jig helper envelope and to this slice's scope. Governing sources: the slice 064-32 file with its dated owner amendments, Accepted ADR-0066, the approved 2026-11-30 ADR-0063 amendment, docs/architecture.md and the Airlock design principles in docs/product-vision.md. Airlock principles win over the generic helper principles.

Perspectives selected: Technical soundness, Reliability and failure modes, Security and trust boundary (the seal and consent), Migration and consumer impact (ADR-0063 public handle and the 064-29 gate it amends), AI-native maintainability. Skipped Scalability: the only scaling knob is the existing 200-entry ring and the 250 ms cap, both unchanged. Skipped Operational and LLM: no new service, and no model inference in scope.

VERDICT: pass

REASONING: The change keeps the airlock shape intact. The chamber orders its own `result` and `fatal` behind the bridge slots the event reserved, and the host gate retires an entry only on that settlement, a consent-ring drop or dispose, so no request is ever credited to a push. There's no new message type, no `core/` change and no new capability, and every retirement path has a mutant that turns a test red at a source/test state identical to this head. What's left is documentation fidelity and one undiagnosed earlier CI order failure, which I'd keep visible but don't see as a reason to block.

SPECIFIC ISSUES:
- [strength][impl] connectors/alloy/alloy-chamber.worker.js:618 and :620. `result` and `fatal` go through the existing `postInOrder` queue (:291-299), so they trail any slot a Blob beacon reserved (:319-321). This is the smallest possible move: the ordering lives where the requests are born, inside the chamber, with no envelope change. M1 and M2 each turn the real-Chromium T4/T8 and T2f tests red.
- [strength][impl] adapters/eds/index.js:1933-1946, :2293-2297, :2306, :2533. One `issued` promise per non-front entry, resolved in `runEntry`'s finally, on a ring drop and on dispose. The gate snapshots after one macrotask and waits under the existing 250 ms cap. This is the settlement contract ADR-0066 decided. M3 (credit a request), M4 (no settle), M5 (drop without release) and M6 (fabricated park settlement in the real core host) are all killed in the hermetic lane.
- [strength][impl] A parked fetch stays parked. T5p shows no egress and no synthetic answer, and only the cap releases the navigation. That respects the seal: the gate never lets consent-held egress through and never invents a response.
- [strength][impl] rig/b1-chamber-entry.js:54. The fatal injection (`rig:failBatchOnce`) lives in the rig entry, not in the production worker. The production chamber diff is 3 added and 2 removed lines.
- [strength][impl] adapters/eds/personalization-render.js:369-370. The renderer stays host-agnostic. It takes an optional `navigationGate` dep, swallows its errors, and the `redirectWaitMs` timeout path still navigates without it. A broken gate can't keep a visitor on a hidden page.
- [nit][spec] docs/decisions/README.md:54-56. The regenerated index gives ADR-0063, 0064 and 0065 summaries that start with "- Before this ADR" or "- Today's path" (a bullet inside a bullet), and the regeneration rewrote summaries for unrelated ADRs (0038 onward) and dropped the ADR-0031 to ADR-0037 branch note. The slice records this as deliberate helper output. It's a derived index, so I'd fix the summary source or the generator later rather than hand-edit.
- [nit][spec] docs/decisions/adr-0066-chamber-result-bridge-order.md:13 and :90. "ADR-0063 ... stays byte-unchanged" and the open pointer question are dated 2026-11-25. The owner's 2026-11-30 amendment (adr-0063-host-command-entry.md:111) answered that question. It's historical text, not a live conflict, and Accepted records aren't mine to edit. A reader landing on ADR-0066 first will still read it as current.
- [nit][spec] docs/decisions/adr-0066-chamber-result-bridge-order.md:91. The ADR number is still marked provisional. That's a landing check (collision on origin), not a design issue.
- [nit][impl] connectors/alloy/connector.js:416 and :481. The `clean` list predicate is defined twice with the same body. Small, but it's the kind of thing that drifts when one copy gets a fix.
- [nit][impl] adapters/eds/index.js:1945. The gate waits on every pending non-front entry, including pushes that have nothing to do with the redirect. ADR-0066 point 3 accepts this and the 250 ms cap bounds it. It does mean a page with a slow unrelated push pays up to 250 ms on every redirect.
- [nit][impl] docs/specs/064-adobe-parity-inventory/reviews/slice-32-craft.md:4, slice-32-reconciliation.md:4, slice-32-compliance.md:4. At this head the in-repo records still carry needs-changes (round 3 stubs, and the 5dc79364 compliance pass). The eb passes aren't recorded yet. Expected before landing, but the records must be updated then. I didn't adopt any finding from them.

RECONCILIATION NOTES:
- I didn't impose a push-before-navigation contract or an origin-ID mechanism. ADR-0066 rejected crediting and the slice asserts only the stock edge (display on the wire before the navigation intent).
- ADR-0063's 2026-11-25 "byte-unchanged" text versus its 2026-11-30 amendment is a dated decision fulfilled by later owner approval. I treat it as history, not contradiction.
- The 064-29 gate (a push behind an apply waited for render) is amended to wait on the apply's `warmed` hook (adapters/eds/host-command.js hooks, index.js:2460). That's the owner's round 5 decision and the 064-29 slice text is updated to match.
- The connector now passes malformed scope and surface lists to Alloy as given (test/alloy-connector.test.js, 064-32 cases). That reverses 064-21's dedupe/drop on purpose, for stock parity. The `viewCacheCold` hint is stripped from page input (index.js:2188) before the host sets it, so a page can't forge it.
- Quality metrics: any main-based template metrics are invalid for this vendor span. The scoped snapshot (round11-corrected-scoped-test-quality.yaml) reports per-file-flood, assertion-thin and mock-heavy all false. Source and tests are unchanged since it was taken, so it still applies.

## Summary

ADR-0066 replaces round 8's request crediting with settlement. The chamber orders its own answers behind reserved bridge slots, and the host's redirect gate waits for each queued push to settle, capped at 250 ms. The design is lean, stays inside the airlock and respects the seal. I'd let it proceed. The open items are documentation fidelity and one undiagnosed CI order failure.

## Strengths

- No new boundary surface. Same messages, same core, same capabilities. The fix sits where the ordering problem starts.
- Retirement is closed over three events (settle, ring drop, dispose) plus the cap. That's small enough to reason about, and each path has its own mutant.
- Consent stays authoritative. Parked egress stays parked and the cap releases the navigation, not a fake answer.
- The renderer degrades safely. Gate errors are swallowed and the timeout path skips the gate.
- Honest evidence. The record says "undiagnosed" and "not a flake" where that's the truth, and names the drop-after-snapshot limit as owner-approved.

## Findings

### Risks

**1. The earlier b4 order failure is unexplained**
CI 46448213112 attempt 1 on fb239b2c failed "prehides the body ... then navigates" with `[request, navigate, request]`. Attempt 2 and three local runs passed. The arm wasn't named then, so I can't tell whether stock or ours flipped. This slice touches exactly that ordering (gate before navigate). Exact-head CI 46475962013 attempt 1 passed all 18 gating steps, and the arm label is now at test/adobe-b4-personalization.test.js:675, so the next failure will say which arm. Passing repeats aren't proof it's a flake. Mitigation: keep it on the residual list and look at the arm name the first time it recurs.
*Perspective: Reliability*
*Severity: Moderate*

### Gaps

**2. Drop after the gate snapshot isn't directly witnessed**
T5r proves a dropped push sends nothing and leaves no pending entry for a later navigation. A drop that lands after a gate has already snapshotted is covered by code (index.js:2306 resolves the same promise the gate is waiting on) but not by a test that isolates it. Two attempts with real and fake timers didn't isolate it. The owner approved the bounded proof. I agree that's acceptable, since the cap bounds the worst case at 250 ms.
*Perspective: Reliability*
*Severity: Moderate*

### Trade-off challenges

**3. One global gate for all pending pushes**
Waiting on every pending entry is simpler than matching a push to the redirect, and matching is what failed in round 8. The cost is up to 250 ms on a redirect when an unrelated push is slow. ADR-0066 states this. Worth watching once there's real-page redirect telemetry.
*Perspective: Technical soundness*

## Out of scope, worth tracking

- Generator output for the decisions index (README.md summaries and the dropped branch note).
- A dated forward pointer in ADR-0066 to the ADR-0063 amendment, if the owner wants one later.
- The provisional ADR-0066 number check before landing.
- Updating the in-repo review records to the eb passes at landing.

## Completeness check

Problem, constraints, options (A crediting, B settlement), decision, kill criteria and assumptions A1-A3 are all in ADR-0066. Failure modes (lost result, parked fetch, ring drop, dispose, fatal) are listed and tested. Rollback is a revert of a small, isolated diff. Missing only what's listed under Gaps.

## Questions for the author

1. When the b4 order test fails again with the arm label, do you want that to reopen 064-32 or go to a new bug record?
2. Should the decisions-index summaries for ADR-0063 to 0065 get a summary field so the generator stops pulling the first Context bullet?

## Verdict

**Ready to proceed:** Yes
**Reasoning:** The settlement design is lean, inside the boundary and mutation-backed, and nothing left is a contract problem.

## Evidence and limits

- Source identity: `git diff --stat 5dc79364..eb0314ca` over adapters, connectors, core, rig, test, contracts and package files is empty. Only review docs differ (3 files). The eb blob hashes for the chamber worker (527e93f9...3785), adapters/eds/index.js (519e2c89...057d) and core/wrapped-sdk-host.js (b9e8b1a1...86e4) match the mutation candidate file.
- Mutation lane (clean 5dc): M1 and M2 red in real Chromium (T4/T8 x3, T2f). M3 to M6 red in the hermetic lane (T3/T9; T3/T2/T5/T5/T5r; T5r; T5p). Each restored clean and prod-identical. Green restored in both lanes. SHA256SUMS all OK.
- Servo gate on clean 5dc: composite 1.0, threshold 1.0, pass, identity before and after unchanged.
- CI 46475962013 attempt 1 at eb: success. browser-oracle 18 of 18 gating steps passed. The hermetic-oracle job passed; it has no steps named GATING.
- Limits: I ran no suites (that lane belongs to the writer). REAL mutant runs used the `-t ADR-0066` selector (5 tests). T5p uses a hermetic Worker mock with the real host park path. The diag runs were on fb239b2c plus the arm label, not eb. I read the limitation folder's hashes, attempt patches and run summaries. I didn't read its two session-journal snapshots: they hold session reasoning, which the kickoff excludes.
- Scout: ensure_fresh since eb reported text index current at eb (tracked manifest verified, 0 gap files) but status degraded: graph repair pending, waiting for memory, 629 paths pending. Derived views weren't verified. The semantic query returned off-topic results, so I relied on literal keyword hits (all six identifiers resolved to the expected file:line) and direct file reads at head.
