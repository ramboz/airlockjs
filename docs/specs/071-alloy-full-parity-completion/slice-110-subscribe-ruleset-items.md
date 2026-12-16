---
status: in-progress
frame_review: false
dependencies: [071-56, 071-112]
last_verified: 2026-12-16
---

## Slice 071-110 — subscribeRulesetItems on recorded responses (SR-09.1 to SR-09.6)

**Goal:** Try the six rows of `subscribeRulesetItems` (SR-09) on stock Alloy 2.31.1 against the real chamber, both served recorded `s1-base` bytes by the ADR-0073 sink. Rows count only where the evidence shows both arms equal; the rest stay open with a pinning test. Tier A: no product change.

**Plain summary.** The three rows whose behavior shows with the recording that exists are accepted: the unsubscribe function (SR-09.2), the replay of the last emission to a late subscriber (SR-09.4), and a subscriber that fires with only the default boot (SR-09.6). Grouping, filtering and timing (SR-09.1, SR-09.3, SR-09.5) cannot be told apart on an empty emission, so they stay open. These rows are owned by a differential item (CMD-12); they count under owner decision OD-3 = (b), sha256 e11d2cdb…, because they meet the 071-56 replay conditions: pinned stock bundle, recorded real-tag request, zero outbound, no synthetic response.

### Acceptance criteria

1. **SR-09.2 accepted.** The command resolves exactly `{ unsubscribe }`; calling it, twice, stops delivery to that subscriber only; equal on both arms.
2. **SR-09.4 accepted.** A subscriber registered after an emission is called once at registration with the last emission; one registered before any emission is not called; equal on both arms.
3. **SR-09.6 accepted.** With only the default boot (no personalization or `onDecisions` wiring) a subscriber is called on a page-view send, as on stock.
4. **SR-09.1, SR-09.3, SR-09.5 stay open.** Each is pinned by a test titled `NOT accepted`: the recording carries no ruleset item, so grouping, filters and the collect helper request are not observable, and only the order against the send promise is.
5. **Replay conditions.** Every request of both arms is answered from the recorded `s1-base` bytes by the sink; a refusal fails the run; zero outbound; no stub response under `test/fixtures/adobe-capture`.
6. **Counts.** 85 of 304 accepted (82 plus 3), 114 open, 105 de-scoped; 85 of 199 in scope.
7. **No product change, no live run, no new recording.**

### Development note

RED at the commit that adds `test/adobe-071-110-subscribe-ruleset-items.test.js` and claims the rows in the map before the slice is registered (the map checker fails). GREEN registers the slice in the map checker and the offline replay run, adds the review draft and counts. The guarded evidence run records `sink-ledger-071-110.json`.
