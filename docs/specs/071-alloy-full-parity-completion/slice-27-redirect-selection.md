---
status: DONE
frame_review: true
dependencies: [071-23]
last_verified: 2026-12-10
---

## Slice 071-27 (C15) — a redirect with content is selected as "render only this" even when its URL is refused (N3 selection-only)

**Goal:** (Status: DONE; base `de01667df1fc070831c8744c77520cf8b72b9e39`; RED `675e5876`, FIX `5c737195`.) The adapter now selects a redirect item with truthy `content` as the one thing to render, as stock does, whether or not Airlock may follow its URL. A refused redirect (relative, `javascript:`, non-http) navigates nowhere, and nothing else in the answer renders. The URL policy and the refusal are unchanged. This takes the N3 selection divergence recorded in 071-26 and closes the 071-23 residual "a refused page-wide redirect lets a current-view redirect through".

**Plain summary.** Stock treats any redirect with content as "render only this". Airlock only did so when it would follow the URL, so a refused redirect let the rest of the page render. Now the refused redirect still wins and the rest stays unrendered. The result is less rendering, never more (fail-closed). No new URL is followed.

## Stock vs airlock (pinned alloy a175b806, `packages/core/src/components/Personalization/handlers/`)

- `createProcessRedirect.js:17-22`: no content gives a warning and `{}`. `:53`: truthy content gives `onlyRenderThis:true`. There is no URL check.
- `createProcessPropositions.js:83-106` (item loop `:87-105`): the first item reporting `onlyRenderThis` discards earlier items and keeps only itself. The proposition loop `:163-178` goes page-wide first, then the current view, and stops at the first such proposition. Everything else comes back as data (`:180-194`).
- Airlock before (base): `hasRedirect` (`adapters/eds/personalization-render.js:348` after the fix; `:336` at base) required a followable URL, so `deliverBody` (`adapters/eds/index.js:1568`, `:1586`, the same at base and after) did not select a refused redirect. Other renders, including the post-loop view render (`:1620-1625` at base; `:1623-1639` after the fix), still ran.
- Airlock after: `selectsRedirect` (additive export) selects on schema plus truthy content; `redirectOnly` reduces the proposition to its first such item. `deliverBody` uses them at the candidate filter and the non-eligible skip, renders the selected redirect alone and skips the "dropped" and "no reserved placement" diagnostics for it. The post-loop view block always marks the view handled when a redirect is selected: a page-wide winner renders no view, a current-view winner renders only itself. `hasRedirect`, `render()`, `redirect()`, `redirectUrl` (`:343-346` after the fix; `:331-334` at base) and the refusal (`:350-354` after the fix; `:338-342` at base) are byte-identical.

## Behavior changes (each pinned by a test)

- A refused page-wide redirect listed before a followable one: nothing navigates (was: the followable one). R27-7.
- A refused page-wide redirect plus a followable current-view redirect: nothing navigates (was: the view one). Closes the 071-23 residual. R27-8.
- One proposition `[refused redirect, followable redirect]`: nothing navigates, only the first redirect item counts as in stock. R27-10.
- Sibling items, other propositions and the named view do not render beside a refused redirect, on configured and unconfigured boots, page-wide or current-view. R27-1 to R27-6.
- A selected refused redirect emits only `redirect refused`; the "dropped" and "no reserved placement / mis-wired" diagnostics are not added. R27-1, R27-6.
- Reserved boxes in the same response are not filled (they stay prehidden until their timeout, `adapters/eds/dom.js:224-228`, untouched), as with a followable redirect today. R27-11, guard G27-f.
- A non-eligible (named or other-view) proposition with a refused redirect stays whole data; its siblings no longer render and it loses the `redirect refused` and reserved-scope "dropped" diagnostics. R27-9, R27-12.
- Unchanged: a followable page-wide redirect navigates once and suppresses the rest (G27-a); a followable current-view redirect on a cold view navigates once (G27-b); a named-scope refused redirect alone does not navigate or suppress the page-wide offer (G27-c); empty or absent content is not selected (G27-d); `renderDecisions:false` keeps data (G27-e).

