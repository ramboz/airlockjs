---
slice: 071-12 — SR-09 zero-survivor callback
pass: compliance
verdict: pass
reviewer: independent fresh reviewer (coordinator-run)
reviewed_at: 2026-12-09T17:40:54Z
prompt_source: review.py implementation; 071-12-compliance-review-prompt.md
---

# 071-12 compliance review — SR-09 zero-survivor callback

- Reviewer: independent, read-only, fresh context (no edits to repo; artifact-only write)
- Target: `/Users/ramboz/Projects/misc/airlock/.worktrees/vigilant-invention` @ `c695c3d8c855f1e718957dfd265d3b9fc5013027` (clean, branch `alloy-zero-survivor-correction`)
- Base: published `0d398cc703b0dd54740325f60af0e6a91c29b4af` (not `main`)
- Commits in scope: `1b547b01` (red, wrong wiring, superseded and not accepted), `abf942f3` (red, onDecisions wiring), `c695c3d8` (fix)
- Scout: lexical/manifest index verified current through `c695c3d8` (`ensure_fresh` → `verified_current`, `since_satisfied: true`); derived symbol/call graph **pending** (`graph_memory_deferred`, 767 paths, `derived_views_verified: false`). Scout impact, review_pr and affected-test analyses are **UNKNOWN**, not clean. The findings below come from reading the source directly (UNINDEXED for graph-derived claims).
- Stock custody: `/Users/ramboz/.copilot/session-state/677ad597-9a2d-4a6c-bf55-e083f2c3bf61/files/ft1-intake/alloy-src` HEAD `a175b806b3573d0c758ad6c8316c25f648500b56`, clean, root `package.json` 2.31.1 (`git describe` → `@adobe/alloy@2.31.1`; `packages/core/package.json` itself says 2.29.0, which is the workspace package version and does not affect the pin). Only the two named files were read.
- Tests/build not rerun (per instruction). Coordinator receipts were inspected.

```
VERDICT: pass

REASONING:
The only product change deletes `if (!matched.length) continue;` from `personalization.rulesetItems` (base adapters/eds/index.js:1978), so every subscriber now gets exactly one fresh `{ propositions: matched }` call per delivered emission. That matches pinned stock: `createSubscription.js:18,55-75` uses an always-true emission condition and calls each subscriber once per emit, and `createSubscribeRulesetItems.js:106-127` returns a filtered envelope that can be empty (no `setEmissionCondition` anywhere in the 162-line file). Each AC1-AC7 has a test that fails without the feature (Z1-Z6 plus the inverted pin, red 7 fail/12 pass in the receipt) or that pins a guard that would fail if the guard were removed (Z7/Z8 at the fix). Every evidence invariant holds: red touches only tests, red→fix test diff is empty, the fix changes one line in `rulesetItems`, and R1-R4 bytes are unchanged.

SPECIFIC ISSUES:
- adapters/eds/index.js:1971,2506 — (Medium, robustness, not a blocker) Iteration over the live Set (kept deliberately under AC5) means a zero-survivor callback that subscribes a new subscriber (for example an "unsubscribe and resubscribe myself" callback) now has that subscriber visited and called with `[]` in the same pass, which can repeat without end. Before this slice the hazard needed a matching subscriber; now any subscriber can trigger it. Stock iterates an `Object.values` snapshot (`createSubscription.js:56`), so it cannot loop. This is within the retained "snapshot-vs-live iteration" difference (AC8), but record the wider exposure in the retained list.
- test/eds-boot-alloy.test.js:2192-2289 — (Low-Medium, coverage) AC1 names "surfaces miss, schemas miss, or both". Only the single-miss cases are tested (Z1, Z2, the inverted pin at :2130). No test has one subscriber with both filters missing. The code path is the same, so this is a gap in coverage, not a defect.
- test/eds-boot-alloy.test.js:2192-2289 — (Low, coverage) AC5 says ruleset entries never reach `onDecisions`, and the new describe builds an `onDecisions` mock but never asserts on it. The existing describe (`:2178-2188`) still covers this for the survivor case, and the fix does not touch `decided`, so the risk is low.
- c1-red-witness-abf942f3.log / c1-final-validation.log — (Low, evidence) Neither receipt states its revision or test-file hash, and both ran in `.worktrees/sturdy-garbanzo`, not the target worktree. I checked that sturdy-garbanzo is now at `c695c3d8`, clean, with the test file at `a2f20729…e9f` (matching both `abf942f3` and `c695c3d8` in the target). The red run's revision `abf942f3` rests on the coordinator's file name and attestation, not on anything inside the log.

RECONCILIATION NOTES:
- Record the live-Set reentrancy note (a zero-survivor subscriber that adds a subscriber can loop; stock iterates a snapshot) under the retained "snapshot-vs-live iteration" item, or log it as a deviation.
- Record that AC1's "both filters miss" case is covered by reasoning (same code path), not by a test, or add a test in a later slice.
- Record the receipt provenance: tests ran in the sturdy-garbanzo worktree, the hash was matched afterwards, and the logs carry no revision stamp.
- Record that the superseded red `1b547b01` (wrong wiring) stays in history and is not accepted as the witness. The accepted red is `abf942f3`.
- Outcome docs named under "Owned paths" (options note `:47`, gap-register SR-09.x entry, status, remaining-frontier, manifest outcome) are not in this diff. Per the slice they get filled at reconciliation. Their absence is not a compliance failure for this slice.
- Scout graph-derived impact and affected-test analysis was unavailable (graph pending). Treat it as unknown.
- This review makes no parity, acceptance or campaign-completion claim (AC8: 304 required, 0 accepted). The gated `adobe-b4-personalization` control was not run or modified, and this review does not assess it.
```

