---
slice: 064-32 — first push query edge cases match stock
pass: compliance
verdict: needs-changes
reviewer: Claude Opus 5.5 (claude-opus-5.5) 146039dd, FINAL compliance on 5dc79364 (report plus supplement 1)
reviewed_at: 2026-11-30T17:40:26Z
prompt_source: review.py record-review compliance, final round 11 helper prompt applied as written (coordinator29)
---

# 064-32 FINAL compliance review (independent, read-only)

Head 5dc79364baae7f4881c8edb5c90efa821c82d32e, tree 243b9d179bbf17fed867891ee4cc990ec928b4c1, base 06fcee01594db0234ddefa62e62cb6a6d14ab224.
Checkout verified exact and clean at start (2026-11-30T17:20:32Z) and again before report (0 porcelain lines).

VERDICT: needs-changes

REASONING:
Runtime and tests meet AC1-AC5 (AC1 and AC5 b as owner-amended) and the frozen regression contract with the
2026-11-30 T5r substitution. Every mandatory mutant M1-M6 turns at least one relevant test red at the exact
candidate hashes, production restored clean after each, and exact-head CI 46467730703 passed both jobs on attempt 1.
Two adopter/canon doc items still describe a superseded state, while the slice record says they were reconciled.
Doc-only; no runtime change needed.

SPECIFIC ISSUES:
1. [Medium] CHANGELOG.md:17 - the Unreleased 064-32 bullet still ends "Round 7: a redirect navigation waits for the
   pending push's own request, so an identity request, another event type or the display's own request no longer
   releases it." That is the retired request-crediting mechanism. It contradicts CHANGELOG.md:16 ("No request is
   credited to a push") and ADR-0066. The slice's Reconciliation note (docs/specs/064-adobe-parity-inventory/
   slice-32-first-push-query-edge-cases.md:47) says CHANGELOG was rewritten; it was only partly. Fix: drop or replace
   the Round 7 sentence (e.g. "superseded by ADR-0066").
2. [Medium] docs/decisions/adr-0066-chamber-result-bridge-order.md:13 says "ADR-0063 is Accepted and stays
   byte-unchanged. This ADR cites it and narrows nothing in it." and :90 lists the ADR-0063 pointer as an open
   question "Not assumed". At this head ADR-0063 carries the owner-approved append-only amendment
   (adr-0063-host-command-entry.md:113) stating ADR-0066 replaces the round 8 mechanism. ADR-0066 now misstates
   the canon it governs. ADR-0066 is Accepted, so the correction needs owner sign-off (append-only dated note is the
   least invasive form). :91 "ADR number provisional" is likewise stale if numbering was already checked.

RECONCILIATION NOTES:
- Per-AC:
  - AC1 (owner-amended 2026-11-25): MET. b4 "AC1 (owner-amended)" differential: non-empty surfaces (["foo","bar"], [""],
    fragment-only) query in stock and ours; [] and absent answer from cache with identical wire/results/DOM. Hermetic
    alloy-connector tests cover raw pass-through.
  - AC2: MET. b4 "AC2" covers ""/null entries querying and non-string/non-array/duplicate rejection with stock's error
    text; connector tests pin raw pass-through (reverses 064-21, recorded in CHANGELOG and slice).
  - AC3: MET. b4 "AC3" warm and cold; connector test "notification-shaped push that passes scopes or surfaces is a query".
  - AC4: MET (no code change; b4 "AC4" differential).
  - AC5 (a, cold/warm by call order; b, owner-amended round 5 order per call pattern): MET. b4 AC5/round 4/5/6
    differentials; AC5 b both patterns x aborted/real navigation; round-6 barrier tests (issue/gate/both) keep the push
    exactly once with stock's body and display invoke before navigation intent; hermetic call-order and round-7
    rejected/failed-store tests.
- Regression contract (frozen T1-T9, M1-M4; owner 2026-11-30 T5r substitution; M5/M6):
  - T1 real b4 (late-Blob beacon before navigate). T2 hermetic + T2f real (fatal behind reserved beacon). T3, T9
    hermetic. T4/T8 real x3 Blob timings incl. reject. T5 hermetic no-request and fatal; T5r real consent ring
    (MAX_HELD_BEACONS) drop; T5p real wrapped host park -> cap only, later grant flushes the same body. T6 cap
    bounds (200-500 ms, no egress). T7 covered by existing display/renderer timeout tests (unchanged path).
  - Mutants (evidence-round11-final-m16, SHA256SUMS all OK; candidate hashes = my checkout's hashes for worker
    527e93f9..., index.js 519e2c89..., wrapped-sdk-host b9e8b1a1...; each mutant changes exactly one file):
    M1 (result not postInOrder): REAL red T4/T8 x3. M2 (fatal not postInOrder): REAL red T2f. M3 (request crediting
    reintroduced): HER red T3, T9. M4 (no markIssued on settle): HER red T3, T2, T5 x2, T5r. M5 (no markIssued on
    ring drop): HER red T5r. M6 (fabricated park settlement): HER red T5p. Restore: all six "dirty=0 prod-identical";
    final green HER 19/19, REAL 5/5 (filtered selector, 80 skipped) exit 0.
  - Retained limitation (owner 2026-11-30, honoured, not flagged): post-snapshot ring drop is not directly witnessed.
