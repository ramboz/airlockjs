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
- **Decisions as data, and SR-09 is already routed.** The chamber subscribes with its own callback and delivers ruleset propositions through the granted `decisions` capability (`connectors/alloy/connector.js:371-383`, only when `decisions.deliver` is granted; otherwise a no-op). On the main thread `bootAlloy` filters by `schemas` and `surfaces`, calls each matching page subscriber once per chamber emission with `{ propositions: [{ ...proposition, items }, ...] }` (all surviving propositions, 071-11), catches and diagnoses a throw, and returns an unsubscribe closure that removes the subscriber (`adapters/eds/index.js:1542-1556` for the grouped `deliver` partition, `:1970-1981` for `rulesetItems`, `:2504-2509` for registration; built under 064-20 M3, grouped under 071-11). This is an existing narrower route, not a new direction.
- **The 064-19 baseline for CB-01 to CB-03 and `getPlayerDetails`** was "incompatible as a function". [071-07](slice-07-ungrouped-activity-filters.md) now runs `filterClickDetails` and `onBeforeLinkClickSend` on the configured Alloy adapter's main-thread collector with grouping off. No new function crosses the boundary, and no parity exclusion is accepted.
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

- **SR-09:** already routed, with static differences. Pinned `RulesEngine/createSubscribeRulesetItems.js` preprocesses a propositions array, includes a collection helper as the second callback argument, calls `emitPropositions(id)` as part of registration, and resolves `{ unsubscribe }`. Airlock calls back with one argument, fans out one grouped call per emission (071-11), and (before 071-15) returned an unsubscribe closure directly:
  - *Timing:* stock invokes the callback inside Alloy per emission; here it is chamber callback, then `decisions.deliver`, then a main-thread call, so it is later and asynchronous.
  - *Grouping:* stock passes the entire filtered array per emission. Since 071-11 the adapter also calls each matching subscriber once per chamber emission with all surviving propositions (a source fact, not an acceptance claim); the older note that it called once per proposition is superseded. Update (071-12/13, DONE at source `6541248c`, source facts not acceptance claims): the adapter now calls a subscriber once with `{ propositions: [] }` when a delivered emission leaves it no survivor, so the zero-survivor difference no longer applies. Retained on purpose, as in stock: the item objects inside each delivered proposition are shared by reference across subscribers (only the envelope, array and proposition copies are per-subscriber). This is stock behavior, so it is not a difference. Pinned reads (`a175b806`): `createSubscribeRulesetItems.js:106-126` filters surfaces, then item schemas, then drops empty propositions; `[]` matches nothing (`:112,:119,:133-134`); the callback runs even with zero survivors; replay is via `emitPropositions(id)` (`:136,:142-153`); the command resolves `{ unsubscribe }` (`:137`).
  - *Filtering:* stock treats explicit empty arrays as filters matching nothing; the adapter treated them as no filter. Update (071-14, source `2b4f6b05`, 2026-12-09, no acceptance, published at `42a0394b`): an explicit empty `surfaces` or `schemas` array, or both, now matches nothing in the adapter, and the subscriber is still called once per emission with `{ propositions: [] }`. Omitted and non-empty filters are unchanged.
  - *Lifetime:* stock registers per call and can emit cached propositions on registration; the adapter registers the chamber once, and each unsubscribe only drops a page subscriber. Update (071-13, DONE at source `6541248c`, not an acceptance claim): the adapter now keeps the latest emission per handle, replays it to a later subscriber in the same microtask as activation, delivers an empty producer emission as `{ propositions: [] }` through one null-content marker, and fans out over a snapshot. Explicit `[]` filters (C4) were implemented by 071-14 at `2b4f6b05` (match nothing, as stock; no acceptance, published at `42a0394b`).
  - *Return and collection helper:* Update (071-15, source `5f3e0196`, 2026-12-09, no acceptance, published at `8f4e574f`): `subscribeRulesetItems` now returns `Promise<{ unsubscribe }>` (replay before resolve; idempotent `unsubscribe`; an invalid callback rejects), and the callback's second argument is one per-handle `collectEvent(type, propositions)` that destructures and dedupes like stock (`[type, id].join("-")`, per-call and per-handle sets, interact and dismiss exempt from the session skip) and rides `handle.sendEvent`; `decisioning.propositionSuppressDisplay` is classified as a notification. Retained differences: a throwing callback is caught and diagnosed; validator parity; async main-thread timing; the `decisions` wiring precondition; the resolved value of `collectEvent`; `minimalXdm: true` drops the collect xdm.
  - *Validator parity:* Update (071-16, 2026-12-09, no acceptance, local and unpublished): C6 closed d2 validator parity at `2b4ecc99`.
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

