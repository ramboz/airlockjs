---
status: ready
frame_review: false
dependencies: [071-56]
last_verified: 2026-12-12
---

## Slice 071-57 — offline-replay evidence rehash: `rig/adobe-compat-rows.mjs` returns to the product hash; one more guarded offline run

**Goal:** (Frontmatter uses `ready` because jig lint allows only draft/ready/done.) Undo the product-hash exclusion that 071-56 added in `c8a5cab5`, regenerate the evidence from one new guarded offline run, and re-confirm or reopen SR-14.1 and SR-41.2 honestly.

**Plain summary.** 071-56 excluded one report-metadata file from the evidence's product hash and re-bound the hashes without a rerun. The owner rejected that. This slice puts the file back, removes the exclusion and the tests that pinned it, runs the guarded offline replays exactly once, and regenerates all evidence hashes from that run. The count stays honest: it is whatever the new evidence supports (2 of 304 if SR-14.1 and SR-41.2 pass again). Main tradeoff: one more run, and the evidence tree changes.

**Decision record.** Owner ruling, record `owner-decision-071-56-deviations-and-B-revoked.md` (kept outside the repo; sha256 `d33b53d4bb4d9a468ef8025f343da2d76861c3fe51cce96796919f945a23e4ed`): "REJECTED: the rows.mjs hash exclusion. Add rig/adobe-compat-rows.mjs back into the evidence product hash and remove the test that pins its exclusion. Then do ONE more guarded offline run (no network) and regenerate the evidence. Get a fresh Opus review and publish as a follow-up slice that fast-forwards from c8a5cab5. The count must stay honest: re-confirm SR-14.1 and SR-41.2 on the new evidence." The owner accepted 071-56's two guarded runs; that disclosure is unchanged. The `b3util` split into `b3lib`/`b3mid` in `rig/adobe-compat-rows.mjs` (which fixes compat-report AC1) is kept.

### Acceptance criteria

1. **Rows file is hashed again.** `rig/adobe-compat-rows.mjs` is part of `productSha256`. A test (written first, RED) shows a change to that file changes `productSha256`.
2. **No exclusion.** `PRODUCT_EXCLUDE` and the tests that pin an exclusion or a no-reference rule are removed; no test pins an exclusion.
3. **Exactly one guarded run.** One run with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1` and `vitest.offline.config.js`; `AIRLOCK_ALLOY_BUNDLE` is the pinned copy (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`, verified before the run); no network, no downloads. The code is committed before the run so the evidence tree is the committed tree. An infrastructure failure is not rerun. A per-run record is committed with the evidence (`docs/delivery/offline-replay-evidence/run-record-071-57.md`): head SHA and tree, UTC start and end time, the exact full command including `AIRLOCK_OFFLINE=1` (also set by `vitest.offline.config.js:9`), pass/fail totals, and an explicit statement that no other guarded run occurred. The record names the commit the run executed at (`7e03f80d426677a37d0978979c991aa37a923d59`, tree `25ec222501f1faaefdca3d17c40b19d280b39beb`) and states the full command with `AIRLOCK_OFFLINE=1` as set by `vitest.offline.config.js:9`. The run record was reconstructed after the run from that run's actual outputs (vitest report, file mtimes, runner exit code), with no rerun; `evidence.json` is exactly the runner's output.
4. **Evidence regenerated.** Every evidence hash, including `guardSha256`, comes from that run and is reproducible at the evidence tree `25ec222501f1faaefdca3d17c40b19d280b39beb` (the tree of `7e03f80d`). The guard shows nonFixture=0 and synthetic=0 for the accepted tests and their file's `<hook>` entry.
5. **Failure outcome.** If the single run fails, SR-14.1 and SR-41.2 reopen, the count is 0/304, the failure is disclosed in this slice, and there are no retries. A failure of the guard test itself is a run failure, not an infrastructure failure. (The run was done once and both rows passed.)
6. **Honest count.** SR-14.1 and SR-41.2 are re-confirmed or reopened on the new evidence. The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README, spec.md and slices 56 and 57; release closeout blockers 3 and 4 remain open.
7. **Slice 56 corrected.** Slice 56's text about the exclusion points at 071-57.
8. **Spec index.** `spec.md` lists 071-57.
9. **Fresh review.** The head carries `Jig-Review: pass tree:<tree> opus-fresh-reviewer covers:071-57` from a fresh Opus review.
10. **Fast-forward.** `c8a5cab5db42b5a8e1bddc89df613aee1c0105d3` is an ancestor of the head.

## Frame amendment

This frame was amended after the guarded run (commit `7e03f80d`, evidence generated), at coordinator C27's request, to add the run-record, failure-outcome, review and ancestry criteria. The run was not repeated.

Test-only fix: `test/adobe-071-56-acceptance-checker.test.js` got a 30s test timeout (two checker tests exceeded vitest's 5s default under full-suite load); no assertion, guard file or product directory changed, and that file is not in the evidence `testFiles`.
