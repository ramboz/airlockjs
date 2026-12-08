---
slice: 071-04 — Device orientation fallback
pass: frame-critique
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-08T21:00:39Z
prompt_source: review.py frame-critique, 071-04 follow-up
---

VERDICT: pass

REASONING:
All three issues from the previous gate are fixed. The rule that only the first hyphen-separated segment counts is now explicit and matches pinned Alloy `injectDevice.js`, including the case that `portraitX` is not recognised. A throwing or malformed fallback now drops only orientation and keeps every other device field. Tests now live only in `test/stock-context.test.js`, which matches the manifest's owned paths in row 28. The slice adds no contract, configuration, message, grant, chamber global or wire field. It also does not overstate stock proof: the change is tracked as implemented but unverified, with zero parity credit, and no browser comparison is authorised. Source-only review; no Scout index was used, so I have no indexed impact or affected-test analysis.

SPECIFIC ISSUES:
- slice-04-device-orientation-fallback.md:21-22 (AC1) — The redacted warning is required, but its channel isn't named. `core/stock-context.js` has no logging today. `core/airlock.js:859` already uses `console.warn`, so following that host-side pattern is fine as local failure handling. AC3's coverage list doesn't explicitly say to check that the warning leaves out the input and the exception value; the implementer should add that check. Minor, not blocking.
- slice-04-device-orientation-fallback.md:17-18 (AC1) — The exact media-query strings aren't stated. Pinned source uses `(orientation: portrait)` and `(orientation: landscape)`. Minor; the Assumptions section points to the cited lines.
- slice-04-device-orientation-fallback.md:32-33 vs DoD line 52 — AC3 says the parent register rows don't change, but the DoD says the missing comparison must be "explicit in the register and rollup". Read together, that means an annotation with no row or count change. That work belongs to reconciliation, outside the lane's owned paths. Wording tension only.

RECONCILIATION NOTES:
- A recognised property value keeps its full string (e.g. `landscape-primary`), as `core/stock-context.js:73` does today. Pinned Alloy keeps only the first segment. This is still consistent end to end: the chamber shim (`connectors/alloy/stock-shim.js:42`) passes the value to Alloy, which splits it, and the EDS projection (`adapters/eds/before-event-send.js:29`) checks the prefix. The deviation log should record that normalisation happens downstream, not in core.
- The manifest check command also runs `test/alloy-stock-shim.test.js` and `test/adobe-069-01-handle-results.test.js` as regression guards. The lane may edit only `test/stock-context.test.js`; reconciliation should confirm the other two files weren't touched.
