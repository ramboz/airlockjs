---
status: done
frame_review: false
dependencies: [071-33]
last_verified: 2026-12-11
---

## Slice 071-40 — a selected current-view redirect on a reserved scope renders alone: no box fill, no exposure, only the view loop navigates (R3, 071-33 residual)

**Goal:** (Status: done; base `db886b8792ebc406879d9fd4b22e0a1f69cf85cf` on `vendor-adobe`.) Source: C19 queue screen after 071-39, item R3, confirmed. In `deliverBody` (`adapters/eds/index.js`), when the selected redirect (`redirectDecision`) is a current-view proposition on a reserved scope (carrying an html item or not), skip the reserved fill and the `proposition_display` exposure. The existing view loop (`render([redirectOnly(p)])`) is then the only thing that acts on it. The same early skip also fixes the 071-27 O2 misreport for a redirect-only reserved current-view proposition (B2).

**Plain summary.** A selected current-view redirect on a reserved scope renders alone (no box fill, no exposure; only the view loop navigates); a redirect-only reserved case now reports `renderAttempted` true instead of false. Stock shows only the redirect when the answer has one (`onlyRenderThis`). 071-33 fixed that for a page-wide redirect and deliberately left the current-view case alone, because sending that case to the renderer too early would make the view loop report the redirect as not attempted (the 071-27 O2 double render). Today the html still fills the box, an exposure is sent, and then the page navigates. The fix is to do nothing for that decision in the per-decision loop (`continue`) and let the view loop navigate. **Main tradeoff:** the box stays unfilled until the prehide backstop, the same as 071-33; the page is navigating anyway. It renders less, sends one fewer event and adds no egress.

### Stock evidence (checked at the local checkout `d1bb94d9`; unverified only against the pinned `a175b806`, which is not available offline)

- `createProcessRedirect.js:34` gives the redirect `onlyRenderThis: true`; `createProcessPropositions.js:76-89` and `:157-158` keep only that item's render and stop the loop, so no other item of the proposition (html included) and no other proposition renders.
- Stock's redirect notifies through its own display path; it does not send a separate exposure for an html item it did not render.

### Current behavior (cites at HEAD `db886b87`)

1. `index.js:1567-1571`: `redirectEligible` accepts a current-view proposition on a view scope; `redirectDecision` is the page-wide candidate first, else the first current-view one.
2. `index.js:1585`: the guard `!handlePromise || !htmlOfDecision(decision) || (decision === redirectDecision && isPageWideScope(scope))` is false for a current-view redirect that has a reserved handle and an html item, so the renderer branch (`:1594`) is skipped.
3. `index.js:1618-1621`: `handle.fill(html)`, then `exposureReporter.report(decision)` run for the redirect's proposition.
4. `index.js:1626-1633`: the view loop then calls `renderer.render([redirectOnly(p)])` for the same proposition and navigates (`noteAttempts` reports `renderAttempted` true).
5. A redirect-only reserved current-view proposition (no html) takes `:1594`: the redirect navigates and sets `redirecting`; the view loop then re-renders it and `render` returns `renderAttempted:false` (`personalization-render.js:412`), so `noteAttempts` reports false for a redirect that navigated (O2 misreport, base).
6. 071-33 guard G33-e pins the html case (box fills, navigates, `renderAttempted` true).

### Intended behavior

- R40-1: configured boot, reserved placement on the current view scope, proposition items `[html, http redirect]`, rendering event naming that view: `fill` is not called, no `proposition_display` exposure, the page navigates (`replace` called once, `redirectDisplayTimeoutMs:10`), the view's `renderAttempted` is true.
- R40-2: reserved current-view redirect with NO html item (redirect-only): navigates once (`replace` called once) and the view's `renderAttempted` is true. Fails at base (`false`, O2 misreport).
- R40-3: same with a refused (non-http) redirect: no box fill, no exposure; the view loop reports it `renderAttempted:false` (071-31 refusal; nothing navigates).
- R40-4: view-name keying: R40-1 with a mixed-case event `viewName` (e.g. `Home` vs scope `home`) behaves the same (`redirectEligible` lowercases `ctx.viewName`); the skip applies only when the proposition is the selected redirect, i.e. the scope is the event's view.

### Decisions

