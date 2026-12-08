---
slice: 071-02 — First shared-gap closure
pass: frame-critique
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-08T20:19:39Z
prompt_source: review.py frame-critique, 071-02 follow-up
---

VERDICT: pass

REASONING:
All five findings from the first review are resolved in the revised slice and manifest. The frame is now a correction inside the existing contract that adds no capability. Production edits are limited to `core/stock-context.js`. Tests use two existing exported helpers: `shimValuesFromStockContext` (connectors/alloy/stock-shim.js:23) and `stockContextXdm` (adapters/eds/before-event-send.js:18). The recorded stock comparison stays a separate step: the fix is recorded as "implemented but unverified", the parent register rows keep their current status, and local results earn zero credit.

SPECIFIC ISSUES:
- Earlier finding 1, the closing line that conflicted with AC3: RESOLVED. Slice line 178 now reads "Existing consumers receive the real measured zero". AC3 says the parent register rows keep their current status, which matches campaign-manifest.md:33.
- Earlier finding 2, the untested EDS `onBeforeEventSend` path: RESOLVED. AC2 now requires `xdm.environment.browserDetails` to keep the zero. The manifest's local check (campaign-manifest.md:26) adds `test/adobe-069-01-handle-results.test.js` and allows the shared test to call both helpers, with no production edits outside core.
- Earlier finding 3, the undefined "missing" fallback: RESOLVED. AC1 lists the falsy values that still fall back (`undefined`, `null`, `false`, `""`, `NaN`), and Assumptions marks the fallback as out of scope. Minor: `-0` is not listed. It is numeric and should be kept like `0`, so this does not matter.
- Earlier finding 4, the vague register anchor: RESOLVED. AC3 records the zero-dimension correction under WIRE-01 / SR-30.3 as implemented but unverified, and the parent rows keep their status.
- Earlier finding 5, the shim's `window` aliases: RESOLVED. AC2 covers the existing `window` aliases. Assumptions cites the pinned source to say the stock collector does not read `innerWidth`/`innerHeight`.

RECONCILIATION NOTES:
- Record a known remaining difference from stock: Airlock still uses `innerWidth`/`innerHeight` when the root value is falsy (other than zero), while stock leaves the field out unless it is `>= 0`.
- Two consumers now get the zero with no production change: the shim's `documentElement`/`window` aliases and the EDS `onBeforeEventSend` view. The deviation log should name both.
- Record the correction under WIRE-01 / SR-30.3 as implemented but unverified. The parent rows keep their status until a scoped recorded comparison exists; none is known yet.
- These findings come from reading the source and are UNINDEXED (Scout was not used). Impact and affected-test analysis beyond the files checked is unknown.
