---
status: DONE
frame_review: true
dependencies: [071-12, 071-11, 064-20]
last_verified: 2026-12-09
owner_review: false  # owner skipped the personal trial of 071-13 (artifact sr09-owner-trial-disposition.json, sha256 b12a1c68729f20378ad84e8da06b67d32cf97b95b35535db7d7dc4c5edc51889, a faithful ask_user summary, not a native event export); not an acceptance or review waiver
---

## Slice 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out

**Goal:** Let an empty Alloy ruleset emission reach page subscribers as `{ propositions: [] }`, replay the latest emission to a subscriber that registers later on the same boot handle, and fan out over a snapshot of subscribers, as pinned Alloy 2.31.1 does. Registration activation and its replay run together, atomically, in one microtask after `subscribeRulesetItems` returns, as the stock public command path does. Together with the snapshot this removes the 071-12 craft blocker, which was an in-pass unbounded traversal: with the live `Set`, a zero-survivor callback that does `off(); subscribe(missing filter)` is revisited in the same pass. It does not make an arbitrary callback stop (see Craft bar). This changes only an internal representation (one marker entry on the existing `ruleset-items` channel and a per-handle cache inside the adapter). It adds no bridge, message type, capability, public API, argument, return shape, option or storage, and claims no parity.

**Admission:** campaign manifest `:94` (existing-route correction under the bounded shared-core rule). The admission row `shared-gap-sr09-empty-replay` is part of this slice's pre-red docs commit. This is an ordinary correction within existing law, not an owner-policy decision. Stop on any need for a new bridge, public shape or architecture decision.

**Blocked:** no longer. The earlier stop at the three-result rule (history in Status at the stop frontier) was resolved by the owner's one bounded exception; the repair and its independent reviews passed (see Repair outcome and review). Remaining holds are listed in that section.

**Publication hold:** 071-12's fix `c695c3d8` is correct but its craft review returned NEEDS-CHANGES (`reviews/slice-12-craft.md`). It must not be published alone. 071-13 is the route that resolves the blocker; 071-12 and 071-13 are reviewed on the final source against the published base `0d398cc7` and reconciled together.

**Prospective supersession (not a rewrite):** closed 071-11 stays unedited. 071-13 supersedes going forward (1) 071-11 deviation 4 only for `content === null`, where a null entry is now the empty marker, and (2) the live-`Set` reentrancy characterization, which moves to a snapshot (one intentional inversion in the existing pin; see Tests). 071-12 AC5 and AC8 live-`Set` text is superseded the same way and is reconciled in the combined reconciliation. 071-11 AC2 preservation was already superseded by 071-12.

**Evidence** (pinned stock `a175b806b3573d0c758ad6c8316c25f648500b56`, exact files only; no other version used):

- `utils/createSubscription.js:18,55-75`: `emit` iterates an `Object.values` snapshot; `emitOne` skips ids no longer registered; no try/catch. A callback removed mid-pass but already in the snapshot is still called.
- `components/RulesEngine/createSubscribeRulesetItems.js:40` no-op before any refresh (no initial replay); `:131-137` add then `emitOne` replay, synchronous only inside that function's own `run`; `:142-153` each refresh replaces the stored emission with the last array. The returned `[result, collectEvent]` pair (second argument) is C5 and stays held.
- `core/injectExecuteCommand.js:61-77` dispatches `command.run` inside `configurePromise.then(...)`, and `:100-115` wraps public command execution in a `new Promise`. So public stock registration and its replay are asynchronous, and a re-subscribe from inside a callback is deferred, never stack-recursive. The earlier frame and screen inferred public synchrony from the internal function; that is corrected here (formal frame attempt 1, `reviews/slice-13-frame-critique.md`, NEEDS-CHANGES, preserved).
- Airlock base: `connectors/alloy/connector.js:371-383` (`:379` drops empty emissions); worker and host pass `decisions` through unchanged; `adapters/eds/index.js` `deliver` partition (`:1553-1558`), `rulesetItems` (`:1970`), `subscribeRulesetItems` (`:2504`), `dispose` (`:2568`). Only `wireAlloyDecisions` consumes `caps.decisions`.
- Frame: `071-13-empty-emission-replay-frame.md` (coordinator-reviewed). Craft verdict: `reviews/slice-12-craft.md`. Adjudication: coordinator `c2-c3-adjudication.md`.

**Design:**

