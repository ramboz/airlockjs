---
status: DONE
frame_review: true
dependencies: [071-21, 071-27]
last_verified: 2026-12-10
---

## Slice 071-28 (C16) — on a configured boot a direct call renders only with an explicit per-call `renderDecisions:true`

**Goal:** (Status: DONE; base `cca881b60f4b4eefeaeb0fc31e865169f8da65fd`; RED `65c205a3`, G28-g `f1a5f6ee`.) On a configured boot (`placements`, `reservedPlacements` or `onDecisions`), `handle.sendEvent`, `push`, `pushCritical` and the composite `window.airlock.push` / `pushCritical` render, fill a reserved box and report exposure only when the call itself says `renderDecisions:true`. Omitted or `false` makes **zero DOM mutations**: no render, no reserved-box fill, no exposure report. The decisions still reach `onDecisions` and the `sendEvent` result. Automatic capture (link clicks) keeps its separately governed boot default.

**Plain summary.** Stock's per-call default is "do not render". Airlock's configured boots rendered anyway unless the boot option said otherwise. Now a direct call must opt in, as on unconfigured boots (071-21). Automatic capture is unchanged. This is a behavior change for sites that relied on the old default; it is not byte-identical.

**Owner decision (verbatim scope):** "On configured boots, direct handle.sendEvent and push-style calls require explicit per-call renderDecisions:true. Omitted/false does not render. Preserve the separately governed automatic-capture path." Owner correction: omitted or false is ZERO DOM mutations, including reserved-box fill and exposure. Decision file `configured-direct-render-owner-decision.json`, sha256 `28788ad15aa5a48f726da33757245025f9669c5073b34d2b22f4a05cf4e877b1`. Design: frame v8, sha256 `3839bfed31668bdcb2a858f0710d4a65eb2bafeae27afb694bc25e7bf7f1f863` (independent PASS `d664a1cb`).

## Mechanism

- `origin` is host-side only. `sendOne`, `handle.push` and `handle.pushCritical` enqueue with `{ origin: "direct" }`; composite fan-out reaches them through `c.handle.push`. Automatic capture and out-of-event deliveries carry no origin. `enqueue` stores it, `runEntry` and `runEntryBody` forward it, and `eventContext(event, cacheWarm, origin)` (`adapters/eds/index.js:2358`) sets `direct` and `render = prm.renderDecisions === true` for a direct call; every other call keeps the old rule.
- `deliverBody` (`:1583`): `if (ctx && ctx.direct && !ctx.render) continue;` right after the view-cache skip, so a flagless direct call makes no fill and no exposure. Origin is never put into `params`, so the wire and the chamber are unchanged (G28-f).
- Unchanged: bridge pass-through of the flag (`alloy-bridge` `sendEvent` without `true` is an explicit false and now behaves as such); the unconfigured path (071-21).

## Acceptance criteria (test `test/adobe-071-28-configured-direct-render.test.js`, real `bootAlloy` / `boot` with a fake Worker; hermetic, SDK-free)

1. AC1 (R28-1..3): `sendEvent`, `push`, `pushCritical` with the flag omitted render nothing, send no display, and keep the data (`onDecisions`; `renderAttempted:false` on the `sendEvent` result).
2. AC2 (R28-4): composite `push` and `pushCritical` with the flag omitted render nothing.
3. AC3 (R28-5): a warm named-view push with the flag omitted renders no view and reports the cached view unrendered.
4. AC4 (R28-6): omitted or `false` on `sendEvent`, `push`, `pushCritical`, composite `push` / `pushCritical` and the command bridge (explicit `false`) fills no reserved box and reports no exposure; the decision is still delivered.
5. AC5 (R28-7): a page-wide redirect on a flagless direct call does not navigate and renders nothing else.
6. AC6 (G28-a, G28-b, G28-b2): `renderDecisions:false` does not render; explicit `true` renders on every direct entry, still navigates on a page-wide redirect (071-27).
7. AC7 (G28-c): explicit `true` fills the reserved box once and reports exposure once on `sendEvent`, `push`, `pushCritical`, the composite and the bridge.
8. AC8 (G28-d, G28-i): automatic link-click capture keeps the boot default (renders by default, not with boot `renderDecisions:false`) and still fills and reports exposure.
9. AC9 (G28-e, G28-e2, G28-h, G28-j): a renderless notification, deliveries with no event in flight, and `applyPropositions` keep their behavior; the unconfigured per-call rule is unchanged.
10. AC10 (G28-f, G28-g, G28-k, G28-l): boot `renderDecisions:false` plus per-call `true` renders and the posted descriptor has no extra field; `collectEvent` descriptor and result unchanged; a flagless direct `sendEvent` still ends prehiding; a composite non-`page_view` push never reaches the alloy handle.

