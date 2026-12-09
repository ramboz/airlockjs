---
slice: 071-07 — Ungrouped Activity Collector filters
pass: frame-critique
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-09T01:12:11Z
prompt_source: Native 071-07 frame recheck: slice and precise cited source
---

VERDICT: pass

REASONING:
The slice is ready for a limited SDK-free implementation. Literal false drops only Analytics, synchronous throw stops the event and is diagnosed, grouped mode does not run filters, and shapes/configuration are specified. The reviewer did not independently read the pinned source.

SPECIFIC ISSUES:
Non-blocking clarifications: state modern-only precedence, name the grouped warning set and disabled-mode behavior, define legacy input before Target merge, retain data-only dispatch, and check validity after edits.

RECONCILIATION NOTES:
Check live compatibility wording and JSDoc; preserve historical records. Grouped/persistent behavior and qualifying parity remain open. This review did not use Scout or run tests.