- Connector: when the chamber callback gets `result.propositions` as an array of length 0, deliver exactly one entry `{ scope: null, content: null, channel: "ruleset-items" }`. Non-empty results are unchanged. A missing or non-array result is still dropped.
- Adapter `deliver`: a ruleset emission is the non-null contents of the ruleset-channel entries (markers removed). A marker-only batch is the empty emission. A batch with no ruleset-channel entry leaves cache and subscribers untouched. Only `content === null` is a marker. Content `undefined` on a ruleset-channel entry is invalid boundary input: it is diagnosed through the existing diagnose route and that batch is rejected before the cache is replaced or any subscriber is called, so the new replay can never store or deliver an `undefined` proposition. Existing preprocessing of `false`, `0` and `""` (`(proposition.items || [])`, zero survivors) is preserved unchanged; no blanket non-object rejection is added and those inputs are not a supported API. Malformed-array producer behavior is unchanged.
- Cache: per `bootAlloy` handle, `null` until the first emission, then the last emission array (possibly `[]`), replaced wholesale before delivery, stored as a shallow array copy (nested items stay shared, as in stock).
- Fan-out iterates `[...rulesetSubscribers]` over active subscribers only. A subscriber removed mid-pass is still called once in that pass (stock snapshot). A subscriber added mid-pass is not active yet, so it gets no same-pass call and only its own deferred activation replay.
- Registration (internal scheduling, a plain microtask, `Promise.resolve().then`): `subscribeRulesetItems` returns the synchronous unsubscribe closure immediately (C5 return shape unchanged). In ONE microtask (a single `Promise.resolve().then`, no second hop) the subscriber is activated (added to the active set) and, in that same job, if a cache exists, called once with the filtered latest emission at activation time (including `[]`). No cache means no call. Activation and replay are atomic, never split across hops and never replay alone. A split design needs a served-flag to avoid a double call and adds a hop stock does not have (stock adds and replays in the same `run`, `createSubscribeRulesetItems.js:131-137`): replay-only would let an intervening live emission call an already-registered subscriber and then replay the same emission again.
- Pending unsubscribe cancels activation (no call, nothing added). An unsubscribe after activation removes the active entry as before. The closure is assigned before any replay can run.
- Dispose is terminal: cancels pending activations, prevents replay, clears active subscribers and cache; later emissions and registrations are no-ops (registration returns a no-op closure), and a dispose inside a callback stops the rest of the pass.
- Replay and fan-out share one notify path, so envelopes, arrays and proposition copies are fresh per subscriber and the existing throw isolation and `sink-threw` diagnostic apply.

**Owned paths:** `connectors/alloy/connector.js` (chamber callback only); `adapters/eds/index.js` (`deliver` partition, `rulesetItems`, `subscribeRulesetItems`, `dispose`); `test/eds-boot-alloy.test.js` (new describe prefixed "SR-09", one intentional inversion); `test/alloy-connector.test.js` (new describe prefixed "SR-09"); docs: this slice, `spec.md`, board, reviews, `function-value-contract-options.md`, `gap-register.md`, `status.md`, `remaining-frontier.md`, `campaign-manifest.md`. Not owned: `core/`, the worker, the bridge, contracts, `adobe-b4-personalization.test.js` and every other control, tooling.

**Acceptance Criteria:**

1. Connector: a non-empty array result delivers the existing entries unchanged; an empty array delivers exactly one marker entry; a missing or non-array result delivers nothing; without the `decisions` capability there is no subscription and no throw.
2. Adapter: a marker-only batch calls each subscriber once with a one-argument `{ propositions: [] }` after the same filtering rules as 071-12, never reaches `onDecisions` or the renderer, and replaces the cache.
3. A batch with no ruleset-channel entry (`[]`, view-only, other) leaves cache and subscribers untouched.
4. No initial replay. `subscribeRulesetItems` returns its synchronous closure without calling the subscriber. If a cached emission exists, the subscriber is activated and called once, atomically in one microtask later (after the call has returned and the closure is assigned), with the latest emission at activation time filtered by its own filters (including `[]`). A live emission between registration and activation reaches the subscriber exactly once (the activation replay of the latest), never as live call plus duplicate replay. An emission queued behind the activation job (`subscribe(); Promise.resolve().then(() => emit(p2))`, cache holding p1) shows the activation replay of p1 first and then the live p2 (A21).
5. The latest emission replaces the earlier one, including empty over non-empty and the reverse. Nothing accumulates. A marker beside real entries is ignored.
6. Snapshot fan-out over active subscribers: a subscriber registered during a pass gets no same-pass call and exactly one deferred replay of the latest; a subscriber removed mid-pass is still called in that pass and not on the next emission; a pending unsubscribe cancels activation. The 071-12 craft pattern (`off(); subscribe(missing filter)` in a zero-survivor callback) is not revisited in the same pass, produces no stack recursion and no stale-`off` leak, and a finite self-limiting re-arm gives exact asserted call counts and leaves one active subscriber. See Craft bar.
7. Fresh per-subscriber envelopes and arrays in fan-out and replay. Throw isolation holds, with one `sink-threw` per throwing callback (replay included), and registration still returns its closure when the replay callback throws.
8. Dispose edges: terminal, idempotent, cancels pending activation, stops the rest of a pass, post-dispose registration and emission are no-ops, handles are isolated from each other (dispose semantics are Airlock behavior, not stock parity).
9. Consent and egress: replay adds no worker message, fetch or event. Replay of already-delivered data across a consent transition is tested and documented; no purge-on-denial policy is added. The asymmetry is deliberate: the 071-08 same-page memory drops held click data on revocation because that data is egress-bound (`docs/releases/adobe-compatibility.md:143-144`), whereas the ruleset cache is page data already delivered, never sent anywhere by replay, and stock has no purge (`createSubscribeRulesetItems.js:142-153`).
10. Unchanged: all 071-12 Z assertions, R1-R4 and other pins, the no-personalization silent no-op, `onDecisions` exclusion, one-argument callback, the sync closure return, `[]` filters meaning no filter (C4), `Promise<{unsubscribe}>` and the second `collectEvent` argument (C5). No parity or acceptance claim: 304 required, 0 accepted. The gated `adobe-b4-personalization` control is unmodified and unrun; its subscribe-after-boot flow may now see a replayed emission (reasoned, not run).

**Craft bar (coordinator adjudication `c2-c3-replay-scheduling-adjudication.md`; internal scheduling correction, not an owner-policy ask).** The fix removes C1's in-pass unbounded live-`Set` traversal and introduces no synchronous recursive replay, stale unsubscribe closure, subscriber accumulation or diagnostic flooding. It bounds retained subscriptions without silently capping legitimate ones. It does NOT claim that an arbitrary callback that unconditionally re-subscribes terminates: in pinned stock that pattern is an endless chain of asynchronous commands (`injectExecuteCommand.js:61-77`), and here it is an endless chain of microtasks, each started by the caller. No depth guard, timeout or suppression policy is added. A caller-created infinite command chain is disclosed, not fixed: an endless microtask chain starves the event loop (no rendering or input) and freezes the page exactly as stock's endless promise chain does, so the literal unconditional pattern is stock parity, not "removed". Activation replays run outside `personalization.track`, so the redirect navigation gate does not wait for them; harmless, since replays are page callbacks and not egress (note for the reconciliation).

