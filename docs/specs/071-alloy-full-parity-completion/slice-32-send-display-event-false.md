---
status: DONE
frame_review: true
dependencies: [071-21, 071-24, 071-28, 071-30]
last_verified: 2026-12-10
---

## Slice 071-32 — `sendDisplayEvent:false` holds the display back and a later `includeRenderedPropositions:true` sends it, as in stock (071-21 inherited difference; owner option (c))

**Goal:** (Status: DONE; frame v4 PASS; base `d2783a50f852d72f4adf41f08b230255a3a66d04` on `vendor-adobe`. Supersedes frame v2 `96cd1b44` on `hold/071-32-frame` (not reused as-is) and v3 `76902902`.) Two linked behaviors on direct `sendEvent` calls:

1. A rendering direct call with `personalization.sendDisplayEvent === false` sends no `decisioning.propositionDisplay` for what it rendered, and keeps those display propositions in a host-side held store.
2. A later direct, non-notification `sendEvent` with `personalization.includeRenderedPropositions === true` (never a top-level key) attaches the held propositions to its own xdm (display shape) and empties the store. That sends the display once, on the later event, as stock does.

**Plain summary.** Stock lets a caller render now and report the display later. Airlock ignores both flags: it always reports at render time, and a later `includeRenderedPropositions:true` does nothing. The owner chose to build the carry-forward store (decision record: option (c), 2026-12-10, reopening the closed R-A area for this scope only), so the pairing yields one display, on the later event, as in stock. Nothing is sent that was not already sent today; the display moves later or is withheld while the caller holds it.

## Stock vs airlock

- Stock: `createNotificationHandler.js:23-27` (cited by 071-21, `slice-21:30`) skips the display notification when `sendDisplayEvent` is false and keeps the rendered propositions; `includeRenderedPropositions:true` on a later `sendEvent` merges them into that event's xdm as display (`slice-24:51`). No stock source is available offline: the exact lines, the merge shape and the clear-on-consume behavior are unverified residuals, confirmed (or the difference recorded) at RED against pinned alloy a175b806.
- Airlock today: `eventContext` (`adapters/eds/index.js:2359-2376`) reads neither flag. Display folding/notification happens in `withViewDisplay` (`:2378-2389`, folds `out.displayed` into the event), `finishEvent` (`:2391-2397`, `notifyDisplayed`) and `deliverBody` (starts `:1553`; the display is built near `:1640-1650` and handed to `personalization.decided` `:2139`, which calls `notifyDisplayed` `:2146`; defined `:2630`). Pinned today as documented differences by 071-21 RED8 (unconfigured) and C1 (configured) (`test/adobe-071-21-per-call-render-unconfigured.test.js:215-224`, `:350-358`); those two cases are updated by this slice (intended behavior change).
- The connector forwards a boolean `sendDisplayEvent` (`connectors/alloy/connector.js:517`) and passes only non-boolean `includeRenderedPropositions` through for Alloy's validation (`:432,:521`, 071-29/30). A boolean `includeRenderedPropositions` is never read by anything under `adapters/` or `connectors/`.
- `martech.js:301` passes `sendDisplayEvent:false` with `renderDecisions:false`: no render, nothing to hold (G32).

## Intended behavior (to be pinned by tests)

**Held-store design (main thread).**

