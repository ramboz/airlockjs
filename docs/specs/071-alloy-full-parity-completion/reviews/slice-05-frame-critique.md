---
slice: 071-05 — Egress diagnostic isolation
pass: frame-critique
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-08T21:09:21Z
prompt_source: review.py frame-critique, 071-05
---

VERDICT: pass

REASONING:
The framing holds up against the code. In `core/wrapped-sdk-host.js`, `checkHandleTypes(m, res)` (line 691) runs inside the success `.then`, before `respond(...)`. A throw from `diagnose(...)` (line 296) therefore falls to the shared `.catch` (lines 699-704), which replies `networkError: true`. That is the C7 defect recorded in 064-18 line 44. The fix can be contained to that one call site, using the existing `consoleDiagnostic` (lines 153-156). It needs no change to the seal, routing, transport, retry policy or public contracts. The one added data is a fixed console fallback record, and AC1 explicitly allows it. No contract enumerates diagnostic kinds: grep for `unknown-handle` in `contracts/` found nothing. The existing rejected-dispatch test (`test/egress-bridge-seam.test.js:172-177`) already anchors AC2's true-network-failure path. A regression that asserts 200 with an intact body, no `networkError` and exactly one dispatch can tell a completed HTTP response from a real failure. The issues below are precision gaps to settle before coding, not frame defects. Source-only review (UNINDEXED); Scout impact and affected-test analyses are unknown.

SPECIFIC ISSUES:
- slice-05-egress-diagnostic-isolation.md AC1 — The fallback record's shape is not pinned (level, kind, disposition, and whether `beaconId` or `destination` are allowed). "Fixed, redacted" can only be checked by a negative test unless an exact record is written down. Recommend naming it, e.g. `{level:"error", kind:"diagnostic-sink", disposition:"ignored", reason:<constant>}`. The test should then assert that record with `toEqual` on a `vi.spyOn(console, "error")` spy, and assert that no argument contains the thrown message, the handle type string or the body.
- slice-05 AC3 / test/egress-bridge-seam.test.js:111-121 — The `controlled()` and `run()` helpers both hard-wire `onDiagnostic: (d) => diag.push(d)`, so the regression needs an injectable override. The fixture must return a 2xx JSON body with a handle type outside `ALLOY_KNOWN_HANDLE_TYPES`. Otherwise `checkHandleTypes` returns early (line 290) and the test passes vacuously. Red-before-green guards against this, but the slice should state it. The throwing callback should throw only for `kind === "unknown-handle"` so it tests the intended site.
- slice-05 AC1 "do not send another request" — The host never retries; the retry belongs to stock Alloy, which is out of scope. The offline test can only prove this as dispatch count = 1 plus `networkError` being undefined. Note that this is the proxy, which is consistent with the Assumptions line "proves the host response contract".
- core/wrapped-sdk-host.js:661-671 (advisory residual) — Consent-path diagnostics in the first `.then` can also reach the same `.catch`. AC2 correctly excludes other sites, but the register should keep this as a named residual rather than imply C7 covers every diagnostic throw.
- slice-05 DoD "Register and scorecard record…" vs campaign-manifest.md:29 — The owned paths are only `core/wrapped-sdk-host.js` and `test/egress-bridge-seam.test.js`. Register and scorecard edits must therefore happen in reconciliation, not in the implementation dispatch. Clarify this so the implementer does not widen scope.

RECONCILIATION NOTES:
- Record the new console fallback record (exact shape) as an added diagnostic. Record that a throwing async (Promise-returning) `onDiagnostic`, and a throwing `console` itself, are out of scope.
- Keep C7 implementation separate from stock acceptance and parity credit. Record consent-path diagnostic throws in the same promise chain as a remaining residual under NET-01.
