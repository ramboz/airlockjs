---
status: REPORTED
tier: standard
severity: low
claimed_by:
regression_test: ""
main_repro_checked_at: 2026-12-18
main_repro_ref: origin/vendor-adobe@48942dd3
main_repro_result: reproduces
fix_class: structural_fix
security_surface: false
escalated_to:
closure_schema: 1
---

# Bug 012: duplicate-consent-entries-last-only

## Symptom
When one `setConsent` call carries several entries of the same `standard.version`, the adapter's `entryHashes` (`adapters/eds/index.js`) keeps only the last entry's hash for that key. Stock treats the call as changed when any of the duplicate entries differs from the stored hash.

## Root cause
`entryHashes` writes one hash per `standard.version` key, so earlier duplicates are overwritten before the comparison.

## Fix
Not started. Compare each duplicate entry (any-differs) as stock does. Found in review v4 of 071-125; it predates that slice and is not part of it.

## Sibling sweep
Not done.

## Regression test
None yet.

## Status
Reported, filed only.