## AC-by-AC trace

| AC | Met | Evidence (fix) | Vacuous? |
|---|---|---|---|
| 1 zero survivors → one one-arg `{propositions: []}` | yes | index.js:1977 (unconditional call); tests :2130-2137 (inverted pin), Z1 :2215, Z2 :2224 | no — red failed (receipt) |
| 2 one call/subscriber/emission; survivors in order; miss gets `[]` | yes | Z3 :2233 | no — red failed |
| 3 survivor emissions unchanged; only :2130 edited | yes | `git diff 0d398cc7..c695c3d8 -- test/` shows only the pin edited plus the new describe; R1-R4 untouched | n/a (regression pins) |
| 4 throw isolation, one `sink-threw`, later still runs | yes | index.js:1977 try/catch kept; Z4 :2245 | no — red diag count 0 |
| 5 empty filters = no filter; live Set; unsubscribe; no onDecisions; sync closure; one arg; no-personalization no-op | yes | unchanged code :1970-1976, :2503-2507; Z5 :2255 (positive control first); existing pins :2120, :2139, :2151, :2178, the no-wiring describe | Z5 no (red failed); others existing |
| 6 fresh empty array per subscriber | yes | `const matched = []` per subscriber :1972; Z6 :2266 | no — red failed |
| 7 adapter guard: no ruleset call for empty / view-only batch | yes | index.js:1553-1554 (`if (rulesetBatch.length)`); Z7 :2276, Z8 :2283 | pass at red by design. At the fix they fail if :1554's guard is removed, so they are not vacuous |
| 8 no parity claim; retained differences listed | yes | slice text; no claim in diff | n/a |

## Invariants checked

- `git diff 0d398cc7..abf942f3 -- adapters connectors core`: empty.
- `git diff abf942f3..c695c3d8`: `adapters/eds/index.js | 1 -` only. The test diff is empty.
- `sha256(test/eds-boot-alloy.test.js)` at `abf942f3` = at `c695c3d8` = `a2f20729e97ba3b7bef69c4b0c567fd50f101d1806a27a77336f139956e2ec9f`.
- `git diff --check 0d398cc7..c695c3d8`: clean. The diff adds no TODO or FIXME.
- Connector `connectors/alloy/connector.js:379` drops empty chamber emissions (C2 retained, not tested here, as AC7 states).
- Receipts: red `7 failed | 12 passed | 111 skipped`, failures = the inverted pin plus Z1-Z6. Final `19 passed`, companions `179 passed (179)`, build output, spec lint "No AC contradictions", board clean.

## Cross-cutting

- Principles: the change is a deterministic adapter fan-out fix with no new surface. No principle violation found.
- Task completeness: the slice has no `## Tasks` section. The deviation log is "(none yet)" and reconciliation is pending.
- Approach alignment: the fix exactly matches the slice Design (one line removed; try/catch, one-argument call, filters, fresh envelope and live Set all kept).
- ADR signal: not needed. This is a correction within existing law (064-20 M3, ADR-0063, manifest admission row).
- Tech debt: none added.
- Test-quality snapshot: `per-file-flood: true` is a repo-wide signal (largest file is `rig/native-tag-comparison.test.mjs`). This slice adds 8 focused tests plus one inverted pin to an existing file, so the flood is not attributable here.
