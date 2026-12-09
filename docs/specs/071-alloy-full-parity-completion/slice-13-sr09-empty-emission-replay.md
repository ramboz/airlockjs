---
status: DRAFT
frame_review: false
dependencies: [071-12, 071-11, 064-20]
last_verified: 2026-12-09
claimed_by: alloy-zero-survivor-correction
---

## Slice 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out

**Goal:** Let an empty Alloy ruleset emission reach page subscribers as `{ propositions: [] }`, replay the latest emission to a subscriber that registers later on the same boot handle, and fan out over a snapshot of subscribers, as pinned Alloy 2.31.1 does. The snapshot also clears the craft blocker on 071-12: with the live `Set`, a zero-survivor callback that does `off(); subscribe(missing filter)` is revisited in the same pass and never stops. This changes only an internal representation (one marker entry on the existing `ruleset-items` channel and a per-handle cache inside the adapter). It adds no bridge, message type, capability, public API, argument, return shape, option or storage, and claims no parity.

**Admission:** campaign manifest `:94` (existing-route correction under the bounded shared-core rule). The admission row `shared-gap-sr09-empty-replay` is part of this slice's pre-red docs commit. This is an ordinary correction within existing law, not an owner-policy decision. Stop on any need for a new bridge, public shape or architecture decision.

**Publication hold:** 071-12's fix `c695c3d8` is correct but its craft review returned NEEDS-CHANGES (`reviews/slice-12-craft.md`). It must not be published alone. 071-13 is the route that resolves the blocker; 071-12 and 071-13 are reviewed on the final source against the published base `0d398cc7` and reconciled together.

**Prospective supersession (not a rewrite):** closed 071-11 stays unedited. 071-13 supersedes going forward (1) 071-11 deviation 4 only for `content === null`, where a null entry is now the empty marker, and (2) the live-`Set` reentrancy characterization, which moves to a snapshot (one intentional inversion in the existing pin; see Tests). 071-12 AC5 and AC8 live-`Set` text is superseded the same way and is reconciled in the combined reconciliation. 071-11 AC2 preservation was already superseded by 071-12.

**Evidence** (pinned stock `a175b806b3573d0c758ad6c8316c25f648500b56`, exact files only; no other version used):

- `utils/createSubscription.js:18,55-75`: `emit` iterates an `Object.values` snapshot; `emitOne` skips ids no longer registered; no try/catch. A callback removed mid-pass but already in the snapshot is still called.
- `components/RulesEngine/createSubscribeRulesetItems.js:40` no-op before any refresh (no initial replay); `:131-137` add then synchronous `emitOne` replay; `:142-153` each refresh replaces the stored emission with the last array. The returned `[result, collectEvent]` pair (second argument) is C5 and stays held.
- Airlock base: `connectors/alloy/connector.js:371-383` (`:379` drops empty emissions); worker and host pass `decisions` through unchanged; `adapters/eds/index.js` `deliver` partition (`:1553-1558`), `rulesetItems` (`:1970`), `subscribeRulesetItems` (`:2504`), `dispose` (`:2568`). Only `wireAlloyDecisions` consumes `caps.decisions`.
- Frame: `071-13-empty-emission-replay-frame.md` (coordinator-reviewed). Craft verdict: `reviews/slice-12-craft.md`. Adjudication: coordinator `c2-c3-adjudication.md`.

**Design:**

- Connector: when the chamber callback gets `result.propositions` as an array of length 0, deliver exactly one entry `{ scope: null, content: null, channel: "ruleset-items" }`. Non-empty results are unchanged. A missing or non-array result is still dropped.
- Adapter `deliver`: a ruleset emission is the non-null contents of the ruleset-channel entries (markers removed). A marker-only batch is the empty emission. A batch with no ruleset-channel entry leaves cache and subscribers untouched. Only `content === null` is a marker; other malformed content fails as at base.
- Cache: per `bootAlloy` handle, `null` until the first emission, then the last emission array (possibly `[]`), replaced wholesale before delivery, stored as a shallow array copy (nested items stay shared, as in stock).
- Fan-out iterates `[...rulesetSubscribers]`. A subscriber removed mid-pass is still called once in that pass (stock). A subscriber added mid-pass gets only its own registration replay.
- Registration: add, then synchronously replay the filtered cached emission (including `[]`) before returning the closure. No cache means no call.
- Dispose is terminal: clears subscribers and cache, later emissions and registrations are no-ops (registration returns a no-op closure), and a dispose inside a callback stops the rest of the pass.
- Replay and fan-out share one notify path, so envelopes, arrays and proposition copies are fresh per subscriber and the existing throw isolation and `sink-threw` diagnostic apply.

