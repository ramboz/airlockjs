---
status: DONE
frame_review: true
dependencies: [071-21, 071-22]
last_verified: 2026-12-10
---

## Slice 071-23 — configured-boot redirect pick: only page-wide or current-view propositions, page-wide first (C12)

**Goal:** (Status: DONE; published to `vendor-adobe` by the guarded fast-forward that carries this commit; base `3965904eec597cf590cb8b5fe65a65ab680d64c2`; RED `41d64b79`, FIX `d65ae4df`, docs `1998eb7b`, recon PASS after RC1-RC3 fold.) On a configured boot an explicit render only lets a page-wide or current-view redirect win, as stock does; a named-scope or other-view redirect stays data.

**Plain summary.** On configured boots Airlock picked the first redirect in the answer whatever its scope or view. A redirect for another view or a named scope therefore suppressed the page-wide offer (and, for another view, rendered nothing), or navigated. Stock only considers page-wide plus current-view propositions and returns the rest as data. The fix limits the pick the same way, page-wide first. Host-only (`adapters/eds/index.js`); no capability, egress or ADR change.

## Stock behavior (pinned alloy a175b806, `packages/core/src/components/Personalization/`)

- `createFetchDataHandler.js:67-74` groups propositions by scope type (`handlers/injectCreateProposition.js:72-80`: page-wide first, then `scopeType:"view"`, else named); `:76` caches all views and returns the event's view only.
- `createFetchDataHandler.js:82-87`: `processPropositions([...pagePropositions, ...currentViewPropositions], nonRenderedPropositions)`.
- `handlers/createProcessPropositions.js:92-106` the first redirect item sets `onlyRenderThis` (`handlers/createProcessRedirect.js:53`); `:163-178` the loop runs page-wide first, then current view; `:180-194` other candidates come back as data; `:196-202` non-render propositions come back as data.
- `handlers/injectCreateProposition.js:99-117`: such items are returned with `renderAttempted:false` and also in `decisions`.
- Net: a named-scope redirect never navigates; an other-view redirect is only cached.

## Root cause and fix

- Root cause (`adapters/eds/index.js` `deliverBody`, :1563-1565 at base): `renderable` is always true on configured boots (kept permissive so named scopes can fill placements), and the redirect pick reused it and used response order.
- Fix (d65ae4df): `redirectEligible` = page-wide scope or a view proposition of the current view; the pick takes the first eligible page-wide redirect, else the first current-view one; on the renderer path (after `if (!render) continue;`, before `renderer.render`) a non-eligible redirect is skipped, so it stays data. The reserved-placement fill path is untouched; unconfigured behavior is unchanged apart from the stock-matching pick order.

## Option A decision

A non-eligible redirect stays data (Option A) rather than only fixing the pick (Option B). Option B would render the page-wide offer and then navigate through a named redirect, a hybrid stock never produces. Declared consequence: a configured named-scope redirect that reaches the main-thread renderer stops navigating.

## Tests (`test/adobe-071-23-configured-redirect-pick.test.js`; synthetic answers, no capture, no acceptance credit)

- RED at base (3 behavioral failures; green after FIX), all on the configured (`onDecisions`) boot: R23-1 an other-view redirect does not suppress the page-wide offer; R23-2 a named redirect (no placement) neither navigates nor suppresses it, with `{pw:true, rd:false}`, decisions `["rd"]`, one display; R23-3 page-wide redirect wins over a current-view redirect listed first.
- Guards green both ways: G23-a page-wide redirect after a dom-action wins; G23-b cold current-view redirect wins; G23-c an other-view redirect alone does not navigate; G23-d unconfigured named redirect stays data; G23-e boot false/omitted keeps the redirect as data; G23-f a reserved placement with html + redirect still fills and does not navigate; G23-g non-redirect page-wide unchanged.

## Validation

- 071-23, 071-22, 071-21, 071-20, apply-response-queue and 071-18 files: 99 of 99 pass.
- SDK-free suite (`--exclude '**/*{adobe-b[0-9],chromium,browser,live,real-sdk}*'`): 3913 pass / 2 fail / 42 skip; failures are the baseline `test/adobe-compat-report.test.js` (two tests) plus the worktree `test/dom-chamber-host-prism.test.js` load error.
- eslint clean; `node build.mjs` succeeds. Product diff: `adapters/eds/index.js` only (7 insertions, 1 deletion).

## Residuals (left open)

- New: the fetch result includes other-view propositions where stock only caches them (not pinned either way).
- A configured named proposition renders its dom-actions only when it has no redirect (Airlock placement design); with a redirect the whole proposition is data, as stock.
- A refused (non-http) page-wide redirect lets a current-view redirect or the post-loop view render proceed (pre-existing).
- A configured named redirect with a reserved box and no html no longer reaches the "no renderable html-content-item" warning; it is data now.
- On unconfigured boots the pick order is now page-wide first (stock-matching, not separately pinned).
- 069-01 bare `{viewName}` `applyPropositions` widening stays OPEN; configured boots default render from the boot option (stock default false); `web://…#fragment` view scopes stay data; `sendDisplayEvent:false` still displays.
- No live or real-SDK claim. 304 required / 0 accepted unchanged; consent `{}` edge Q2 held; no capability, egress or allowlist change.

## Review history

- Frame v1 CHANGES (RC1-RC5), v2 re-review PASS; RED witnessed; final-source Opus review PASS. Recon review PASS (after RC1-RC3 fold).
