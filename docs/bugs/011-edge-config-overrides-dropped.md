---
status: FIXING
tier: standard
severity: medium
claimed_by: sr-04-5-edge-config-overrides
regression_test: "bug 011: with allowEdgeConfigOverrides:true the request carries meta.configOverrides exactly as the recorded stock request did"
main_repro_checked_at: 2026-12-12
main_repro_ref: origin/vendor-adobe@3462f5b8
main_repro_result: reproduces
fix_class: structural_fix
security_surface: true
escalated_to:
closure_schema: 1
---

# Bug 011: edge-config-overrides-dropped

## Symptom
Row SR-04.5 (open). `alloy("sendEvent", { edgeConfigOverrides })` is dropped by the bridge, so stock-shaped per-event overrides never reach the Edge request (`meta.configOverrides`); stock carries them (capture s9-00).

## Root cause
The bridge treated overrides as host-owned and never forwarded them; there was no host way to allow them.

## Fix
Owner decision B (ADR-0071): a host boot option `allowEdgeConfigOverrides` (`true` or a key allowlist). The handle (`sendOne`) applies it on the main thread and puts the vetted object on the event `params`; the Alloy connector passes it to the SDK. Default stays drop plus an `unsupported-option` diagnostic. Page code cannot set the opt-in. Contract check: one new optional `params` key on the existing event message (ADR-0071); no `init`/command message or `capability.d.ts` change.

## Sibling sweep
Other dropped per-event options: none carried by this fix; `datasetId` already rides the same path.

## Regression test
`AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> npx vitest run test/adobe-bug-011-edge-config-overrides.test.js --config vitest.offline.config.js`. Red on base by assertion (no `meta.configOverrides`; no diagnostic from the handle), green with the fix.

## Status
Fixed (code, tests, ADR-0071). The offline evidence rerun is recorded in `docs/delivery/offline-replay-evidence/run-record-bug-011.md` and the SR-04.5 row note is added. SR-04.5 itself stays open; acceptance is handled by a later combined re-acceptance slice.
