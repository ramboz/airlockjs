---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: frame-critique
verdict: needs-changes
reviewer: independent fresh reviewer (coordinator-run)
reviewed_at: 2026-12-09T17:49:57Z
prompt_source: review.py frame-critique; 071-13-frame-review-prompt.md
---

# 071-13 formal frame critique (C2+C3): SR-09 empty emission, same-handle replay, snapshot fan-out

Pass: frame-critique (pre-implementation, adversarial). Reviewer: fresh, independent; no prior discussion used.
Target: `/Users/ramboz/Projects/misc/airlock/.worktrees/vigilant-invention` @ `3007fe4a` (docs-only over C1 head `c695c3d8`). Intended published base `0d398cc703b0dd54740325f60af0e6a91c29b4af` (not `main`).
Read: DRAFT `docs/specs/071-alloy-full-parity-completion/slice-13-sr09-empty-emission-replay.md:1-77`, manifest `docs/delivery/campaign-manifest.md:18-105`, frame `071-13-empty-emission-replay-frame.md`, source edges via Scout (`connectors/alloy/connector.js:363-384`, `adapters/eds/index.js:1542-1558,1944,1962-1981,2416,2503-2508,2568-2580`, `core/wrapped-sdk-host.js:734-746`, `connectors/alloy/alloy-chamber.worker.js:172-173`, `test/eds-boot-alloy.test.js:2130-2164`, `docs/releases/adobe-compatibility.md:138-149`).
Stock: exact retained custody `ft1-intake/alloy-src` at `a175b806b3573d0c758ad6c8316c25f648500b56` (verified by `git rev-parse HEAD`), narrow native reads only: `packages/core/src/utils/createSubscription.js`, `packages/core/src/components/RulesEngine/createSubscribeRulesetItems.js`, `RulesEngine/index.js:66-140`, `RulesEngine/createApplyResponse.js`, `RulesEngine/createOnResponseHandler.js:20-49`, `core/injectExecuteCommand.js:24-115` (grep lines only). No other version used.

Evidence limits: Scout index verified current at `3007fe4a` (tracked manifest), but graph catch-up was pending (`graph_repair_pending`, 770 paths); Scout impact, call-graph and affected-test analyses are **unknown**, not negative. Peer review unavailable: **unknown**. No source/test/repo edits, no test/build/browser/SDK/live/download/push.

```
VERDICT: needs-changes

REASONING:
The single most exposed load-bearing assumption is that snapshot fan-out plus synchronous
registration replay "clears the 071-12 craft blocker" so C1 can ship with C2/C3 (slice Goal,
AC6: "the 071-12 craft case ... terminates with bounded, asserted call counts"). For the
literal craft pattern (a zero-survivor callback that does `off(); subscribe(missing filter, cb)`)
that is false: synchronous replay inside registration turns the old live-Set spin into unbounded
synchronous recursion with leaked live subscribers, and the frame's justification ("recurses in
stock too, `run` replays synchronously") misreads stock, whose page-facing subscribe goes through
an asynchronous command executor. The placement itself (null-content marker on the existing
`ruleset-items` channel, per-handle cache, snapshot fan-out) survives under existing law; the
frame needs its craft-resolution claim, stock claim and A8/A10 discriminators corrected before red.

SPECIFIC ISSUES:
- Assumption: "snapshot fan-out (with sync replay) makes the 071-12 craft case terminate with
  bounded call counts, as stock does" — wrong for the literal pattern. Trace under the proposed
  design: fan-out calls cb (its `off` is the sub1 closure) -> `off()` removes sub1 ->
  `subscribe(missing)` adds sub2 and, because the cache was replaced before delivery, synchronously
  replays `{propositions: []}` to cb BEFORE returning -> cb's `off` is still the stale sub1
  closure (the `off = subscribe(...)` assignment has not completed), so nothing is removed ->
  `subscribe` adds sub3 and replays -> ... until RangeError. Unwinding then assigns closures, but
  sub2..subD (~stack depth, thousands) stay registered. On the next emission the snapshot calls
  each of them (removed-mid-pass entries are still called, by design), and each recurses again,
  so registrations grow multiplicatively per emission and `sink-threw` diagnostics flood. Stock
  does not do this: `createSubscribeRulesetItems.js:131-137` replays synchronously only relative to
  its own `run`, but the page's `alloy("subscribeRulesetItems")` is dispatched through
  `injectExecuteCommand.js:61-77` (`configurePromise.then(... command.run(...))`, wrapped in
  `new Promise` at :100-115), so a re-subscribe from inside a callback is deferred, never stack-
  recursive; stock's literal pattern is an unbounded async chain with one live subscriber at a time
  (it does not terminate either). Airlock's synchronous closure return (contract held as C5) is
  what makes the recursion synchronous. Downstream: the final combined craft review will meet the
  same pattern it blocked, now as overflow + subscriber leak, after red/fix are spent; C1 stays
  unpublishable. Required before red: (a) correct frame §4.4 / D2 and slice AC6 to state the
  literal-pattern outcome honestly (non-terminating in stock via async chain; in Airlock, bounded
  only by stack overflow, with leaked subscribers) and restrict "terminates with bounded counts"
  to a self-limiting re-arm; (b) put that bar in front of the craft concern explicitly as a
  coordinator adjudication (is "no in-pass spin; pathological unconditional re-arm is caller
  error, as in stock" acceptable?) rather than claiming the blocker is cleared. If the craft bar
  requires the literal pattern to terminate without leak, the only routes are an invented guard
  (depth or reentrancy suppression) or deferred replay (which reproduces stock's hang) — i.e. a
  policy choice the slice currently says it does not make; record it, do not slip it into the fix.
- Secondary (test frame, load-bearing for the red witness): call counts cannot distinguish old
  live-Set iteration from snapshot+replay. For a finite self-re-arm of k, C1's live Set visits the
  added subscriber in the same pass with the same payload (k+1 calls); the new design produces the
  same k+1 calls by nested replay. Likewise A8 "reentrant subscribe gets exactly one call": the
  existing pin (`test/eds-boot-alloy.test.js:2155,2160`, `added` called) already passes at C1.
  Only the removed-mid-pass inversion (`:2159`) and pre-emission replay cases are count-
  discriminating. A10/A8 must assert the structural difference: the callback is invoked
  synchronously inside the `subscribeRulesetItems` call (e.g. a flag set around the call, or the
  call recorded before the closure is returned) and not by a later iteration of the pass. The
  re-arm callback must self-limit (stop re-subscribing at a small k) AND carry a hard ceiling that
  stops re-subscribing (not merely throws, since throws are swallowed and diagnosed) at e.g. 20
  total calls, then assert exact counts; a synchronous infinite loop cannot be interrupted by a
  test timeout, so without this the red run at the C1 head can hang instead of failing. Record the
  expected per-title red table with A8/A10 as discriminating by the in-registration assertion.
```

