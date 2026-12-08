# Function-value contract options (shared gap 3)

> Status: PROPOSED design note, revised twice after source corrections. It decides nothing, accepts no outcome, asks for no approval and changes no lifecycle state. The pinned vendor source is not in this repository and was not reacquired, so items marked "unknown" below are open on evidence, not assumed. Inputs are the pinned static evidence in the [gap register](../../delivery/gap-register.md) (CB-01..CB-03, SR-09, SR-15, SR-17, SR-20 to SR-24, open decision 3), the accepted [ADR-0063](../../decisions/adr-0063-host-command-entry.md), [ADR-0065](../../decisions/adr-0065-airlock-martech-library.md) and [ADR-0066](../../decisions/adr-0066-chamber-result-bridge-order.md), and the [064-19 callback dispositions](../064-adobe-parity-inventory/slice-19-b3-command-coverage.md). Nothing was acquired or run.

## Summary

Stock Alloy 2.31.1 takes page functions as options and calls them from inside its own code. Airlock runs Alloy in a worker, and a function cannot cross that boundary.

**Correction.** An earlier draft recommended an asynchronous request proxy for all six callbacks. That was wrong for the synchronous ones. In the pinned `core/createEvent.js`, `finalize` (lines 129 to 151) calls `onBeforeEventSend(tempContent)` directly, tests `result !== false`, and copies the (possibly mutated or reassigned) `tempContent.xdm` and `tempContent.data` properties back, with no await. The return value is only compared with `false`; it is not a replacement payload. A proxy that returns a Promise cannot keep cancel, mutate-in-place or throw behavior in unmodified stock: a Promise is not `false`, and the copy-back runs before any later mutation. So no mediated design can meet the stock contract for the synchronous callbacks. This note therefore separates the callbacks by what stock does with the return, and recommends no mechanism for the synchronous group. Those stay **blocked, not excluded**.

## Where a function is needed, by how stock uses it

| Id | Function | Stock use | Group |
|---|---|---|---|
| CB-01 / SR-21 | `onBeforeEventSend` | Called synchronously in `finalize` (lines 129 to 151). The callback mutates or reassigns `xdm`/`data` on its argument, and those properties are copied back. Only `false` is read from the return: it cancels (command resolves `undefined`, `onRequestFailure` runs, E-16). A throw cancels (command rejects, `onRequestFailure` runs, E-15). The "emptied `xdm` is dropped" outcome comes from the register (SR-21) and is **not** among the lines re-read for this note, so it is labelled register-sourced | Synchronous call with in-place mutation and a `false` check (verified for the call, copy-back and `false`) |
| CB-02 / SR-22 | `clickCollection.filterClickDetails` | Pinned `ActivityCollector/createGetClickedElementProperties.js:25-63` uses `filterClickDetails`; `filterClickProperties` appears in config validation but no invocation was found. `createClickedElementProperties.js:162-175` calls the filter synchronously, tests for `false` and otherwise keeps mutations | Synchronous; verify the accepted-but-not-invoked option independently |
| CB-03 / SR-23 | `onBeforeLinkClickSend` (deprecated) | Fallback when the modern filter is absent. `createClickedElementProperties.js:176-198` calls it synchronously, tests for `false`, and otherwise keeps mutations to click `xdm` and `data` | Synchronous |
| SR-24 / SR-15 | `getPlayerDetails` | `StreamingMedia/createMediaEventManager.js:64-68` destructures `playhead` and `qoeDataDetails` directly from the call, without awaiting it | Synchronous return |
| SR-17 | tracker result | `MediaAnalyticsBridge/createMediaAnalyticsBridgeComponent.js:51-78` resolves an object with synchronous `getInstance`, constants and helpers | Function-valued result; per-helper timing remains open |
| SR-09 | `subscribeRulesetItems.callback` | Called per emission; no return is used. The command returns `unsubscribe` | One-way call, **already routed** (see below) |
| SR-20 | `sendConversationEvent.onStreamResponse` | Called with stream events and `{error}`; no return is used | One-way call; chunk transport is STRM-01's and out of scope |

## What is already accepted

