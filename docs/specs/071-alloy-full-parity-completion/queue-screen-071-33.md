---
status: SCREEN
last_verified: 2026-12-10
base: 96e4f23aded1b2656c6cad60cfc9e9ae05b17c38
---

# Queue screen after 071-31 (for 071-33): one real item reopened (071-33); the rest closed or held

Result (revised): one real item was reopened and framed as 071-33; every other remaining non-HOLD item is a test-coverage gap, not a stock divergence, or needs bridge/result-shape work or egress. Stock source is not available offline; stock claims are carried from the slice docs (pinned alloy a175b806) and are not re-verified here. No DONE doc (071-11 to 071-31) is edited. 304 required / 0 accepted unchanged, no acceptance credit.

## HOLD list (do not pick)

R-G bridge clone posture (`alloy-bridge.js:75,:120`); R-D(b) cold display query (egress/recorded fixture); R-E grouped click consumed at enqueue; configured-boot default render beyond 071-28; **071-32** `sendDisplayEvent:false` (frame kept on `hold/071-32-frame`, `96cd1b44`): stock sends 1 display (later, via `includeRenderedPropositions:true`), base sends 1 (early), the fix sends 0, because no code under `adapters/` reads a boolean `includeRenderedPropositions` (`connectors/alloy/connector.js:432,521`). It depends on R-A.

## Closed or held items

| Item | Evidence | Reason |
|---|---|---|
| 071-27 `renderAttempted` false vs stock true on a refused redirect | `adapters/eds/personalization-render.js:399-436`; `adapters/eds/index.js:2410-2411`; 071-27 and 071-31 docs "Kept" | Result-shape differential (it changes `sendResult` decisions and the `applyPropositions` return value), kept by owner. |
| R-A boolean `includeRenderedPropositions` result shape | `connectors/alloy/connector.js:432,521`; `adapters/eds/index.js` (no reader) | Bridge/result-shape plus held-display replay; unbounded; also blocks 071-32. |
| R-B SR-08.3 `evaluateRulesets` | `connectors/alloy/host-commands.js:6`; slice-24:52 | Not site-callable (crosswalk C-11); a decision, not a divergence. |
| 071-28 B: renderless notification falls to boot default | `adapters/eds/index.js:2359`, `:2448`, `:2584`; `connectors/alloy/connector.js:423` | A notification is sent with `defaultPersonalizationEnabled:false`, so its answer carries no decisions; no reachable render. |
| 071-28: reserved boxes hidden until prehide timeout on a flagless direct call | `adapters/eds/index.js:1583` | Deliberate 071-28 contract (decisions still reach `onDecisions`); not a stock divergence. |
| Selected redirect that owns a reserved html box | `connectors/alloy/decisions.js:88-99`; `adapters/eds/index.js:1584,1593,1612-1619` | REOPENED: reachable (`htmlOfDecision` scans every item), a real divergence. Framed as 071-33 (`slice-33-redirect-owns-reserved-box.md`). |
| 071-25 "stays cold" cases (consent held/out, `onBeforeEventSend` false/throw, failed `applyResponse`, consent-ring drop) | slice-25 Residuals | Stock-aligned cold-state pins; no divergence, test coverage only. |
| 071-27 refused URLs are not followed | 071-27 doc | Security posture: HOLD / owner decision. |
| 071-23 configured named redirect is data; the named-redirect warning without html is gone; page-wide-first pick order not pinned | slice-23 doc; `adapters/eds/index.js:1567-1571` | Diagnostic loss and a test gap; no behavior divergence. |
| 071-28 bridge `sendEvent` without true, and martech `applyPropositions`, no reserved fill | slice-28 Residuals | Owner explicit-true contract. |
| 071-25 N5 configured scopes re-sent after a failure | slice-25 doc | Matches stock's retry; not a divergence. |
| 071-25 `viewCacheCold` to `defaultPersonalizationEnabled:true` (`connectors/alloy/connector.js:451`) | slice-25 doc | Candidate test-gap slice for later; correct code, no RED can fail at base. |
| 071-25 leftovers (connector `:451` pin, `personalizationConfigured=false`, no-`onDecisions`, display-only running entry, non-string body guard) | slice-25 Residuals | Missing tests of already-correct code; no behavior change, so no RED can fail at base. |
| 071-29 bridge items (non-object `personalization`, unknown top-level options) | slice-29 Residuals | Bridge validation work, held with R-G. |
| 069-01 bare `{viewName}` widening; `web://…#fragment` scopes | slice-25/26 Residuals | Decisions stated to stay as data; no stock evidence of divergence. |
| Redirect N2/N4 | 071-27 and 071-31 | Closed as non-defects earlier. |
| `applyPropositions` followable-only selection | `adapters/eds/index.js:2701`; 071-31 G31 | Covered by 071-31's shared selection; remaining stock citation unverifiable offline. |
