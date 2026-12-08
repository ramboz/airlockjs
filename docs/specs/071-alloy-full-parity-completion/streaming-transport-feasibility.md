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

**Decision frame (revision 2).** The owner chooses between two options, set out in
[Decision-ready comparison](#decision-ready-comparison): **Option T** (bounded chunked transport,
Candidate A with explicit limits) and **Option H** (honest hold: keep the whole-body bridge, keep
`sendConversationEvent` held, and record streaming as a known difference). The stock stream lifetime
is now evidenced (see below): stock never cancels, so T must carry its own host cleanup and
deadline. T stays a candidate, not a recommendation to accept, until the owner picks the unchosen
limits and the cookie and handle governance question is answered; H needs no such assumption.
Nothing here is accepted.

## Evidence basis

- **Verified (Airlock source at this commit):** read directly, cited below.
- **Coordinator-reported stock source:** the stream lifetime in "Stock lifetime" below was read
  statically by the coordinator from the retained pinned source (not run) and is relayed here
  without a re-read. The older stock-contract summary comes from the FT-2 addendum.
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

## Decision-ready comparison

**Option T (recommended if unblocked):** Candidate A plus the limits below. **Option H:** no
transport change; the conversation request stays held at the seal (existing B6 test), the whole-body
shim stays, and STRM-01 and CONV-01 stay required and open as a recorded known difference, not an
exclusion. H costs nothing and loses nothing already working; it just never delivers incremental
events.

**Stock lifetime (read by the coordinator from the retained pinned source, pin a175b806, static,
not run; this pass did not re-read it).** Paths are relative to `BrandConcierge/`:

- `createSendConversationServiceRequest.js:32-73`: the `fetch` carries no `signal`. Retries (4
  attempts max) cover only a failed fetch or a non-ok status **before the body**; nothing retries
  once a stream has started.
- `createSendConversationEvent.js:116-149`: after the status check it starts the timeout and calls
  `streamParser(response.body, timeoutWrapper)` **without awaiting or returning it**, so the command
  can settle before any event is delivered. Response events are JSON-parsed, pass through
  `cookieTransfer.responseToCookies`, and deliver `getPayloadsByType('brand-concierge:conversation')`.
- `createStreamParser.js:84-147`: a streaming UTF-8 reader; it reports an error and **releases the
  lock only**. It never calls `cancel`.
- `createTimeoutWrapper.js:24-75`: starts after the head, resets on events and pings, times out
  once and then ignores later events. It does **not** cancel the reader.

What this settles: stock never cancels or aborts the stream and has no abort signal to forward. So
the host cannot rely on the SDK to end a stream, and must own cleanup and a deadline itself (see
the rows below). A stock timeout only stops delivery to the callback; the main-thread reader would
stay open. Still not established: the real endpoint's chunk timing, and whether stock's
`cookieTransfer.responseToCookies` and `getPayloadsByType` handling are covered by Airlock's
cookie and handle governance (below). Those stay open, not chosen.