## SR-17 tracker helpers: characterization against the option split

This closes the "per-helper timing remains open" label. Static reads of the pinned source (commit `a175b806b3573d0c758ad6c8316c25f648500b56`, read locally from retained custody, nothing fetched or run): `MediaAnalyticsBridge/createGetInstance.js` (whole file), `index.js:12-65`, `createMediaAnalyticsBridgeComponent.js:51-79`, `StreamingMedia/createTrackMediaSession.js:12-55`, `StreamingMedia/createTrackMediaEvent.js:42-106`, `StreamingMedia/createMediaEventManager.js:17-100`, `StreamingMedia/createMediaSessionCacheManager.js:15-60` and `MediaAnalyticsBridge/constants/mediaKeysToXdmConverter.js:13-52`. Line numbers below are the pinned files' own. **Settled** means the pinned body states it. **Page-observable, still needs evidence** means the body implies it but the effect depends on code or runtime not read here.

### What the pinned body settles

| Aspect | Settled by the body | Source |
|---|---|---|
| Result readiness | `getMediaAnalyticsTracker.run` returns `Promise.reject(new Error("Streaming media is not configured."))` when `config.streamingMedia` is falsy, so no tracker exists in that case. Otherwise it resolves `{ getInstance, eight constants, ...helper }`; `getInstance` is synchronous and returns a new library-created closure-scoped tracker each call | `createMediaAnalyticsBridgeComponent.js:51-79` |
| Receiver | No tracker method reads `this`. All state is the closure variable `trackerState`, so detached calls (`const { trackPlay } = t`) behave like attached calls | `createGetInstance.js:25-241` |
| Argument identity | The spread `mediaCollection: { ...mediaDetails }` is shallow. Nested objects such as `sessionDetails` and `advertisingDetails` stay shared with the page's media object, and the context-data mapping then assigns into them, so the page's object can be mutated. `StateStart` and `StateEnd` put `mediaDetails` itself into `statesStart`/`statesEnd` by reference. A shared object is therefore visible across the call, which a copying forward would not reproduce | `createGetInstance.js:43-87,103-124` |
| Synchronous TypeError, mapping | A mapped context key (`mediaToXdmKeys`, `adsToXdmKeys`) writes into `mediaCollection.sessionDetails` or `.advertisingDetails`; if the passed object lacks that nested object, the call throws a TypeError synchronously, before any Promise. Reachable from `trackSessionStart` (its context defaults to `{}`) and from `trackEvent` only with an active session, a non-empty `info`, a valid event type and a type other than `stateStart`/`stateEnd` (those return before the mapping loop). Only keys in the two maps trigger it; unmapped keys become `customMetadata` | `createGetInstance.js:43-87,193-212`; `mediaKeysToXdmConverter.js:13-52` |
| Synchronous TypeError, session start | `createMediaSession` reads `sessionDetails.playerName`, `.channel` and `.appVersion` from `options.xdm.mediaCollection.sessionDetails`; a media object without `sessionDetails` throws synchronously. `trackerState` was already created at `instantiateTracker`, and `storeSession` has not run | `createMediaEventManager.js:46-63`; `createTrackMediaSession.js:21-40`; `createGetInstance.js:110-120` |
| Synchronous TypeError, unknown player | `getSession` returns `mediaSessionCache[playerId] || {}`, and `mediaSessionCache` is `undefined` until the first `storeSession`. After the failed start above, a later `track*` therefore throws reading an undefined cache (no session ever stored), or, if another player's session was stored, gets `{}` and throws on `sessionPromise.then`. Both throw before any Promise is returned. `AD_START` has its own sync TypeError: `createMediaEvent` reads `advertisingDetails.playerName` and the nested object may be missing | `createMediaSessionCacheManager.js:15-20,46-52`; `createTrackMediaEvent.js:42-49`; `createMediaEventManager.js:25-45` |
| Not started or destroyed | `trackerState` starts `null`; only `trackSessionStart` (non-empty media object) creates it and only `destroy` resets it. The "Media Session was completed. Restarting" warning is emitted on the first start and again after `destroy`, since both see a null state. Until then every `track*` call warns and returns `{}`, `updatePlayhead` and `updateQoEObject` warn and return `undefined` | `createGetInstance.js:25-33,103-113,131-134,214-231,235-237` |
| Completion does not end the tracker | `trackComplete` and `trackSessionEnd` call `trackMediaEvent` but do not null `trackerState`; later `track*` calls still reach `trackMediaEvent`. The restart warning occurs on a first start and after `destroy`, not after end or complete. Register assertions SR-17.17 and SR-17.23 now reflect this distinction | `createGetInstance.js:141-191,235-237` |
| Player ID | `uuid()` is called in `instantiateTracker`, so a fresh ID is minted at each valid `trackSessionStart` that follows a null state, not at `getInstance`. Register assertion SR-17.2 distinguishes those operations | `createGetInstance.js:26-32,110-112` |
| Return values | Invalid input returns the sync value `{}`. Valid `trackSessionStart` returns the result of `trackMediaSession`; valid `track*` returns the result of `trackMediaEvent` | `createGetInstance.js:103-124,131-212` |
| Session start type | `trackMediaSession` returns `Promise.reject(new Error("Streaming media is not configured."))` when `config.streamingMedia` is falsy, otherwise the `sessionPromise` it stores and returns | `createTrackMediaSession.js:21-22,42-53` |
| Event type | `trackMediaEvent` returns `sessionPromise.then(...)`, so a Promise; it rejects if the session response has no `sessionId` | `createTrackMediaEvent.js:49-51,54` |
| Mixed return types | A tracker method therefore returns a Promise on a valid call and the synchronous `{}` on the warn paths. A forwarding stub must keep both | `createGetInstance.js:103-212` |
| Throws | The helper bodies contain no `throw` and no `try`, yet the TypeError above is reachable. `getSession` is called at `createTrackMediaEvent.js:47-48`, before the Promise exists; see the unknown-player row | `createTrackMediaEvent.js:42-49` |
| `updatePlayhead` | A number is stored through `parseInt(time, 10)`; a non-number is ignored. It returns nothing | `createGetInstance.js:214-222` |
| `updateQoEObject` | A truthy object is stored by reference, not copied; a falsy one is ignored. It returns nothing | `createGetInstance.js:224-233` |
| Page functions called back | None. `getPlayerDetails` is a library-created closure over `trackerState` (`lastPlayhead`, `qoe`); the page never supplies a function. The stored QoE object is read later through that closure | `createGetInstance.js:120-128` |
| Ping lifetime | A ping timer is armed only inside the `.then` that runs after `trackMediaEvent` fulfills, when the state is not completed. `stopPing` for `sessionEnd`/`sessionComplete` also runs only after that send fulfills, so a rejected end or complete leaves any armed timer in place, and an earlier event that fulfills after `stopPing` can re-arm one (it uses the `playbackState` captured at its call). `destroy` neither clears timers nor the cache entry. A fired ping goes through `sendMediaEvent` with the old `playerId`, so its `augmentMediaEvent` calls the old session's `getPlayerDetails`, a closure over the *variable* `trackerState`. With no restart that variable is `null` and the call throws inside the chain (a rejected ping, not handled in the `setTimeout` callback, no re-arm); the same null read also hits any event still waiting on its session promise. If the same instance restarts first, the closure returns the new tracker's playhead and QoE, and the ping combines them with the old player ID and old `sessionID`; on fulfillment it re-arms. That path attempts a send; whether anything reaches the wire is not shown by these bodies | `createTrackMediaEvent.js:54-103`; `createMediaSessionCacheManager.js:22-45`; `createGetInstance.js:25-33,110-128,235-237`; `createMediaEventManager.js:64-76` |
| Per-player order | Each event does its synchronous work (build and `createMediaEvent`) at call time, then runs `augmentMediaEvent` and `trackMediaEvent` (`finalize`, consent wait, send) inside a `.then` on the same stored `sessionPromise`. Events are not chained to each other, so they leave that `.then` in call order but their consent and sends proceed independently | `createTrackMediaEvent.js:42-53,54-60`; `createMediaEventManager.js:64-98` |
| Late reads | `trackSessionStart` runs `augmentMediaEvent` synchronously (reading `lastPlayhead` and `qoe` at call time, no `sessionID`). Every later event reads them in the `.then`, after the session resolves, so `updatePlayhead` or `updateQoEObject` calls made between the event call and session resolution are reflected. Playhead goes through `toInteger` again | `createTrackMediaSession.js:30-35`; `createTrackMediaEvent.js:54-60`; `createMediaEventManager.js:64-76` |
| Cancellation | No helper exposes cancellation | `createGetInstance.js:25-241` |

