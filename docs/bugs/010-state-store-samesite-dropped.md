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
Main-thread only; no worker, init or `COMMAND_MESSAGE` shape changes. `reconcileForBrokerJar` is unchanged (still the plain-http-safe form). The host now also passes `keepServerAttrs(raw)` (only the fake `domain=` dropped) as an optional second argument to `caps.cookies.reconcile`. The EDS sink writes that form first, and falls back to the safe form if the jar did not accept the cookie (e.g. SameSite=None without a secure origin). Contract check: CONTRACT unchanged (additive optional sink argument).

## Sibling sweep
`Secure` was dropped by the same path and is now kept with SameSite. `Domain` stays dropped on purpose (the chamber's shim domain is fake). Other attributes (Path, Max-Age, Expires) were already kept.

## Regression test
`AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> npx vitest run test/adobe-bug-010-cookie-samesite.test.js --config vitest.offline.config.js`. Red on base by assertion, green with the fix. S-01 stays open (acceptance needs its own guarded replay slice).
