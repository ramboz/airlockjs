# Streaming transport feasibility (STRM-01, CONV-01)

> Status: source-only feasibility note, provisional. No code was run or changed. Governed by the
> [delivery plan](../../delivery/alloy-delivery-plan.md) and the FT-2 addendum in the
> [gap register](../../delivery/gap-register.md). Callback shape (function values), Push and
> vendor live proof are out of scope.

## Summary

Today the runtime can only deliver a streamed answer **all at once, after the stream ends**, and
only within 5 s. The seam is one place: the main-thread host turns the response into a single
string before it crosses back to the worker. A chunked bridge looks feasible as a new message
type that leaves every request-side gate untouched. It is a shared bridge contract, so it needs an
owner decision and an ADR before any code. This note proposes no design as accepted.

## Evidence basis

- **Verified (Airlock source at this commit):** read directly, cited below.
- **Documented, not re-read here:** the pinned Alloy 2.31.1 stream contract is taken from the FT-2
  addendum (static third-party parsing recorded there). This pass did not re-read stock source, so
  any stock detail below is only as strong as that addendum.
- **Proposal / unresolved:** labelled as such.

## Stock contract (as documented, pinned 2.31.1)

Per the [FT-2 addendum](../../delivery/gap-register.md): a plain `fetch` POST with
`Accept: text/event-stream`, up to 4 attempts with 2000/3000/5000 ms delays, SSE parsed over
`response.body.getReader()`, one `onStreamResponse` call per event, and an idle-stream timeout that
resets on each event (rows E-30, E-31, E-32, S-21). `streamTimeout` is a config key.
What stock needs from the transport is therefore: a `Response` whose `body` is a readable stream,
delivered **incrementally**, with failures surfacing as a stream error.

## Current wrapped host and shim (verified)

| Step | Behaviour | Source |
|---|---|---|
| Worker `fetch` | Replaced by a shim; posts `intercepted-fetch` and returns a promise keyed by id | `connectors/alloy/alloy-chamber.worker.js:367-395` |
| Body in | Request body is coerced to a string | same file, `self.fetch` |
| Gates on main | Endpoint ceiling, then config integrity, consent, payload strip, all before dispatch | `core/wrapped-sdk-host.js:421-431`, `core/wrapped-sdk-host.js:590-660` |
| Dispatch | `caps.egress.dispatch(req)` returns one settled object | `core/wrapped-sdk-host.js:672-680` |
| **Buffering seam** | The EDS adapter's dispatch does `await res.text()` and returns `{status, statusText, headers, body}`; nothing is returned until the whole body is read | `adapters/eds/index.js:1856-1869` |
| Answer | One `intercepted-fetch-response` per id, guarded by a `settled` flag | `core/wrapped-sdk-host.js:629-636` |
| Worker `Response` | `new Response(body-string, {status, headers})`, so `body` is a stream only of an already complete string | `connectors/alloy/alloy-chamber.worker.js:402-420` |

Consequences, all verified in source:

- A conversation stream that stays open never returns from the adapter's `res.text()`. Stock would
  see no event until the server closes the stream.
- The per-request race `timeoutMs` (default 5000) fires on a still-open stream and answers status 0
  (`core/wrapped-sdk-host.js:219,637-650`); `onTimeout` then runs once and the late settle is dropped.
- The endpoint ceiling would hold today's conversation request anyway (existing B6 test,
  `test/adobe-b6-surface.test.js:43-46`). That is the correct seal behaviour; a declared ceiling
  entry is a separate, ordinary step.

## Ordering and timeout constraints

1. **Request side must stay as is.** Every seal check runs before dispatch and decides on the
   request only. A chunked reply must not move, skip or duplicate any of them.
2. **Result versus bridge (ADR-0066).** The chamber posts `result` and `fatal` through `postInOrder`
   behind requests reserved during the same drive
   (`connectors/alloy/alloy-chamber.worker.js:291-298,617-620`;
   [ADR-0066](../../decisions/adr-0066-chamber-result-bridge-order.md)). That order covers
   **request posts** only. A response chunk travels the other way (main to worker) and is not queued
   by `postInOrder`. So ADR-0066 does not by itself order chunks against a `result`. Whether a
   `result` may precede later chunks of an earlier request is **undecided**. A conversation command
   resolves when stock's own promise does, so the stock-visible order is set by when the stream's
   promise settles, not by the bridge queue.
3. **Per-id ordering.** Chunks for one id must arrive in order. Worker messages from one main
   thread keep post order, so a single `chunk*` then `end|error` sequence per id is sufficient.