**Owned paths:** `connectors/alloy/connector.js` (chamber callback only); `adapters/eds/index.js` (`deliver` partition, `rulesetItems`, `subscribeRulesetItems`, `dispose`); `test/eds-boot-alloy.test.js` (new describe prefixed "SR-09", one intentional inversion); `test/alloy-connector.test.js` (new describe prefixed "SR-09"); docs: this slice, `spec.md`, board, reviews, `function-value-contract-options.md`, `gap-register.md`, `status.md`, `remaining-frontier.md`, `campaign-manifest.md`. Not owned: `core/`, the worker, the bridge, contracts, `adobe-b4-personalization.test.js` and every other control, tooling.

**Acceptance Criteria:**

1. Connector: a non-empty array result delivers the existing entries unchanged; an empty array delivers exactly one marker entry; a missing or non-array result delivers nothing; without the `decisions` capability there is no subscription and no throw.
2. Adapter: a marker-only batch calls each subscriber once with a one-argument `{ propositions: [] }` after the same filtering rules as 071-12, never reaches `onDecisions` or the renderer, and replaces the cache.
3. A batch with no ruleset-channel entry (`[]`, view-only, other) leaves cache and subscribers untouched.
4. No initial replay. A subscriber registered after an emission is called once, synchronously inside registration, with the latest emission filtered by its own filters (including `[]`).
5. The latest emission replaces the earlier one, including empty over non-empty and the reverse. Nothing accumulates. A marker beside real entries is ignored.
6. Snapshot fan-out: a reentrant subscribe gets exactly one call (its own replay); a subscriber removed mid-pass is still called in that pass and not on the next emission; the 071-12 craft case (`off(); subscribe(missing filter)` in a zero-survivor callback) terminates with bounded, asserted call counts.
7. Fresh per-subscriber envelopes and arrays in fan-out and replay. Throw isolation holds, with one `sink-threw` per throwing callback (replay included), and registration still returns its closure when the replay callback throws.
8. Dispose edges: terminal, idempotent, stops the rest of a pass, post-dispose registration and emission are no-ops, handles are isolated from each other.
9. Consent and egress: replay adds no worker message, fetch or event. Replay of already-delivered data across a consent transition is tested and documented; no purge-on-denial policy is added (stock has none).
10. Unchanged: all 071-12 Z assertions, R1-R4 and other pins, the no-personalization silent no-op, `onDecisions` exclusion, one-argument callback, the sync closure return, `[]` filters meaning no filter (C4), `Promise<{unsubscribe}>` and the second `collectEvent` argument (C5). No parity or acceptance claim: 304 required, 0 accepted. The gated `adobe-b4-personalization` control is unmodified and unrun; its subscribe-after-boot flow may now see a replayed emission (reasoned, not run).

**Tests** (real configured adapter and fake worker, SDK-free; `onDecisions` wired in every new boot, with a comment saying why). Witness selectors for both red and green:

- `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js -t "SR-09"`
- `AIRLOCK_REAL_CHROMIUM= npm test -- test/alloy-connector.test.js -t "SR-09"`

Connector K1-K4 map to AC1. Adapter A1-A16: no initial replay; pre-subscribe replay (sync, filtered, zero-survivor `[]`, both filters missing); latest replaces earlier; marker replaces non-empty; marker-only batch never reaches `onDecisions`; `[]` and view-only batches neither clear nor call; marker beside real entries; reentrant subscribe once; unsubscribe snapshot; bounded re-arm (self re-subscribe and missing-filter cases); fresh envelopes and an unpoisoned cache; throwing replay callback; handle isolation; dispose edges; consent transition replay without purge; replay adds no worker message and no fetch.

The single intentional inversion is in the 071-11 characterization test "live-set reentrancy (later removal, self-unsubscribe, add during fan-out)": `expect(calls).not.toContain("later")` becomes `toContain("later")`, with a title note. Every other assertion in it, every 071-12 Z assertion and R1-R4 stay byte-identical. Z7 and Z8 are labeled guard pins in the same red commit if the labels are not already present. The slice records the exact per-title red table before the red commit is witnessed.

Companions: both test files whole, then `test/eds-boot-onetrust.test.js`. Never run `test/adobe-b4-personalization.test.js`; never set `AIRLOCK_REAL_CHROMIUM=1`. No SDK, browser, download or live call.

**Evidence invariants (checked by the coordinator):**

- Red is a test-only commit: `git diff <c1-head>..<red> -- adapters/ connectors/ core/` is empty.
- Hash the whole test files at red; `git diff <red>..<fix> -- test/` is empty.
- The product fix touches only the owned paths and sites above.
- The R1-R4 block and the 071-12 Z block bytes are identical at base, red and fix, except the one named inversion.

**Gates:** independent frame PASS (formal, before red); explicit red-only authorization; coordinator witnesses red; separate fix authorization; coordinator validation; independent compliance and craft on the FINAL source scoped to published base `0d398cc7`; combined reconciliation with 071-12; coordinator-owned guarded fast-forward to `vendor-adobe`. No push, PR, force or main sync from this session.

### Deviation log

(none yet)

### Reconciliation sweep

(pending; filled at reconciliation, together with 071-12)
