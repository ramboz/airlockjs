---
status: ready
frame_review: false
dependencies: [071-35, 071-51]
last_verified: 2026-12-18
---

## Slice 071-129 — OD-C57-1 pin: `advertising` reaches the connector's Alloy `sendEvent` call

**Goal:** Pin, with a test and no product change, that a page `advertising` option on `alloy("sendEvent", …)` already reaches the connector's call to Alloy's `sendEvent`, unchanged. No acceptance row. No count change.

**Plain summary.** The owner granted OD-C57-1 on the belief that the `advertising` option was dropped on its way to Alloy. It is not. The page bridge does not consume it, so it rides along with the other unknown options, and the chamber connector copies those onto the call. This slice adds the test that shows it, so the option cannot be lost by accident later. Stock Alloy decides whether a value is valid; this repo forwards it as given.

**Decision record.** OD-C57-1 granted 2026-12-17. Its premise (option dropped) was wrong: the 071-129 pin shows the option reaches the connector's Alloy `sendEvent` call via `unknownOptions`. That pinned 2.31.1 accepts it is a source reading, not a run. The grant is not used: assertions 1 and 2 pass on base, so the Tier A fallback did not fire. Recorded in [lightweight-decisions](../../decisions/lightweight-decisions.md).

### Route on base

- `cloneUnknownOptions` (`adapters/eds/alloy-bridge.js`) filters on `CONSUMED_OPTIONS`; `advertising` is not in it, so it rides `params.unknownOptions` as a structured clone.
- `toDescriptor` (`adapters/eds/index.js`) strips only `datasetId` and `edgeConfigOverrides`.
- The connector (`connectors/alloy/connector.js`) copies each `unknownOptions` key that is not in `UNKNOWN_OPTION_BLOCKED` onto the options. `advertising` is not blocked.

### Acceptance criteria

1. **Valid values, both segments.** `{ handleAdvertisingData: "auto" | "wait" | "disabled" }` deep-equals the page value in the worker event message's `params.unknownOptions.advertising` (and is not the page's object) and in the capturing Alloy fake's `sendEvent` `options.advertising`.
2. **Invalid shapes are forwarded.** `{ handleAdvertisingData: "bogus" }` and `"x"` reach both places as given. This repo adds no validation; stock's validator rejects them.
3. **Generic push is not a sendEvent option.** A `push` with a top-level `advertising` keeps it as a plain param and sets no `unknownOptions`; the connector given `params.advertising` without `unknownOptions` hands Alloy options with no `advertising`.
4. **No traffic, no response.** `fetch` throws and is asserted never called; the Worker is a protocol stub that builds no request and serves no body. No fixture.
5. **No product change, no count change.** `STOCK_OPTION_KEYS` and every string the options-writer and hook-drop mutants match are untouched; the acceptance map and every count site are unchanged.
6. **Fresh review.** The head carries `Jig-Spec: 071-129`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

The pin is green on base (the 071-120 precedent for no-product-change slices), so the brief's RED step is the recorded mutation, run on the committed test and reverted each time:

- `"advertising"` added to `CONSUMED_OPTIONS` in `adapters/eds/alloy-bridge.js`: the host-segment R129-1/2 and R129-3 tests fail (2 failed, 4 passed).
- `"advertising"` added to `UNKNOWN_OPTION_BLOCKED` in `connectors/alloy/connector.js`: the chamber-segment R129-1/2 and R129-3 tests fail (2 failed, 4 passed).

Test: `test/adobe-071-129-advertising-forward.test.js` (node only). That pinned Alloy 2.31.1 accepts `advertising` is a source reading, not a run; the real-SDK claim is not made here.