| Requirement | Source establishes (verified) | Option T proposes | Smallest proof that could reject it |
|---|---|---|---|
| Same request seal | Ceiling, config integrity, consent, strip all run on the request before `caps.egress.dispatch` (`core/wrapped-sdk-host.js:421-431,590-660`) | Streaming path reuses that gate unchanged; the stream opens only after it passes | Synthetic: a held, denied or parked request never opens a stream; non-stream bytes identical to today |
| Explicit endpoint scope | Ceiling decides host and path only; no per-endpoint mode exists (`checkEndpointCeiling`) | A declared `stream` property on the ceiling entry, set by the host, never by the chamber or the response | Synthetic: a chamber request to a non-stream entry that returns `text/event-stream` is still whole-body; an undeclared path stays held |
| Bounded buffering and backpressure | The adapter reads the whole body with `res.text()` (`adapters/eds/index.js:1856`); no response size cap or byte count exists in core; the worker shim has no stream | A per-stream byte cap and a bounded in-flight chunk window with a worker acknowledgement (pull) message; over cap errors the stream. Numeric values are **not chosen** | Synthetic: a fast fake source against a stalled reader holds main-thread memory at or below the cap and then errors |
| Reader teardown on cancel | Worker shim carries only `cache`, `credentials`, `referrerPolicy`, `keepalive`; `signal` and abort are not forwarded (`connectors/alloy/alloy-chamber.worker.js:367-395`) | Stock never cancels (no signal, parser releases the lock only), so a worker `cancel` cannot be relied on. The host closes the reader itself on end, error, stall, `dispose`, revoke, or a worker-side stream release if one is observable; `intercepted-fetch-cancel` stays as an optional signal | Synthetic: a stream whose worker never cancels and whose stock timeout has fired still has its main reader closed by the host deadline or `dispose`. A design that needs a stock cancel is rejected by this |
| Teardown on revoke and dispose | `dispose()` rejects parked requests only (`core/wrapped-sdk-host.js:901-907`); `setConsent` re-runs parked ones only (`:882-886`); neither touches an open request | Host keeps a per-id open-stream table; `dispose` and a purpose-denying consent change cancel the reader and send `error` | Synthetic: revoke and dispose mid-stream stop delivery and release the reader. Which consent change terminates is the owner's call |
| First-head limit | The 5000 ms `timeoutMs` race answers status 0 and drops a late settle (`:637-650`) | The race applies to head arrival only; on head it is cleared | Synthetic: head at 4.9 s then data for 60 s is not cut off; no head by the bound still fails as today |
| Stalled-reader limit | None; no read is ever stalled today | If the worker does not acknowledge within a host bound, cancel and error. Bound **not chosen** | Synthetic: an unacknowledged window past the bound closes the reader |
| Idle limit between events | Stock's wrapper resets on events and pings, times out once, then ignores later events and does not cancel (`createTimeoutWrapper.js:24-75`) | Stock's idle bound only stops callback delivery. The host needs its own independent deadline (an overall and an idle bound) that closes the reader; values **not chosen**. Stock's bound cannot stand in for it | Synthetic: after stock's timeout fires, a source that keeps sending is cut off by the host deadline and no late event reaches the callback |
| ADR-0066 versus completion | ADR-0066 orders request posts (`result` and `fatal` behind reserved requests) via `postInOrder` (`alloy-chamber.worker.js:291-298,617-620`). It says nothing of responses | State explicitly: request ordering is unchanged and applies to the request post only. Response chunks are per-id ordered and are **not** ordered against `result`; the command settles when stock's own promise settles | Now established: stock does not await the parser (`createSendConversationEvent.js:116-149`), so the command and `result` complete **before** late chunks by design. Synthetic: the `result` posts first, late chunks still arrive and are delivered, and no chunk reorders any request post. A design that holds `result` until the stream ends is rejected by this |
| Response governance | `checkHandleTypes` parses one JSON body (`:289`); it cannot run on an SSE stream | No exemption: the byte cap above applies; handle-type checking is **undefined for SSE** and is stated as a gap in the ADR. **Retained open question:** stock applies `cookieTransfer.responseToCookies` to response events and delivers `getPayloadsByType('brand-concierge:conversation')`. Whether those cookie writes and payloads are covered by Airlock's cookie-scope and handle governance, or bypass it over a stream, is **not decided** and no exemption is implied | Review: show, from the pinned source and the chamber's cookie write-back path, whether a streamed event's cookie write passes the granted-name and consent checks. A streaming design that skips them is rejected |

**Recommendation.** Take H now (no change, already the state), and treat T as the candidate to
accept only after the owner picks the unchosen limits and the cookie and handle governance question
is answered. The stock-lifetime read is done: because stock never cancels, T must carry its own
host cleanup and deadline, which raises its cost but is not a blocker by itself.

## Handle validation versus cookie mediation on a stream (capability-preservation analysis)

Scope: the known stock stream event path (relayed pin a175b806, not re-read here: each response
event is JSON-parsed, passed through `cookieTransfer.responseToCookies`, then delivered through
`getPayloadsByType('brand-concierge:conversation')`). This traces which existing checks would still
run if the body arrived as candidate byte chunks. It preserves them; it proposes no bypass.

