---
status: DONE
frame_review: true
dependencies: [071-20, 069-01]
last_verified: 2026-12-10
---

## Slice 071-21 — SR-03 residual: an explicit per-call `renderDecisions: true` renders on an unconfigured boot (C10)

**Goal:** (Status: DONE; base `f2fe24c5bcd1d4bf5e1b5f7e17955d15288aca0d` = published `vendor-adobe` before this slice; RED `1e874400`, FIX `69a7da06`, RED10 `2272c2d4`, FIX2 `1f5d640e`, recon `55c53a30`, docs-fix `60448f93`; code and reconciliation docs published at `60448f931e2154648c45936a37d22a89d59d8878`.) On an analytics-only Alloy boot (no `placements`, no `reservedPlacements`, no `onDecisions`), a `sendEvent` (or `push`) that carries an explicit `renderDecisions: true` renders the page-wide and current-view propositions the Edge answer carried, as stock does. Omitted and `false` never render.

**Plain summary.** Slice 071-20 delivered the answer's propositions as data on analytics-only pages and left rendering off, pending an owner ruling (its D2/R1, Open decision 7). The owner ruled: "On an unconfigured analytics-only boot, honor an explicit per-call renderDecisions:true. Omitted or false does not render." This slice implements exactly that. It does not turn on boot-default rendering, and configured boots behave as before. Host-only (`adapters/eds/index.js`); no new capability, egress or ADR.

**Owner decision (record).** `unconfigured-per-call-render-owner-decision.json`, sha256 `f1b2884e625c607ade6caa310fc6698ddce08f22a8163e617cb92e78393d218f`: a faithful scoped record of the native ask_user response ("Match stock: honor per-call renderDecisions:true; otherwise do not render"), not a byte-exact event export; no event ID is inferred. It resolves Open decision 7 for the per-call rendering behavior only. It does not authorize boot-default rendering or any change to configured boots, and the holds below stay.

## Behavior (unconfigured boots)

- Explicit per-call `true` renders page-wide propositions (scope `__view__`, or a `web://` page scope without a fragment) and, for an event that names a view, that view's propositions (warm cache: rendered before the send and the display folded into the event; cold cache: rendered from the fetch answer with one separate display).
- Stock's `onlyRenderThis`: when the answer carries a redirect for a page-wide scope or for the current view (case-insensitive), only that redirect renders. A redirect for another view or a named scope is data and never wins.
- Named scopes (no reserved placements exist) and `web://…#fragment` scopes stay data, silent: no render, no `dropped` diagnostic (also for page-wide scopes no renderer can show, e.g. a JSON offer).
- Omitted, `false`, a `push` without the flag, and the boot option `renderDecisions: true` never render and send no display; the data is returned.
- Result shape as on configured boots: rendered propositions carry `renderAttempted: true` and are absent from `decisions`; data stays `renderAttempted: false` and appears in `decisions`; dedupe by `id|scope` and per-event isolation are unchanged.
- The display notification takes the same mediated enqueue path as configured boots; no new egress or capability.
- Configured boots are byte-identical in behavior (guards C1-C3).

## Ordinary corrections and declared differences

- Declared ordinary correction: the fetch-path view-cache fill (`cacheViewPropositions`, `adapters/eds/index.js:1968` at base `f2fe24c5`, `:1974` after FIX `69a7da06`) is no longer gated on `personalizationConfigured`. It is needed so a named view can render from the fetch answer; `applyResponse` already warmed the same cache on every boot. Consequence: after a fetch, later events on an unconfigured boot carry the `viewCacheWarm` request hint (RED6) instead of a cold one.
- Declared widening of the 069-01 recorded owner-approved difference: a bare `applyPropositions({ viewName })` is not stock (stock rejects it: `validateApplyPropositionsOptions.js:22-54`); on unconfigured boots it now reaches views fetched by the answer, as it already did on configured boots. This is a widening of that difference, not parity (RED9 / C2).
- Inherited divergence kept (not fixed here, it touches configured boots): `sendDisplayEvent: false` still sends the display (stock `createNotificationHandler.js:23-27` does not). Pinned as a documented difference by RED8 (unconfigured) and C1 (configured).