- **Data only across the boundary.** `handle.command` takes plain data, and a function in `options` rejects on the main thread (ADR-0063 point 2). The five-command allowlist is unchanged.
- **Decisions as data, and SR-09 is already routed.** The chamber subscribes with its own callback and delivers ruleset propositions through the granted `decisions` capability (`connectors/alloy/connector.js:357-368`, only when `decisions.deliver` is granted; otherwise a no-op). On the main thread `bootAlloy` filters by `schemas` and `surfaces`, calls each page subscriber with `{ propositions: [{ ...proposition, items }] }`, catches and diagnoses a throw, and returns an unsubscribe closure that removes the subscriber (`adapters/eds/index.js:1963-1970` and `2474-2480`; built under 064-20 M3). This is an existing narrower route, not a new direction.
- **The current disposition for CB-01 to CB-03 and `getPlayerDetails`** (064-19) is "incompatible as a function", with an `unsupported-callback` diagnostic so nothing vanishes silently. The chamber sets `clickCollectionEnabled:false`, and clicks are a main-thread concern. The register says no exclusion is accepted, so this is a current build state, not an accepted outcome.
- **The library pre-dispatch hook is a narrower surface.** In the `aem-martech` path `shouldProcessEvent` and `onBeforeEventSend` run on the main thread in the drain, before the event enters the chamber (ADR-0065 point 5 and its 069-03 amendment; a throw drops the event with `hook-threw`). That hook sees page-authored data. It does **not** see what stock's `finalize` sees (context merged in by the SDK), so it is not evidence of CB-01 parity on SDK-finalized data. Slice 064-31 AC3 recorded the merge-in difference and moved it to 069-01.
- **Order and trust.** Results follow bridge requests (ADR-0066). The chamber is untrusted, the seal decides egress from the consent vector, and capture runs no page code (AD-2).

## Options

### Option A: Reuse the existing data and decision mechanism

Express each function as data, or run it on the main thread before the event reaches the chamber.

- **Covers (observable behavior kept):** SR-09's decision data (already accepted); `shouldProcessEvent` and a page-authored `onBeforeEventSend` over page data (the existing library surface).
- **Does not cover:** a hook over SDK-finalized `xdm`/`data` (CB-01 as stock defines it); `getPlayerDetails` read at augmentation time; click filtering that depends on stock's own click-property construction.
- **Contract:** a new public contract for every affected option, so it is not the stock public contract.

### Option B: Extend the existing data route to the one-way callbacks

No new direction and no new RPC. Where a callback has no return, reuse the route SR-09 already has: the chamber delivers data through a granted capability, and the main thread fans it out to the page function.

- **SR-09:** already routed, with static differences. Pinned `RulesEngine/createSubscribeRulesetItems.js` preprocesses a propositions array, includes a collection helper as the second callback argument, calls `emitPropositions(id)` as part of registration, and resolves `{ unsubscribe }`. Airlock calls back with one argument, fans out one proposition at a time, and returns an unsubscribe closure directly:
  - *Timing:* stock invokes the callback inside Alloy per emission; here it is chamber callback, then `decisions.deliver`, then a main-thread call, so it is later and asynchronous.
  - *Grouping:* stock passes the entire filtered array per emission; the adapter calls once per proposition.
  - *Filtering:* stock treats explicit empty arrays as filters matching nothing; the adapter treats them as no filter.
  - *Lifetime:* stock registers per call and can emit cached propositions on registration; the adapter registers the chamber once, and each unsubscribe only drops a page subscriber. Verify exact unsubscribe and replay behavior.
  - *Preconditions:* delivery needs `decisions` wired, otherwise the subscription is a no-op (064-20), which stock does not require.
  - *Errors:* a throwing subscriber is caught and diagnosed here; stock's behavior is unknown.
- **SR-20 `onStreamResponse` callback half:** no existing route. It can only be evidenced with STRM-01's transport, which is out of scope. Reusing a data capability with existing consent, registration and lifetime is the shape to test then; no mechanism is proposed here.
- **Does not meet:** any contract that needs a return. It is not offered for CB-01 to CB-03, `getPlayerDetails` or the tracker.

### Option C: Bounded incompatibility with a named effect

Keep rejecting function values loudly, with the `unsupported-callback` diagnostic, and name the effect for each synchronous-return callback:

| Function | Named effect |
|---|---|
| `onBeforeEventSend` | No page hook can replace, mutate, cancel or throw-cancel an event at SDK finalization; the pre-dispatch library hook is a narrower substitute over page-authored data |
| `filterClickProperties`, `onBeforeLinkClickSend` | Click properties cannot be filtered by page code inside Alloy |
| `getPlayerDetails` | The media session cannot take live player state through a function |
| tracker result | `getMediaAnalyticsTracker` cannot resolve a callable object |

This is a bounded incompatibility, and only the owner can accept it. It is **not** assumed accepted here.

## Is there a no-patch seam for the synchronous group?

I looked for a boundary that Airlock owns where CB-01 to CB-03 could run on the main thread, synchronously, and without patching the SDK.