### Still open

Wire and response questions (recorded comparison needed; not read here):

- What `trackMediaEvent`, `createMediaRequest`, consent and `sendEdgeNetworkRequest` put on the wire for each event, and what the ping combination of old identifiers with restarted tracker values produces.
- The shape of the `sessionPromise` response (`eventManager.sendEvent` and the legacy `onResponse` handler were not read), including when `sessionId` is absent.

Page-observable questions (a real tag or recorded fixture is needed to decide a difference):

- Whether the post-`destroy` ping rejection surfaces to the page as an unhandled rejection.
- Whether a `updateQoEObject` mutation after storage is visible in events (the late read suggests yes until the event's `.then` runs).

Settled, not open: a rejected `sessionPromise` rejects every later event that attached `.then(cb)` to it, because no rejection handler intervenes (`createTrackMediaEvent.js:49-51`); a failed start also leaves later `track*` calls throwing synchronously (see the unknown-player row).

### What this means for the options

- **No page-supplied function crosses to the chamber.** The page only calls library-created functions (the result's functions and each tracker's methods are created by the library, not by the page). Unlike CB-01 to CB-03 and SR-24, the stock public contract does not ask the owner side to call page code, so none of the callback options applies.
- **Builders and constants** (SR-17.1, SR-17.3 to SR-17.14) return plain data; reuse the existing data route.
- **Tracker methods** are library-created closures over per-instance state. A page-side object forwarding each call as a command would return a Promise, which matches only the valid-call type. It cannot by itself match the synchronous `{}` warn paths, the synchronous `getInstance` and `update*` calls, the synchronous TypeError, or the shared nested-object mutation. Mirroring the small state (`qoe`, `lastPlayhead`, `playerId`) on the page side could cover the synchronous parts, but it would then have to stay consistent with chamber-side augmentation (`getPlayerDetails` read at send time), pings and the `onResponse` handling. **Whether that mirroring keeps stock ordering is unproven; it is not chosen here.** The order invariant any candidate must meet is under "Order invariant" below.
- **Whether a new capability is needed is open.** The body shows no page-supplied function crossing, but forwarding alone does not resolve synchronous local state against chamber augmentation, pings and `onResponse`. That needs a recorded comparison of the wire effect and an owner decision.

### Order invariant a candidate must hold

For one player ID, each `track*` call after the start must (1) do its synchronous checks and any synchronous throw at call time, (2) read playhead and QoE only once the session promise resolves, in call order, and (3) never read them from a copy taken at call time. A start reads them at call time. Ping timers are armed and stopped only after the corresponding send fulfills, so a rejected end or complete leaves a timer, and a late-fulfilling earlier event may re-arm one. After `destroy` with no restart, an armed ping or still-waiting event reads a null tracker and rejects without re-arming; after a restart on the same instance before the old timer fires, the old player ID and `sessionID` combine with the new tracker's values. A candidate must either match these conditions or record each difference by name; this note selects none. Mirroring state on the page side meets this only if the chamber-side read happens at the same late point; it fails if mirroring snapshots at call time.

### Smallest rejecting tests (not run)

| Path | Smallest rejecting test |
|---|---|
| Unconfigured | Config without streaming media: `getMediaAnalyticsTracker()` rejects with `Streaming media is not configured.` and no tracker exists (the rejection is at the command, not at `trackSessionStart`) |
| Sync shape | `const t = result.getInstance()` with no await, then `t.trackPlay()` before start: reject a candidate that returns a Promise or `undefined` instead of the sync `{}` with a warning |
| Detached receiver | `const { trackSessionStart } = t; trackSessionStart(media)`: reject a candidate that throws or loses state |
| Mixed returns | Valid `trackSessionStart` returns a thenable; empty `trackSessionStart({})` returns `{}` synchronously. Reject a candidate that uniformly returns one type |
| Completion and restart | After `trackComplete()`, a further `trackPlay()` must still reach `trackMediaEvent` (no warning); only after `destroy()` must it warn and return `{}`; the restart warning appears on the first start and after `destroy`. Reject a candidate that closes on completion |
| Shared nesting | Pass a media object, call `trackSessionStart` with a mapped context key, and check whether the page's nested `sessionDetails` was mutated; reject a copying candidate |
| Sync TypeError | (a) `trackSessionStart({ x: 1 })` throws synchronously (no `sessionDetails`) and a following `trackPlay()` throws synchronously too, with no Promise. (b) With an active session, `trackEvent("chapterStart", { chapterDetails: {} }, { "a.media.ad.site": "s" })` throws synchronously; `trackEvent("stateStart", ...)` with the same context does not. Reject a candidate that returns a rejected Promise or `{}` |
| Late read | Start a session whose response is unresolved, call `trackPlay()`, then `updatePlayhead(7)`, then resolve the session: the play event must carry playhead 7, and the start event playhead 0. Reject a candidate that snapshots at call time |
| Ping after destroy | (a) No restart: resolve a play so a ping is armed, `destroy()`, advance the interval: the ping must reject with no re-arm; a second event still waiting on the session promise at `destroy` must reject the same way. (b) Restart on the same instance before the interval: record the ping's player ID, `sessionID` and playhead/QoE source. (c) `trackSessionEnd` whose send rejects: the armed timer must remain. (d) An earlier event fulfilling after `stopPing`: record whether a timer is armed. Each is a recorded-comparison fixture, not a pass/fail target for a chosen behavior |
| Setters | `updatePlayhead("5")` is ignored and `updatePlayhead(5.9)` stores 5; `updateQoEObject(null)` keeps the previous object |
| Instances | Two `getInstance()` trackers keep separate state and, after each starts a session, different player IDs |

### Per-path prerequisite

| Path | Prerequisite before an owner can choose |
|---|---|
| Builders and constants | None; reuse |
| Tracker methods | Owner decision on whether synchronous local state plus chamber-side late reads is acceptable; SR-17.2, SR-17.17 and SR-17.23 wording has been reconciled without changing membership |
| Wire effect | A recorded comparison of `trackMediaEvent`, consent and the request path (not read) |
| Ping after `destroy` | A recorded comparison showing whether the page sees the unhandled rejection; an owner choice whether to match it or record a named difference |

### Reuse or hold

**Reuse** (existing data and command route, no new capability): constants and builders. **Hold**: the tracker methods, including whether any new capability is needed. Residuals that need a recorded comparison: wire effect and response shape (including the restart ping combination). Residuals that need a real-tag observation: page visibility of the post-`destroy` ping rejection. Residuals that need an owner choice: whether mirroring state on the page is acceptable, and whether to match or record the ping conditions above and the synchronous-throw paths. This section selects no contract, enables no feature and changes no count.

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
| SR-22, `filterClickProperties` (SR-22.3) | FT-3 found a validator declaration in both retained source and bundle, with no observed invocation. Do not count it as having `filterClickDetails`' call-site obligations |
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

Pass/fail checks a candidate must meet. The stock-only observations below do
not presuppose a mechanism or verify an Airlock candidate.

| Contract | Smallest rejecting proof |
|---|---|
| SR-21 copy-back | `onBeforeEventSend: (c) => { c.xdm.x = 1; }` then `sendEvent`. Reject a candidate if the request lacks `x` |
| E-16 | `() => false` must resolve the command `undefined` with no request. A Promise-returning stand-in is rejected, since a Promise is not `false` |
| E-15 | `() => { throw new Error("boom") }` must reject with that error and run `onRequestFailure` |
| Library hook is not CB-01 parity | The same callback on the library path receives the page-authored event; reject it as CB-01 evidence if its argument differs from the SDK-finalized content |
| SR-22 | Mutate a field on the `filterClickDetails` argument, return a different object, and check that the mutation, not the returned object, is reflected in the click data. A separate literal `false` case must reject the click properties |
| `filterClickProperties` | In the [contained stock click check](../../delivery/remaining-frontier.md#contained-stock-click-filter-check), stock configured the key and sent the original link name without invoking it. One fixture, grouping disabled. |
| SR-23 | The same contained check observed the legacy fallback, modern precedence, copy-through of the modern mutation and cancellation on literal `false`. No Airlock implementation was compared. |
| SR-24 | A callback returning `{playhead: 5}` then `{playhead: 6}` must produce 5 then 6 on successive events; a Promise-returning stand-in yields undefined fields and is rejected |
| SR-17 | Call each helper with a return-dependent argument; reject a candidate that returns data where stock returns a callable |
| SR-09 | Two emissions, one outside the `schemas`/`surfaces` filter, an empty `schemas: []`, then `unsubscribe` and a throwing callback: callback count, per-call array grouping, replay on registration, post-unsubscribe silence and that a throw stops the remaining fan-out must equal stock. A difference is recorded, not excluded |
| SR-20 | Deferred with STRM-01. Event order across chunks and the `{error}` call on timeout |
