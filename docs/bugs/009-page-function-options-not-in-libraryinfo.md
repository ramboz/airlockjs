---
status: FIXING
tier: standard
severity: low
claimed_by: sr-14-2-bug-writer
regression_test: "bug 009: the page's configured onBeforeEventSend and boot onBeforeLinkClickSend appear as source text"
main_repro_checked_at: 2026-12-12
main_repro_ref: origin/vendor-adobe@3cc11086
main_repro_result: reproduces
fix_class: structural_fix
security_surface: false
escalated_to:
closure_schema: 1
---

# Bug 009: page-function-options-not-in-libraryinfo

## Symptom
Row SR-14.2 (left open by 071-60). A page that sets `onBeforeEventSend` (through `alloy("configure", ...)`) or `onBeforeLinkClickSend` (boot option) gets Alloy's own default (`()=>{}` or no entry) in `libraryInfo.configs` from `getLibraryInfo`; stock reports the page function as source text.

## Repro
`test/adobe-bug-009-page-function-configs.test.js`: boot the real chamber, attach the command bridge, call `alloy("configure", {onBeforeEventSend})` then `alloy("getLibraryInfo")`; `configs.onBeforeEventSend` is `()=>{}` on base.

## Root cause
Page function options run on the main thread and cannot cross the airlock, so the chamber computes `configs` without them. `getLibraryInfo` returned the chamber's reply unchanged.

## Stock shape (evidence)
Pinned Alloy 2.31.1 bundle (`rig/out/b1/alloy-2.31.1.min.js`, `getLibraryInfo` builder at byte 42777): `r={...e}; Object.keys(e).forEach(t=>{const n=e[t];"function"==typeof n&&(r[t]=n.toString())})`. Only TOP-LEVEL function-valued keys are stringified; a nested function (`clickCollection.filterClickDetails`) is left as is, so nothing is merged for it.

## Fix
Main-thread only (no change to `init`, `COMMAND_MESSAGE` or any worker message). `withConfigFunctionText` (`adapters/eds/before-event-send.js`) merges `String(fn)` into a copy of a successful reply. Two sources: the command bridge's `getLibraryInfo` case reports the function set through `alloy("configure")` (the aem-martech wrapper never reaches `getLibraryInfo`: martech does not expose its bridge, so the page's own hook is not reachable there and nothing is reported for it), and the `command` entry in `adapters/eds/index.js` reports the boot option `onBeforeLinkClickSend`. Boot-option `onBeforeEventSend` is never forwarded to the chamber (diagnostic only), so it is deliberately NOT reported: a dead hook is not reported as live. Contract check: CONTRACT unchanged (ADR-0063 entry in lightweight-decisions.md).

## Sibling sweep
Top-level function options: `onBeforeEventSend` (configure route), `onBeforeLinkClickSend` (boot option); both merged. `clickCollection.filterClickDetails` and `clickCollection.filterClickProperties` are stock options (see function-value-contract-options.md:16,243) but nested, so stock does not stringify them and neither do we. Data options such as consent are already forwarded.

## Regression test
`AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> npx vitest run test/adobe-bug-009-page-function-configs.test.js --config vitest.offline.config.js` (set `AIRLOCK_ALLOY_BUNDLE` to a verified copy of the pinned bundle). Red on base by assertion, green with the fix.
