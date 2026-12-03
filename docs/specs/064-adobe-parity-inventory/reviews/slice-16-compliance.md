---
slice: 064-16 — B8: release check wiring
pass: compliance
verdict: needs-changes
reviewer: a4be567a-46c4-4250-85ef-4527a90009dd
reviewed_at: 2026-12-03T18:59:34Z
prompt_source: files/064-16/prompt-compliance.md
---

# Independent compliance review

Reviewer agent a4be567a-46c4-4250-85ef-4527a90009dd, fresh Sol/default context.
Exact reviewed revision a80bb2205c28d19e34b14d0f0e8dcd3d64be82d1.
The following is the reviewer's returned verdict, preserved without rewriting:

VERDICT: needs-changes

REASONING:
AC1 compares supplied values but does not establish an end-to-end fixture/live producer-consumer path. AC2 rejects duplicates and detects omitted rows, but accepts missing evidence encoded as null; downstream follow-up drift also incorrectly blocks the check. Read-only reproductions confirmed both behaviors.

SPECIFIC ISSUES:
- `rig/adobe-release-check.mjs:46-51` — **High:** Fixture comparisons are optional, caller-authored pairs with no retained-fixture/capture adapter or validated input contract. `test/adobe-release-check.test.js:65-79` exercises synthetic values only, so actual fixture/live wiring remains unproven.
- `rig/adobe-release-check.mjs:41-43` — **High:** Checking property presence accepts `{expected:null, observed:null}` as a match. Supplying this for A-11, A-13 and DS-12 produces `pass` with no fixture comparisons. Unknown observations must remain unchecked or be rejected.
- `rig/adobe-release-check.mjs:43-56` — **High:** DS-02 mismatches enter blocking `drift`, producing `fail`, despite its explicitly nonblocking follow-up classification. The same issue applies through `comparisons`.

RECONCILIATION NOTES:
This verdict concerns implementation compliance, not full-inventory release success. Tests meaningfully exercise equality and duplicate rejection, but omit the failures above; branch-wide test-quality metrics are not delta findings.

Scout verified the exact target revision’s tracked manifest; derived graph views remained degraded, so impact/affected-test analyses are unknown. Prompt and existing test receipts are **UNINDEXED** artifacts. No writing tests or vendor traffic were run.