## Architecture placement adjudication (under existing law)

No concrete accepted-law conflict found for the coordinator-selected shape.

- Marker on the existing channel: the chamber `deliver` posts `{type:"decisions", decisions}` unchanged (`alloy-chamber.worker.js:173`); the host passes `m.decisions` to `caps.decisions.deliver` without shape validation (`wrapped-sdk-host.js:744-745`); the adapter partitions on `channel === "ruleset-items"` and `continue`s those entries before any `content` use (`index.js:1553-1557`); `redirectDecision` guards `d.content` (`:1551`). A `content: null` ruleset entry therefore needs no new message type, capability, bridge or contract. One chamber callback produces one `deliver` call, so "a ruleset batch = one stock emission" holds by construction.
- Empty emissions are real and faithfully observable in the chamber: stock refreshes on every query-bearing response (`createOnResponseHandler.js:34-46` -> `createApplyResponse.js:31` -> `RulesEngine/index.js:71-72`) and on `evaluateRulesets`, and `emit` calls every subscriber with the preprocessed result even when empty (`createSubscription.js:18,55-62`). Non-query responses never refresh, matching AC3 (no ruleset entry leaves cache untouched). Stock's chamber-side preprocessor already drops zero-item propositions, so the marker also covers "all propositions had no items"; that matches what a filter-free page subscriber sees in stock.
- Per-handle same-page cache: internal closure state, no storage, no public shape; precedent exists for per-handle same-page memory (071-08). Manifest `:96,:102` admits this as adapter-local; the connector edit is limited to `connector.js:378-379`.
- C4/C5 remain held; no parity acceptance (304 required, 0 accepted). Nothing here needs a new capability/API/ADR, so no retirement is triggered.

## Notes (non-blocking)

1. Consent (D5): the project's own same-page memory precedent drops held click data on revocation (`docs/releases/adobe-compatibility.md:143-144`). That data is egress-bound; the ruleset cache is already-delivered page data that replay never sends, and stock has no purge (`createSubscribeRulesetItems.js:142-153`). Not a conflict, but A15 should cite this distinction so the asymmetry reads as reasoned, not overlooked.
2. Snapshot vs stock: stock `emit` has no try/catch (a throwing callback aborts the stock pass); Airlock keeps per-callback isolation. Existing deviation, fine; state it in the deviation log so "as stock" claims in AC6/AC7 are not over-read.
3. Dispose inside a callback "stops the rest of the pass" is an Airlock addition (stock has no dispose); fine as terminal-disposal semantics, but test it as Airlock behavior, not stock parity.
4. Replay to a subscriber added mid-pass uses the already-replaced cache; confirm in the fix that the cache is replaced before the snapshot loop (the slice says so) so a mid-pass registrant sees the current emission, not the prior one.
5. DRAFT frontmatter says `frame_review: false` (`slice-13...md:3`) while the slice gates on a formal frame PASS (`:69`). Set it to `true` for consistency.
6. Inversion scope is coherent: at `test/eds-boot-alloy.test.js:2159` only `not.toContain("later")` flips; `:2160` (`added` called) and `:2161-2163` hold under both designs. C1 Z and R1-R4 byte-identity is plausible but not verified here (no tests read beyond `:2130-2164`).
7. Unknowns: Scout graph/impact/affected-tests (graph catch-up pending), peer review (unavailable).
