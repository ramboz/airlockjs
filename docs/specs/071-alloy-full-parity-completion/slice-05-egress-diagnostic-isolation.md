---
status: RECONCILED
frame_review: true
dependencies: [071-01]
last_verified: 2026-12-08
claimed_by: airlock-delivery-coordinator
---

## Slice 071-05 — Egress diagnostic isolation

**Goal:** Keep a completed HTTP response from becoming a transport failure when
an injected diagnostic callback throws while reporting an unrecognized response handle.

**DoR:** 071-01 is done. [NET-01/C7](../../delivery/gap-register.md) documents the
shared host residual. The [manifest](../../delivery/campaign-manifest.md) fixes the
owned paths and offline selector. Independent frame review clears before coding.

**Acceptance Criteria:**

1. If an injected synchronous `onDiagnostic` throws while reporting an unknown
   handle, deliver the original HTTP status, status text, headers and body to the
   chamber on the same response. Do not mark it `networkError` or send another request.
   Record the callback failure through the existing console diagnostic fallback:
   `{ level: "error", kind: "diagnostic-sink", disposition: "ignored", reason: "unknown-handle diagnostic callback threw" }`.
   Do not include an exception, handle, payload, identifier or destination.
2. Keep the existing unknown-handle diagnostic when its callback succeeds. A real
   rejected dispatch still reaches the chamber as `networkError`. Do not change
   routing, eligibility, response filtering, retry policy or other diagnostic sites.
3. Use a 2xx fake egress response with an unknown handle and a diagnostic callback
   that throws only for that diagnostic. Witness the regression red before green;
   assert the response fields and one dispatch, not stock retry execution. Independent review can
   finish implementation; the recorded stock comparison, parent disposition and
   acceptance count stay separate.

## Assumptions

- [064-18](../064-adobe-parity-inventory/slice-18-b2-egress-bridge.md) records C7.
  `core/wrapped-sdk-host.js` calls `checkHandleTypes` after a successful dispatch;
  its shared promise catch currently classifies a throw from this diagnostic as
  `networkError`. The chamber turns that marker into a fetch failure.
- Pinned Alloy 2.31.1 source (`a175b806b3573d0c758ad6c8316c25f648500b56`),
  `packages/core/src/core/edgeNetwork/injectSendEdgeNetworkRequest.js:41–45,135–162`,
  retries the third-party-domain request on a classified network error. A local
  diagnostic failure after an HTTP response is not a transport failure.
- The test proves the host response contract, not execution of stock retry logic.
  No SDK, browser, live capture or network runtime is authorized.

### Verification

| Check | Result | Evidence |
|---|---|---|
| Regression against the pre-fix host | Expected fail: 1 failed, 14 passed | Writer's test-first run at `359ba320`; the successful response became `networkError` |
| Corrected response and existing controls | Pass: 15 tests | Coordinator ran the manifest command on integrated `1c669339` |
| Recorded stock comparison | Not run | Fake egress checks only; no parity credit |

**DoD:**
- [x] Focused regression fails before the fix and passes on integrated code.
- [x] Independent compliance, craft and reconciliation verdicts pass.
- [x] During reconciliation, the coordinator records implementation separately from
      stock acceptance in the register and scorecard.

### Deviation log

- No behavior changes outside the injected synchronous unknown-handle callback.
  Async sink failures and a throwing console remain outside this slice.
- Two non-blocking test nits were not addressed: the single-request test does
  not assert the response ID explicitly, and restores the console spy only on
  its passing path.
- Fake egress did not run stock retry code. No recorded comparison or product
  acceptance is claimed.

### Reconciliation sweep

| Artifact | Disposition | Rationale |
|---|---|---|
| Wrapped SDK host and fake-egress regression | updated | The only runtime and test changes are the diagnostic guard and its focused regression. |
| Campaign manifest, gap register and `docs/delivery/status.md` | updated | Separate reviewed implementation from stock acceptance; no denominator or disposition change. |
| Slice, review records and generated spec board | updated | Capture the scoped readiness, implementation and reconciliation evidence. |
| Architecture, ADRs and public documentation | no-op | No routing, eligibility, response filtering, retry policy or public contract change. |
