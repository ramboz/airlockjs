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
