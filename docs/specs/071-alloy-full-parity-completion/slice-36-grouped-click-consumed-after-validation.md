---
status: DONE
frame_review: false
dependencies: [071-08, 071-10, 071-26, 071-29, 071-35]
last_verified: 2026-12-11
---

## Slice 071-36 — a grouped click is consumed only after Alloy's option validation passes; a validation-rejected named event leaves it saved (R-E)

**Goal:** (Status: DONE, frame v2 PASS, implemented; base `d823b32a2b03175eb53e7f2e9bc04f24a849e3f1` on `vendor-adobe`.) Owner decision (user-directed, verbatim): "R-E (b), against your recommendation: worker→main validation-verdict protocol change, so the click is consumed only after Alloy validates it. Frame it carefully with a fresh Opus framing and review, since it touches the shared bridge contract. If it needs an ADR, use the decide skill."

**Plain summary.** With `clickCollection.eventGroupingEnabled`, a same-site link click is saved and joined onto the next named event. Today the join (and the consume) happens when the page calls `sendEvent`, before Alloy has validated that call. If Alloy then rejects the call (a bad option), the click is gone. Stock Alloy runs validation first and takes the saved click only after it passes, so a rejected call leaves it saved for the next named event. The validation verdict lives in the worker's Alloy, so this slice makes the chamber report it on the `result` message it already posts, and the main thread puts the click back when the verdict says "rejected". **Main tradeoff:** one new boolean on an existing chamber→adapter message (an ADR records it) instead of a new message type or any change to the shared host (`core/wrapped-sdk-host.js` is untouched). Parity rule: this restores a click only where stock would have kept it; it adds no rejection and no new send.

### Stock evidence (carried from slice docs; pinned alloy `a175b806`; stock source is not available offline, so none of it is re-verified)

