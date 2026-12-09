---
slice: 071-07 — Ungrouped Activity Collector filters
pass: compliance
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-09T01:25:43Z
prompt_source: review.py implementation 071-07; full ab7a5ec3 and focused 76d7a2e5
---

VERDICT: pass
REASONING: The full review of ab7a5ec3 found AC1–AC3 met: modern precedence, legacy edits, guarded data copying, explicit false/throw outcomes and group/disable guards; configured tests exercised the captured queue and Target composition. Its only code concern was addressed and rechecked on 76d7a2e5:

REASONING: In link-click.js:185–191, keys are now copied back from a modern filter's result inside a try/catch. A property getter that throws emits a `click-filter-invalid-result` warning and returns null. That drops only the link-click part; it doesn't use the FILTER_THREW path, so the Target interaction is still sent (lines 147–152 and 163). The new test at eds-boot-alloy.test.js:1501–1507 checks this: one event that contains `propositionInteract` and not `linkClicks`, plus exactly one diagnostic. The reported failure on 601ccaa2, where no Target event was sent, matches the bug this fixes. No scope creep.
RECONCILIATION NOTES: Record in the deviation log that a filter result that can't be read is treated as an invalid result: the link click is dropped, Target is kept, and the warning is `click-filter-invalid-result`. This is different from a filter that throws when called, which sends nothing.