- Vacuous-test check: none found. Each new differential asserts stock's own wire first (non-trivial precondition)
  then equality; hermetic gate tests assert both "not released early" and "released within bound"; mutants confirm teeth.
  Scoped quality signals (round11-corrected-scoped-test-quality.yaml) all false; no test-quality findings.
- Principles (Airlock docs/product-vision.md): One boundary / capability-mediated - mediated: result/fatal ordering is
  inside the bridge, no new egress path; rig hooks are test-only (rig/). Cheap isolation - consent park stays
  pending (T5p), gate bounded by existing 250 ms cap. Memory-lean - pendingIssue Set cleared on settle/drop/dispose.
  Anti-drift - differentials against pinned Alloy 2.31.1. No violation.
- Engineering practices: approach aligns with Accepted ADR-0066 Option B; ADR signal handled (ADR-0066 + approved
  ADR-0063 amendment); 064-21 reversal and 064-29 DONE-record edit grounded in committed round-5 owner decision;
  decisions/README churn recorded as helper output (slice:144) - acceptable. No untracked TODOs found (High/Medium).
- CI: exact-head run 46467730703 attempt 1 success (browser-oracle 29 steps, hermetic-oracle 12 steps, all success).
  Earlier fb239b2c run 46448213112 attempt 1 failed with ['request','navigate','request'] in the pre-label assertion,
  arm unknown; attempt 2 passed. Green retries do not prove a flake; the slice records it as undiagnosed, and the
  arm-label change (test-only, b4 ~line 673) makes any recurrence attributable. Honest; residual stays open.
- Owner-approved items not re-litigated: AC1 amendment, AC5 b round 5, T5r substitution with limitation, ADR-0063
  append-only amendment. Not required: origin identity, universal push-before-navigation.

## Coverage ledger (all 25 delivered files, patch line ranges, read nontruncated)
1 CHANGELOG.md; 14 adapters/eds/host-command.js; 51 adapters/eds/index.js; 253 personalization-render.js;
277 connectors/alloy/alloy-chamber.worker.js; 294 connectors/alloy/connector.js; 395 docs/decisions/README.md;
436 adr-0063; 451 adr-0066; 548 adr-0066 frame critique; 622 refinement-todo; 635 slice-32-compliance (audit record);
741 slice-32-craft; 762 slice-32-frame-critique; 835 slice-32-history; 1054 slice-32-reconciliation; 1073 slice-29;
1090 slice-32 spec; 1242 064 spec.md; 1286 specs/README; 1308 rig/adobe-b1-replay.mjs; 1330 rig/b1-chamber-entry.js;
1356 test/adobe-apply-response-queue.test.js; 1658 test/adobe-b4-personalization.test.js; 2133 test/alloy-connector.test.js.
Lines read: 1-2192 of 2192. Patch sha256 90202b8893d7339359ac473fdbded6510b8423384a411b1ad273704c51c09216, equals git diff base..head.

## Evidence limits
- Read-only: no suites, mutations or installs run by me. Mutant and green runs are coordinator artifacts executed in
  another worktree (curly-winner); tied to this candidate by recorded base/tree headers and matching file hashes.
- REAL mutant/green runs use a filtered selector (5 tests); the full real suite at head is evidenced only by CI 46467730703 metadata.
- Scout not used; no indexed reliance. Source evidence = full delivered diff + exact-head checkout reads (grep/sed) + hashes.
- Historical reviews inside the diff read as audit records only, not authority. evidence-round11-attempt3 not used as proof.

## Native tool events (UTC, from events.log)
See events.log (start/checkout 17:20:32Z through report write). Source-reading durations not reconstructed.

---
# Supplement 1 (same reviewer, same head; ADR-0066 finding WITHDRAWN, not a surviving blocker)
# 064-32 final compliance - supplement 1 (reconciliation of findings, Scout corroboration)

Head 5dc79364baae7f4881c8edb5c90efa821c82d32e, tree 243b9d17, checkout re-verified clean (0 porcelain lines).
The original report.md, events.log and SHA256SUMS are kept unchanged. This file revises them where stated.

REVISED VERDICT: needs-changes (kept, on finding 1 alone). Finding 2 is withdrawn as a defect.

## Finding 2 - reconciled: withdrawn (no surviving incompatible decision)