- **No.** The only code that runs where `finalize` runs is the worker. A synchronous main-thread call from the worker would need blocking synchronization, and shipping the function's code to the worker would break isolation. Both are ruled out here.
- **The one owned seam is earlier, not equal.** Event content and clicks are built on the main thread, before the chamber (064-19; `clickCollectionEnabled:false`). A filter or hook there is a pre-dispatch surface. It would see page data, or click properties Airlock builds itself. It would not see SDK-merged `xdm`, and for clicks it would require Airlock to reproduce stock's click-property construction. That is not grounded in any existing code in this branch, and I did not find evidence that it matches stock output.

So **synchronous parity for CB-01 to CB-03 is blocked, not excluded.** The question that would unblock it is a design that runs page code at SDK finalization without the ruled-out means (blocking synchronization, shipping code, disabling isolation), and none is grounded. It is not a candidate for owner approval as a mechanism.

## Recommendation

1. **Synchronous group (CB-01 to CB-03 and `getPlayerDetails`): no mechanism recommended.** An async proxy cannot match those call sites. The requirement is **blocked, not excluded**. The existing library pre-dispatch hook is narrower.
2. **Tracker result:** characterize the individual helper contracts before proposing a mechanism.
3. **SR-09:** characterize the known differences using the existing route before proposing contract changes or claiming parity.
4. **SR-20 callback half:** wait for STRM-01's transport evidence. No new mechanism is proposed.

## Next tests (none executed here)

1. Characterize individual tracker helper contracts and whether `filterClickProperties` has any separately observable configured behavior.
2. CB-01 characterization, to record the blocked state rather than pass it: in-place mutation of `xdm`/`data`, reassignment, return `false`, a thrown error, and an emptied `xdm`. Assert E-15 and E-16, and that the library pre-dispatch hook sees a different (page-authored) argument.
3. SR-09 stock comparison: emission count and grouping per call, `schemas` and `surfaces` filtering, order against the triggering response, behavior after `unsubscribe`, a throwing callback, and the no-`decisions` case.

## Open questions (evidence, not approvals)

1. What the pinned source says about per-helper tracker timing and stock subscriber throws.
2. Whether the statically identified SR-09 differences reproduce. Nothing is excluded meanwhile.

## What this note does not do

It edits no source, test, ADR, board or lifecycle state. It designs no streaming transport or push capability, and no generic framework.

## Count-gate section: what is countable, what is open, what needs an owner contract

> A read-only split of the evidence above. It recommends no mechanism, treats no outcome as accepted and reopens no decision. Nothing was run or acquired. Pinned anchors are relative to `packages/core/src/` and are the ones already cited in this note or in [gap-register.md](../../delivery/gap-register.md) (E-15 and E-16 rows, SR-21 to SR-24, open decision 3).

### Countable now, independent of any mechanism

Stock obligations that hold whichever way Airlock carries, or fails to carry, a function. Whether the current build meets each is a separate question.

| Id | Stock obligation | Pinned anchor |
|---|---|---|
| E-15 | `onBeforeEventSend` throws: `onRequestFailure` runs, command rejects with the error | `core/createEventManager.js:70-80` |
| E-16 | `onBeforeEventSend` returns `false`: `onRequestFailure` runs, command resolves `undefined` | `core/createEventManager.js:84-95` |
| SR-21 | Synchronous call in `finalize`; only `false` or a throw changes control flow; mutated or reassigned `xdm`/`data` properties are copied back | `core/createEvent.js:129-151` |
| SR-22 | `filterClickDetails` is called synchronously, `false` cancels, otherwise mutations are kept | `ActivityCollector/createGetClickedElementProperties.js:25-63`, `createClickedElementProperties.js:162-175` |
| SR-23 | Deprecated `onBeforeLinkClickSend` is the fallback when the modern filter is absent; called synchronously, `false` cancels, otherwise mutations to click `xdm`/`data` are kept | `createClickedElementProperties.js:176-198`; precedence at `createInjectClickedElementProperties.js:58-64` |
| SR-24 / SR-15 | `getPlayerDetails` is called at augmentation and `playhead` and `qoeDataDetails` are destructured directly from its return, not awaited | `StreamingMedia/createMediaEventManager.js:64-68` |
| SR-09 | Preprocessed propositions array, collection helper as second argument, `emitPropositions(id)` on registration, command resolves `{ unsubscribe }`; whole filtered array per emission; explicit empty filter arrays match nothing. Unsubscribe deletes the subscription; callback calls have no local catch, so a throw interrupts the current fan-out (the outer command or gateway result is not inferred) | `RulesEngine/createSubscribeRulesetItems.js`; `utils/createSubscription.js:26-30,55-75` |
| SR-17 | Resolves an object with synchronous `getInstance`, eight constants and a spread of helpers; `createMediaHelper.js:199-205` enumerates six object builders; `createGetInstance.js:102-245` enumerates track, start, play, pause, end, complete, error, event, `updatePlayhead`, `updateQoEObject` and `destroy` | `MediaAnalyticsBridge/createMediaAnalyticsBridgeComponent.js:51-79`; `createMediaHelper.js:199-205`; `createGetInstance.js:102-245` |
| SR-20 | Callback receives stream events and `{error}` on failure or timeout | `BrandConcierge/createSendConversationEvent.js:102-142` |

