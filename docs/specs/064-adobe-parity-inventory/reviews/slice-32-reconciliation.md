---
slice: 064-32 — first push query edge cases match stock
pass: reconciliation
verdict: needs-changes
reviewer: Claude Opus 5.5 (claude-opus-5.5) 6365cb64, final reconciliation on 4c71aa63
reviewed_at: 2026-11-30T21:39:20Z
prompt_source: review.py reconciliation (reconciliation helper prompt) with two scope corrections (manifest full_paths span; Airlock product-vision governs), final round 11
---

# 064-32 final reconciliation review (round 11)

Reviewer session 6365cb64-6527-4c4a-846c-3757655789d9, Claude Opus 5.5, default tier. Read-only.
Started about 2026-11-30T19:19Z, report written 2026-11-30T19:33Z.

## Scope and identity

- Checkout: HEAD `4c71aa633e86efaf82ff029d8a26272cc958ea48`, tree `69483c8a538e03a81762317bc01d15783a42f032`, clean porcelain (checked at start and again at 19:32:47Z).
- Campaign span: accepted vendor base `06fcee01..4c71aa63`, 26 paths, 29 commits. Scope correction 1 applied: I used the manifest `full_paths`, not `main...HEAD`. My own `git diff --name-only` matches the manifest exactly.
- Scope correction 2 applied: Airlock `docs/product-vision.md` governs, not the generic jig principles. The eb..HEAD delta is docs-only, so no product principle is in play there.
- Full patch `06fcee01..HEAD`: 26 files, 2349 lines, 241674 bytes, sha256 `9955d996e0806e1dda77ab18303e5a3d351db0851adcb753329ed656df026ff7`. `cmp` equal to round11-reconciliation-full.patch.
- Delta `eb0314ca..HEAD`: 7 files, 526 lines, 62225 bytes, sha256 `2ab6686a2ecc187229bc43e02b194d0e285ee0db3bbb05428e318224df16c9b4`. `cmp` equal to round11-reconciliation-delta.patch.
- Source, test, rig, package and Accepted ADR files: unchanged from `eb0314ca` to HEAD. Adapters and connectors unchanged from production `f39aa2ce`. Only `test/adobe-b4-personalization.test.js` differs between `ba445d42` and `eb0314ca` (2 lines, the named-arm assertion from `a7ed13f7`). `5dc79364` (mutation source) has no source/test/rig diff against `eb0314ca`, so the M1 to M6 evidence binds to the reviewed runtime.
- `git diff --check 06fcee01 HEAD`: clean.
- CI round11-reconciliation-ci.json: headSha `4c71aa63`, run 46490841425 attempt 1, success. browser-oracle 18 of 18 GATING steps green, hermetic-oracle green (it has no GATING steps).
- SHA256SUMS verified OK in round11-doc-completion-compliance/, round11-final-craft/, round11-final-arch/ and evidence-round11-final-m16/.

Evidence limits: I didn't use Scout. This was a doc-fidelity pass and I answered the few source questions from the actual diffs, so there's no graph-level claim here. I ran no suites, no mutations and nothing on the network. Execution claims rest on the immutable records and CI json listed above.

