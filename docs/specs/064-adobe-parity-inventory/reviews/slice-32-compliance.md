---
slice: 064-32 — first push query edge cases match stock
pass: compliance
verdict: needs-changes
reviewer: Claude Opus 5.5 (claude-opus-5.5) 3be07185, FINAL compliance on fb239b2c
reviewed_at: 2026-11-30T16:34:35Z
prompt_source: review.py record-review compliance (round 11 helper prompt, applied as written by coordinator29); full report kept in secured session storage, sha256 10e8fa0595e4d002d68b30c7655eb85b81ef59a96c76101af5d76a494240d2b1
---

# FINAL compliance review — slice 064-32 (independent, read-only)

- Candidate head: fb239b2c3e97ba3cb0ee10fb2062cee0479401f2, tree e89e3deb66844126e5430a5ffc1f429372732420
- Base: 06fcee01594db0234ddefa62e62cb6a6d14ab224 (accepted vendor)
- Checkout verified exact and clean at 2026-11-30T15:51:52Z, rechecked 15:56:35Z
- Delivered diff: 25 files, 2056 lines, 204490 bytes, sha256 5bdcf147861a53213ca215f167938cac4b3dd207ad4108c1fe1a63fe49127017. Byte-identical to the coordinator's round11-full-delivered.patch.
- Helper prompt: round11-compliance-helper-prompt.txt, applied as written, with the two kickoff scope corrections below. These are scope corrections, not source changes:
  1. The test-quality snapshot is round11-scoped-test-quality.yaml: per-file-flood, assertion-thin and mock-heavy are all false. The helper's main snapshot was not used.
  2. Airlock's docs/product-vision.md design principles govern the principles check, not the helper's generic jig seven-principles wording.

```
VERDICT: needs-changes

REASONING:
Runtime and tests meet AC1–AC5 and the frozen ADR-0066 contract T1–T9. T5 is met as amended by the owner on 2026-11-30, with its retained temporal limitation. Mutations M1–M6 each turn red and restore green, so these tests are not vacuous. However, four delivered docs still describe the round 8 "credit a request to the oldest pending push" mechanism that ADR-0066 (Accepted) removed. The slice's deviation log says those same docs are reconciled. CI on the exact head also failed once on browser-oracle, in the redirect display-before-navigation test. That failure was not diagnosed. Its passing rerun leaves it unexplained, not disproved.

SPECIFIC ISSUES:
- CHANGELOG.md:16 — (High) States the gate "credits a request to the oldest pending push…; one that issues none is retired after the 250 ms cap." This is the round 8 mechanism. ADR-0066 and adapters/eds/index.js:1935-1937 say "No request is credited to an entry," and entries retire on their own settlement (result/fatal, ring drop, dispose), with the cap as the backstop. The adopter-facing changelog is wrong for the delivered behavior.
- docs/decisions/adr-0063-host-command-entry.md:109 — (High) The added consequence line says the navigation waits "for each pending push's own request, credited to the oldest pending entry that matches it (064-32 round 8)." This contradicts ADR-0066. The ADR-0066 frame critique raised the ADR-0063 pointer as an open question, and it was not resolved in the delivery.
- docs/refinement-todo.md:1425 — (High) Says the bounded gate "is open under Proposed ADR-0066". ADR-0066 is Accepted (2026-11-25).
- docs/specs/064-adobe-parity-inventory/spec.md:555 and :563 — (High) The decomposition line ends "nothing is implemented yet", and the §064-32 status note says "round 8 failed final review … pending owner decision". Both are stale: rounds 10–11 implemented ADR-0066 and the 2026-11-30 owner decision is recorded.
- docs/specs/064-adobe-parity-inventory/slice-32-first-push-query-edge-cases.md:47 — (High) Claims the CHANGELOG, the ADR-0063 consequence line, refinement-todo and the spec.md rows are "Reconciled". The four items above show they are not, so the reconciliation claim is false at this head.
- CI browser-oracle attempt 1 on fb239b2c (round11-doc-ci-attempt1-failed.log) — (Medium) test/adobe-b4-personalization.test.js:662-677, "prehides the body, sends the display with keepalive, then navigates, as stock". It received [request, navigate, request] where [request, request, navigate] was expected (assertion at :675). The loop at :673 runs over [stock, ours] and the log does not say which arm failed. If it was "ours", the display POST reached the network after navigation, which is the guarantee this slice must preserve. Attempt 2 passed, and nobody supplied or proved a flake. Exact-head real-browser gating evidence is therefore 1 pass in 2 runs, with one undiagnosed failure in the slice's guarantee area. It needs a diagnosis, an arm-identifying assertion, or an owner-recorded disposition before closure. It is not proof of a regression.
- docs/decisions/README.md:37-60 — (Medium) Besides adding the ADR-0066 row, the diff rewrites unrelated index summaries (ADR-0038–0047, 0061–0065 lose dates or change wording) and removes the "ADR-0031 to ADR-0037 … renumbering" paragraph. This is out of scope for the slice. Revert it, or record why it was done. The independent index gate passes, so this is a scope and churn issue, not a broken index.

RECONCILIATION NOTES:
- Rewrite the CHANGELOG 064-32 gate bullet and ADR-0063:109 to the ADR-0066 mechanism: bridge order, settlement-only retirement and the 250 ms backstop. Resolve or explicitly defer the ADR-0063 pointer question from the frame critique.
- Update refinement-todo:1425 to say ADR-0066 is Accepted. Refresh spec.md:555/563 to the round 10/11 state.
- Correct the slice:47 reconciliation claim.
- Record the CI attempt 1 browser-oracle failure in the slice residuals with its exact head, test, observed order and "arm unknown, undiagnosed". The current residual at slice:114 mentions only the earlier 064-21 B5 failure on another commit. Consider making the :673 loop assertion name the arm.
- Keep these residuals stated:
  - A drop after an existing gate snapshot is not directly witnessed (owner-approved T5 limitation).
  - A parked fetch releases only at the cap.
  - Vendor retry after settlement is outside the guarantee (T9).
  - T5p's chamber side is a hermetic Worker mock.
  - The `-t navigationGate` selector matches no tests.
- Record that the M2/M5/M6 receipts are from ba445d42. Runtime, test, rig and package files there are identical to fb239b2c; only the slice and history docs differ.
- Either revert the decisions/README.md churn or log it as a deliberate index regeneration.
```

