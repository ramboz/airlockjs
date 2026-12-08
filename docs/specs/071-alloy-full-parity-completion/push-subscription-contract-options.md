# PUSH-01 page-subscription contract options (feasibility note)

Source-only note. Nothing was run, no ADR is created, and nothing here is accepted. PUSH-01 stays
required and in scope ([gap register](../../delivery/gap-register.md), rows E-26 to E-29, S-10,
SR-18, SR-33, FT-2; [delivery plan](../../delivery/alloy-delivery-plan.md)).

## Plain summary

Alloy's push subscription needs page-only browser APIs, so it cannot run in the chamber. The
smallest in-scope design (**feasibility-only**) is one new **data-only, main-thread "page
subscription" capability**: the page reads permission, subscribes and returns a plain-data result.
The service-worker listeners stay outside the runtime. Important limit: **no route is verified by
which unmodified Alloy would call this capability**, so the note does not claim it makes stock
Alloy work. Main tradeoff: a new shared capability needs an ADR through the coordinator first.

## What the source shows

- Alloy's `sendPushSubscription` needs `serviceWorker`, `PushManager` and `Notification` on the
  page, and keeps its state in IndexedDB (gap register FT-2 table, citing pinned Alloy 2.31.1
  files under `PushNotifications/`). A worker has none of these, so the call cannot work in a
  chamber as is.
- Alloy's config keys are `pushNotifications.{vapidPublicKey, appId, trackingDatasetId}` (SR-33).
  The connector forwards unknown host config into Alloy `configure`
  (`connectors/alloy/connector.js:268`). Whether the host entry and EDS adapter accept the block is
  not shown.
- The five preconditions (E-27: no service-worker support, no push support, permission not
  granted, no registration, no VAPID key) and the tracking field error (E-29) are separate
  outcomes the result shape must keep distinct.
- Corrected reading of pinned `PushNotifications/helpers/getPushSubscriptionDetails.js:40-118`
  (coordinator-supplied correction; the Alloy source is unindexed and was not re-read here):
  the helper **checks** `Notification.permission === 'granted'` and never requests it. Alloy
  does not prompt. The error path re-enters the helper only after a subscription was found **and**
  its unsubscribe succeeded; there is no explicit attempt counter. The absent/false branches
  rethrow that invocation's error, not necessarily the initial one. This replaces the earlier
  "retried once, original error re-thrown" wording of the retired parent E-28 for design purposes;
  the branches are now E-28.1 to E-28.5 (count gate below).
- Unsubscribe is a **real state change** on the page's push registration, not a read. It needs its
  own grant and scope analysis (who may remove a subscription, per origin and registration), and
  is not covered by a subscribe-only grant.
- How unmodified Alloy reaches a capability: **not verified**. The chamber's navigator shim
  returns own shim values, falling back to the worker's `self.navigator`
  (`connectors/alloy/alloy-chamber.worker.js:330-336`), and the stock context shim only maps
  location, document, screen, window and navigator display fields
  (`connectors/alloy/stock-shim.js:1-60`). Alloy's helper reads `window.navigator`,
  `PushManager` and `Notification`; no shim for them was found in the indexed chamber code
  (searches for `PushManager`, `serviceWorker` hit only rig/probe files). A route would need a
  chamber-side shim that forwards those reads and calls to the capability, which is new,
  unproven, and would change what stock sees.
- Capability precedent: the connector requests capabilities in its manifest, and the host grants a
  subset, default-deny (`contracts/capability.d.ts:36-74`). Cookies and storage already work this
  way: async calls served by the main thread, with names granted and checked on the trusted side.
  Nothing in that manifest covers permission, subscription or push (`CapabilityRequest` lists
  cookies, storage, egress, dom, decisions only).
- Egress today: the chamber's `fetch` shim posts to the main thread, and the main-thread host seals
  anything outside the endpoint ceiling and applies consent
  (`core/wrapped-sdk-host.js:216-247`). The result and requests keep order through the bridge queue
  (ADR-0066, `connectors/alloy/alloy-chamber.worker.js:617`).

## Options

| | Option | Fit | Cost |
|---|---|---|---|
| A | **Data-only page-subscription capability** (new optional `CapabilityRequest` entry; main thread runs the browser calls; chamber gets a plain-data result) | Matches how cookies and storage are mediated; keeps the chamber free of DOM and ambient globals | New shared contract; ADR needed |
| B | Page-side shim outside the runtime (site code subscribes, then hands the chamber a finished subscription) | No new capability | Moves subscribe and unsubscribe out of the seal, so consent and ordering are the site's job. Weakens the "nothing crosses unmediated" thesis. Not a parity answer for `sendPushSubscription` itself |
| C | Run the subscribe in the chamber with a faked page | None | Not feasible: page-only APIs and push state cannot be faked honestly |

**Recommendation: A**, in its smallest form.

Minimum shape (proposal, not frozen):

- **Request and grant:** one optional manifest entry (a "page subscription" grant), default-deny,
  host-granted, never widened by the chamber.
- **Operation:** one async call taking only the public VAPID key as a string and returning
  data-only: either `{ ok: true, subscription }` (endpoint plus the two keys as strings) or
  `{ ok: false, reason }`, where `reason` is a closed set mirroring the five E-27 outcomes plus a
  subscribe-failure reason. No functions, no `PushSubscription` objects, no DOM crossing. The
  capability **reads** existing browser permission; it never requests it, matching Alloy.