| Check | What source establishes (verified) | Runs with byte chunks? | Class |
|---|---|---|---|
| Response handle-type check | `checkHandleTypes` runs on main, on one whole body string, only for status 2xx, and **only raises a diagnostic** (`disposition: "ignored"`); it never blocks, strips or alters the response (`core/wrapped-sdk-host.js:289-304`, called at `:691`). `brand-concierge:conversation` is already in the consumed list (`connectors/alloy/connector.js:83`). Test coverage is whole-body JSON (`test/adobe-b2-egress.test.js:212`) | **No.** It needs a complete JSON string. On SSE text `JSON.parse` fails and it returns silently, so it would be silent even over a whole-body stream | **No verified boundary.** It is an observability diagnostic, not an enforcement gate, today and for streams |
| Worker cookie-write mediation | The chamber's `document.cookie` setter delegates to a sync cache (`connectors/alloy/alloy-chamber.worker.js:236-243`), whose write posts `cookie-writeback` (`:138-141`). Main then drops an invalid name, an ungranted name, or a name whose storage purpose is denied, and reconciles only the rest (`core/wrapped-sdk-host.js:744-790`, `cookieWriteDenied` `:258-265`) | **Yes, unchanged, if** stock's `responseToCookies` writes through the shimmed `document.cookie`. The check keys on the write message, not on how the response body travelled | Verified boundary for the write. The premise that stock writes via `document.cookie` for this path is **not verified here** (stock source not read in this pass) |
| Request seal (ceiling, integrity, consent, strip) | Request side only, before dispatch | Yes, unchanged | Verified; independent of the response |

What this settles: the cookie boundary does not depend on the response transport, so chunking does
not weaken it by itself. The handle check is not a boundary to preserve or lose: it is advisory and
would stop reporting for streams unless something new feeds it. Treating it as a guard would be a
false assurance.

Pinned source follow-up: `core/createCookieTransfer.js:63-89` reads the state-store handle and calls
`cookieJar.set`; `core/index.js:89,104-109` supplies the logging wrapper, which delegates in
`utils/createLoggingCookieJar.js:27-32`. `utils/cookieJar.js:13-20` binds `js-cookie`. This establishes
the source route to that dependency, not that the retained production bundle hits the chamber's
setter on this stream path. Keep the synthetic cookie check as a prerequisite to claiming parity.

**Minimum invariant for review (proposal, not a recipe).**

1. *Cookie writes stay on the existing write-back mediation.* A streamed event may change a cookie
   only through the chamber's shimmed cookie write, so the host's name, grant and consent checks run
   per write, exactly as for a whole-body response. A transport design must add no second cookie
   path (for example host-side cookie application from a chunk) and must change none of those checks.
2. *Fail closed at the write, not at the byte stream.* If a cookie write is invalid, ungranted or
   consent-denied, that write is dropped as today. The stream is not reinterpreted by the host to
   decide this.
3. *Handle governance is stated, not assumed.* The review records that the handle check is advisory,
   and the design review decides whether stream events need separate observability. Do not assume
   host-side parsing is required for an advisory diagnostic or add it by default.
   An enforcing handle gate would be a **new** control, not preservation.
4. *No host-side event parsing is required by 1 and 2.* Proposing it only for handle diagnostics
   enlarges the trusted surface; whether that is worth it is the owner's call.

**Smallest evidence that would falsify this shape.**

- Static: show that `responseToCookies` (or anything on the stream path) sets cookies by a route
  other than `document.cookie` in the chamber, for example a stored value read later by a different
  writer. If so, invariant 1 does not hold and the shape is rejected.
- Synthetic (documented, not run): a fake streamed event carrying an ungranted cookie name and a
  consent-denied one produces `cookie-writeback` messages that the host drops with the existing
  `cookie-scope` and `cookie-consent` diagnostics, and a granted name is reconciled. The same events
  over the whole-body path give the identical result.
- Synthetic: a streamed event with an unknown handle type raises no `unknown-handle` diagnostic,
  confirming the gap rather than hiding it.

**No verified boundary versus owner product choice.**

- *No verified boundary (evidence, not a choice):* handle-type enforcement (none exists); whether
  stock cookie writes on the stream path go only through `document.cookie`; whether stock acts on
  unknown handle types in the worker.
- *Owner product choice:* whether stream events need an advisory handle diagnostic at all, and at
  what trusted-surface cost; whether any handle enforcement is wanted as a new control.

## Architecture-review corrections: testable invariants (proposal, not accepted)

These resolve three review findings as invariants a test can reject. Nothing here is accepted, and
no limit value is chosen.

**1. Aggregate bound, not only per-stream.** A per-stream cap and window do not bound many streams
at once. Proposed invariants:

- I1. The host holds one aggregate byte budget across all open streams of a host instance, plus a
  maximum count of open streams. A stream's buffered bytes count against the aggregate until the
  worker has read them or the stream closes.
- I2. A stream request that would exceed either bound is **rejected at open**: the chamber's fetch
  rejects with a `TypeError` (the shape stock already handles for a failed fetch), no request reaches
  the wire, and a name-only diagnostic is emitted. An open stream is never silently dropped to make
  room.
- I3. Mid-stream overflow of a stream's own window errors that stream only (reader error), and
  releases its share of the aggregate. Other streams are unaffected.