**Tests** (real configured adapter and fake worker, SDK-free; `onDecisions` wired in every new boot, with a comment saying why). Microtasks are flushed through the existing test seam (awaiting a resolved promise); timers are used only for negative or finite-total assertions. The `tick` helper comment must say that `await tick()` advances more than one turn (async wrapper), and no test depends on an exact per-await count. Witness selectors for both red and green:

- `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js -t "SR-09"`
- `AIRLOCK_REAL_CHROMIUM= npm test -- test/alloy-connector.test.js -t "SR-09"`

Every re-arm test is finite and self-limiting, with a hard resubscribe ceiling that stops re-subscribing (a throw would be swallowed and diagnosed), so red at the C1 head fails instead of hanging.

Two groups, kept separate. Activation-replay cases (emit first, then subscribe, then flush) never remove or add during a pass. Active-snapshot cases flush the pending activation BEFORE emitting, otherwise a cached emission plus separate activation replays would not exercise the snapshot at all (removing a pending subscriber legitimately cancels its activation).

Connector K1-K4 map to AC1 (K2 is the only expected red).

Adapter (expected outcome at the C1 head `c695c3d8`; the receipt records the actual table):

| Test | AC | Red |
|---|---|---|
| A1 no initial replay: subscribe with no cache, flush, no call | 4 | pass (guard) |
| A2 emit then subscribe: zero calls when `subscribe` returns, one call with latest after flush | 4 | FAIL |
| A3 the closure is assigned before the replay callback runs (callback can call it) | 4 | FAIL |
| A4 subscribe then unsubscribe before activation: no call after flush | 6 | pass (guard) |
| A5 subscribe, live emission before activation: assert zero calls synchronously right after `w.emit(...)` returns (before any await; the chain fakeworker `emit` -> host `caps.decisions.deliver` -> `rulesetItems` is synchronous up to `deliver`'s first await, to be confirmed at the red witness, not assumed), then exactly one (latest) after flush | 4 | FAIL (base calls at emit) |
| A6 latest replaces earlier (E1, E2, subscribe, flush: one call, E2) | 5 | FAIL |
| A7 marker after non-empty: an active subscriber gets `{propositions: []}`, a later subscriber replays `[]` | 2, 5 | FAIL |
| A8a marker-only batch never reaches `onDecisions` or the renderer (at C1 this passes because the `null.items` rejection is swallowed, so it is a guard, not a witness) | 2 | pass (guard) |
| A8b marker-only batch after a non-empty emission: an active (awaited) subscriber gets one `{propositions: []}` | 2 | FAIL |
| A9a `[]` and view-only batches call no subscriber | 3 | pass (guard) |
| A9b an earlier emission, then a `[]` or view-only batch, then a late subscriber: it still replays the earlier emission (cache untouched) | 3 | FAIL |
| A10 marker beside real entries is ignored | 5 | FAIL |
| A11 reentrant subscribe in an active pass: no same-pass call, one deferred replay of the latest | 6 | FAIL (base calls same pass) |
| A12 unsubscribe mid-pass (active, awaited before emit): removed one still called, not on the next emission | 6 | FAIL |
| A13 finite re-arm (`off(); subscribe(missing filter)`, self-limit k, hard ceiling), awaited activation before the emit. The discriminator is timing: read the in-pass call count synchronously right after `w.emit(...)` returns, before any await: exactly 1 at the fix, LIMIT = 5 at C1 (live `Set`: the self-limit fires up to LIMIT calls in the pass). Then drain with the timer helper and assert only the finite eventual total (LIMIT = 5) and one active subscriber (a later emission calls it once). There is NO per-await step assertion: how many turns an `await tick()` advances is an incidental detail of the async helper, not stock authority. After the timer drain both designs show the same eventual counts, so those only guard the finite outcome, and the immediate count is the sole discriminator | 6 | FAIL (in-pass count k+1 at base) |
| A14 zero-survivor replay with both filters missing | 4 | FAIL |
| A15 fresh envelope and arrays per replay; mutation does not poison the cache | 7 | FAIL |
| A16 throwing replay callback: one `sink-threw`, closure still usable | 7 | FAIL |
| A17 handle isolation (two boots, separate caches) | 8 | FAIL |
| A18 dispose: pending activation cancelled (pass, guard); post-dispose registration/emission no-ops (pass, guard); dispose inside a callback stops the pass (FAIL) | 8 | mixed, recorded per sub-case |
| A19 consent transition: replay of already-delivered data still happens, no purge | 9 | FAIL |
| A20 replay adds no worker message and no fetch (asserted together with a positive replay) | 9 | FAIL |
| A21 queued emission after subscribe: cache holds p1, then `subscribe(cb); Promise.resolve().then(() => emitSync(p2))`. Atomic activation+replay runs first, so `cb` sees p1 and then p2 (two calls, in that order). A split design with a served-flag shows only p2 | 4 | FAIL at C1 (no replay) |
| A22 `content: undefined` on a ruleset-channel entry: the batch is diagnosed through the existing diagnose route (a new diagnostic through the existing route; none at base) and rejected before cache replacement; no subscriber gets `{propositions: []}`, `onDecisions` and the renderer are untouched, and the cache is untouched (an earlier p1 emission still replays to a late subscriber, and that replay is p1, not `undefined`). Split checks: the no-valid-callback check passes at C1 (guard); the diagnostic and the late-subscriber replay checks are new behavior and are not C1 passes, since C1 has no replay. `false`, `0`, `""` are not asserted (legacy preprocessing preserved) | 2, 5 | no-valid-callback guard passes at C1; replay and diagnostic checks FAIL at `f0ab1095` (and C1) |

The historical 071-11 characterization test "live-set reentrancy (later removal, self-unsubscribe, add during fan-out)" is changed prospectively in the red commit, in this named scope only: (a) `expect(calls).not.toContain("later")` becomes `toContain("later")`; (b) its setup first awaits pending activation before emitting, so the pass runs over active subscribers; (c) its single "added during fan-out" check is split into "no same-pass call" and "one deferred replay after flush". This is a stated setup change forced by the new scheduling, not a weakening of any assertion about unchanged behavior. Every other assertion in it, every 071-12 Z assertion (Z7 and Z8 already carry the "adapter guard:" titles, so no relabel and no byte change) and R1-R4 stay byte-identical. After the fix, R1-R4, Z1-Z8 and the page-contract tests subscribe and then emit synchronously, so they exercise the activation-replay path, not live fan-out. They stay byte-identical and green, and the shared notify path keeps filtering and grouping covered, but "unchanged" must not be read as witnessing live fan-out: that is witnessed by A7, A8b, A11-A13 and the revised characterization test (and optionally one A-case that awaits activation and asserts R1-style grouping live). The slice records the exact per-title red table before the red commit is witnessed.

Companions: both test files whole, then `test/eds-boot-onetrust.test.js`. Never run `test/adobe-b4-personalization.test.js`; never set `AIRLOCK_REAL_CHROMIUM=1`. No SDK, browser, download or live call.

**Evidence invariants (checked by the coordinator):**

- Red is a test-only commit: `git diff <c1-head>..<red> -- adapters/ connectors/ core/` is empty.
- Hash the whole test files at red; `git diff <red>..<fix> -- test/` is empty.
- The product fix touches only the owned paths and sites above.
- Corrective epoch: `git diff f0ab1095..<red2> -- adapters/ connectors/ core/` is empty; the only test changes are the revised A13, its `tick` comment and new A21/A22 (and none of R1-R4, Z, the three pin changes or other A/K cases). `git diff <red2>..<fix2> -- test/` is empty.
- The R1-R4 block and the 071-12 Z block bytes are identical at base, red and fix. The only existing-test change is the named three-part change to the 071-11 live-set characterization test (inversion, awaited-activation setup, split added-check) in `test/eds-boot-alloy.test.js` (about `:2151-2164`), and nothing else.

**Gates:** independent frame PASS (formal, before red); explicit red-only authorization; coordinator witnesses red; separate fix authorization; coordinator validation; independent compliance and craft on the FINAL source scoped to published base `0d398cc7`; combined reconciliation with 071-12; coordinator-owned guarded fast-forward to `vendor-adobe`. No push, PR, force or main sync from this session.

### Corrective test epoch (after compliance at `f0ab1095`)

Attempt 1 of the fix, `f0ab1095` (preserved, never rewritten), split activation and replay across two microtasks with a served-flag, and used a falsy-content marker filter. Fresh compliance (`reviews/slice-13-compliance.md`: 071-12 PASS, 071-13 NEEDS-CHANGES) found both off the frame. Coordinator disposition: fix to the approved atomic +1 activation and replay and exact `content === null`; do not redefine the frame to fit the cadence. The cause of the first deviation was a self-authored test error: A13 asserted one step per `await tick()`, but `tick` is an async wrapper that advances two turns, so the frozen red could only pass with two hops. That is not stock authority and not an independent-control change. The correction is a new test-only epoch on top of `f0ab1095`, in its own red commit, after a formal frame re-pass:

- A13: drop the per-await step assertions, keep the synchronous in-pass count (1 vs k+1), the finite eventual total and the single active subscriber. Fix the `tick` comment.
- Add A21 (queued emission after subscribe) and A22 (`undefined` content only).
- Everything else stays byte-identical: R1-R4, 071-12 Z, the three named pin changes and all other A cases and K cases.
- Expected result of the new epoch against `f0ab1095`: A21 and the replay/diagnostic parts of A22 FAIL; revised A13 passes (it no longer encodes the cadence); all else as before. Against the atomic fix all pass. A13 revised still fails at C1 on the in-pass count. The exact table is recorded before the red is witnessed.
- Product correction (later, separately authorized): activation and replay in one microtask, exact `=== null` marker with diagnosing and rejecting `undefined` content before any cache write (`false`/`0`/`""` preprocessing preserved), and removal of the source comment that attributes the two-hop design to stock.

### Deviation log

- Frame attempt 1 (`3007fe4a`) assumed public stock registration replays synchronously and that snapshot plus synchronous replay would terminate the 071-12 craft pattern. Formal review (NEEDS-CHANGES, preserved in `reviews/slice-13-frame-critique.md`, commit `db0a9371`) showed stock registers through an asynchronous command executor, and that synchronous replay would cause stack recursion with leaked subscribers. Corrected here by deferring activation and replay together.
- Fix attempt 1 (`f0ab1095`) deviated twice: replay a hop after activation with a served-flag (AC4 and Design say atomic), and falsy content treated as the marker (Design says `=== null`). Neither is accepted. The first came from the A13 cadence error above; the second is an implementation slip. Both are corrected by the epoch above, and `f0ab1095` and its compliance envelope are kept.
- Red `cd19fab7` carried a self-authored A13 cadence assertion; `d0f9b64f` corrected it and added A21/A22 (disclosed above). Fix attempt 2 `106c86a4` made activation and replay atomic and the marker exact `null`; compliance then found A19 vacuous, producer `[null]` aliasing the marker and weak renderer assertions.
- Owner-approved single exception (summary record, not a reset): red `c769c43f` (A19 rewire, A23-A25, K5/K6, additive renderer negatives, file-wide delegating renderer mock) and connector-only fix `6541248c` (a `null` element of a non-empty array crosses as `content: undefined`, so the adapter's existing route diagnoses and rejects the batch before any cache write). This supersedes 071-11 deviation 4 only for `content === null`. No adapter or renderer behavior change in the repair.
- Accounting: the original rule was three consecutive non-improving attempts on one issue; the earlier stop counted three related review gates, a stricter coordinator judgment. History kept (see the addendum in Repair outcome and review).
- Retained difference: stock `emit` has no try/catch; Airlock keeps per-callback isolation. Dispose semantics are Airlock behavior, not stock parity.
- Heading dates corrected at `4f0bd608`: "Bounded repair epoch", "Wiring answers" and "Repair outcome and review" were first written as 2026-12-10, a date after the host date. They now read 2026-12-09, the actual date. Only those three headings changed; review timestamps and recorded envelopes were not touched. This entry was added after the `bfa708f6` recheck asked for the disclosure.

### Status at the stop frontier (docs-only, 2026-12-09)

*Historical snapshot at `106c86a4` and the `7b9b4310` stop. It is superseded by "Repair outcome and review" below: the slice was REVIEWED at `6541248c` (now DONE). Statements here such as "not reviewed" and "craft has not run" describe that earlier point only.*

Final source `106c86a4` (fix attempt 2, `adapters/eds/index.js` only; tests identical to red `d0f9b64f`, whole-file hashes `test/eds-boot-alloy.test.js` `483495d4...`, `test/alloy-connector.test.js` `b79c5c8b...`). Coordinator validation: 49 SR-09 and 209 combined tests passing, plus scoped lint, build, spec lint and board. Validated checkpoint, unpublished.

Fresh final compliance (`reviews/slice-13-compliance.md`, replaces the earlier record in place): 071-12 PASS, 071-13 NEEDS-CHANGES. The atomic activation and replay and the exact `content === null` marker match the frame. Findings, recorded as received:

- A19 (High): the boot has no consent vector, so no consent change happens and the "across a consent transition" part of AC9 is untested. A purge-on-denial added later would not be caught.
- Producer `[null]` (Medium, deviation): a null element in a producer array is dropped as if it were the marker, and `[null]` alone becomes an empty emission that replaces the cache. Base threw on `null.items`. This contradicts the design line that malformed-array producer behavior is unchanged. Record as a deviation or diagnose null elements in the connector.
- A8a and A22 (Medium): they check `onDecisions` but not the renderer, although AC2 and the A22 row mention it. Low risk because ruleset entries `continue` before any render call.
- Notes: activation replays run outside `personalization.track`; the test title at about `:2151` still says "live-set"; an endless re-subscribe chain has no guard, as in stock (disclosed, not fixed); the b4 control was neither changed nor run, so any replay it sees is reasoned.

Attempt accounting (coordinator, no docs reset): the original rule is three consecutive non-improving attempts on the same issue. The earlier stop here counted three related review gates (source `f0ab1095`, frame 4, final `106c86a4` marker finding), which was a stricter coordinator judgment than that rule, and it is kept as history (see the dated addendum in Repair outcome and review). No further cycles or budget are implied beyond the one owner exception. This slice is not reviewed, not reconciled and not done. Craft review has not run on `106c86a4`. 304 required, 0 accepted.

### Reconciliation sweep

Completed as preparation on 2026-12-09, for the fresh reconciliation review, together with 071-12.

| Surface | Disposition |
|---|---|
| 071-12 AC5/AC8 live-`Set`, AC8 C2 and C3 lines, AC7 `connector.js:379` statement | Superseded prospectively by this slice; 071-12 text not rewritten (see its deviation log). |
| Slice ACs, test plan, A-table | Updated: A13 and A21/A22 corrections, A19 rewire, A23-A25, K5/K6 recorded in the corrective and repair epochs. |
| Delivery docs (manifest rows 32, 33 and `:102`, status, remaining-frontier) | Updated: both slices REVIEWED at `6541248c`, reconciliation and publication pending at sweep time, holds unchanged; reconciliation later passed at `6033f982` and both are DONE. |
| Options note (`function-value-contract-options.md`) | Updated: SR-09 grouping and lifetime bullets now record zero-survivor callback, empty marker, same-handle replay and snapshot fan-out as source facts (071-12/13), not acceptance claims. |
| Campaign gap register (`docs/delivery/gap-register.md`) | Updated: SR-09.1 and SR-09.4 carry dated source-fact notes, no acceptance credit, 304 / 0 unchanged. An earlier sweep named `slice-01-gap-register.md`, which holds no SR-09 row; that was the wrong file (reconciliation finding at `4f0bd608`). |
| Push-subscription options note | No-op: it does not cover SR-09. |
| Inbox, refinement-todo, architecture, conventions, glossary, learnings | No-op: no new term, convention, ADR or deferred decision. No new policy. |
| Closed 071-11 record | Untouched. 071-11 deviation 4 (null-content) is superseded for `content === null` only. |
| Coverage / memory-sync helpers | Run: nothing new to record. |
| Review evidence | Compliance and craft PASS at `6541248c`; earlier records carried verbatim in the review files. Reviewers were UNINDEXED and had no git; coordinator custody artifact closes the R1-R4 / Z byte-identity gap. Graph, impact and affected-test analyses are unknown, not negative. |
| Carried, not fixed | The craft nits and limits listed in "Repair outcome and review": loose diagnostic-count checks, A25 without a `renderSpy` assertion, `rulesetDisposed` duplicate, A13 comment naming review history, replay outside `personalization.track`, endless caller chains, `redirectDecision` on ruleset content, Z1-Z6 replay-vs-live. Shared nested item objects are intentional and stock-retained. |
| Deferred / held | C4 explicit `[]`, C5 public API shape, 304 required / 0 accepted, the adobe-b4 control (neither changed nor run, any replay it sees is reasoned), live and stock comparison. |
| Test-authority errors, disclosed | A13 per-await cadence (self-authored, not an independent-control change); A19 vacuous consent wiring (self-authored test gap, not a runtime bug); producer `[null]` aliasing the marker (design gap fixed by the connector-only change). Failed reds `cd19fab7` -> `d0f9b64f` correction and attempt `f0ab1095` are preserved. |
| New test seam | File-wide delegating mock of `personalization-render.js` (behavior-preserving; the spec's named fallback file was not needed). |

### Docs reconciliation corrections (2026-12-09)

Both docs reconciliation passes failed and stay on record in `reviews/slice-12-reconciliation.md` and `reviews/slice-13-reconciliation.md`: `4f0bd608` (NEEDS-CHANGES), then the one authorized recheck at `bfa708f6` (NEEDS-CHANGES), stopped at `430c4f7c`. The owner then approved one more documentation-only correction by a fresh writer and one independent recheck (summary sha256 `a47a2ab3448535a97a710e7d33985cac47e6e42ad661caed3b5ae9f8435e300e`, a faithful summary, not a native event export, not a reset). That correction fixes the `bfa708f6` findings: `status.md:70` no longer counts explicit `[]` semantics (C4) as implemented (only truly empty producer emissions are); the manifest no longer lists shared item objects as held; the options note no longer calls stock-retained sharing a remaining difference; the SR-09.1 status cell in `docs/delivery/gap-register.md` is back to its single original text; the 071-13 heading-date correction is disclosed in its deviation log. Product and test bytes are unchanged from `6541248c`. That one recheck passed for both slices at `6033f982` (2026-12-09; envelope recorded in the reconciliation reviews above the failed ones), and both slices moved to RECONCILED and then DONE. C4, C5 and 304 required / 0 accepted unchanged.

## Frame attempt 4 disposition (docs-only)

Corrective frame at `ff7380e4` returned NEEDS-CHANGES: A13 and A21 sound, A22's premise wrong (C1 preprocessing uses `(proposition.items || [])`, so only `undefined` throws; `false`/`0`/`""` give zero survivors; C1 has no cache replay). A22 is narrowed accordingly; no new validation policy. Attempt accounting, no reset for docs: source failures 1 (`f0ab1095`); consecutive unsatisfactory timing/marker gate results 2 (compliance, frame 4). The next formal frame is the last gate try before the three-consecutive stop. Full disposition: coordinator `c2-c3-frame4-disposition.md`.

## Bounded repair epoch (docs and preparation only, 2026-12-09)

**Provenance.** The owner approved one bounded exception through a native ask_user. Artifact `sr09-additional-bounded-repair-approval.json`, sha256 `f99812cf207fe8a1df7558eb0a26f2637986fecab1c9735a7c08a716565ed4a9`, a faithful summary record and not a native event export. It allows one repair and one independent review pass. It does not reset the three-result count. If the pass fails, the lane stops again and nothing is published. The `7b9b4310` stopped state and every earlier attempt stay on record.

**Owner trial.** The owner separately chose to skip the personal trial of 071-13 (artifact `sr09-owner-trial-disposition.json`, sha256 `b12a1c68729f20378ad84e8da06b67d32cf97b95b35535db7d7dc4c5edc51889`, also a faithful summary). Recorded as `owner_review: false`. The skip covers only the trial. Automated checks, independent review, parity acceptance, live acceptance and every other hold stay in force.

**Self-authored gaps.** A19 never changed consent because its boot sets `consentHold: false` with no vector, so `consentRef` is null and `applyVector` returns early. The connector turns a null array entry into `{ scope: null, content: null }`, which is the empty marker. Both are gaps in my own test and design work, not changes to an independent control.

### Facts read from the source at `106c86a4`

- Consent: `consentRef` is `{}` for a default boot, a copy of the vector for `consent: {...}`, and null only for `consentHold: false` without a vector (`adapters/eds/index.js:1807`). Existing tests boot with `consent: { analytics_storage: "granted" }` and call `handle.setConsent({ analytics_storage: "denied" })` (`test/eds-boot-alloy.test.js:1733-1735`).
- Renderer: `wireAlloyDecisions` hits `continue` for ruleset-channel entries before any `renderer.render` call (`index.js:1562`). The renderer is created inside boot, so the test seam is its observable effect. A non-ruleset decision with no reserved placement reaches `renderer.render` and then the existing `no reserved placement` diagnostic (`index.js:1572-1580`). Ruleset and marker entries produce no such diagnostic.
- Connector: the callback at `connectors/alloy/connector.js:371-385` maps each array entry to `{ scope: (p && p.scope) || null, content: p }`. The connector has no per-entry diagnose route (its only diagnostics are `unknown-handle`). The adapter already diagnoses and rejects a batch containing `content === undefined` before the cache write (`index.js:1553-1558`).
- Scout: queried through `scout-list_repositories`, `scout-investigate_expand` and `scout-keyword_search` on this worktree (index `indexed@cd19fab`, catch-up pending, freshness unverified). Exact ranges were read with `investigate_expand` and cross-checked against the worktree files at HEAD. Graph analyses (call graph, references, affected tests) were not run and stay unknown, not negative. An earlier note here that Scout was "not queried" was my omission, not an unavailability.

### Proposed owned changes

1. `connectors/alloy/connector.js`, callback only: for a non-empty array, map a `null` element to `content: undefined` (for example `content: p === null ? undefined : p`). An empty array still sends the single marker. Valid and empty behavior is unchanged. A null entry now takes the adapter's existing `undefined` route: one diagnostic through the existing diagnose route, the whole batch rejected, and the cache and subscribers untouched. That matches base, where `[null]` and `[null, p]` also failed the whole batch (the `null.items` throw). No new validation, contract or public shape.
2. `test/eds-boot-alloy.test.js`: A19 gets consent wiring only (boot with `consent: { analytics_storage: "granted" }` and `consentHold: undefined`, then a real granted-to-denied `setConsent`). Its assertions stay. Add renderer controls and null-producer cases below. No other existing assertion changes, and A13, A21, A22, R1-R4 and the C1 Z block stay byte-identical.
3. `test/alloy-connector.test.js`: add K5 and K6 without touching K1-K4.
4. No renderer behavior change. No production edit outside the connector callback.

### Wiring answers (Scout reads, 2026-12-09)

**A24/A25 seam (connector callback to adapter, no hand translation).** The real chain is: chamber `caps.decisions.deliver = (decisions) => post("decisions", { decisions })` (`connectors/alloy/alloy-chamber.worker.js:172-173`), then the host's `m.type === "decisions"` branch calls `caps.decisions.deliver(m.decisions)` (`core/wrapped-sdk-host.js:734-746`), then the adapter's `caps.decisions.deliver` runs `deliver` (`adapters/eds/index.js:1616-1621`, `1542`). The existing fake worker `emit({ type: "decisions", decisions })` replaces only the first hop. For A24/A25 the test builds the real `createAlloyConnector({...baseConfig, alloy: fakeAlloy})`, where `fakeAlloy` records the `callback` passed to `subscribeRulesetItems` (the pattern already used by K1-K4 at `test/alloy-connector.test.js:519-529`), and calls `connector.init({ decisions: { deliver: (d) => w.emit({ type: "decisions", decisions: d }) } })`. Then the test fires `callback({ propositions: [null] })` on the real connector callback (`connector.js:377-383`). The connector produces the entries, the fake worker emits them to the real host, and the configured adapter handles them. The test never writes `content: undefined` itself. The real `postMessage` structured-clones the payload, which keeps an `undefined` property and a `null` value, so the shapes match. K5/K6 stay connector-only and assert the entries handed to `deliver`.

**A23 renderer proof.** The renderer is created inside boot (`adapters/eds/index.js:1918`) and is not reachable from outside, and a diagnostic alone only proves the code after `renderer.render`. The proof is a call count on the real renderer: the file mocks `../adapters/eds/personalization-render.js` with a delegating wrapper (`importOriginal`, `createPropositionRenderer` returns the real renderer with `render` wrapped in a `vi.fn` that calls through). Behavior is identical and the spy list is reset in `beforeEach`. Positive control: a non-ruleset decision with no reserved placement (default `renderDecisions` true) reaches `renderer.render([content])` (`index.js:1572`), so the spy counts 1, and the existing `no reserved placement` diagnostic follows (`index.js:1580`, already asserted at `test/eds-boot-alloy.test.js:917`). Negative: A8a (marker-only), A22 (`undefined` content), the marker beside real entries and a plain ruleset batch each add `expect(renderSpy).not.toHaveBeenCalled()`, because ruleset entries hit `continue` before any render call (`index.js:1562`). These are additive assertions on the existing cases. If the file-wide delegating mock proves intrusive, the fallback is the same mock in a new small file that replays the same four batches; I would say so before red.

**A19 consent transition.** The configured boot is `consent: { analytics_storage: "granted" }` with `consentHold: undefined` (as at `test/eds-boot-alloy.test.js:1733-1735`), so `consentRef` is a live object and `applyVector` runs (`index.js:1807`, `1825-1830`). The observable effects are (a) the chamber receives `{ type: "setConsent", consent }` through `host.setConsent` (`core/wrapped-sdk-host.js:883-884`, same assertion style as `test/eds-boot-alloy.test.js:537-539`), and (b) the handle's `getState()` has no consent vector (its keys are phases, writeBacks, mainDispatch, summary, ready, fatal, held, overridden, ceilingHeld, consentHeld, cookie/storage holds and controls, `core/wrapped-sdk-host.js:914-931`), so there is no consent state to read back from it. The test asserts the posted message carries the denied vector, and asserts `getState().consentHeld` is unchanged by the transition (no purge side effect). It does not claim a consent read-back that the state does not expose.

### Red and guard table against `106c86a4`

| Case | Check | Expected at `106c86a4` |
|---|---|---|
| A19 (rewired) | configured consent, p1 delivered, `setConsent` to denied, the denied `setConsent` message is posted, `consentHeld` unchanged, a late subscriber gets p1 once | PASS (guard now meaningful; fails only if a purge-on-denial existed) |
| A23 positive | non-ruleset decision reaches the real `renderer.render` once (spy 1) and yields `no reserved placement` | PASS (control) |
| A23 negative (A8a, A22, marker beside entries, plain ruleset batch) | render spy count 0, no `onDecisions` | PASS (guard) |
| K5 `fire({ propositions: [null] })` via the real connector | the entry handed to `deliver` has `content: undefined`, not `null` | FAIL (delivers `content: null`) |
| K6 `fire({ propositions: [null, p] })` | same for the null entry, and `p` unchanged | FAIL |
| A24 through connector, adapter and fake worker, `[null]` after delivered p1 | one new diagnostic through the existing route, live subscriber gets no `{ propositions: [] }`, a late subscriber still gets `[p1]` | FAIL (empty emission replaces the cache) |
| A25 same path, `[null, p2]` after p1 | same outcome, p2 not delivered | FAIL |
| True empty `[]` (K2, A8b) | unchanged | PASS |

If the renderer positive control cannot be observed through the delegating mock, I report that before the red commit and use the fallback above, without dropping the control.

### Expected after the repair

All rows pass, plus the 49 existing SR-09 cases, with test bytes frozen after red. Coordinator owns the meaningful red and green, and one fresh independent review. Product edit stays unauthorized until a red-only authorization and a witnessed red.

## Repair outcome and review (2026-12-09)

**Outcome.** The one owner-approved bounded repair ran to its end. Red `c769c43f` (tests only; hashes `test/eds-boot-alloy.test.js` `63053061b4bf4b0ed6cb2356808dc31ee90e0aacdb813e5f2466f9d2f75592e8`, `test/alloy-connector.test.js` `8a21b589086249367b1881621a7d98c5a996d28146b2708d310b703b59a35825`) was witnessed by the coordinator at exactly 4 intended failures (K5, K6, A24, A25), 50 pass, 150 skipped, with no fixture error. Production bytes `106c86a4..c769c43f` are empty. Source fix `6541248c` changes only `connectors/alloy/connector.js` (a `null` element of a non-empty array crosses as `content: undefined`; an empty array still sends the marker). Tests are byte-identical `c769c43f..6541248c`. Coordinator validation at `6541248c`: 54 SR-09 and 214 combined tests pass, plus scoped lint, build, spec lint, board and diff checks (log sha256 `c449408de5403fd2aed815ff7173222bf93da60e8141a73007dc0ce70348c858`).

**Independent reviews at `6541248c`** (scoped to the published base `0d398cc7`; full envelopes in `reviews/slice-13-compliance.md` and `reviews/slice-13-craft.md`, which carry the earlier records verbatim): compliance PASS for 071-13 (and 071-12), combined craft PASS for both, with the C1 runaway explicitly resolved. The three repair targets are real tests now: A19 makes a granted-to-denied transition and asserts the posted `setConsent`; A23 proves the real renderer through a delegating spy; A24/A25 and K5/K6 run the real connector callback. The reviewer had no Scout index (UNINDEXED), so graph and affected-test analyses are unknown, not negative.

**Non-blocking nits carried forward** (not fixed here; no source or test edit is authorized):
- A24/A25 and A22 check "a `decisions` diagnostic count went up" rather than the rejection reason and `dropped` disposition; the live-not-called and late-replay checks discriminate on their own.
- A25 does not assert `renderSpy` is untouched (A23 and A24 do).
- `rulesetDisposed` duplicates the handle's `disposed` flag.
- Replay copies each proposition and its items list, but item objects (including `data`) are shared with the cache. This is intentional: it retains stock's nested-item sharing and is not a bug to fix.
- The A13 test comment names the earlier "C1 live Set" review finding (review history in a code comment).
- `redirectDecision` also inspects ruleset-channel content in a mixed batch; the connector never mixes channels, and the code predates this change (unverified without git by the reviewer).
- Activation replays run outside `personalization.track`, and an endless caller re-subscribe chain has no guard (stock creates endless async chains too); finite chains are tested in A13.
- Z1-Z6 now exercise the deferred replay, not live fan-out; live zero-survivor fan-out is witnessed through A7, A8b and A13.

**Custody.** The reviewers had no git. The coordinator separately extracted the four R1-R4 test bodies and the whole C1 zero-survivor describe from `c695c3d8` and `6541248c`: body bytes are identical (terminal inter-block whitespace excluded), and the whole-file test hashes equal `c769c43f`. Artifact `c2-c3-final-custody-6541248c.md` (sha256 see the coordinator files) carries the actual hashes and command identities. Net source and test patch `0d398cc7..6541248c` sha256 `73edb9042aa91734dd185f78f1e1d387317082991a8d23e7190919be5e534a7e`.

**Honest limits.** A19's earlier failure to change consent was a self-authored test gap, not a runtime consent bug. A19 does not read consent back because `getState` exposes no consent vector. The file-wide delegating mock of `personalization-render.js` is a new test seam, and the spec's named fallback (a separate small file) was not needed. Local red smoke runs and the earlier red/green attempts stay on record.

**Dated addendum (2026-12-09) on attempt accounting.** The recorded rule from the original mission is three consecutive non-improving attempts on the same issue. The stop at `7b9b4310` counted three related review gates (`f0ab1095`, frame 4, final `106c86a4`), which was a stricter coordinator judgment than that rule. All historical failures and counters stay as recorded. The owner then approved one bounded exception, which is not a reset, and its single repair plus review passed.

**State.** At this repair review both slices were REVIEWED. After the docs reconciliation PASS at `6033f982` (see "Docs reconciliation corrections") both are DONE as lifecycle records. Publication is coordinator-guarded and covers 071-12 and 071-13 together; the publication receipt is the verified remote commit. Holds unchanged: C4 explicit `[]` filter control conflict, C5 public API shape, 304 required, 0 accepted, no parity claim. The 071-12 owner-review answer stays unrecorded and is not inferred.