## Per-AC evaluation

| AC | Met? | Evidence (source + tests) | Vacuous? |
|---|---|---|---|
| AC1 (amended 2026-11-25): non-empty invalid surfaces still query; cache-only only for empty or absent | Yes | connector.js `carriesPersonalizationQuery` (non-empty surfaces/scopes or defaultPersonalizationEnabled); b4 real differential on bodies and DOM; alloy-connector unit tests | No. Request-body differential against pinned stock |
| AC2: empty-string or non-string scope entries behave as stock | Yes | connector passes malformed scopes to Alloy as given (reverses 064-21); differential on body and settled result | No |
| AC3: proposition* event type with decisionScopes queries | Yes | connector: a notification push carrying a query becomes a query; differential test | No |
| AC4: placements spent by applyResponse, no fetch on warm cache; adopter note | Yes | No code change needed; differential "AC4"; JSDoc on `placements`. The ADR-0063 note is present, but :109 is otherwise stale (see issues) | No. Differential against stock |
| AC5 (clause b amended round 5): call-order cache, and push vs redirect-display order per call pattern | Yes, in code and tests | host-command `accepted`/`warmed(stored)`; index.js `appliesIssued`, `cacheWarmFor`/`cacheColdFor` by call order; navigationGate (setTimeout 0, then snapshot, then Promise.all or 250 ms cap); personalization-render settle → gate → navigate, with the timer path ungated and navigate idempotent; chamber `result`/`fatal` sent through postInOrder behind Blob-beacon slots | No. M1, M3 and M4 red (see below). The CI attempt 1 failure is in the adjacent 064-24 guarantee test, so this AC's real-browser evidence is 1 pass in 2 on the exact head |

### ADR-0066 contract T1–T9 and mutations

- T1, T4, T8 (real Chromium): green in the initial real b4 run (85/85). M1 turns T4/T8 red ×3, and they restore green 5/5 under `-t ADR-0066`.
- T2, T3, T5, T6, T9 (hermetic): 19/19. M3 turns T3 and T9 red. M4 turns T3, T2, T5 ×2 and T5r red. Both restore to 19/19.
- M1, M3 and M4 ran on a clean fb239b2c with the mutant applied; their SHA256SUMS verify.
- T2f: M2 red, restored green. T5r: M5 red (256 ms against the required <150 ms), restored green. T5p: M6 red, restored green. These ran on a clean ba445d42 (tree 4deca59a). Runtime, test, rig and package files there are identical to fb239b2c.
- T5 is accepted under the 2026-11-30 owner correction as an evidence substitution. It is not full post-snapshot temporal proof.
- The evidence-round11-attempt3 files are failed attempts only. They were not used as passing proof.
- T7: the existing bug 007 test (out of the diff). The initial full suite passed: 3244 passed, 227 skipped, EXIT 0, lint EXIT 0.
- Preserved behaviors checked in source:
  - Stock display-invoke-before-navigation intent (not universal push-before-navigation)
  - The snapshot, the 250 ms cap and the renderer-timeout exception
  - Display draining
  - Governance controls: the seal/consent ring, with drops releasing through markIssued
  - Serialized dispatch, via postInOrder
  - Query and cache behavior
  - core is unchanged base..HEAD
- Origin identity was not treated as an AC, per the round 9 retirement.

## Cross-cutting

- **Test quality:** the scoped snapshot fired no signals, so no test-quality finding is raised.
- **Principles** (docs/product-vision.md § Design principles, line 193+):
  - "One boundary, three payoffs": result/fatal stay behind the bridge order; nothing new crosses outside the airlock.
  - "INP-safe by construction": the main thread does only bounded gate waits; the 250 ms cap is unchanged.
  - No violation found.
- **Engineering practices:**
  - Tasks: there is no `## Tasks` section.
  - Approach: follows ADR-0066 Option B.
  - ADR: ADR-0066 is Accepted.
  - Tech debt: no TODO, FIXME or XXX was added.
  - Doc reconciliation fails (see issues).

## Evidence limits

- No local suites or mutations were run (read-only mandate). All runtime evidence is the coordinator's raw receipts plus CI metadata, checked against file hashes and commit identities.
- The initial hermetic, real and full logs do not stamp an exact head. They ran in the curly-winner worktree at about 06:18–06:27. test/adobe-apply-response-queue.test.js changed by 4 lines in ba445d42 (06:27:54), so the initial hermetic 19/19 run may predate that change. CI hermetic-oracle passed on ba445d42 and fb239b2c (attempt 2), which covers this.
- Which arm failed in CI attempt 1 cannot be determined from the log.
- The Scout text index was fresh at fb239b2c; its graph is degraded. Source reliance rests on exact-range reads of the checkout.
- Source-reading durations are not reconstructed. The native tool events in native-tool-events.jsonl are the only clocks.
- Not read, per the mandate: coordinator worklists, prior FINAL verdicts and implementation reasoning. The review-history files in the diff were read as audit records only.