Controlling text, ADR-0066 (Accepted 2026-11-25):
- :13 "Accepted (2026-11-25). ... ADR-0063 is Accepted and stays byte-unchanged. This ADR cites it and narrows nothing in it."
- :90 "Whether the owner wants to grant a one-line append-only pointer in ADR-0063. Not assumed. Without it, ADR-0063 stays unchanged and this ADR stands alone."
- :91 "The ADR number is provisional. Verify there is no collision on origin before any landing."

Later owner-approved text, ADR-0063:113:
"Amendment (2026-11-30): ADR-0066 replaces the round 8 request-crediting mechanism described above. ... No request is credited to a pending push. Display draining and the renderer's redirectWaitMs timeout exception are unchanged."

Reading:
- :90 is an open question framed as a conditional ("Whether the owner wants to grant ..."). "Not assumed" means the ADR did not presume the grant; "Without it, ..." states the fallback. It is not a prohibition. The owner later gave the separately required approval, so the condition is fulfilled.
- :13 is dated to acceptance (2026-11-25) and was accurate then. The phrase "narrows nothing" describes what ADR-0066 itself does. The 2026-11-30 change to ADR-0063 comes from the owner's own later amendment, not from ADR-0066.
- Neither line says anything that contradicts the later amendment. No decision in ADR-0066 survives that is incompatible with current canon. What is left is under-documentation: ADR-0066 has no back-pointer saying the open question was resolved. That is Low confidence and, per the helper rule, suppressed. No further Accepted-record amendment is required.
- :91 says the number is provisional pending an origin check. That is a pre-landing step, not a contradiction with canon. Not a finding.
- I was wrong to say in report.md that ADR-0066 "misstates the canon it governs". That wording is withdrawn.

## Finding 1 - reconciled: kept (Medium)

Controlling text: CHANGELOG.md, under "## [Unreleased]" (:14). Both bullets are live, adopter-facing entries.
- :16 "the redirect navigation gate (064-32, still in review) waits for each pending push to finish on its own. ... No request is credited to a push. The 250 ms cap stays as the backstop ..."
- :17 (tail) "Round 5: a push called behind an unawaited `applyResponse` is sent before that apply's redirect display, as stock (amends the 064-29 gate), ... A redirect navigation now waits up to 250 ms for a pending push (best effort). Round 6: the wait covers a push already dequeued but not yet issued, so the redirect no longer drops it; ... Round 7: a redirect navigation waits for the pending push's own request, so an identity request, another event type or the display's own request no longer releases it."

Why it stays:
- "Round 7" is a round number in a running list. It does not mark the sentence as historical or superseded. The Round 5 and Round 6 sentences in the same list still describe current behaviour, so a reader takes Round 7 as current too.
- "waits for the pending push's own request" claims the retired mechanism (ADR-0066:17, ADR-0063:113). It contradicts :16 in the same Unreleased section. The slice record (slice-32...md:47) says CHANGELOG was rewritten.
- An Unreleased CHANGELOG entry is not an Accepted record, so the correction needs no amendment ceremony.

Minimal correction (either one):
- (a) Delete the sentence from "Round 7:" to the end of :17. The live mechanism is already stated in :16.
- (b) Or keep the history and mark it, e.g. "Round 7 (superseded by ADR-0066, see the gate entry above): the gate briefly credited a push's own request; that mechanism is gone."

## Scout corroboration (supplemental, run AFTER the native reads; not a precondition of them)
- scout-ensure_fresh(since=5dc79364): indexed_through 5dc79364, since_satisfied true, 0 gap files, freshness basis tracked_manifest verified_current. Overall status "degraded": graph catch-up deferred for memory (629 pending paths), derived views not verified. I used no graph tools.
- scout-search (task-worded) returned bootAlloy adapters/eds/index.js:1927-1965 and :2346-2390, and createWrappedSdkHost core/wrapped-sdk-host.js:322-366. This is consistent with the native reads.
- scout-keyword_search, js lane:
  - NAVIGATION_GATE_MS index.js:1939/1944 (value 250).
  - pendingIssue Set :1938, empty-snapshot resolve :1942.
  - entry.issued/markIssued :2294; ring drop markIssued :2306; dispose span 2527-2544.
  - postInOrder worker :291; result :618; fatal :620.
  - carriesPersonalizationQuery connector.js:497 (shared by index.js:36/2151 and connector.js:399).
  These locations line up with the M1-M6 patch hunks (618, 620, 1836, 2199-2203, 2303-2306; core park ~364).
- The md lane ("byte-unchanged", "Not assumed", "pending push's own request", "credited") returned no hits. The native reads quoted above find these strings, so this is an index/content-mode gap, not absence. The doc findings rest on the native reads only.

## Unchanged from report.md
AC1-AC5 met; T/M contract and M1-M6 reds; CI 46467730703; evidence limits; coverage ledger.

## Artifact note
I appended supplement events to the original events.log by mistake. I then restored events.log to its original
445 bytes, and the original SHA256SUMS verifies again. The supplement events are now in events-supplement-1.log.
SHA256SUMS-supplement-1 covers all current files.