- *How a limit is set:* the stock parser has no evidenced maximum frame size; a fixture gives a
  lower bound on what must work, not a ceiling. Derive budgets from measured host and worker
  headroom, including queued bytes and per-stream overhead. Document any deliberate limit and its
  compatibility effect. Without those inputs, hold rather than infer a number.
- *Rejecting proof (synthetic):* open N+1 fake streams, where N is the derived count; the N+1th must
  fail at open as in I2 while the first N complete. Fill the aggregate with stalled readers; total
  host-held bytes must never exceed the budget. A run that shows either exceeded rejects the design.

**2. Cancellation, queued chunks and terminal signals.** Revoke, `dispose` and worker cancel need a
defined outcome for data already in flight. Proposed invariants:

- I4. On consent revoke, `dispose`, or worker cancel, the host stops posting new data immediately,
  discards unsent data and closes the reader. Messages already posted cannot be recalled. Define
  the worker cutoff explicitly: once it observes teardown, it discards unread data and accepts
  no further payload for that stream. No claim here promises that data already observed can be
  undone, or that a notification can overtake data on the same message channel.
- I5. Exactly one terminal outcome per stream: `done`, `error`, or `cancelled`. After the first,
  later signals for that stream id are ignored, and the main-thread side reports nothing further. A
  `cancelled` stream surfaces to the reader as an abort-style error, never as a clean end, so stock
  cannot mistake a truncated reply for a complete one.
- I6. Consent revoke applies to **open** streams. Today `setConsent` re-runs only parked requests
  and `dispose` rejects only parked requests (`core/wrapped-sdk-host.js:882-886,901-907`), so this
  is new behaviour that applies only to opted-in streaming requests, and the old path is untouched.
- I7. A worker chunk message that arrives for a closed or unknown stream id is dropped and counted
  with a diagnostic; it never reopens the stream.
- *Rejecting proof (synthetic):* revoke while one chunk is in flight and two are waiting to be
  posted. Verify the host posts neither waiting chunk, closes its reader, and the worker delivers
  no payload after observing teardown. Repeat for `dispose` and worker cancel. Duplicate terminal
  signals and late chunks must not reopen a stream or emit a second terminal outcome.

**3. ADR-0066 stays unchanged; a new message type is a separate decision.** ADR-0066's kill criteria
stop on "any need to change a message type, a message field or the `caps.egress.dispatch` request
shape" (`docs/decisions/adr-0066-chamber-result-bridge-order.md`, Kill criteria). Chunks need new
message types, so streaming cannot ride ADR-0066 and must not be argued as an extension of it.

- I8. ADR-0066's behaviour is unchanged: request posts stay reserved ahead of `result` and `fatal`,
  the navigation gate stays capped at 250 ms, and nothing about responses is claimed by it. A stream
  request is ordered as a request exactly as today.
- I9. Chunk and terminal messages carry no ordering claim against `result`. The only guaranteed
  order is the stream's own sequence. A command may settle before late chunks (stock already behaves
  this way), and no consumer may depend on completion implying the stream ended.
- I10. The new message types need their own decision, separate from ordinary dispatch and from this
  note. The decision is the owner's, through the coordinator. This note proposes no ADR text.
- *Rejecting proof:* the existing ADR-0066 tests (request-before-result order, 250 ms gate, a body
  that settles) pass byte-for-byte unmodified with streaming present and unused. If any must change,
  the design is rejected as needing an ADR-0066 change.

**4. No behaviour change for clients that do not opt in.**

- I11. Streaming is chosen per request by trusted host opt-in on a declared endpoint, never by
  a chamber-supplied flag. Its contract is part of I10. Without it the request takes the whole-body path:
  one `intercepted-fetch-response`, the existing `timeoutMs` race, and `res.text()` buffering.
- I12. An old chamber that sends no opt-in never receives a chunk message. A new host that receives a
  chunk-related message from a chamber that did not opt in rejects it with a diagnostic and no side
  effects. A new chamber against an old host falls back to the whole-body path, or fails at open if
  the host does not advertise streaming, rather than hanging.
- *Rejecting proof:* run the existing wrapped-host, EDS egress and B6 suites unchanged with the
  streaming code present; every non-stream response must be byte-identical to today's. Any diff
  rejects the design.

