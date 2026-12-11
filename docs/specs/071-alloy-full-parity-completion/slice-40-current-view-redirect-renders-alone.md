---
status: ready
frame_review: false
dependencies: [071-33]
last_verified: 2026-12-11
---

## Slice 071-40 — a selected current-view redirect that shares a proposition with an html item no longer fills the reserved box or reports an exposure; only the view loop navigates (R3, 071-33 residual)

**Goal:** (Status: ready; base `db886b8792ebc406879d9fd4b22e0a1f69cf85cf` on `vendor-adobe`.) Source: C19 queue screen after 071-39, item R3, confirmed. In `deliverBody` (`adapters/eds/index.js`), when the selected redirect (`redirectDecision`) is a current-view proposition on a reserved scope that also carries an html item, skip the reserved fill and the `proposition_display` exposure. The existing view loop (`render([redirectOnly(p)])`) is then the only thing that acts on it.

**Plain summary.** Stock shows only the redirect when the answer has one (`onlyRenderThis`). 071-33 fixed that for a page-wide redirect and deliberately left the current-view case alone, because sending that case to the renderer too early would make the view loop report the redirect as not attempted (the 071-27 O2 double render). Today the html still fills the box, an exposure is sent, and then the page navigates. The fix is to do nothing for that decision in the per-decision loop (`continue`) and let the view loop navigate. **Main tradeoff:** the box stays unfilled until the prehide backstop, the same as 071-33; the page is navigating anyway. It renders less, sends one fewer event and adds no egress.

### Stock evidence (supporting only: pinned `a175b806` is not available offline; the local checkout `d1bb94d9` was not re-run)

- `createProcessRedirect.js:34` gives the redirect `onlyRenderThis: true`; `createProcessPropositions.js:76-89` and `:157-158` keep only that item's render and stop the loop, so no other item of the proposition (html included) and no other proposition renders.
- Stock's redirect notifies through its own display path; it does not send a separate exposure for an html item it did not render.

### Current behavior (cites at HEAD `db886b87`)

1. `index.js:1567-1571`: `redirectEligible` accepts a current-view proposition on a view scope; `redirectDecision` is the page-wide candidate first, else the first current-view one.
2. `index.js:1585`: the guard `!handlePromise || !htmlOfDecision(decision) || (decision === redirectDecision && isPageWideScope(scope))` is false for a current-view redirect that has a reserved handle and an html item, so the renderer branch (`:1593`) is skipped.
3. `index.js:1618-1621`: `handle.fill(html)`, then `exposureReporter.report(decision)` run for the redirect's proposition.
4. `index.js:1626-1633`: the view loop then calls `renderer.render([redirectOnly(p)])` for the same proposition and navigates (`noteAttempts` reports `renderAttempted` true).
5. 071-33 guard G33-e pins this (box fills, navigates, `renderAttempted` true).

### Intended behavior

- R40-1: configured boot, reserved placement on the current view scope, proposition items `[html, http redirect]`, rendering event naming that view: `fill` is not called, no `proposition_display` exposure, the page navigates (`replace` called once, `redirectDisplayTimeoutMs:10`), the view's `renderAttempted` is true.
- R40-2: same, but another proposition in the same response (a second reserved-scope html offer, and a page-wide non-redirect proposition) neither fills nor exposes (stock `onlyRenderThis`; already enforced by `decision !== redirectDecision`, pinned as a guard).
- R40-3: same with a refused (non-http) redirect: no box fill, no exposure; the view loop reports it `renderAttempted:false` (071-31 refusal; nothing navigates).
- R40-4: view-name keying: the match is case-insensitive on the event's view name (`ctx.viewName` lowercased vs scope), as `redirectEligible` already does; the skip applies only when the proposition is the selected redirect, i.e. the scope is the event's view.

### Decisions

- D1 — add one early `continue` after the `ctx.direct && !ctx.render` check and before the 071-33 guard: `handlePromise && htmlOfDecision(decision) && decision === redirectDecision && !isPageWideScope(scope)`. It does not enter the `:1593` render branch (that would navigate there and make the view loop report `renderAttempted:false`, the O2 double render), and it adds nothing to `rendered` (the view loop's `noteAttempts` owns that).
- D2 — the redirect keeps its own display notification (sent by the renderer from the view loop). No new egress, event type or option.
- D3 — scope: only a selected, current-view, reserved, html-bearing redirect. A redirect-only reserved current-view proposition (no html) keeps the existing `:1593` path; a page-wide one stays as 071-33; a non-eligible named-scope redirect still fills (071-23).

### Acceptance criteria

1. R40-1..R40-3 hold and fail at base by assertion (R40-1 and R40-3 fill the box and report an exposure at base).
2. Guards G40 (pass before and after): page-wide redirect plus html (071-33) unchanged; a reserved current-view html proposition without a redirect fills and exposes; a named-scope non-eligible redirect plus html still fills and does not navigate (G33-f); `renderDecisions:false` direct call unchanged; the second proposition in R40-2 stays unrendered.
3. G33-e is edited (test only) to the new behavior; its supersession is recorded here. The DONE slice-33 file is not edited.
4. SDK-free suite failure identities equal baseline; eslint, build, oracle 1.0, spec lint.

### RED plan

New `test/adobe-071-40-current-view-redirect-renders-alone.test.js` on the 071-33 harness (configured boot, reserved placement spy `fill`, `replace` spy, exposure observed through the analytics sink). Edit G33-e in `test/adobe-071-33-redirect-owns-reserved-box.test.js`. Hermetic; the generated probe bundle is not edited.

### Mutations (each alone, then reverted; each must be killed)

- drop the new `continue` (R40-1, R40-3);
- drop the `!isPageWideScope` term (R33-1 loses its renderer-path navigation);
- drop the `decision === redirectDecision` term (the html-only guard, a current-view html without a redirect, no longer fills);
- drop the `htmlOfDecision` term (record whether the redirect-only reserved guard kills it; an equivalent mutant is reported as such, not hidden);
- keep the `continue` but also `rendered.add(decision.content.id)` (R40-3 `renderAttempted` must stay false).

### Supersession

071-40 supersedes 071-33 G33-e ("cold current-view reserved scope with html + redirect keeps filling") and closes slice-33's current-view residual (slice-33:22, :47). Recorded here only.

### Residuals (out of scope)

1. A redirect on a current-view scope with no reserved placement is unchanged (renderer path).
2. Stock citations are unverified offline against the pinned `a175b806`.
3. 304 required / 0 accepted unchanged, no acceptance credit.

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset. No capability, egress, consent or allowlist change.
