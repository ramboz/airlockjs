---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: frame-critique
verdict: pass
reviewer: independent Opus (frame attempt 5)
reviewed_at: 2026-12-09T18:27:51Z
prompt_source: 071-13-frame-review-prompt-5.md
---

VERDICT: pass

REASONING:
The frame-4 blocker was A22's premise. The narrowed A22 no longer depends on it: only `undefined` content is rejected, `false`/`0`/`""` keep the legacy `(proposition.items || [])` handling at adapters/eds/index.js:1952, no blanket non-object policy is added, and falsy primitives are not called a supported API. The A13 arithmetic checks out: read right after the emit, the count is 1 with the snapshot fix and LIMIT=5 with C1's live Set (test/eds-boot-alloy.test.js:2521). The eventual total is 5 in both, with no per-await steps. A21 tells the designs apart: with atomic activation and replay in one microtask the callback sees p1 then p2, the f0ab served-flag split sees only p2, and C1 sees only p2. That works because nothing in `deliver` before `rulesetItems` awaits (1542-1555). I found no concrete blocker. Index status: UNINDEXED. Scout was not available, so this is a direct source read of the listed ranges and graph/impact analysis is unknown.

SPECIFIC ISSUES:
- slice-13-sr09-empty-emission-replay.md:93 says "one diagnostic, as at base", but the source shows zero diagnostics at base (non-blocking wording issue). At C1, `content: undefined` makes `proposition.items` throw at index.js:1952, outside the callback try (1957). The async `deliver` then rejects, and `createDeliveryTracker.track` swallows that with `.catch(() => {})` (personalization-render.js:98). So no diagnostic is emitted. At f0ab the `.filter((d) => d.content)` (index.js:1555) drops the entry, so again there is none. The same row's split and expected-result column correctly treat the diagnostic as new and failing at C1 and f0ab, so the discriminator is still right. Fix the parenthetical to "a new diagnostic through the existing `diagnose` route; none at base" so the red table is not misread. `diagnose` is in scope in `deliver` (used at 1574), so the reject-before-cache-write check (scan `rulesetBatch` for `content === undefined`, call diagnose, return before `rulesetItems`) can be built without new policy.
- Note, not a blocker: at f0ab the A22 no-valid-callback check also fails, because a batch of only `undefined` entries turns into `rulesetItems([])` and callbacks get `{propositions: []}`. The row only says this check passes at C1. When the exact per-title red table is recorded, it should also list the f0ab result for this check.
