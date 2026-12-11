---
status: Accepted
dependencies: [ADR-0066, 071-36]
last_verified: 2026-12-11
frame_review: false
---

# ADR-0069: The chamber reports Alloy's option-validation verdict on its result message

## Status

Numbering note: jig template header comments in the 070/071 slice-01/02 files cite "ADR-0069" for jig's own record. This is the repository's `docs/decisions` ADR-0069; the two are unrelated.

Accepted (2026-12-11), with slice 071-36 DONE.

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
3. `recall` returns a single-use token tagged with a generation. The generation is bumped on every recall (even an empty one), every click save, an immediately-sent click, `clear()` and dispose. `restore(token)` puts the link back only if the generation is unchanged; the adapter (not `restore(token)`) also requires `summary.dropped` to be a non-empty array. A back-to-back event therefore makes it refuse (today's behavior), never attach the click to a wrong event.
4. No timeout, no new message type, no change to `core/`.

## Consequences

- One new optional field on a shared message; old chambers simply never restore.
- A compromised chamber can forge `true`; "once" is per token, so it gets a fresh token per recall and can re-queue the page's own saved click into a later named event. It already holds that data, and the consent check and the seal still bound egress. Not an escalation. A forged flag on a clean (no `dropped`) result is ignored.
- Back-to-back named events lose the click as today (the restore refuses); stock would give it to the second event. Fixing that needs recall at run time (option E).
- The rejected-name part of `lastPageName` timing is fixed by 071-38, which reuses this verdict; only the window between enqueue and verdict remains. Other residuals (hook-dropped calls) are listed in slice 071-36; the hook-drop case is handled on the main thread by slice 071-48 (no change to this decision or to the worker protocol).

## Assumptions

- A1: the real SDK's validation rejection starts with `Invalid sendEvent command options:` (optionally `[alloy] `). Unverified offline; a live hold.
- A2: stock consumes the click in `onBeforeEvent`, after validation and independent of the network result. Carried from slice-08, unverified offline.
- A3: `summary` is passed through the host untouched (`core/wrapped-sdk-host.js:809-816`), checked at HEAD.