4. **Timeout.** The 5 s race is a *time to first answer* bound today. For a stream, stock owns the
   idle bound (`streamTimeout`, reset per event). The host needs a stream-aware rule: the bound
   applies until the head arrives, and then either resets per chunk or is left to stock. Which one
   is **unresolved**; leaving it to stock is only safe if cancel (next point) is reliable, because
   an unbounded main-thread reader is otherwise a leak.
5. **Cancel and teardown.** Today nothing cancels a main-thread read. `dispose()` only rejects
   parked requests (`core/wrapped-sdk-host.js:901-907`) and a consent change only re-runs parked
   ones (`core/wrapped-sdk-host.js:882-886`). Neither stops a stream already open.
   A stream needs a reverse `cancel` message (stock calling `reader.cancel()` or aborting) and a
   host-initiated close on `dispose`.

## Minimal candidate (proposal only, not accepted)

**Candidate A: additive chunked response messages on the existing bridge.**

- New response message types sharing the request `id`: `intercepted-fetch-head` (status, headers),
  `intercepted-fetch-chunk` (bytes, preserving text split across chunks),
  `intercepted-fetch-end`, `intercepted-fetch-error`.
  Today's single `intercepted-fetch-response` stays byte-identical for non-stream requests.
- The chamber shim builds a `ReadableStream` for the `Response` body when a head arrives, enqueues
  chunks, and closes or errors on end or error. A cancelled stream posts `intercepted-fetch-cancel`.
- Main side: a streaming variant of the egress capability that returns `{status, headers, stream}`.
  The host forwards chunks subject to bounded buffering and backpressure, and applies a
  stream-aware timeout. Limits and ownership are unproven; do not queue an unbounded stream.
- **Opt-in, not content-sniffed.** The stream path is taken only for a request the host already
  classified, for example by a declared endpoint property in the connector manifest. A response
  type sniff is a new trust decision and is **not** proposed.

What this preserves (to verify in the ADR and tests):

- Endpoint ceiling, config integrity, consent gate, parking and payload strip run before dispatch on
  the request, unchanged.
- Consent: a request parked or denied never opens a stream (no change). A **mid-stream** consent
  denial is the open question below.
- Endpoint governance: the declared ceiling still decides which hosts and paths may stream. No new
  allowlist bypass; the streaming flag must be part of the declared ceiling, not chamber-supplied.

There is no second candidate: a "poll the server" or whole-body-with-larger-timeout approach
cannot deliver incremental events, so it does not meet the documented contract.

## Open decisions and unresolved evidence

**Product / owner decision (shared contract, ADR required, through the coordinator):**

1. Accept a chunked response bridge as a shared contract (messages, opt-in flag location).
2. How to enforce response limits and handle-type governance (see `checkHandleTypes`,
   `core/wrapped-sdk-host.js:289`) for incrementally framed data. No exemption is implied.
3. Whether a consent revoke or `dispose` mid-stream must terminate delivery, and how.
4. Order statement between chunks and the ADR-0066 `result`.
5. Who owns the stream idle timeout (host or stock).

**Queued work:** config pass-through proof (T-CFG) and the CONV-01 connector work. A conversation
endpoint ceiling entry must be explicitly scoped in the accepted contract; this note grants none.
STRM-01 comes before CONV-01 delivery assertions.

**Unresolved evidence:** real chunk timing and the real endpoint's behaviour need live proof (vendor
side, out of scope here). Whether stock's retry and idle timeout behave identically over a
chamber-built `ReadableStream` is not verified; it depends on stock reading only what the pinned
contract documents.

## Compact synthetic test plan (documented, not executed)

Fake SSE source and fake clock in the existing replay rig, no live service. Aligns with S1 to S5 and
C1 to C3 in the FT-2 addendum.

- **S1** three delayed chunks arrive in order and the first arrives before the stream ends.
- **S2** server error mid-stream reaches the reader as an error, and stock's callback gets `{error}`.
- **S3** no data within `streamTimeout` yields stock's timeout event; the host 5 s race does not fire
  after the head.
- **S4** ping comments reset the idle timer without a callback.
- **S5** `dispose` or consent revoke mid-stream stops delivery and releases the main-thread reader.
  Expected result is per decision 3.
- **S6** worker-initiated cancel closes the main reader.
- **S7** split a multibyte character across chunks; a stalled reader does not cause unbounded buffering.
- **Seal regressions:** undeclared endpoint still held (B6 reuse); a denied or parked request opens
  no stream; non-stream requests are byte-identical to today.
- **C1** configured conversation delivers events in order via the callback, after S1.