- **Three separate gates, not one:** (1) *app consent* in the Airlock consent vector (denied or
  pending gives a distinct reason and no browser call); (2) *pre-existing browser permission*
  (`Notification.permission`, read only; not granted gives the E-27 reason); (3) *browser-specific
  activation* needed for the actual `subscribe` call (user activation or similar), which is
  **unproven** and may differ by browser. No owner gate on a permission prompt is needed because
  none is made.
- **Unsubscribe:** the found-subscription-then-unsubscribe recovery path changes real state. It is
  excluded from the minimum grant until a grant and scope analysis says whether it is a separate
  grant, tied to the same origin and registration, or left to the page.
- **Seal:** the submission of the subscription to Adobe is still an ordinary egress request
  through the existing seal and endpoint ceiling, so it needs no new seal rule.
- **Ordering:** the call's answer joins the same bridge queue as results, so it is ordered under
  ADR-0066.
- **Out of runtime:** the service worker click and push listeners, the site's worker file, and
  real push-service delivery.

## Count gate (spec 071-01): stock outcomes versus assumptions

Classification only. No current-build proof is claimed and nothing here recommends approval.

**Already-defined stock Push outcomes (these are the membership; the design below does not change
them):**

- SR-18: `sendPushSubscription` submits the subscription (shape flagged "page capability").
- SR-33.1 to SR-33.3: `pushNotifications` config (`vapidPublicKey`, `appId`, `trackingDatasetId`).
  The register counts the three distinct observable uses.
- E-26: unconfigured rejection.
- E-27: five preconditions, one outcome each (no service-worker support, no push support,
  permission not granted, no registration, no VAPID key).
- E-28.1 to E-28.5: defined stock branches of the subscribe-failure path (parent E-28 is retired and
  not counted); proof class RT, unexecuted:
  - E-28.1: subscribe fails, no existing subscription: the subscribe error rejects.
  - E-28.2: subscribe fails, a subscription exists, `unsubscribe()` returns false: the subscribe
    error rejects.
  - E-28.3: subscribe fails, `unsubscribe()` returns true, the retry succeeds: resolves with
    endpoint and keys.
  - E-28.4: the retry also fails: the retry's own error rejects (not the first error); one
    parameterized case, no ID per pass.
  - E-28.5: `getSubscription()` or `unsubscribe()` itself rejects: that rejection propagates.
- E-29: tracking call with a missing config field, one message naming the field.
- S-10: subscription details cached.

**Mechanism assumptions (do not add or remove members):** the page-subscription capability, its
result shape, the three gates, the stock-to-capability route, and the unsubscribe grant. These
decide how an outcome is delivered, not whether it exists.

**Count status:** E-28 is no longer an open count unit; FT-3 defines E-28.1 to E-28.5 above. The
unsubscribe path remains a real state change; its authority and grant hold is unchanged and it is
not authorized for execution.

**Smallest safe proof classes (documented, not run):** SR-18, SR-33, E-27, E-29 and S-10 are
assert-class against a fake page-API provider and fake edge; E-28.1 to E-28.5 are recovery-path
checks (RT, unexecuted) with no attempt-count assertion; real permission, subscription, delivery and the stock-to-capability route
stay live-only or unproven.

## Not proven (stays open)

- Whether host entry and EDS adapter forward the `pushNotifications` block (the shared T-CFG proof).
- Whether stock Alloy can reach the capability at all (no verified route; see above).
- Whether `subscribe` needs browser-specific activation when called on behalf of a worker-
  originated request; real browsers only.
- Grant and scope rules for unsubscribe.
- Where subscription state is cached (S-10): chamber storage grant versus page IndexedDB, and what
  consent withdrawal does to a cached subscription.
- Multi-chamber behavior and `dispose` while a subscribe call is pending.
- The Adobe-side response and real push delivery (live-only; A-12).
- Whether `contracts/` freezing rules treat a new optional manifest entry as additive.

## One synthetic proof plan (no live side effects)

Run later by the coordinator only; not executed here. In the existing replay rig, with a **fake**
page-subscription provider injected on the main thread (no real `Notification`, `PushManager` or
service worker, workers blocked as `rig/chamber-capture.mjs:851` already does) and a fake edge.
This proves the **capability contract and the Airlock side only**. It does not prove stock Alloy
reaches the capability; a fake-page-API shim route would be a separate, unproven step:

1. **Shape:** fake provider returns a canned subscription with fake keys; an Airlock-side
   test caller submits the corresponding request to the fake edge through the seal. P1 still
   needs the stock command routed to the capability.
2. **Preconditions:** the fake provider returns each of the five reasons in turn; each rejects with its
   own distinct message (E-27, P2).
3. **Recovery path:** in the fake provider, check that an absent subscription or a false
   unsubscribe result surfaces that invocation's subscribe error. Check successful
   unsubscribe separately, with a subsequent invocation that succeeds or independently fails.
   Do not assert an attempt count or grant real unsubscribe.
4. **Consent and permission:** consent denied and pending give the consent reason and the fake
   provider is never called; fake permission "default" or "denied" gives the E-27 permission reason
   and no request is made (P3).
5. **Ordering and unconfigured:** the answer arrives in bridge order relative to a result; the
   unconfigured rejection (E-26) is reused from the B6 test, not duplicated.
6. **Missing tracking field:** a config block with a field removed gives the E-29 message.

The tracking path in the service worker (P4) stays an out-of-runtime rig test.

## Handoff to the coordinator

Needs an ADR (new main-thread capability, shared contract) that also settles how unmodified Alloy
reaches it and the unsubscribe grant, before implementation. No slice should claim PUSH-01 parity
until that ADR is accepted, a stock-to-capability route is verified, and the live-only pieces are
proven.
