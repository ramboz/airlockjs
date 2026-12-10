---
status: IN_PROGRESS
skill:
use_cases: [UC-4, UC-10]
---

<!-- jig self-defining vocabulary (soft, forward-only): expand each acronym on first use and link the term to docs/memory/glossary.md (or jig's lexicon). See docs/workflow.md "Self-defining vocabulary". -->

# Spec 071: Alloy full parity completion

> Plan: [Alloy full parity completion](../../releases/alloy-full-parity-completion.md) (candidate). Frozen inventory: [spec 064](../064-adobe-parity-inventory/spec.md). Placement and dispatch: [delivery plan](../../delivery/alloy-delivery-plan.md#gap-register). Definition of done: [ADR-0061](../../decisions/adr-0061-definition-of-done-vendor-compatibility.md).

## Overview

Close the remaining gaps to the full pinned Alloy 2.31.1 parity bar. The bar does not change, and mapping is a milestone, not completion: the release ships only when every required pinned behavior is accepted on applicable source. First a register places every open gap once with one owner, then gaps close one vertical slice at a time. Existing specs 064 and 069 stay the owners of what they already own; closed 064-15, 064-16, 064-32 and bug 008 are not reopened.

## Assumptions

- The closeout record lists 123 inventory rows in several evidence classes. Evidence class is not an accepted outcome: compared-clean and differential rows do not by themselves mean the behavior is covered. 071-01 maps rows to accepted required outcomes.
- Spec 069-04 (trap-free Proxy rejection) is READY and low priority. The register decides whether it is in scope.
- Live-only rows (A-11, A-13, DS-12) cannot close without a new live grant.

## Decomposition

Rules and Paths: 071-01 makes the register, 071-02 closes the first shared gap. Later closure slices are drafted from the register, one per gap or tight group, not guessed now.

## Slices

- [071-01 — Gap register](slice-01-gap-register.md)
- [071-02 — First shared-gap closure](slice-02-first-shared-gap-closure.md)
- [071-03 — T-CFG config forwarding characterization](slice-03-config-forwarding-proof.md)
- [071-04 — Device orientation fallback](slice-04-device-orientation-fallback.md)
- [071-05 — Egress diagnostic isolation](slice-05-egress-diagnostic-isolation.md)
- [071-06 — Hook environment projection](slice-06-hook-environment-projection.md)
- [071-07 — Ungrouped Activity Collector filters](slice-07-ungrouped-activity-filters.md)
- [071-08 — Transient same-page click grouping](slice-08-transient-click-grouping.md)
- [071-09 — Activity-map-only click grouping](slice-09-activity-map-grouping.md)
- [071-10 — Click session persistence](slice-10-click-session-persistence.md)
- [071-11 — SR-09 grouped ruleset emission](slice-11-sr09-grouped-ruleset-emission.md)
- [071-12 — SR-09 zero-survivor callback](slice-12-sr09-zero-survivor-callback.md)
- [071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out](slice-13-sr09-empty-emission-replay.md)
- [071-14 — SR-09 explicit-empty subscription filters](slice-14-sr09-explicit-empty-filters.md)
- [071-15 — SR-09 stock Promise return and collectEvent](slice-15-sr09-subscribe-return-collect-event.md)
- [071-16 — SR-09 subscribe options validator and bridge route](slice-16-sr09-subscribe-validator-bridge.md) (DONE; published on `vendor-adobe`)
- [071-17 — SR-09 callback-throw parity and validator residuals](slice-17-sr09-subscribe-throw-parity.md) (DONE; published on `vendor-adobe`)
- [071-18 — SR-03.4 sendEvent `destinations` and SR-03.3 key-set guard](slice-18-sr03-send-event-destinations.md) (DONE; RED `0885031a`, FIX `ccacc8a5`, recon `e1d141e9`/`ec42cd4f`/`00a6763d`; published on `vendor-adobe` at `b53aedd4`)
- [071-19 — SR-09.6 ruleset items on unconfigured boots](slice-19-sr09-ruleset-unconfigured.md) (DONE; RED `119518dc`, FIX `d458205b`, recon `2d32a2fc`/`016f61d1`; published at `669453682a14f655c11df5893b4d34775b9df22c`)
- [071-20 — SR-03.1/.2 and SR-09.6 residual: Target decisions in the `sendEvent` result on unconfigured boots](slice-20-sr03-decisions-unconfigured.md) (DONE; RED `78931522`, FIX `d95ee736`, comments/G1 naming `d0ff8cda`, recon `9bf6acb4`; published at `f2fe24c5bcd1d4bf5e1b5f7e17955d15288aca0d`; product change only, no acceptance credit; 304 required / 0 accepted unchanged; residuals R1 render boundary (per-call half resolved by 071-21; boot option stays non-rendering), R2 warm-view-cache data not guaranteed, R3 no live claim)
- [071-21 — SR-03 residual: explicit per-call `renderDecisions: true` renders on unconfigured boots](slice-21-sr03-per-call-render-unconfigured.md) (DONE; RED `1e874400`, FIX `69a7da06`, RED10 `2272c2d4`, FIX2 `1f5d640e`, recon `55c53a30`, docs-fix `60448f93`; published at `60448f931e2154648c45936a37d22a89d59d8878`; product change only, no acceptance credit; 304 required / 0 accepted unchanged; residuals R2 cached-view data, R3 no live claim, 069-01 bare `{viewName}` widening declared (difference stays OPEN), fetch-path cache fill ordinary correction, `web://…#frag` view scopes stay data, `sendDisplayEvent:false` still displays, configured-boot redirect pick admits any scope (addressed by 071-23))
- [071-22 — R2 residual: a warm view-named event returns the cached view as data on unconfigured boots](slice-22-r2-cached-view-data-unconfigured.md) (DONE; published at `3965904eec597cf590cb8b5fe65a65ab680d64c2`; recon `47800fe2` PASS after RC1 fold; RED `c0d6a714`, FIX `e9f4b8d2`; supersedes 071-21 U6; product change only, no acceptance credit; 304 required / 0 accepted unchanged; residuals 069-01 bare `{viewName}` widening stays OPEN, configured-boot default render from the boot option, failed-first-fetch same as stock, `web://…#frag`, `sendDisplayEvent:false`, configured-boot redirect pick (addressed by 071-23), no live claim)
- [071-23 — configured-boot redirect pick: only page-wide or current-view propositions, page-wide first](slice-23-configured-redirect-pick.md) (DONE; published to `vendor-adobe` at `91e864576983b2641e724dee284ef6c9c8313f49`; recon PASS after RC1-RC3 fold; RED `41d64b79`, FIX `d65ae4df`; product change only, no acceptance credit; 304 required / 0 accepted unchanged; residuals other-view propositions appear in the fetch result (stock caches only), a named configured proposition renders dom-actions only without a redirect, a refused page-wide redirect lets a current-view redirect through (closed by 071-27), 069-01 bare `{viewName}` widening stays OPEN, configured-boot default render from the boot option, `web://…#frag`, `sendDisplayEvent:false`, no live claim)
- [071-24 — SR-41.5: per-call `personalization.decisionContext` reaches the chamber's Alloy](slice-24-per-call-decision-context.md) (DONE; published to `vendor-adobe` at `9005e8aadbf71c331cae2a7fc99cc60af33cc433`; recon PASS after the D1-D3 fold; base `91e864576983b2641e724dee284ef6c9c8313f49`; RED `2a54ef8f`/`6f4a07ee`, FIX `43490c9d`; claim stops at the options handed to the real Alloy `sendEvent`; product change only, no acceptance credit; 304 required / 0 accepted unchanged; consent `{}` Q2 held; residuals R-A `includeRenderedPropositions`, R-B SR-08.3 `evaluateRulesets`, R-C SR-41.7 failed-first-fetch extra `__view__` query (taken by 071-25), R-D notification branch drops the page's `decisionContext`, 069-01 bare `{viewName}`, configured-boot default render, `web://…#frag`, `sendDisplayEvent:false`, no live claim)
- [071-25 — SR-41.7: a failed first personalization query still starts the cache, so a later plain call is not marked cold](slice-25-failed-query-cache-warmth.md) (DONE; published to `vendor-adobe` by the guarded fast-forward that carries this commit; base `9005e8aadbf71c331cae2a7fc99cc60af33cc433`; RED `bed7d038`/`f60c4cd8`/`9cda29ef`, FIX `07c4d419`; claim stops at the chamber boundary (the `event` messages posted to the worker); adapter-only, suppresses cold only, never warms; product change only, no acceptance credit; 304 required / 0 accepted unchanged; consent `{}` Q2 held; residuals stock starts the cache but airlock stays cold on consent held/out, `onBeforeEventSend` false/throw and a failed apply, connector `:451` mapping unpinned, extra `JSON.parse` per request, R-A, R-B, R-D, 069-01 bare `{viewName}`, configured-boot default render, redirect N2/N3/N4, other-view result vs cache, `web://…#frag`, `sendDisplayEvent:false`, no live claim)
- [071-26 — a notification-shaped `sendEvent` forwards the page's `personalization.decisionContext`, so an invalid value rejects as in stock (R-D(a) of 071-24)](slice-26-notification-decision-context.md) (DONE; published to `vendor-adobe` by the guarded fast-forward that carries this commit; base `d3bef3e8382d9289c2fb6855be0c72f6b89b16c6`; RED `79ce336a`, FIX `fcf5fa8c`; claim stops at the options handed to Alloy's `sendEvent`; product change only, no acceptance credit; 304 required / 0 accepted unchanged; consent `{}` Q2 held; residuals R-D(b), R-E, R-F, R-G bridge JSON-clone; other-view in fetch result retired as unreachable; next candidates: N3 selection-only redirect (071-27); configured-boot default render is an owner-decision hold; Scout impact UNKNOWN)
- [071-27 — N3 selection-only: a redirect with content is selected as "render only this" even when its URL is refused](slice-27-redirect-selection.md) (DONE; base `de01667df1fc070831c8744c77520cf8b72b9e39`; recon re-review PASS `d4d4089c`; frame PASS `f1c5e751` after CHANGES `8c824df8`/`f74476b8`/`243be4ed`; RED `675e5876`, FIX `5c737195`; final source review PASS `f8f5ad43`; product change only, no acceptance credit; 304 required / 0 accepted unchanged; refused URLs still not followed; residuals renderer-level paths (`withViewDisplay`, `finishEvent`, `applyPropositions`), `renderAttempted` false vs stock true, N2/N4, 069-01 bare `{viewName}`, configured-boot default render (owner hold, 071-28); other-view fetch-result premise stays retired; b4 test unchanged and not run; Scout impact UNKNOWN)
- [071-28 — configured-boot direct calls render only with an explicit per-call `renderDecisions:true`](slice-28-configured-direct-render-default.md) (DONE; base `cca881b60f4b4eefeaeb0fc31e865169f8da65fd`; owner decision sha `28788ad1`, frame v8 PASS `d664a1cb`; RED `65c205a3`, FIX `84ee2006`; omitted/false = zero DOM mutations incl. reserved fill and exposure; automatic capture unchanged; not byte-identical; product change only, no acceptance credit; 304 required / 0 accepted unchanged; residuals B renderless-notification null-context fallback, reserved boxes hidden until prehide timeout, bridge/`applyPropositions` no fill/exposure without true, b4/rig/hosted-pair encode old default, `applyResponse` not covered here)
- [071-29 — a non-boolean per-call personalization flag reaches Alloy and rejects the call, as in stock (R-F connector subset)](slice-29-personalization-flag-validation.md) (REVIEW; base `815586026f608466c9bb4ed7c7770634056414d9`; RED `54f4264d`, FIX `432a36f5`; claim stops at the options handed to Alloy's `sendEvent`; fail-closed; product change only, no acceptance credit; 304 required / 0 accepted unchanged; residuals R-G, R-D(b), R-E held, R-F remainder (bridge, pure-notification path), `null` flags, R-A, R-B, R-D, 069-01; N2/N4 closed as non-defects (frame 82ecd346, review PASS))