**Opt-in bounded candidate versus hold.** The candidate is this section plus the earlier invariants
(same request seal, explicit endpoint scope, derived limits). It is viable only if the derived
limits (I1) and the stock frame size are evidenced. If they are not, or the owner does not approve
the separate message-type decision (I10), the recommendation is Option H (hold): keep the whole-body
path and record the capability as unsupported. That is a product choice, not an ordinary dispatch.

## 071-01 count gate: stock streaming obligations by outcome (proposal, no count)

Maps what stock does on this path to the existing outcome IDs in the
[gap register](../../delivery/gap-register.md) and the
[crosswalk](inventory-outcome-crosswalk.md). It adds no outcome ID, makes no count claim, accepts
nothing, and leaves the register's folds as they are. Stock lines are the coordinator's static read
of the retained pinned source (relayed, not re-read, not run).

**A. Observable stock behavior (what a test could assert about the SDK's own contract).**

| ID | Stock obligation | Owner item | Where it is observable |
|---|---|---|---|
| E-30 | Non-ok status or failed fetch **before the body** retries (4 attempts, delays per the register), logged "Request failed with status N" | CONV-01 | fake clock and fake fetch; no stream needed |
| E-31.1 / E-31.2 | Finalization failure calls `onStreamResponse({error})` and rejects; a parser-reported error calls it without rejecting the already settled command | CONV-01 | synthetic finalizer failure and a stream error, respectively |
| E-32 | Idle timeout delivers one timeout error event; later events are ignored | CONV-01 | fake clock plus a stream |
| S-21 | The idle timer starts after the head and resets on each event or ping | CONV-01 | fake clock plus a stream that sends data at intervals |
| SR-19.1 to SR-19.3 | `sendConversationEvent` resolves for the `message`, feedback and `data` forms | CONV-01 | resolves **before** later events: stock does not await the parser |
| SR-20 | `onStreamResponse` receives each stream event, in order, as it arrives | STRM-01 | needs a stream that can deliver partial data |
| SR-34.1 to SR-34.3 | `stickyConversationSession` controls session cookie retention; omitted `streamTimeout` defaults to the stream-start timeout | CONV-01 | config pass-through (T-CFG), cookie check and default timeout check |

SR-20 keeps the normal stream-events half; E-31.2 and E-32 cover parser and timeout callbacks.
SR-20, E-31.2, E-32 and S-21 require streaming proof. E-30, E-31.1 and the SR-19 child command
results can be checked without a partial-body transport.

**B. Host bridge invariants (ours, not stock behavior).** I1 to I12 above and the cookie and handle
invariants are properties of the proposed host, not outcomes of the SDK. They are not outcomes, are
not members of the frozen count, and a green result on them would not stand in for A. They gate
whether a transport can exist; A is what the transport must then show. ADR-0066 stays unchanged and
is not an outcome either: the stream is ordered only as a request today.

**C. Implementation feasibility (source-verified, not an outcome).** The buffering seam
(`await res.text()`), the 5 s race, and the whole-string response message are the only host
obstacles to SR-20 and the post-head E-32 and S-21. Candidate A and Option H are unchanged by this
mapping: under H the whole-body path keeps E-30, E-31 and SR-19 reachable and leaves SR-20, E-32 and
S-21 as recorded known differences, not claimed. No numeric budget is claimed or implied; limits
stay derived or hold, as in I1.

**D. Stock outcomes versus implementation proof.**

1. `createSendConversationEvent.js:96-104,115-149` confirms E-31.1 for finalization rejection and
   E-31.2 for a parser-reported error after command settlement. Only the latter needs the transport.
2. The cookie-trace section above records the stock route. Whether the bundle's stream path invokes
   the existing chamber setter is an implementation proof gap, not another stock obligation.
3. A host deadline firing before the stock idle callback is a possible incompatibility to check,
   not grounds to remove E-32 or S-21 from the count.

Not flagged because membership does not change: maximum frame size, chunk timing against the real
endpoint, and the function-value shape of `onStreamResponse` (a separate decision).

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
- **S6** a worker that never cancels (stock never does) still has its main reader closed by the host
  deadline; a worker cancel, if sent, also closes it.
- **S7** split a multibyte character across chunks; a stalled reader does not cause unbounded buffering.
- **S8** aggregate and per-stream bounds, queued-chunk teardown, single terminal outcome, ADR-0066
  suites unmodified, and no change without opt-in: see the invariants I1 to I12 above.
- **Seal regressions:** undeclared endpoint still held (B6 reuse); a denied or parked request opens
  no stream; non-stream requests are byte-identical to today.
- **C1** configured conversation delivers events in order via the callback, after S1.
