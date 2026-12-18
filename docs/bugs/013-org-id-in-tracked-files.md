---
status: FIXING
tier: standard
severity: medium
claimed_by: org-id-redaction
regression_test: "org ID leak guard every org-shaped value in tracked files is the placeholder"
main_repro_checked_at: 2026-12-18
main_repro_ref: origin/vendor-adobe@cd8fc91e
main_repro_result: reproduces
fix_class: structural_fix
security_surface: true
escalated_to:
closure_schema: 1
---

# Bug 013: org-id-in-tracked-files

## Symptom
A real Adobe org ID was committed in about 120 tracked files (fixtures, tests, rig and probe scripts, specs), in several forms: `<id>@AdobeOrg`, the `<id>_AdobeOrg` cookie and consent-key form, and URL-encoded forms.

## Root cause
Recorded captures and live scripts embedded the id they ran against; nothing scanned tracked files for org-shaped values.

## Fix
Owner decision "redact": forward commits only, no history rewrite. Every tracked occurrence is replaced with one placeholder (`DEADBEEFDEADBEEFDEADBEEF` plus the same suffixes). The live scripts `probes/adobe-compatibility/capture-session.mjs` and `probes/adobe-compatibility/hosted-pair/runner.mjs` read `AIRLOCK_DEMO_ORG_ID` from the environment and fail closed when it is missing. Recorded file shas and the offline evidence bindings were recomputed without a browser rerun; the old shas stay quoted as history in `docs/delivery/offline-replay-evidence/redaction-note-071-hygiene.md`. The value remains in git history by design.

## Sibling sweep
All case, underscore and URL-encoded forms were searched; 0 tracked files hold the value at HEAD.

## Regression test
`npx vitest run test/org-id-leak-guard.test.js`. It fails on any `[0-9A-F]{24}` followed by `@`, `_`, `%40` or `%2540` and `AdobeOrg` that is not an allowlisted synthetic id, and, when `AIRLOCK_DEMO_ORG_ID` is set, asserts the literal value is in no tracked file. Red on `cd8fc91e`.

## Status
Fixed; awaiting review.
