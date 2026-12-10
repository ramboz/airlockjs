---
status: FRAME
frame_review: false
dependencies: [071-27]
last_verified: 2026-12-10
---

## Slice 071-31 — the main-thread renderer selects a redirect by content, so a refused redirect renders alone on the `applyPropositions`, view-display and finish-event paths too (071-27 renderer-level residual)

**Goal:** (Status: FRAME; base `34df68ff` on `vendor-adobe` 77c37e05.) `renderer.render` (`adapters/eds/personalization-render.js:399-436`) now treats the first proposition with a redirect item that has truthy content as "render only this", as stock does, whether or not Airlock may follow the URL. A refused URL (relative, `javascript:`, non-http) navigates nowhere and nothing else in that render call renders. The URL policy and the refusal are unchanged. This takes the 071-27 residual "renderer-level paths keep followable-only selection" (`withViewDisplay` `adapters/eds/index.js:2377`, `finishEvent` `:2390`, `applyPropositions` `:2701`), which all reach `renderer.render` directly.

**Plain summary.** Stock treats any redirect with content as "render only this". Today `deliverBody` does so (071-27), but the renderer used by `applyPropositions` and the view paths only does so when it would follow the URL, so a refused redirect lets the rest of the page render. Intended: the refused redirect still wins and the rest stays unrendered (less rendering, never more; fail-closed). No new URL is followed.

## Stock vs airlock (pinned alloy a175b806, as cited in 071-27; confirm the `applyPropositions` call into the same handlers at RED)

- `handlers/createProcessRedirect.js:17-22`: no content gives a warning and `{}`; `:53` truthy content gives `onlyRenderThis:true`; no URL check.
- `handlers/createProcessPropositions.js:83-106`: the first item reporting `onlyRenderThis` discards earlier items and keeps only itself; `:163-178` the proposition loop stops at the first such proposition; the rest come back as data.
- Airlock before: `hasRedirect` (`personalization-render.js:348`) requires `redirectUrl(item)` (followable), so `render`'s `only` (`:408`) is unset for a refused redirect and every sibling and other proposition renders (`:410-436`). `deliverBody` already uses `selectsRedirect`/`redirectOnly` (`:48-55`; `adapters/eds/index.js:1568-1593`), so this is a renderer-level gap, not a new policy.
- Intended: `only` = first proposition for which `selectsRedirect` holds; for that proposition only its first selected redirect item is processed (`redirectOnly` rule); `redirect()` runs on it, refuses a non-followable URL with its existing `redirect refused` warning and returns false.

## Behavior changes (to be pinned by tests)

- `applyPropositions({ propositions:[refusedRedirectProp, domActionProp] })`: nothing renders (was: the dom-action rendered). R31-1.
- A proposition `[refused redirect, dom-action item]`: the sibling item does not render. R31-2.
- `[refused redirect, followable redirect]` in one proposition: nothing navigates (first redirect item only). R31-3.
- Refused-redirect proposition listed before a followable-redirect proposition: nothing navigates. R31-4.
- Same via `withViewDisplay` (cached current-view proposition) and `finishEvent` (cold view render): the view's siblings do not render beside a refused redirect. R31-5.
- Others return `renderAttempted:false` with no display notification; the refused one returns `renderAttempted:false` too (stock `true`, kept as in 071-27). R31-6.
- Guards G31 (green before and after): a followable redirect navigates once and suppresses the rest; empty/absent redirect content is not selected; a proposition without a redirect renders as before; `deliverBody` paths (071-27) unchanged; `redirecting` already true behavior unchanged.

## RED plan

New `test/adobe-071-31-renderer-redirect-selection.test.js` (hermetic, SDK-free), built like `test/adobe-071-27-*.test.js` with a fake window/location and the renderer or `bootAlloy` fake-Worker drive; `adobe-b4-personalization.test.js` is browser and is neither run nor changed. Every R31 must fail at base by assertion (sibling renders, or a followable URL navigates); G31 must pass. FIX: in `render`, compute `only` with `selectsRedirect` and process only `redirectOnly(only)`'s item; drop the now-dead followable-only `hasRedirect` use if unused elsewhere.

## Screen of other candidates

- R-A boolean `includeRenderedPropositions`: closed as not bounded here. Stock returns rendered propositions in the `sendEvent` result; airlock's result shape is host-built (`sendResult`, `adapters/eds/index.js:2398-2408`), so changing it is a result-shape change spanning the bridge, not a validation divergence. Stays a residual.
- `renderAttempted` false vs stock true for a refused redirect: kept as in 071-27 (diagnostic differential, no behavior harm).
- 071-25/26 leftovers: 071-26 R-D(b) is held (egress); R-F remainder was taken by 071-30 except the bridge items (hold). No other real divergence found.

## Holds (not taken)

- R-G bridge clone posture; R-D(b) cold display-notification query (egress, recorded 064-20 S4 fixture); R-E grouped clicks after validation (worker protocol); configured-boot default render beyond 071-28; following refused URLs (deliberate policy).

## Residuals (left open)

- R-A, R-B, R-D, 069-01, `web://…#fragment` view scopes, `sendDisplayEvent:false`, bridge-level R-F items, N2/N4 closed non-defects.
- 304 required / 0 accepted unchanged, no acceptance credit; no live, b4, browser or real-SDK claim; no capability, egress, consent or allowlist change. No DONE doc (071-11 to 071-30) is edited.
