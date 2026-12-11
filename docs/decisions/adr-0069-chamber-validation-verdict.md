---
status: Proposed
dependencies: [ADR-0066, 071-36]
last_verified: 2026-12-11
frame_review: false
---

# ADR-0069: The chamber reports Alloy's option-validation verdict on its result message

## Status

Proposed (2026-12-11), with the 071-36 frame. Accepted when the slice is DONE.

## Summary

A grouped click must be consumed only after Alloy has validated the event that carries it, as stock does. Only the worker knows the verdict. We add one boolean, `summary.validationRejected`, to the `result` message the chamber already sends, and the main thread restores the click when it is `true`. The tradeoff: one small new field on a shared message, in exchange for no new message type and no change to the shared host.

## Context

- Today the click is merged into the event and consumed at enqueue (`adapters/eds/index.js:2561`, `link-click.js:286-289`). If Alloy then rejects the call for invalid options, the click is lost. Stock takes it only after validation passes (`ActivityCollector/index.js:99-105`; carried, unverified offline).
- The rejection happens in the worker. The main thread only sees free-text `dropped[0].reason` (`connector-host.js:87`), which also covers network and consent failures.
- The owner chose a worker-to-main protocol change over leaving the click consumed (2026-12-11).

## Options considered

### A. Additive boolean on the existing `result` message (chosen)
The chamber's `drive` sets `summary.validationRejected` from an anchored match on the reason text. `core/wrapped-sdk-host.js` already passes `summary` through.
- **Pros:** no host change, no new type, no ordering rule (same message as the answer, ADR-0066 order holds), no timeout.
- **Cons:** the classifier depends on the SDK's validation message prefix, which is unverified offline. A mismatch fails safe: the flag stays `false` and behavior equals today's.

### B. A separate `validation-verdict` message
- **Pros:** explicit.
- **Cons:** a new type in the shared host, a race against `result`, a drive id to correlate (the shape ADR-0066 rejected), and a timeout to decide.

### C. Classify `dropped[0].reason` text on the main thread
- **Pros:** no worker change.
- **Cons:** puts SDK text matching in the adapter and spreads the fragility; the main thread cannot tell a validation drop from a later failure without that text.

### D. Leave the click consumed
The original coordinator recommendation. Rejected by the owner.

### E. Recall at run time instead of enqueue
- **Pros:** also fixes back-to-back events.
- **Cons:** a larger behavior change than the owner authorized. Recorded as a residual.

## Decision

We will take option A.

1. `drive` posts `summary.validationRejected: boolean` on every `result`. `true` only when the first dropped reason matches `^(?:\[alloy\] )?Invalid sendEvent command options:`.
2. The adapter reads it only as `=== true`. Absent, malformed, `fatal`, throw, or no answer all mean "not rejected" and keep today's consumed behavior.
3. `recall` returns a single-use token; `restore(token)` puts the link back unless a newer click, a `clear()` or a dispose happened since the take.
4. No timeout, no new message type, no change to `core/`.

## Consequences

- One new optional field on a shared message; old chambers simply never restore.
- A compromised chamber can forge `true` and re-queue one click the page itself captured, still behind consent and the seal. No new egress.
- Residuals (back-to-back named events, `lastPageName` timing, hook-dropped calls) are listed in slice 071-36 and are unchanged or out of scope.

## Assumptions

- A1: the real SDK's validation rejection starts with `Invalid sendEvent command options:` (optionally `[alloy] `). Unverified offline; a live hold.
- A2: stock consumes the click in `onBeforeEvent`, after validation and independent of the network result. Carried from slice-08, unverified offline.
- A3: `summary` is passed through the host untouched (`core/wrapped-sdk-host.js:809-816`), checked at HEAD.