```
VERDICT: needs-changes

REASONING:
The deviation log, nit dispositions, residuals and the three recorded passes match reality. The
in-repo compliance, craft and arch bodies are byte-identical to the immutable originals. Source,
tests, rig and Accepted ADRs are unchanged from the reviewed head eb0314ca, and CI is green at
4c71aa63. The problem is live status prose. The Round 11 sweep says it checked the spec.md status
rows and refinement-todo, but at this REVIEWED head five live lines still say 064-32 is IN_PROGRESS
or that no final review passed. That's the same class of drift the fb239b2c compliance failure
caught, and a reader landing on spec.md row 10 or refinement-todo gets the wrong state. All fixes
are docs-only and small.

SPECIFIC ISSUES:
- [MEDIUM] docs/specs/064-adobe-parity-inventory/spec.md:51 - row 10 says "064-32 (IN_PROGRESS,
  not yet closed". The slice is REVIEWED (spec.md:555, :563, slice frontmatter, board :217).
- [MEDIUM] docs/specs/064-adobe-parity-inventory/spec.md:64 - B4 amendment says "064-32
  (IN_PROGRESS, final review not passed)". Final passes are recorded at eb0314ca.
- [MEDIUM] docs/specs/064-adobe-parity-inventory/spec.md:79 - Personalization row says "first push
  query edge cases are open in 064-32, IN_PROGRESS".
- [MEDIUM] docs/refinement-todo.md:1425 - says "064-32 is IN_PROGRESS (final review not passed)"
  and "still IN_PROGRESS after a failed final compliance review on fb239b2c". Not touched in the
  eb..HEAD delta. This contradicts the sweep at slice :158-:160, which lists refinement-todo as
  checked.
- [MEDIUM] docs/specs/064-adobe-parity-inventory/slice-32-first-push-query-edge-cases.md:81 - the
  Findings opener says "No acceptance criterion is accepted yet ... no final review has passed".
  It reads as current and has no historical pointer (Round 10 got one at :117).
- [LOW] slice-32-first-push-query-edge-cases.md:127 - Round 11 ring-drop section says "Nothing here
  is accepted and no review has passed". Dated, but without the "historical, see closeout" pointer
  the Round 10 section has.
- [LOW] reviews/slice-32-reconciliation.md:4 and :13 - frontmatter says `verdict: needs-changes`
  while the round 3 body records the verdict word as pass, and the stub says no later pass
  supersedes it. Fine as a stub, but this pass should replace or supersede it when recorded.
- [LOW] slice-32-first-push-query-edge-cases.md:158 - "ADR-0063 carries one append-only dated
  amendment" is true for round 11 (a7ed13f7). Across the campaign span the ADR-0063 consequence
  line was rewritten in place in 794c7c67, 77041b6f, e612d73b, b850dae1, 39f11575 and e808b4b1
  while the ADR was Accepted. Those are earlier, already-reviewed rounds, so I'm not calling it a
  canon conflict. Scoping the sentence to "in round 11" would keep it accurate.
- [LOW] The sweep (slice :156-:172) has no per-path ledger and doesn't name the derived board
  docs/specs/README.md. Every other path is accounted for somewhere (see ledger below).
- [LOW] Deferred nits at slice :94, :169-:171 (duplicated predicate, wall-clock bounds,
  waitForTimeout(1500), rig patches, index generator, the awaited-apply order "owner: a follow-up
  slice") live only in the slice. Nothing in docs/inbox.md or refinement-todo tracks them, so they
  can drop out once the slice closes.
- [LOW] Review-record frontmatter: `prompt_source` says the helper was "applied as written" while
  the compliance body says the scope corrections were applied. Craft `applied_skill: none` sits
  next to a prompt_source naming scout-pr-review, and the craft body says SKILL.md was read in
  full. Bodies are faithful; only the metadata wording is loose.

RECONCILIATION NOTES:
- Fix the five MEDIUM lines to say REVIEWED (final compliance, craft and arch passes at eb0314ca),
  not reconciled and not DONE. Keep the fb239b2c failure as dated history.
- Add docs/specs/README.md to the sweep, and optionally a one-line-per-path ledger.
- Add historical pointers at slice :81 and :127, matching :117.
- Scope slice :158 to round 11.
- Park the deferred nits in docs/inbox.md or refinement-todo so they survive DONE.
- Record this pass in reviews/slice-32-reconciliation.md and mark the round 3 stub superseded.
- Nothing here needs source, test, rig or Accepted ADR changes. No residual has to be resolved.
```

## What I checked and found OK