- D1 — add one early `continue` after the `ctx.direct && !ctx.render` check and before the 071-33 guard: `handlePromise && decision === redirectDecision && !isPageWideScope(scope)` (no `htmlOfDecision` term: stock `onlyRenderThis` applies to a redirect-only proposition too). It does not enter the `:1594` render branch (`:1594`; that would navigate there and make the view loop report `renderAttempted:false`, the O2 double render), and it adds nothing to `rendered` (the view loop's `noteAttempts` owns `renderAttempted` for view propositions).
- D2 — the redirect keeps its own display notification (sent by the renderer from the view loop). No new egress, event type or option.
- D3 — scope: only a selected, current-view, reserved redirect (html-bearing or not). A redirect-only reserved current-view proposition now takes the same skip (B2, fixes the O2 misreport); a page-wide one stays as 071-33; a non-eligible named-scope redirect still fills (071-23).

### Acceptance criteria

1. R40-1..R40-4 hold and fail at base by assertion (R40-1, R40-3 and R40-4 fill the box and report an exposure at base; R40-2 reports `renderAttempted:false`).
2. Guards G40 (pass before and after): page-wide redirect plus html (071-33) unchanged; a reserved current-view html proposition without a redirect fills and exposes; a named-scope non-eligible redirect plus html still fills and does not navigate (G33-f); `renderDecisions:false` direct call unchanged; with R40-1's response also holding a second reserved-scope html proposition and a page-wide non-redirect proposition, neither fills nor exposes (stock `onlyRenderThis`; enforced by `decision !== redirectDecision`, green at base and after).
3. G33-e is edited (test only) to the new behavior; its supersession is recorded here. The DONE slice-33 file is not edited.
4. SDK-free suite failure identities equal baseline; eslint, build, oracle 1.0, spec lint.

### RED plan

New `test/adobe-071-40-current-view-redirect-renders-alone.test.js` on the 071-33 harness (configured boot, reserved placement spy `fill`, `replace` spy, exposure observed through the analytics sink). Edit G33-e in `test/adobe-071-33-redirect-owns-reserved-box.test.js`. Hermetic; the generated probe bundle is not edited.

### Mutations (each alone, then reverted; each must be killed)

- drop the new `continue` (R40-1, R40-3);
- drop the `!isPageWideScope` term (R33-1 loses its renderer-path navigation);
- drop the `decision === redirectDecision` term (the html-only guard, a current-view html without a redirect, no longer fills);
- re-add an `htmlOfDecision(decision)` term to the condition (R40-2 kills it);
- route the redirect into the `:1594` render branch instead of `continue` (R40-1 `renderAttempted:true` kills it: the view loop's second render returns false).

### Files and lines to change

1. `adapters/eds/index.js`: one `continue` in `deliverBody`, after the `ctx.direct && !ctx.render` skip (`:1583`) and before the 071-33 guard (`:1585`); the guard itself is unchanged.
2. Tests: new `test/adobe-071-40-current-view-redirect-renders-alone.test.js` (RED first); edit G33-e in `test/adobe-071-33-redirect-owns-reserved-box.test.js` (test only).
3. Docs: this slice, the spec row, `CHANGELOG.md`; a lightweight-decisions entry only if the supersession needs one. The DONE slice-33 file is not edited.

### Supersession

071-40 supersedes 071-33 G33-e ("cold current-view reserved scope with html + redirect keeps filling") and closes slice-33's current-view residual and the O2 misreport for a redirect-only reserved current-view proposition (slice-33:22, :47). Recorded here only.

### Residuals (out of scope)

1. A redirect on a current-view scope with no reserved placement is unchanged (renderer path, `:1594`).
2. Stock citations are unverified offline against the pinned `a175b806`.
3. 304 required / 0 accepted unchanged, no acceptance credit.

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset. No capability, egress, consent or allowlist change.


## Outcome

Implemented as framed (v2). `adapters/eds/index.js:1584-1585`: one `continue` for `handlePromise && decision === redirectDecision && !isPageWideScope(scope)`, before the 071-33 guard. Tests: `test/adobe-071-40-current-view-redirect-renders-alone.test.js` (RED at base `db886b87`: R40-1..R40-4 failed by assertion, G40-a..d green; all 8 green after). `test/adobe-071-33-redirect-owns-reserved-box.test.js` G33-e is flipped (test only): box unfilled, navigates, `renderAttempted` true.

Mutants run (each alone, then reverted; all killed): drop the `continue` (R40-1..4, G33-e); drop `!isPageWideScope` (R33-1, R33-2, G33-b, G40-c); drop `decision === redirectDecision` (G33-f, G40-b, G40-d); add an `htmlOfDecision` term (R40-2); route the redirect into the render branch instead of `continue` (R40-1, R40-2, R40-4, G33-e). No equivalent mutants.

Supersession: 071-33 G33-e and its current-view residual (slice-33:22, :47) are closed here; the DONE slice-33 file is not edited.

Incidental: `test/adobe-071-39-option-validation.test.js` G39-d (a pre-existing 071-39 flake: fixed 20 ms sleep before asserting 8 messages) now waits with a bounded `vi.waitFor` (2 s), settles, and re-asserts 8; it still fails if a push is dropped.
