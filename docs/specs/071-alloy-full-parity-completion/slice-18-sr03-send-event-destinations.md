---
status: IN_PROGRESS
frame_review: true
dependencies: [071-17, 071-15, 069-01]
last_verified: 2026-12-10
---

## Slice 071-18 — SR-03.4 `sendEvent` result `destinations` and SR-03.3 key-set guard (C8)

**Goal:** `handle.sendEvent` (and `collectEvent` and notifications, which ride it) resolves `{ propositions, decisions, destinations }` like pinned Alloy 2.31.1, where `destinations` is the `activation:pull` payloads (`[]` when none). Status: RED (local and unpublished).

**Plain summary.** Stock resolves `destinations` on every `sendEvent`; Airlock's result has no such key and the chamber drops the data. The fix sends the payloads chamber to host as data over the existing `decisions.deliver` capability on a `destinations` channel, folds them on the host before any render path, and adds the key to the result. It works for every event kind and on boots without personalization. No new capability, no egress, ADR-0063 allowlist unchanged. No retained difference is claimed.

**Decisions:** Q1 (is unconfigured personalization a law?) was answered by evidence, not by the owner: ADR-0010:47 and :115 only define `decisions.deliver`; the manifest always declares `decisions: true` (`connectors/alloy/connector.js:326-329`); the chamber always provides `deliver`; the gate (`adapters/eds/index.js:1995-2002`, :2126) is a host wiring choice. Owner Q2 (consent decline `{}` edge) stays HELD. Push destinations (`activation:push`, DS-12) stay out.

**Supersedes (DONE docs are not edited):** the `{ propositions, decisions }` result shape asserted by 071-15 (`test/adobe-071-15-collect-event.test.js:181`, `:292`), and the d4 wording in 071-11..17 and `docs/delivery/remaining-frontier.md:487`, which calls the `decisions` wiring a capability grant. It is a host wiring choice and is corrected at reconciliation.

## Evidence (pinned stock `a175b806`, read only, `packages/core/src`)

- S1. `components/Audiences/injectProcessResponse.js:25-29` push then pull, chained (a failed push rejects the command; push is out of scope); `:19-23` pull returns `{ destinations: response.getPayloadsByType("activation:pull") }`.
- S2. `components/Audiences/index.js:36-41` registers `lifecycle.onResponse`; `core/componentCreators.js:18`; `standalone.js:20`: default bundle.
- S3. `core/edgeNetwork/mergeLifecycleResponses.js:15-28`, `utils/assignConcatArrayValues.js:14-36`: arrays concatenate, one contributor.
- S4. `core/injectCreateResponse.js:40-44`: concatenated in handle order, flattened one level, a non-array or `undefined` payload stays one element, no body gives `[]`.
- S5. `injectSendEdgeNetworkRequest.js:105-107`, `:173-177`: every request runs `onResponse`; `createEventManager.js:49-105` `sendEvent` returns it. Notifications and `collectEvent` carry real payloads.
- S6. `injectApplyResponse.js:65-67`: `applyResponse` already returns `destinations`; Airlock passes it through (`adapters/eds/host-command.js:44-63`, `alloy-chamber.worker.js:790-793`). Difference recorded: the command path is a JSON round trip, so an `undefined` element becomes `null` there; `sendEvent` carries elements as given.

## Design (FIX)

- **Chamber** (`connectors/alloy/connector.js:472-476`): an array `result.destinations` maps to `{ scope: null, content, channel: "destinations" }` entries, elements as given (falsy kept), in one `deliver([...decisions, ...destinationEntries])` call when non-empty, for notifications too (`notification ? []` stays for decisions only). `contracts/capability.d.ts` is untouched (`Decision` has no `channel` field; ruleset items are the precedent, connector.js:381-383).
- **Host** (`adapters/eds/index.js`): a per-event slot `{ items: [] }` is created in `runEntryBody` (:2374) for every event, saved and restored in `finally` so nested display runs get their own. A splitter in the `caps.decisions.deliver` wrapper (:1627) folds `channel === "destinations"` entries synchronously into the slot before `deliverBody` and `personalization.track`, passes non-array and junk entries through unchanged on configured boots (ignored on unconfigured), and returns early when nothing else remains (no render, redirect, `viewHandled`, `ctx.collected`, `onDecisions` or diagnostic). `sendResult(ctx, slot)` returns `{ propositions, decisions, destinations }`, also on the `ctx === null` branch. `caps.decisions` is wired on every alloy boot; with personalization unconfigured a destinations-only sink applies, with no diagnostics (033-02 behaviour unchanged). A late message with no slot is dropped silently. The `{}` edges (ring drop, dispose) are unchanged. The comment at :2597-2600 is updated. The two notification predicates (index.js:2499-2500, connector.js:419/:486) are not used by destinations, so nothing to align.

## Test plan (RED)

New `test/adobe-071-18-send-event-destinations.test.js` (28 tests): 21 red, 7 green.

- Red: T1-T4 (key and order, falsy elements, `[]`, key set), T5/T5b (unconfigured boot), T6 (notification), T7 (`collectEvent`), T8 (id-bearing payload is not a proposition/decision, regression-guard shape: the pump serializes, index.js:2368-2404), T9 (mixed message), T10 (`renderDecisions` true/false, redirect-shaped payload), T11 (named-view event with destinations and no decisions resolves and renders as without), T12 (overlapping sends), T13/T13b (late message dropped), T14 (nested display slot isolation), T15 (junk entries do not throw), C1, C3, C4, C5 (chamber).
- Green guards: G1 (unconfigured boot still ignores real decisions without diagnostics), G4 (`applyResponse` destinations pass through, defined elements), G5, G6, C2, C6, C7.
- Edited assertions (add `destinations: []`, 5 red until FIX): `test/adobe-069-01-handle-results.test.js:81`, `:110`; `test/adobe-071-15-collect-event.test.js:181`, `:292` (titles at :178, :289); `test/adobe-notification-delivery.test.js:70`.
- 069-03 martech mock result gains `destinations` and its key-set assertion becomes `decisions, destinations, propositions` (green guard on the handle; martech never touches `window.alloy`, so the key-set check lives at the handle level).
- `test/adobe-069-01-handle-results-chromium.test.js:184` is browser-gated and untouched (stale until a browser run).

**Witnessed (RED, product byte-identical to `2db17371`):** 26 red (21 new + 5 edited), 7 green new guards; each new red fails on the missing `destinations` key, on destinations routed as decisions (T9 `['b1','d1','o1']`, T10 sink, T11 propositions) or on `deliver` never called (C1, C4).

## FIX file list

`adapters/eds/index.js` and `connectors/alloy/connector.js` only.

**Non-goals / holds:** 304 required / 0 accepted, no acceptance credit; no browser, real-SDK, live, deployment or download work; no new capability or egress.