RED at `cca881b6` with this test file: 15 R28 cases fail on the property; all G28 guards pass. At HEAD: 29/29.

## Behavior changes (disclosed, not byte-identical)

- Configured-boot direct calls without `true` no longer render, fill reserved boxes or report exposure. Unfilled reserved boxes stay hidden until the prehide timeout (default 3000 ms), then keep their reserved height; page-level `endPrehiding()` still runs.
- Four older test files assumed the old default and now pass `renderDecisions:true` explicitly (`test/eds-boot-alloy.test.js`, `test/adobe-069-01-handle-results.test.js`, `test/adobe-071-18-send-event-destinations.test.js`, `test/adobe-apply-response-queue.test.js`). Intent unchanged.
- ADR-0063 point 5 boot-option sentence, the `sendEvent`/`push`/`reservedPlacements`/`onDecisions` JSDoc and the CHANGELOG `[Unreleased]` entry carry the compatibility note. DONE slices 071-11..27 are not edited; this slice supersedes their implicit "configured direct call renders by default" assumption.

## Residuals (left open)

- **B** (changed for the cold, queried page notification by 071-49: it now has a direct context and renders only with an explicit `renderDecisions:true`; every other renderless notification is as below): a renderless notification (`eventContext` returns null, `adapters/eds/index.js` ~`:2359` into `:1560`) and deliveries that answer it fall back to the boot default.
- Reserved boxes stay hidden until the prehide timeout when a direct call does not opt in.
- The bridge `sendEvent` without `true` and the martech `applyPropositions` path (which goes through the bridge `sendEvent`) no longer fill reserved boxes or report exposure.
- Diagnostics stay silent on a flagless direct call (nothing is dropped or mis-wired; the data went to `onDecisions`).
- A raw `bootAlloy` handle counts as a direct caller.
- `adobe-b4-*`, `rig/` and hosted-pair tests encode the old default; not run and not edited here (browser / rig, out of scope).
- `applyResponse` is not covered by this file; `adobe-b4-personalization` and `adobe-h1-host-command` own it (the fake worker here does not answer commands).
- Redirect N2/N4, 069-01 bare `{viewName}` widening, `web://…#fragment` scopes, `sendDisplayEvent:false`, R-A, R-B, R-D(b), R-E to R-G.
- 304 required / 0 accepted unchanged, no acceptance credit; consent `{}` edge Q2 held; no live, b4, browser or real-SDK claim; no capability, egress or allowlist change; grants f1b2884e and cba397f7 not widened.

## Review chain

- Frame v8: independent PASS `d664a1cb`.
- RED `65c205a3`; G28-g `f1a5f6ee`; secret-fix `41720c72` (PASS, fresh Opus); FIX `84ee2006` (reworded from `1d1d7810`, tree `48d769a2` unchanged) (first source review CHANGES, folded; re-review #2 PASS, fresh Opus, tree `48d769a2`); recon doc review PASS (tree `ba5a65e2`).

## Validation

- Focused 29/29; SDK-free suite failures equal the baseline identities (`test/adobe-compat-report.test.js` x2, `test/dom-chamber-host-prism.test.js` load); eslint and `node build.mjs` clean.