## Tests (`test/adobe-071-27-redirect-selection.test.js`; real configured `bootAlloy` path with a fake Worker; hermetic, SDK-free)

- RED at `675e5876`: 12 R27 cases fail on the property under test (the dom-action, view or reserved box still renders, the followable URL still navigates, or the misleading diagnostic is emitted); 6 G27 guards pass.
- After FIX `5c737195`: 18/18.
- `test/adobe-b4-personalization.test.js:76-88` is unchanged and was not run (b4/browser). It calls `renderer.render` directly, which this slice does not change; no green claim.

## Stock differential kept

- Stock trims the returned redirect proposition to its redirect item; Airlock's returned decisions keep the whole proposition as data. Stock's empty-content warning wording also differs from Airlock's. Neither is changed here.
- A refused selected redirect reports `renderAttempted:false`; stock reports `true`. Kept.

## Review notes folded

Frame-review items:

- RC2: see the stock differential above.
- RC9: `redirectOnly` keeps only the first redirect item, so `[refused, followable]` does not navigate.
- RC11: the selected redirect never adds the "dropped" or "mis-wired" diagnostic.
- RC12, RC16, RC17: the reserved-box and named-scope behavior changes above are documented and pinned (R27-9, R27-11, R27-12, G27-f).

Final source review (`f8f5ad43`) notes:

- O1: the post-loop view-cache step renders every latest entry carrying the winner's id (this matters only for duplicate ids).
- O2: a current-view redirect on a reserved scope can render twice, as it already could at base.

## Residuals (left open)

- Renderer-level paths keep followable-only selection: `withViewDisplay` (`adapters/eds/index.js:2375` after the fix; `:2361` at base), `finishEvent` (`:2390` after the fix; `:2376` at base), `applyPropositions` (`:2701`, `:2704` after the fix; `:2687`, `:2690` at base).
- A selected redirect that owns a reserved html box still fills it (unchanged).
- Refused URLs are still not followed, whereas stock follows them. This is deliberate and not widened.
- Redirect N2/N4, 069-01 bare `{viewName}` widening, `web://…#fragment` view scopes, `sendDisplayEvent:false`, R-A, R-B, R-D(b), R-E to R-G.
- Configured-boot default render from the boot option stays an owner-decision hold (next, 071-28).
- Retired, do not revive: "other-view propositions in the fetch result where stock only caches them" is unreachable (the chamber runs stock Alloy with `renderDecisions:false` and forwards only its current-view-plus-page-wide result; see 071-26). This premise stays retired.
- Supersedes the 071-23 residual "a refused page-wide redirect lets a current-view redirect through"; no DONE doc (071-11 to 071-26) is edited.
- 304 required / 0 accepted unchanged, no acceptance credit; consent `{}` edge Q2 held; no live, b4, browser or real-SDK claim; no capability, egress or allowlist change; grants f1b2884e and cba397f7 are not widened.

## Review chain

- Frame review: CHANGES `8c824df8`; re-review CHANGES `f74476b8`; re-review 2 CHANGES `243be4ed`; re-review 3 PASS `f1c5e751` (frame v4 approved).
- RED `675e5876`; FIX `5c737195`.
- Final source review at `5c737195`: PASS `f8f5ad43`.
- Recon review at `d639c8cd`: CHANGES `5e7de324` (line cites restated as after-the-fix and at-base, final-review notes relabeled O1/O2, heading C15, CHANGELOG path list); folded in a separate docs commit. Recon re-review: PASS `d4d4089c`, no RCs.

## Scout

`keyword_search` and `investigate_expand` succeeded; graph, call-graph and affected-test tools were degraded and not relied on. Impact is UNKNOWN, not clean. Callers were found by literal search.

## Validation

- Focused: the 071-27 file 18/18.
- SDK-free suite at `5c737195`: 3965 pass / 2 fail / 42 skip; failures are the baseline two `test/adobe-compat-report.test.js` tests and the `test/dom-chamber-host-prism.test.js` load error. Counts are environment-dependent.
- eslint clean on the touched files; `node build.mjs` succeeds. Product diff: `adapters/eds/index.js` and `adapters/eds/personalization-render.js` (two additive exports).
