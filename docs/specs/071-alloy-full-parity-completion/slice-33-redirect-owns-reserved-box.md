---
status: DONE
frame_review: false
dependencies: [071-27, 071-31]
last_verified: 2026-12-10
---

## Slice 071-33 — a selected redirect that shares a proposition with an html item renders alone instead of filling the reserved box (071-27 residual "still fills it")

**Goal:** (Status: DONE; base `96e4f23aded1b2656c6cad60cfc9e9ae05b17c38`.) In `deliverBody` (`adapters/eds/index.js:1553`), when the selected redirect decision (`redirectDecision`, `:1567-1571`) also owns a reserved placement and carries an html item, the reserved-box fill is skipped and the redirect takes the renderer path (`redirectOnly`, `:1593`): no box fill, no `proposition_display` exposure, the redirect navigates (or is refused alone, 071-31).

**Plain summary.** Stock treats a redirect as "render only this". Airlock already does so for every path except one: a proposition on a reserved scope that holds both an html item and a redirect. There the html fills the box and the page never navigates. Intended: the redirect wins, as in stock. Only changes what is rendered; no new egress.

## Stock vs airlock

- Stock (carried from 071-27, pinned alloy a175b806; not re-verifiable offline): `createProcessRedirect.js:17-22, :53` content gives `onlyRenderThis:true`; `createProcessPropositions.js:83-106, :163-178` keeps only that item and stops the loop.
- Airlock today: `htmlOfDecision` returns the first html item of any item in the proposition (`connectors/alloy/decisions.js:88-99`). On a configured boot the placement exists (`placements.js:54`, `connectors/alloy/connector.js:473`) and `redirectEligible` holds for a page-wide scope (`index.js:1567`). The guard `!handlePromise || !htmlOfDecision(decision)` (`:1584`) is false, so the `redirectOnly` branch (`:1593`) is skipped and `handle.fill(html)` plus `exposureReporter.report` run (`:1618-1620`). Nothing navigates. 071-27 recorded this as "still fills it (unchanged)" (`slice-27:60`).
- Reachable on a rendering event: direct `sendEvent`/push with `renderDecisions:true` and automatic capture (all through `deliverBody`). `applyResponse` is not affected: `host-command.js:54-59` calls `renderer.render` directly and never reaches `handle.fill`.

## Intended behavior

Take the reserved-fill path unless the decision is the selected redirect AND page-wide (`decision === redirectDecision && isPageWideScope(decision.scope)` skips it, condition at `:1585`; `isPageWideScope` is defined at `:1522`); that case goes to the renderer with `redirectOnly`. The narrowing is deliberate: `redirectEligible` (`:1567`) also accepts a current-view proposition on a reserved named scope (`:1581`). At base that box fills (`:1618`) and the view loop still navigates (`:1628-1635`), `renderAttempted` true. Widening the fix to it would navigate at `:1593`, and the view loop's `render([redirectOnly])` would then return `renderAttempted:false` (`personalization-render.js:412`, `redirecting` set), which `noteAttempts` (`:1481`) and `marked`/`collected` (`:1645-1647`) would report for a redirect that navigated (the 071-27 O2 double render). So that case is left as a residual.

- R33-1: configured boot, page-wide reserved placement, proposition items `[html, http redirect]`, rendering push (boot without `renderDecisions:false`): the box stays unfilled, no exposure, `replace`/navigation called (`redirectDisplayTimeoutMs:10`).
- R33-2: same via automatic capture on a boot without `renderDecisions:false` (auto capture uses `opts.renderDecisions !== false`, `:2368`).
- R33-3: same with a refused (non-http) redirect: no box fill, no navigation, the redirect reported `renderAttempted:false`. This follows 071-31 (a refused redirect renders alone); it differs from base, which fills the box. Flagged for review as the part most open to a different owner call.
- Guards G33 (pass before and after): a current-view reserved-scope proposition with html plus a redirect keeps today's behavior (box fills, navigates, `renderAttempted` true); a reserved-box proposition with html and no redirect still fills and exposes; a redirect-only proposition on a reserved scope behaves as today; a direct call with `renderDecisions:false` (data only, stops at `:1583`) unchanged; a non-eligible (named-scope) redirect plus html still fills (stays data, 071-23).

## Acceptance criteria

1. R33-1..3 hold and fail at base by assertion (box filled, no navigation).
2. G33 guards pass before and after.
3. SDK-free suite failure identities equal baseline; eslint, build, oracle 1.0, spec lint.

## RED plan

New `test/adobe-071-33-redirect-owns-reserved-box.test.js` on the 071-27/31 harness with a configured boot and a reserved placement (fake DOM `handle.fill` spy). FIX: one condition change at `index.js:1584`. Hermetic; the generated probe bundle is not edited.

Box visibility: after R33-1..3 the unfilled box stays hidden until the prehide backstop runs (`dom.js:225-227`), the same as the existing no-html reserved path (`:1598-1600`); no `handle.release()` is added, because a navigating page does not need the box and a refused redirect matches that path.

## Holds

R-G bridge clone; R-D(b); R-E; configured-boot default render beyond 071-28; 071-32 (`sendDisplayEvent:false`, held at `hold/071-32-frame`); refused-URL security posture (071-27) unchanged; renderer `renderAttempted` differential kept.

## Residuals

- Stock citations unverified offline. The current-view reserved-scope redirect-plus-html case stays as today (guard above). With boot-level `renderDecisions:false`, auto capture still fills the box; that is the configured-boot default-render HOLD. R-A, R-B, R-D, 069-01, `#fragment` scopes, bridge items.
- 304 required / 0 accepted unchanged, no acceptance credit; no live, b4, browser or real-SDK claim; no capability, egress, consent or allowlist change. No DONE doc is edited.

## Tests and results

- RED `test/adobe-071-33-redirect-owns-reserved-box.test.js`: R33-1, R33-2, R33-3 failed at base by assertion (`fill` called once each); G33-a..d (9 tests total with G33-e/f) passed.
- FIX: `adapters/eds/index.js:1584` also takes the renderer path when `decision === redirectDecision && isPageWideScope(scope)`. `probes/eds-testbed/scripts/airlock/eds.js` is generated build output and is not edited.
- Guards G33-e (cold current-view reserved scope with html + redirect keeps filling, navigating, `renderAttempted` true) and G33-f (a named-scope, non-eligible redirect plus html still fills, no navigation) are written and pass at base and after the fix; verified by running the file against the base `adapters/eds/index.js` (3 fail, 6 pass).
- Focused (33, 27, 31, 28, 23, b4 personalization): all pass. SDK-free suite failure identities equal baseline; eslint 0 errors, build ok, oracle 1.0.

## Review chain

- Frame v2 `a632363c`: fresh Opus PASS. Final source review: pending (C17).