- Order: the executor validates before it runs, and every failure rejects (`core/injectExecuteCommand.js:73-77, 100-110`; slice-16:15). Validation failure text is `[alloy] Invalid <command> command options:\n\t - …` (`core/validateCommandOptions.js:22-29`, prefix `core/injectHandleError.js:30`; slice-16:16, slice-17). Any later failure is wrapped as `An error occurred while executing the <command> command.\nCaused by: …` (the bridge already mirrors this for a hook error, `adapters/eds/alloy-bridge.js:158`).
- Consume: `ActivityCollector/index.js:99-105` (`onBeforeEvent`, which runs after validation, in the lifecycle of a validated call) recalls the saved click only for an event with a page name, merges it, then stores only that page's `{pageName, pageIDType}` (`createRecallAndInjectClickedElementProperties.js:19-46`; slice-08:30-37). Nothing at that point depends on the network answer, so a later failure never un-consumes.
- So in stock: validation rejects ⇒ the hook never runs ⇒ the saved click and the stored page properties are untouched, and the next named event that validates takes the click. Validation passes ⇒ consumed once, whatever the request does next.
- Unverified offline: the exact real-SDK rejection text (the repo's fakes use both `Invalid sendEvent command options: …` and the `[alloy] ` prefixed form). Claims here are "the call rejects" and the classification rule below, never stock's message.

### Current behavior (airlock, cites at HEAD `d823b32a`)

1. Capture: `link-click.js:215-` `listener` saves a groupable link into `pending` (`:263-264` a map-only click, `:274-275` a same-site internal link) and, with `persist`, into sessionStorage via `save` (`:158-163`).
2. Enqueue: `adapters/eds/index.js:2555-2561` `enqueue`. For a named, non-`web.webinteraction.*` event it sets `lastPageName` (`:2558`) and calls `uninstallClicks.recall(event)` (`:2561`).
3. Consume: `link-click.js:286-289` `recall` takes `pending`, sets it to `null` and (when consent is open and the link is usable) `savePage` overwrites storage with the page-only record (`:292`), then merges the link into `event.params` (`:293-306`). This is **before** the event reaches the worker, so Alloy's verdict cannot affect it.
4. To the worker: `index.js:2495` `host.driveEvent(toSend)` → `core/wrapped-sdk-host.js:851-868` posts `{type:"event", event}` (single slot; one event in flight; the pump runs entries one at a time, `index.js:2536-2540`).
5. In the worker: `core/connector-host.js:70-90` `routeBatch` calls `connector.handle`, which awaits `getAlloy()("sendEvent", options)` (`connectors/alloy/connector.js:486`). A rejection (validation or any other) is caught by `routeBatch` and kept only as `dropped[i].reason`, the message text (`connector-host.js:87`).
6. Back: `connectors/alloy/alloy-chamber.worker.js:602-609` `drive` puts `dropped` in `summary` and posts `result {summary, ready}` through `postInOrder` (ADR-0066). `core/wrapped-sdk-host.js:809-816` resolves the in-flight `driveEvent` with `{summary, ready}`; the adapter sees it as `driven` (`index.js:2495`). A `fatal` message rejects `driveEvent` instead (`:817-823`). `summary` is passed through untouched, so the host needs no change.

The failing case today: the click was merged into the first call's event and `pending` cleared at step 3; step 5 rejects the call on validation; nothing restores the click, and no message tells the main thread why the call dropped (only free text in `dropped[0].reason`).

### Decisions (settled here; nothing is decided at RED)

- **D1 — carrier: one additive boolean on the existing `result` message, not a new message type.** `summary.validationRejected` (boolean). It rides `summary`, which `core/wrapped-sdk-host.js` already passes through (`state.summary`, `:809-816`), so there is no host change, no new message type, no new ordering rule (it arrives in the same message as the answer, behind the event's reserved bridge slots, ADR-0066), and no new timeout. ADR-0069 records it and the rejected alternatives (a separate `validation-verdict` message; classifying `dropped[0].reason` text on the main thread).
- **D2 — who classifies: the chamber's `drive`.** `validationRejected = dropped.length > 0 && /^(?:\[alloy\] )?Invalid sendEvent command options:/.test(String(dropped[0].reason))`, else `false`. It is anchored at the start: stock wraps every non-validation failure as `An error occurred while executing…`, so a network or consent failure can never match. An unrecognized text yields `false`, i.e. today's behavior (the click stays consumed): the safe direction if the real-SDK text differs (residual, live hold).
- **D3 — what "rejected" does on the main thread.** Only `summary.validationRejected === true` restores. `false`, absent, any non-boolean, a rejected `driveEvent` (`fatal`/throw), a missing `driven` and a never-settling event all leave the click consumed (today's behavior). No timeout is added (stock has none; `driveEvent` has none).
- **D4 — what is restored.** `recall` returns the taken link as a token carrying the collector's generation `gen` recorded AFTER the recall's own bump. `gen` is bumped on **every** recall (including an empty one, in grouped mode), at both click save sites (`link-click.js:263-264`, `:274-275`), at the grouped immediately-sent click that clears `pending` and writes the page-only record (`:277-279`), in `clear()` and in `uninstall`. `restore(token)` puts the link back into `pending` and, with `persist`, re-saves it over the page-only record `recall` wrote, only if `gen` is unchanged since the take (so no later recall, newer click, immediate click, clear or dispose happened) and `pending` is still empty. A back-to-back named event or a newer click therefore makes the restore refuse (today's behavior: the click is lost, never attached to the wrong event). The token is single-use.
- **D5 — verdict `passed` (or any non-rejected outcome) = consumed once.** The first call keeps the link it carried; it is not re-sent. A later failure after validation (network, consent hold at the seal, timeout) never restores.
- **D6 — what does not change.** The link is still merged into the event at enqueue, so the worker sees the same params as today. `lastPageName` is still set at enqueue (residual 1). Recall order, the consent-closed clear, an unusable link, a non-grouped collector (`recall` stays identity) and every non-named event are unchanged.

### Protocol message (the new contract surface)

| Part | Definition |
|---|---|
| Direction / type | chamber → main, the existing `result` message (`{type:"result", summary, ready}`). No new type. |
| New field | `summary.validationRejected: boolean`, set by `drive` on every drive. Producer: `alloy-chamber.worker.js:603-606`. Consumer: `adapters/eds/index.js` after `driveEvent` resolves. |
| Shape guarantee | Read only as `=== true`. A chamber that omits it, or sends anything else, is treated as "not rejected". |
| Ordering | Same message as the answer, so it trails the event's own bridge requests (ADR-0066) and precedes the next event's run (the pump awaits the entry). It can never arrive for a different event than the one in flight (single slot, `wrapped-sdk-host.js:856-860`). |
| Timeout / crash | None added. `fatal`, a throw, a dispose or a worker that never answers produce no verdict; the click stays consumed. |
| Trust | The chamber is untrusted. "At most once" is per token: a compromised chamber that posts `true` gets a fresh token per recall, so it can re-queue the page's own saved click again, into a later named event that still passes the consent check and the seal. It already holds that data, so this is not an escalation and egress stays bounded by the seal. The adapter also requires `summary.dropped.length > 0`, so a forged flag on a clean result is ignored. |
| Consumed click on `rejected` | Restored (D4) when `gen` is unchanged and `summary.dropped` is a non-empty array; otherwise stays consumed. |
| Unconsumed click | Untouched on every verdict; a restore never creates a click that was not taken. |

### Input classes and outcomes (every changed class pinned)

`C` = a grouped click is saved; `N1` = the first named event after it; `N2` = the next named event.

| # | Case | Today | After | Stock (carried) | Pin |
|---|---|---|---|---|---|
| 1 | `N1` rejected by Alloy validation (`summary.validationRejected:true`), `N2` follows after `N1` settled | `N1` carried `C`; `C` lost; `N2` has no link | `N1` still carries `C` on the wire; `C` is restored; `N2` carries `C` once | `N1` never ran the hook; `N2` takes `C` | R36-2 |
| 2 | as 1 with `persist` (sessionStorage) | storage holds the page-only record | storage holds `C` again after `N1`; after `N2` the page-only record | storage untouched by `N1` | R36-3 |
| 3 | `N1` accepted | consumed; `N2` has no link | unchanged | consumed once | G36-b |
| 4 | `N1` fails after validation (non-matching drop text, `fatal`, network failure) | consumed | unchanged (no restore) | consumed | G36-c |
| 5 | a newer click `C2` saved between the take and the verdict | `C2` is carried by `N2` | unchanged: `C` is not restored, `C2` stays, `C` is never re-sent | newer save wins | G36-i |
| 6 | consent revoked (`clear()`) between the take and the verdict | n/a | not restored | storage cleared | G36-d |
| 7 | chamber `summary.validationRejected` is `"true"`, `1`, `{}`, absent, or `summary` is missing | consumed | unchanged | n/a | G36-e |
| 8 | the worker's `drive`: Alloy rejects with `Invalid sendEvent command options:…` (with or without `[alloy] `) | `summary` has no field | `summary.validationRejected === true` | validation reject | R36-1 |
| 9 | the worker's `drive`: Alloy resolves, or rejects with another message (`An error occurred while executing the sendEvent command…`, a plain `Error`, empty) | no field | `summary.validationRejected === false` | not a validation reject | R36-1 |
| 10 | the bridge rejects before enqueue (071-35 `DataCloneError`, a hook error) | `C` untouched (no recall) | unchanged | hook never ran (a hook drop is superseded by 071-48) | G36-f |

### Acceptance criteria (each is observable through a public or test API and fails at base by assertion)

- **R36-1 (worker verdict).** Driving the real `connectors/alloy/alloy-chamber.worker.js` (the 069-01 harness pattern: `globalThis.self` faked, `import`, post `init` then `event`) with an Alloy that rejects `sendEvent` with `Invalid sendEvent command options: …` or `[alloy] Invalid sendEvent command options: …`, the posted `result` has `summary.validationRejected === true`; with an Alloy that resolves, or rejects with any other message, it has `summary.validationRejected === false`. At base the field is `undefined`, so `toBe(true)` and `toBe(false)` both fail.
- **R36-2 (restore).** In `bootAlloy` with `clickCollection.eventGroupingEnabled:true` and a fake chamber that answers the first named `sendEvent` with `result {summary:{dropped:[…], validationRejected:true}}` and the next with `{summary:{validationRejected:false}}`: a same-site link click, then `N1`, then (after `N1` settled) `N2`. The event posted for `N1` carries `web.webInteraction` for the link (unchanged); the event posted for `N2` carries it exactly once. At base `N2` carries no link.
- **R36-3 (persisted restore).** As R36-2 with `persist` on: after `N1` is rejected, the page's sessionStorage record for the key holds the link (not the page-only record); after `N2` it holds the page-only record. At base it holds the page-only record after `N1`.
- **R36-4 (token sink).** `uninstallClicks.restore(token)` for a `recall`-returned token returns `true` once and `false` on a second call.

At base R36-1 to R36-4 fail by assertion (R36-4 on `typeof uninstallClicks.restore === "function"`, not a throw on import). The RED commit must show each by assertion output.

### Guards (green before and after, except G36-a and G36-d, which are RED witnesses because they use the new `restore`; each a test in the RED commit)

- **G36-a** non-grouped collector: `recall` is identity, nothing is restored, no behavior change; `link-click` ungrouped paths unchanged.
- **G36-b** validation passes: the click is consumed once (`N2` has no link).
- **G36-c** a failure after validation (a drop whose reason is `An error occurred while executing the sendEvent command.\nCaused by: …`, a network failure, a `fatal`) does not restore.
- **G36-d** (a RED witness, not green at base: `restore` does not exist there) `clear()` (consent revoked) between take and verdict: no restore; a disposed collector never restores.
- **G36-e** a malformed chamber verdict (`"true"`, `1`, `{}`, absent, `validationRejected:true` with no, empty or non-array `dropped`, `summary` undefined) never restores and never throws; the page promise settles as today.
- **G36-f** (hook-error part superseded by 071-48) a call the bridge rejects before enqueue (071-35 clone failure, a hook error) never reaches recall: the saved click is untouched.
- **G36-g** unchanged behavior: non-grouped clicks, page views and direct `sendEvent`/`applyPropositions`, 071-26 notification decision context, 071-29 flag validation, 071-35 clone and unknown-option forwarding (their existing tests stay green), and `lastPageName` timing.
- **G36-i** a newer click saved between the take and a rejected verdict wins: `N2` carries the newer link, the first link is never re-sent, and `restore(token)` returns `false`. (Passes at base for the carried link; it pins the generation check against the fix.)
- **G36-j** back-to-back: `sendEvent(bad)` then `sendEvent(good)` enqueued while the first is in flight. The second's enqueue-time recall bumps `gen`, so the first's rejection does not restore: the click is not attached to the third event or the next page load (today's behavior). Also: a valid immediately-sent exit/download/other-host click between the take and the verdict (`:277-279`) prevents the restore, and `validationRejected:true` with an empty `dropped` never restores.
- **G36-h** crash isolation: a chamber that throws or posts `fatal` leaves the host and the other events as today; `core/wrapped-sdk-host.js`, `core/connector-host.js` and the egress seal have no diff.

### Files and lines to change (cites at HEAD `d823b32a`)

1. `connectors/alloy/alloy-chamber.worker.js:603-606` (`drive`): after `summary.dropped = dropped`, set `summary.validationRejected` per D2. The pattern is a module constant beside `drive`.
2. `adapters/eds/link-click.js`: `recall` (`:286-306`) returns `{ event, token }` (token set only when a link was taken *and* merged, i.e. not on the consent-closed, unusable-link or empty paths); add the generation counter of D4 (bumped on every recall, at `:263-264`, `:274-275`, `:277-279`, in `clear` `:320-327` and in `uninstall` `:318`); add `restore(token)` (D4); expose `uninstall.restore`; the ungrouped stub `(event) => ({ event })` and `restore: () => false` (`:319`).
3. `adapters/eds/index.js`: both inert defaults (`:1934` and the no-document stub at `:2668`) get the same shape (`recall` returns `{ event }`, `restore: () => false`); `enqueue` (`:2561`) takes `{event, token}` and stores `token` on the entry (`:2569-2575`); `runEntry` (`:2456`) / `runEntryBody` (`:2465`) thread it; after `driveEvent` resolves (`:2495`) call `uninstallClicks.restore(token)` iff `driven && driven.summary && driven.summary.validationRejected === true && Array.isArray(driven.summary.dropped) && driven.summary.dropped.length > 0`, never on a rejection.
4. Docs: `docs/decisions/adr-0069-chamber-validation-verdict.md` (written with this frame, `Proposed`); the bridge-contract note in `docs/architecture.md` if it lists chamber result fields (checked at the docs step); spec index; `CHANGELOG.md`.

No change to `core/wrapped-sdk-host.js`, `core/connector-host.js`, the connector, the bridge, the seal or any capability.

### Residuals (out of scope, said out loud)

1. (Fixed by 071-38 for a rejected call; only the enqueue-to-verdict window remains.) `lastPageName` is set at enqueue (`index.js:2563`) even for a rejected named event; stock stores the page properties in the same post-validation hook (slice-08:30-37). The same verdict could fix it. Not part of the owner's decision (the click); recorded for the coordinator.
2. Two named events enqueued back to back before the first settles: the second's recall found nothing, and stock would give it the click after the first's rejection. We cannot reproduce that without recall at run time, so the generation check refuses to restore and the click is lost, exactly as today. It is never attached to a later event (that would be behavior stock lacks). Fixing it needs recall at run time instead of enqueue, a wider change the owner did not authorize.
3. (Superseded by 071-48: a hook drop now spends the click as in stock.) `onBeforeEventSend` returning `false`, or throwing, drops the call before enqueue in the bridge, leaving the click saved; stock consumes it before the hook finalizes (carried, unverified, and the opposite direction). Unchanged.
4. A call dropped by the consent hold ring or never answered by the worker keeps today's behavior.
5. The real-SDK rejection text is unverified offline (live hold). If it differs from D2's pattern, `validationRejected` stays `false` and behavior equals today's.

### Holds

No live, browser, real-SDK, download, push or PR work. Fixtures and fakes only. The claim stops at what the chamber reports and what the main thread restores.


## Outcome

Implemented as framed. Adapter restore condition: `validationRejected === true && Array.isArray(dropped) && dropped.length > 0`; fatal branch `core/wrapped-sdk-host.js:816-823` leaves the click consumed. Tests: `test/adobe-071-36-validation-verdict.test.js` (RED at base: 11 assertion failures; green after the fix). `test/adobe-compat-report.test.js` (2 failures) and `dom-chamber-host-prism` (missing `prismjs`) fail at base too and are out of scope.

Note: `token.used` is defense in depth; single use is already guaranteed by `pending` plus the generation check.