## Supersedes

Slice 071-20 D2 option A ("data-only; explicit `renderDecisions: true` is non-parity") and its R1/R6 hold wording are superseded for the per-call flag; the DONE slice doc is not edited. No existing test flipped; the 071-20 test file passes unchanged (its R6/R7 assertions concern data and the boot option, which stay true).

## Tests

New `test/adobe-071-21-per-call-render-unconfigured.test.js`, through the real boot path (`bootAlloy` + stub `Worker`, real renderer delegated through the per-file `vi.mock`, stubbed `document`/`window`; no static or helper proxies).

- RED (10, behavioral failures at `f2fe24c5` / `69a7da06`): RED1 page-wide dom-action; RED2 cold named view (fetch after the event, one separate view-named display); RED3 warm named view (display folded, none separate); RED4 page-wide plus named-scope redirect (no navigation, redirect as data); RED5 `applyPropositions({propositions, viewName})`; RED6 `viewCacheWarm` hint after a fetch; RED7 `push` with the flag; RED8 `sendDisplayEvent:false` pin; RED9 bare `{viewName}`; RED10 current-view redirect wins over a page-wide proposition (added after final review 1).
- Guards (12; all green after FIX `69a7da06`; U9 was added with RED10 in `2272c2d4` and is green from FIX onward, the other 11 are green at base `f2fe24c5` too): U1 named scope silent; U2 page-wide JSON silent; U3 omitted / false / boot-option true / push without flag never render; U4 fragment scopes stay data; U5 real connector `viewCacheWarm` no-op for an unconfigured config; U6 R2 pin (no cached-view data on a later omitted view event); U7 isolation; U8 dedupe; U9 other-view redirect never wins; C1-C3 configured boots.

## Validation

- RED commit `1e874400`: 9 failed | 11 passed (behavioral assertion failures only); RED10 commit `2272c2d4`: 1 failed | 21 passed.
- FIX `69a7da06` and FIX2 `1f5d640e`: 071-21 and 071-20 files 35/35; `npx eslint .` exit 0; `node build.mjs` exit 0; SDK-free suite (`AIRLOCK_REAL_CHROMIUM= npx vitest run --exclude '**/*{adobe-b[0-9],chromium,browser,live,real-sdk}*'`) 3903 passed, 2 failed (the baseline `adobe-compat-report` pair), 42 skipped. The earlier-recorded `dom-chamber-host-prism` load failure did not occur on this machine.
- Review history (preserved): frame reviews v1-v4 CHANGES, v5 PASS; final-source review 1 CHANGES (RC1: current-view redirect, fixed test-first by RED10 + FIX2), review 2 PASS; reconciliation review 1 CHANGES (RC1 private path, RC2 stale line cite, RC3 guard history; fixed in `60448f93`), reconciliation re-review PASS.

## Retained limits and open residuals

- R2: a later omitted/false `sendEvent` naming a cached view does not return the cached propositions as data on unconfigured boots (U6 pins it); stock's `createViewChangeHandler.js:46-49` does. The next ordinary correction.
- R3: real-server behavior is live-only; not claimed.
- `web://…#frag` view scopes stay data (no placement or page scope to render into).
- `sendDisplayEvent:false` still displays (inherited, see above).
- Configured-boot redirect pick (`adapters/eds/index.js:1563-1565`) admits a redirect from any scope or view, while stock considers page + current view only. Pre-existing, left untouched here; a candidate ordinary correction (final review 1: `c10-final-071-21-review-opus.md`).
- Reserved placements stay `{}` on unconfigured boots, so placement-scoped (named) propositions are data; only DOM-action/page-wide and current-view propositions render.

**Non-goals / holds:** 304 required / 0 accepted, no acceptance credit; consent decline/default-out `{}` edge HELD (owner Q2); no b4, browser, real-SDK, live, deployment, download or infrastructure work; no new capability or egress; ADR-0063 allowlist unchanged; owner callback decision (`sr09-live-callback-error-owner-decision.json`, sha `cba397f7`) stays scoped to subscription; no reset of failed or historical records.
