---
status: FIXING
tier: standard
severity: low
claimed_by: s-01-bug-writer
regression_test: "bug 010: the recorded state:store SameSite is written to the page cookie"
main_repro_checked_at: 2026-12-12
main_repro_ref: origin/vendor-adobe@3462f5b8
main_repro_result: reproduces
fix_class: structural_fix
security_surface: false
escalated_to:
closure_schema: 1
---

# Bug 010: state-store-samesite-dropped

## Symptom
Row S-01 (left open by 071-61). A `state:store` handle with `SameSite=None` is written to the page jar as `SameSite=Lax`.

## Repro
`test/adobe-bug-010-cookie-samesite.test.js`: replay the recorded `s1-base` capture in real Chromium and read the page cookies; `sameSite` is `Lax` where the capture says `None`.

## Root cause
The host's cookie write-back (`reconcileForBrokerJar`, `core/wrapped-sdk-host.js`) unconditionally dropped `domain=`, `secure` and `samesite=` so the write lands on a plain http origin, so the sink never saw the server-given attributes.

## Fix
Main-thread only (no `init`, `COMMAND_MESSAGE` or worker message shape changes), but the documented `caps.cookies.reconcile` signature changes, so the contract is CHANGED by owner decision A (2026-12-12; relayed by parent29, decision file sha256 5b2be42a…): `reconcile(safe, withServerAttrs?)` in `contracts/capability.d.ts` (pinned by `test/contract-stability.test.js`). `reconcileForBrokerJar` is unchanged (the safe form). `serverAttrForm` (`core/wrapped-sdk-host.js`) builds the optional second argument: the safe form plus ONLY an allowlisted `SameSite` (Lax/Strict/None, case-insensitive) and `Secure`; `SameSite=None` forces `Secure`; `Domain` is never honoured; any other SameSite value falls back to the safe form with a `cookie-attr` diagnostic. Consent and name-scope checks are unchanged. The EDS sink (`writeBackCookie`) picks the form by `isSecureContext` before writing (secure: the attribute form; otherwise the safe form), so an updated value or an opt-out is never skipped by a rejected attribute write (review v1 MED 1).

## Sibling sweep
`Secure` was dropped by the same path and is now carried with SameSite in a secure context. `Domain` is never honoured (the chamber's shim domain is fake). Other attributes (Path, Max-Age, Expires) were already kept.

## Regression test
`AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<path to a verified copy of the pinned alloy-2.31.1.min.js, sha256 7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8> npx vitest run test/adobe-bug-010-cookie-samesite.test.js --config vitest.offline.config.js`. On base the Chromium replay asserts `expected 'Lax' to be 'None'`; the offline unit tests fail on base at import because `serverAttrForm` and `writeBackCookie` do not exist yet. All green with the fix. Jig-Teeth for this bug is carried by the tip commit (restamp), which covers the base-to-fix delta. The file also holds offline unit tests for the allowlist, the http/https sink form and the rejected-value diagnostic. S-01 stays open (acceptance needs its own guarded replay slice).