- Record fidelity: the three in-repo review bodies equal the original report.md files byte for byte. `reviewed_at` 18:44:37Z/18:44:38Z is the helper's recording time. The underlying clocks are arch 18:30:57Z to 18:38:53Z and compliance events 18:07:58Z to 18:11:30Z.
- Nit dispositions match the craft and arch nits: duplicated predicate (connector.js :416/:481), index churn, wall-clock bounds, T1 `waitForTimeout(1500)`, rig patches, ADR-0066 :13/:90/:91 kept historical, provisional ADR number with the namespace check recorded. The stale contract-heading nit is fixed (slice :57 points to the closeout).
- Arch's "global gate for all pending pushes" is what ADR-0066 accepted. The b4 risk is carried as a residual.
- Residuals are stated truthfully. T5r proves the pre-snapshot drop leak only (owner-approved substitution, no direct post-snapshot temporal witness). T5p host park is real, the chamber side is a Worker mock. The 250ms cap and 200-entry ring are unchanged. Vendor retries are outside T9. The b4 previous failure arm is unknown and undiagnosed, with no flake proof. The older B5 residual is kept.
- M1 to M6 mapping matches the evidence-round11-final-m16 files (patch, mutant hashes, HER and REAL red, restored green). I don't see an invented disposal-specific mutant or a full-harness universality claim.
- ADR-0063 round 8 line (about :109) is covered by the dated 2026-11-30 amendment (:113). Read together with ADR-0066's conditional OQ, that's a dated record and not a conflict.
- CHANGELOG :16-:17 says "still in review" and marks round 7 superseded. Acceptable for an unreleased REVIEWED slice.
- No internal absolute paths in tracked prose. The only `session-state` hits are the GA4 domain term (CHANGELOG :97, adapters/eds/index.js, refinement-todo :111, board :145/:154).

## 26-path coverage ledger

| Path | Disposition |
|---|---|
| CHANGELOG.md | Read. OK, "still in review", round 7 superseded. |
| adapters/eds/host-command.js | Read diff. `hooks.accepted()`/`warmed()`, matches deviation log. Unchanged since f39aa2ce. |
| adapters/eds/index.js | Read diff. `issued` promise, `navigationGate` with 250ms cap, ring drop `markIssued`. Matches ADR-0066 and log. |
| adapters/eds/personalization-render.js | Read diff. Optional navigationGate dep, errors swallowed. Matches log. |
| connectors/alloy/alloy-chamber.worker.js | Read diff. `postInOrder` for result/fatal. Matches ADR-0066. |
| connectors/alloy/connector.js | Read diff. Duplicated predicate, deferred nit (slice :169). Tracking gap (LOW). |
| docs/decisions/README.md | Derived index. Slice :144 records `adr.py index` no-op. OK. |
| docs/decisions/adr-0063-host-command-entry.md | Read history. Round 11 append-only amendment OK. Earlier in-place edits (LOW, :158 wording). |
| docs/decisions/adr-0066-chamber-result-bridge-order.md | Accepted, unchanged eb..HEAD. Historical lines kept per nit. OK. |
| docs/decisions/reviews/adr-0066-frame-critique.md | Read. Dated record. OK. |
| docs/refinement-todo.md | :1425 stale IN_PROGRESS (MEDIUM). |
| reviews/slice-32-arch.md | Body identical to original. OK. |
| reviews/slice-32-compliance.md | Body identical to original. Frontmatter wording LOW. |
| reviews/slice-32-craft.md | Body identical to original. Frontmatter wording LOW. |
| reviews/slice-32-frame-critique.md | Read. Dated record. OK. |
| reviews/slice-32-history.md | Read. Failed rounds kept as history. OK. |
| reviews/slice-32-reconciliation.md | Round 3 stub, verdict mismatch (LOW). To be superseded by this pass. |
| slice-29-apply-response-first-push-parity.md | Read diff. Named in sweep paragraph. DONE record not reopened. OK. |
| slice-32-first-push-query-edge-cases.md | Read in full. :81 MEDIUM, :127 LOW, :158 LOW, sweep ledger LOW. Rest OK. |
| spec.md | :51, :64, :79 stale (MEDIUM). :555/:563 updated. |
| docs/specs/README.md | Board :217 REVIEWED, matches slice. Not named in sweep (LOW). |
| rig/adobe-b1-replay.mjs | Read diff. `rig:slowBlob`, `rig:failBatchOnce`. Persistent rig patches deferred nit. |
| rig/b1-chamber-entry.js | Read diff. `window.__bridge` ordering capture. Matches log. |
| test/adobe-apply-response-queue.test.js | Read diff. Wall-clock bounds deferred nit. M1 to M6 targets. |
| test/adobe-b4-personalization.test.js | Read diff. Named-arm assertion (a7ed13f7). b4 arm unknown residual truthful. |
| test/alloy-connector.test.js | Read diff. Connector unit coverage. OK. |