### Remaining stock evidence

FT-3 (see the [register](../../delivery/gap-register.md)) resolved the stock classification of SR-17.1 to SR-17.28 and SR-22.3. SR-17 is a retired parent; SR-22.3 is one counted accepted-config obligation. Rows below that call these unread predate FT-3. What remains is implementation and controlled proof; no accepted mechanism is implied.

Only what the note above does not already resolve.

| Gap | Open point |
|---|---|
| SR-21, empty `xdm` | `core/createEvent.js:137-153` copies back the argument, then deletes the empty `xdm` property in `finalize`. This is not whole-event cancellation; the proof must distinguish them |
| SR-22, `filterClickProperties` (SR-22.3) | Stock classification resolved by FT-3: validator declaration only, accepted and otherwise inert; only a bundle-level confirmation remains. Do not count it as having `filterClickDetails`' call-site obligations |
| SR-17, helpers (SR-17.1 to SR-17.28) | Stock classification resolved by FT-3. Remaining: implementation and a controlled proof that each helper's return matches stock (callable or data) |
| SR-09 | Cached-replay behavior against the adapter, and how a fan-out-interrupting throw surfaces in the outer command or gateway result, are unverified. Unsubscribe-deletes and no-local-catch are verified |
| SR-20 | Chunk delivery shares STRM-01 and is out of scope |

### Owner-required contract choices (not decided here)

Preserving the stock public contract means a page function called synchronously with in-place effects. No grounded mechanism meets that for SR-21 to SR-24 (see the no-patch seam section). Anything else changes the public contract and is the owner's call.

| Contract | Choice |
|---|---|
| SR-21 to SR-23 | Stock synchronous contract (blocked, no mechanism), a different public contract (data expression or page-authored pre-dispatch hook), or a named incompatibility. Register open decision 3 |
| SR-24 | Same split; stock reads the return without awaiting |
| SR-17 | The register's FT-3 pass classified SR-17.1 to SR-17.28 (SR-17 is a retired parent). Which mechanism satisfies them is not decided |
| SR-20 callback half | Follows STRM-01's transport |
| SR-09 | A difference list exists (timing, grouping, empty filters, lifetime, preconditions); the owner picks which differences are acceptable after the open points above are read |

### Smallest rejecting proof per unresolved contract

Pass/fail checks a candidate must meet. None was run, and none presupposes a mechanism.

| Contract | Smallest rejecting proof |
|---|---|
| SR-21 copy-back | `onBeforeEventSend: (c) => { c.xdm.x = 1; }` then `sendEvent`. Reject a candidate if the request lacks `x` |
| E-16 | `() => false` must resolve the command `undefined` with no request. A Promise-returning stand-in is rejected, since a Promise is not `false` |
| E-15 | `() => { throw new Error("boom") }` must reject with that error and run `onRequestFailure` |
| Library hook is not CB-01 parity | The same callback on the library path receives the page-authored event; reject it as CB-01 evidence if its argument differs from the SDK-finalized content |
| SR-22 | Mutate a field on the `filterClickDetails` argument, return a different object, and check that the mutation, not the returned object, is reflected in the click data. A separate literal `false` case must reject the click properties |
| `filterClickProperties` | A click with only this key set: record whether the sent properties change. The expected result is unverified |
| SR-23 | Same click proof with only `onBeforeLinkClickSend`, then with both keys set to show `filterClickDetails` wins |
| SR-24 | A callback returning `{playhead: 5}` then `{playhead: 6}` must produce 5 then 6 on successive events; a Promise-returning stand-in yields undefined fields and is rejected |
| SR-17 | Call each helper with a return-dependent argument; reject a candidate that returns data where stock returns a callable |
| SR-09 | Two emissions, one outside the `schemas`/`surfaces` filter, an empty `schemas: []`, then `unsubscribe` and a throwing callback: callback count, per-call array grouping, replay on registration, post-unsubscribe silence and that a throw stops the remaining fan-out must equal stock. A difference is recorded, not excluded |
| SR-20 | Deferred with STRM-01. Event order across chunks and the `{error}` call on timeout |