- Where: a single array in the EDS adapter closure beside `currentEvent`; the worker never sees it. Rendered meta exists only on the main thread (the renderer's `displayed`, already the notification shape).
- Keyed by `id|scope`: re-holding the same proposition replaces rather than duplicates.
- What is held: exactly the list that `notifyDisplayed`/`withViewDisplay` would have sent for that call, on every path (delivery, warm-view display, cold finish-event).
- Consumed once: the next direct, non-notification `sendEvent` whose `personalization.includeRenderedPropositions === true` takes all of it; the store is then empty.
- Restore signal (v4): a validation or consent rejection never reaches `runEntryBody`'s catch (`:2472-2474`): the connector rejection becomes a `dropped` entry (`core/connector-host.js:87`), `driveEvent` resolves, and `sendOne` rejects from `driven.summary.dropped` (`:2676-2679`). So the store is restored in `runEntryBody`'s `finally`, only when this call attached held propositions, nothing was sent for it, and it either failed, came back with `summary.dropped`, or `toSend` was null (a cached redirect, `:2383`). "Nothing was sent" is read from the existing read-only chamber-request hook (`onChamberRequest`, `:2424-2437`, `runningCall`): a per-call flag set when an `intercepted-fetch` is seen while this call runs. Once a request left, the propositions are consumed even if the call then fails (restoring would double-send on the next attach; stock clears on use; after-send case is a residual).
- Not cleared by a view change or by an event without the flag; it lives for the page lifetime and dies on unload (no persistence).
- Attached shape: `xdm._experience.decisioning = { ...existing, propositions: [...existing, ...held], propositionEventType: { ...existing, display: 1 } }`, the shape `withViewDisplay` already uses, in `runEntryBody` after `withViewDisplay` and before `host.driveEvent`, deduped by `id|scope` against the warm view's own folded display. The eventType is not changed. The merge shape is the host's existing fold shape, not a stock citation (residual).
- Empty store plus `includeRenderedPropositions:true`: the event is sent unchanged, no error, no query added.
- Strict gates: `=== false` for hold, `=== true` for attach; anything else is today's behavior. A call that both holds (`false`) and asks for attach (`true`) attaches only what was held before the call; its own held display joins the store afterwards (declared; stock order unverified).
- Origin: direct calls only, including bridge `alloy("sendEvent")` → push → `origin:"direct"` (`adapters/eds/index.js:2758`; b5-martech `:702-703`). Automatic capture neither holds nor consumes.

**Tests.**

- R32-1: unconfigured boot, direct `sendEvent({renderDecisions:true, personalization:{sendDisplayEvent:false}})` with a page-wide dom-action: renders, zero display events (was one).
- R32-2: same on a configured boot (071-21 C1 inverted).
- R32-3: warm named view (`withViewDisplay`): view renders, the event carries no folded display propositions.
- R32-4: cold named view (`finishEvent`, 071-31 R31-8 sequence): renders, no separate display.
- R32-5: after R32-1, a later direct `sendEvent({includeRenderedPropositions:true})` carries the held propositions with `propositionEventType.display === 1`: exactly one display in total, on the later event (was: 1 early, 0 later).
- R32-6: order hold → an event without the flag (store stays held, carries nothing) → first `includeRenderedPropositions:true` event carries it → second `includeRenderedPropositions:true` event carries nothing (fails at base by assertion: nothing is ever attached).
- R32-7: a later event rejected before anything is sent (non-boolean `sendDisplayEvent` alongside `includeRenderedPropositions:true`) restores the store: the next valid attach still carries it. The fake Worker must answer `result.summary.dropped` for non-boolean flags (the 071-29 fake rule, `test/adobe-071-29-*.test.js:19`; the 071-31 fake never rejects, `:38-49`), so the claim stops at that fake, not the real connector. Also pinned: a call whose `intercepted-fetch` was seen then fails does NOT restore.
- Guards G32 (green before and after): `sendDisplayEvent` omitted or `true` still sends the display; `renderDecisions:false` unaffected; `renderAttempted` and `onDecisions` delivery unchanged; a followable redirect still sends its own display and navigates (the redirect-exemption stays under the stock-citation residual); (fake-only: on the real path Alloy rejects first, `connector.js:521`) a non-boolean `sendDisplayEvent` does not suppress the display (`=== false` gate); `includeRenderedPropositions:true` with an empty store sends the event unchanged and adds no query (`carriesPersonalizationQuery` false, no `decisionScopes`); `includeRenderedPropositions:false`/omitted attaches nothing; automatic capture neither holds nor attaches; 071-24 `decisionContext` calls are unaffected.

## Result

- RED `test/adobe-071-32-send-display-event-false.test.js` at the frame base: R32-1..R32-7 failed by assertion (7 fail, 8 pass: all G32 green); R32-8 (a warm-view call with both flags attaches only the pre-call store; its own display joins the store afterwards) was added after final review and failed at the prior HEAD. FIX `adapters/eds/index.js`: 17/17 pass (incl. R32-8, R32-9: restore dedupes by id|scope).
- G32 written and checked: a (omitted/true sends), b (`renderDecisions:false` holds nothing), c (followable redirect navigates and sends its own display), d (fake-only non-boolean), e (empty store, no query), f (false/omitted attaches nothing), g (auto capture), h (071-24 `decisionContext`).
- Implementation: `heldDisplays` store in the EDS adapter closure; `eventContext` gains strict `holdDisplay` / `attachHeld` (direct only); the three display paths route to `holdDisplayed`; `foldDisplayed` (shared with the warm-view fold, deduped by `id|scope`) attaches in `runEntryBody` before `driveEvent`; restore in its `finally` when nothing was sent (`runningCall.requested` set by `onChamberRequest`).
- 071-21 RED8 and C1 changed from "one display" to "zero displays": they pinned the documented `sendDisplayEvent:false` difference this slice removes (the display is now held, not sent); nothing else in them changed.
- Checks: focused (071-21/24/29/30/31/32/33, b5-martech) 102 pass; SDK-free suite failure identities equal baseline (adobe-compat-report x2, dom-chamber-host-prism); eslint, build clean.

## Acceptance criteria

1. R32-1..R32-7 hold and fail at base by assertion (a display is sent early / nothing attached later).
2. G32 guards pass before and after.
3. Flags are read from the call's own `personalization` only (never boot options); automatic capture unchanged; no worker, connector or capability change.
4. 071-21 RED8 and C1 are updated to the new behavior; no other test changes.
5. SDK-free suite failure identities equal baseline; eslint, build, oracle 1.0.

## RED plan

New `test/adobe-071-32-send-display-event-false.test.js` on the 071-31 harness (fake Worker, fake DOM, `redirectDisplayTimeoutMs`). Every R32 fails at base by assertion on display counts and on the later event's xdm. FIX: `eventContext` gains `holdDisplay` (direct only, `=== false`) and `attachHeld` (direct only, `=== true`); `notifyDisplayed`/folding route to the store when `holdDisplay`; `runEntryBody` attaches and consumes before `driveEvent` and restores per the restore signal above.

## Holds (not taken)

- R-G bridge clone; R-D(b) cold display query (egress); R-E grouped click (unchanged); configured-boot default render beyond 071-28; `applyPropositions` display behavior and reserved-box exposure; the redirect's own display notification.
- No R-A result-shape change: only the attach-on-next-event scope the owner reopened.

## Residuals (left open)

- Stock citation and merge shape, clear-on-consume, same-call hold+attach order, and eventType/placement of the attached propositions are unverified offline.
- After-send failure: propositions attached to an event whose request already left are consumed even if the call then fails (stock clears on use; unverified). A consent/`onBeforeEventSend` drop before any request restores them.
- R-A (result shape), R-B (`evaluateRulesets`), R-D, 069-01 bare `{viewName}`, `web://…#fragment` scopes, bridge R-F items, 071-27 `renderAttempted` false vs stock true (kept), configured-boot auto-capture fill with `renderDecisions:false`.
- 304 required / 0 accepted unchanged, no acceptance credit; no live, b4, browser or real-SDK claim; no capability, consent or allowlist change; egress only moves a display later. No DONE slice doc (071-11 to 071-33) is edited; `queue-screen-071-33.md` (a HOLD-list note, not a slice doc) was updated.
