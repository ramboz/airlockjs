---
slice: 071-04 — Device orientation fallback
pass: compliance
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-08T21:05:46Z
prompt_source: review.py implementation, 071-04
---

VERDICT: pass

REASONING:
Source-only static review (UNINDEXED: no Scout, no git diff, no tests run); I read the current files rather than the ebeb57d4..854e4041 diff. `screenOrientation()` (core/stock-context.js:67-87) meets AC1. A string whose first hyphen segment is `portrait` or `landscape` passes through unchanged, without calling matchMedia. Otherwise it checks the portrait query, then landscape, and only when `win.screen` exists. A missing or non-callable API, or no match, omits the field without a warning. A throwing getter, a call that throws, or a non-boolean `matches` drops only orientation and logs a fixed warning that contains no input. The new tests (test/stock-context.test.js:236-329) cover every case AC2/AC3 asks for, including both shim and EDS helpers, and all docs claim zero parity credit.

SPECIFIC ISSUES:
- test/stock-context.test.js:313-318 — The red run on record ("3 failed, 21 passed" = 24 tests) is older than the final test file, which has 25 `it(` cases. The extra test ("reads `matches` once per query") has no recorded red run. Before the fix, 4 of the 7 new tests would fail by my reading. This is a gap in the receipt, not a bug in behaviour. Re-run red and update the receipt, or record the gap in the deviation log.
- core/stock-context.js:72 — Reading `screen.orientation`/`.type` happens outside the fallback's try. If that getter throws, the collector-level catch (:170-172) drops the whole device group, not just orientation. This was already the behaviour before this change. AC1 only requires the narrow drop for the fallback, so it is not a violation. It is worth logging as a known limit.
- test/stock-context.test.js:255-257 — The shim/EDS projection is only tested with the `portrait` result. The landscape value from the fallback is only checked at the collector level (:260). This is enough for AC2 ("a bare fallback value"), but coverage is thin.

RECONCILIATION NOTES:
- Scope looks contained to the two owned paths (manifest line 28). No new config, message, grant, chamber global or wire field appears in the collector. I could not confirm by diff that the shim, EDS helper and wire shape are unchanged. My evidence is that the tests import them unmodified and the governance and group gating are unchanged (:165-177).
- A denylisted orientation is tested at `collectStockContext` (governance runs inside collect, :177). It is not tested end-to-end through createAirlock. That is acceptable because collect's output is what crosses the bridge.
- I accepted the green receipt (76 tests at 854e4041) as recorded; I did not re-run it. Stock comparison is marked "Not run". status.md:47 says "partial / recorded comparison pending". No register or acceptance-count credit is claimed, which is correct.
- Log the red-receipt timing (24 vs 25 tests) as a deviation.
