---
status: IN_PROGRESS
skill:
use_cases: [UC-2, UC-4, UC-11]
---

<!-- jig self-defining vocabulary (soft, forward-only): expand each acronym on first use and link the term to docs/memory/glossary.md. -->

# Spec 072: EDS Target demo (Target XT and A/B, Analytics, OpTel through Airlock)

> Builds on [spec 069](../069-airlock-martech-library/spec.md) (martech library). Adjacent to, and separate from, [spec 070](../070-adobe-adopter-demo-value-experiment/spec.md) (value experiment, unchanged). Boundary: [ADR-0039](../../decisions/adr-0039-airlock-boundary-acceptance.md). Gate: [ADR-0038](../../decisions/adr-0038-reframe-onto-adobe-first-compatibility.md).

## Overview

**Plain words.** A runnable AEM Edge Delivery Services (EDS) boilerplate site that uses an `aem-martech`-style integration through Airlock. It shows a Target experience-targeting (XT) offer on one content block for an audience, a Target A/B test on the above-the-fold hero, Adobe Analytics page views and link clicks, and Operational Telemetry (OpTel, Helix RUM). Everything is built and proven offline first from recorded fixtures. A live run is a separate, owner-gated slice.

**Why it matters.** Nearly all plumbing exists; what is missing is a wired demo site, offline acceptance of the exact actions it uses, and a live window.

**Main tradeoff.** "Reports properly" means the correct hits leave the browser (provable offline and in one live run). It does not mean A4T (Analytics for Target) report counts match stock; that stays the nonblocking [reporting follow-up](../../releases/adobe-reporting-follow-up.md).

## Decisions (owner, 2026-12-17)

- New spec, not folded into 070. Spec 070 is not modified.
- No live runs, no real org, datastream or report-suite IDs, no secrets in the repo. Live work is slice 072-05, under its own owner grant and reviewed run plan; real IDs stay in the owner's env file.
- Modifications are authored as `setHtml`, `setText`, `setAttribute`, `setImageSource` only. `customCode` is refused by design (renders nothing, logs a diagnostic).

## Coordinator defaults (changeable; deviations go in the log below)

- Hero uses the eager reserve (`reservePersonalization`); the martech library passes `reservedPlacements` through to `bootAlloy`.
- OpTel supports both: airlock `bootHelixRum` is the default, stock `sampleRUM` sits behind a flag.

## Assumptions

- Source: feasibility memo (coordinator session, 2026-12-17), read against `adapters/eds/martech.js` on `vendor-adobe` @ 7dedcaa7. Line numbers are not repeated here; slices re-verify by probe.
- Verified by grep: `martech.js` does not currently reference `reservedPlacements`, while `bootAlloy` accepts it (`adapters/eds/index.js`). 072-02 confirms the exact pass-through shape.
- Unverified: a martech eager path that applies DOM-action propositions can coexist with a reserved hero slot without double rendering. 072-02 settles it by test.
- Unverified: the `probes/eds-testbed` copy runs with `aem up` from a repo root without changes beyond wiring (testbed README says so).
- Overlap risk: spec 071 slices may close some `SR-05.x`/`SR-07` rows. The coordinator is checking with the 071 coordinator; 072-03 must re-read the acceptance map before starting and claim only rows still `open`.
- No A4T count parity claim, no performance claim, no flicker claim beyond what the offline harness measures.

## Decomposition

Path split: 072-01 site, 072-02 library hero pass-through, 072-03 offline acceptance, 072-04 OpTel, 072-05 live.

## Slices

- [072-01 — Demo site on the martech library path](slice-01-demo-site.md)
- [072-02 — Martech library hero reserve pass-through](slice-02-martech-hero-reserve.md)
- [072-03 — Offline acceptance of the demo's actions](slice-03-offline-action-acceptance.md)
- [072-04 — OpTel variant switch and checkpoint assertion](slice-04-optel-variant.md)
- [072-05 — Grant-bound live run and cleanup](slice-05-live-run.md)
- [072-06 — Publicly hosted demo](slice-06-hosted-demo.md)
- [072-07 — Performance comparison: airlock+alloy vs direct alloy](slice-07-perf-comparison.md)

### Deviation log

- **072-02, eager routing (AC2, `arch_review`).** Choice: the library fills reserved scopes itself on the eager path. `martechEager`'s `renderDecisions:false` fetch returns the propositions; those whose `scope` is a key of `martechConfig.airlock.reservedPlacements` take the reserve handle's sanitizing `fill(html)` (once per scope, from the proposition's html-content-item), and only the rest go to `applyPropositions`. A reserved scope with no html item, a rejected handle or a second proposition for a filled scope is dropped with a `decisions`/`dropped` diagnostic and is never applied or reserved lazily. Rejected alternatives: (a) send the eager request with `renderDecisions:true`, which makes `bootAlloy` fill reserved scopes but also main-thread-render every unreserved decision before the XT block exists and then again through `applyPropositions` (double render); (b) a second rendering request (extra Edge call, second decision). The map is still passed to `bootAlloy` unchanged (AC1), which keeps personalization configured and derives the reserved scopes; `bootAlloy` itself fills only on rendering calls (the lazy `performanceOptimized:false` path). Contract: additive `martechConfig.airlock.reservedPlacements` key, noted in 069-03's migration note. Not diagnosed: an html proposition for a scope with no reserve (stock behaviour, left alone).
- **072-03, flips reverted (owner decision, 2026-12-17).** The first attempt accepted SR-05.1, SR-05.3, SR-05.4, SR-05.5 and SR-07 (117 of 304) from a local stock recording with test-built propositions. The owner reverted those flips: the rows need recorded real-tag propositions under OD-3 (b), deferred until after the live run. Counts are back to 112 accepted, 87 open in scope. SR-05.17 and SR-05.19 were never accepted and stay open. The replay tests stay as regression coverage and slice 072-03 is `blocked`. Spec AC3's display/interact half was not observable offline (stock `applyPropositions` sends no request), which is a further reason the rows are not accepted.
- **072-06, hosted in a separate repo (coordinator decision, 2026-12-18).** The public demo lives in `adobe-rnd/airlock-eds-demo`, generated from `demos/eds-target/` by `generate-hosted.mjs`, with the browser-visible org and datastream IDs only in the generated config. Content is the static `index.html` served by the EDS code bus (no da.live). Rejected: real IDs in this repo; a hand-maintained copy; authored content that needs a content-source login.
