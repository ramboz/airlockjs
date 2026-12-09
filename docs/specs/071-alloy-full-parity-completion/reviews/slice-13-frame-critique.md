---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: frame-critique
verdict: needs-changes
reviewer: independent fresh reviewer (coordinator-run), attempt 2
reviewed_at: 2026-12-09T18:01:00Z
prompt_source: review.py frame-critique; 071-13-frame-review-prompt-2.md
---

# 071-13 formal frame critique, attempt 2 (C2+C3): SR-09 empty emission, same-handle replay, snapshot fan-out

Pass: frame critique (before implementation, adversarial), scoped as a correction review of failed attempt 1. Reviewer: fresh and independent; no prior discussion used.
Target: `/Users/ramboz/Projects/misc/airlock/.worktrees/vigilant-invention` @ `0a5753dc163f95b17800956ff5a7c8a5c2bafa2e` (clean tree; merge-base with intended published base `0d398cc703b0dd54740325f60af0e6a91c29b4af`, not `main`).
Read order: I read the revised slice `docs/specs/071-alloy-full-parity-completion/slice-13-sr09-empty-emission-replay.md:1-111` first. After that I read the prior verdict `c2-c3-formal-frame.md`, the coordinator adjudication `c2-c3-replay-scheduling-adjudication.md`, the frame `071-13-empty-emission-replay-frame.md` (§0 CORRECTION v2 and §0-§2) and the formal prompt `071-13-frame-review-prompt-2.md`.
Indexed source (Scout, `ensure_fresh` verified_current via tracked manifest, `indexed_through` = `0a5753dc`, `since_satisfied`): `adapters/eds/index.js:1540-1562,1612-1617,1944,1955-1985,2416,2495-2515,2560-2585`; `adapters/eds/personalization-render.js:89-107` (`createDeliveryTracker`); `connectors/alloy/connector.js:365-386`; `core/wrapped-sdk-host.js:725-750`; `test/eds-boot-alloy.test.js:45-62,2063-2300` (R1-R4, the 071-11 characterization at :2151-2164, Z1-Z8 at :2215-2288).
Stock: exact retained custody `ft1-intake/alloy-src` at `a175b806b3573d0c758ad6c8316c25f648500b56` (checked with `git rev-parse HEAD`). Narrow native reads only: `packages/core/src/core/injectExecuteCommand.js:55-120`, `components/RulesEngine/createSubscribeRulesetItems.js:125-155`, `utils/createSubscription.js:15-20,50-76`, plus a grep for `emissionCondition` (RulesEngine never overrides the default always-true condition). No other version was used.

Evidence limits: Scout graph catch-up is pending (`graph_repair_pending`, 771 paths, waiting for memory), so Scout impact, call-graph and affected-test analyses are **unknown**, not negative. Peer review was unavailable, so it is also **unknown**. I did no native repo searches and no whole-file source reads; the slice, frame, prompt and verdict docs were read as the artifacts under review. I made no repo edits and ran no tests, build, SDK, browser, live call, download or push.

```
VERDICT: needs-changes

REASONING:
The corrected design survives my strongest attack. The load-bearing assumption is that deferring activation
and replay together by one microtask, with the unsubscribe closure still returned synchronously and fan-out
running over an active snapshot, removes C1's in-pass traversal without stack recursion or a stale-off leak.
That assumption is now grounded in the stock public path: `injectExecuteCommand.js:61-77` runs `command.run`
inside `configurePromise.then`, and `:100-115` wraps it in `new Promise`. The residual endless chain is the
same as stock's and is settled by coordinator adjudication. The exposed assumption is in the red-witness
frame instead: the per-title table claims discrimination that, for the craft witness A13 and for A8/A9, is
either unpinned or false at the C1 head. That is a cheap, docs-only correction to make before red. It needs
no design change and no new policy.

SPECIFIC ISSUES:
- Assumption: "the per-title red table discriminates C1 from the fix, including the craft witness
  (A13: 'FAIL (base counts k+1 in one pass)')". This fails in three concrete places:
  (1) A13 total counts are identical in both designs. With self-limit k, C1's live Set
  (`adapters/eds/index.js:1971`) visits each re-added subscriber in the same pass, giving k+1 calls and
  one survivor. The fix gives 1 in-pass call plus k deferred replays, which is also k+1 calls and one
  survivor. Every existing emission helper drains all microtasks through `setTimeout(r, 0)`
  (`test/eds-boot-alloy.test.js:2082,2211`). So an A13 that uses those helpers and asserts "exact counts"
  plus "one active subscriber" PASSES at the C1 head. The only discriminator is timing: the count must be
  read synchronously right after `w.emit(...)` returns, before any await. There it is 1 versus k+1. After
  that, the test can drain step by step with resolved-promise awaits, checking per-step counts and then the
  total. The slice must pin that checkpoint. Without it, the one test that witnesses the craft blocker is
  not discriminating, and C1's publication route is unproven.
  (2) A8 ("marker-only batch never reaches onDecisions or the renderer", listed FAIL) passes at the C1 head.
  With a subscriber present, `null.items` throws inside the async `deliver` (`index.js:1554` ->
  `:1974`) before the decision loop. The rejection is swallowed by `createDeliveryTracker`
  (`personalization-render.js:89-107`, `.catch(() => {})`), so onDecisions and the renderer stay
  untouched. Without a subscriber, the marker is skipped by `:1557`, and onDecisions is gated on
  `propositions.length` (`:1965`). Either relabel A8 as a guard, or give it a positive
  `{ propositions: [] }` subscriber assertion so it fails for the right reason.
  (3) A9 ("`[]` and view-only batches neither clear the cache nor call", listed pass/guard) cannot observe
  cache retention without a late-subscriber replay, and that replay FAILS at the C1 head. Split A9 into a
  guard (no call) and a FAIL sub-case (an earlier emission still replays after a `[]` or view-only
  batch). Otherwise AC3's "cache untouched" goes unwitnessed.
  Downstream: the slice says the coordinator witnesses red against a pre-recorded exact table. As written,
  the red receipt either diverges from the table (A8) or shows a craft witness that is green-capable at
  base (A13). Fix all three in the table before red.
- Secondary (evidence invariant consistency, docs-only): "Evidence invariants" says R1-R4 and Z bytes are
  identical "except the one named inversion", while Tests names a three-part change to the live-set test:
  (a) the inversion, (b) an awaited-activation setup, and (c) a split added-check. Restate the invariant
  as that named three-part change to `test/eds-boot-alloy.test.js:2151-2164` only. Also drop the
  conditional "Z7 and Z8 are labeled guard pins ... if the labels are not already present": both titles
  already carry "adapter guard:" (`:2276,:2283`), and any relabel would break Z byte-identity.
```

## Required edges checked (all survive)

- Null-content marker on the existing channel: `redirectDecision` guards `d.content` (`index.js:1551`), ruleset entries `continue` before any `content` use (`:1557`), and the host passes `m.decisions` through unvalidated (`wrapped-sdk-host.js:744-745`). The connector change is confined to `connector.js:378-379`. Nothing new crosses the airlock.
- Per-handle latest cache: no initial replay (stock `createSubscribeRulesetItems` emit-before-refresh no-op); refresh replaces the closure with the last array (`:142-153`); emission condition is always true (`createSubscription.js:18`), so stock delivers `{propositions: []}` too. Wholesale replacement before fan-out matches stock.
- Activation and replay are deferred together, and the sync unsubscribe API is unchanged. Stock `run` does `subscriptions.add` then `emitPropositions(id)` synchronously, but only inside the deferred `command.run` (`:131-137`; `injectExecuteCommand.js:61-77,100-115`). Deferring replay alone would double-deliver an intervening live emission, and the slice rules that out explicitly. Pending unsubscribe cancellation is an Airlock extension (stock callers cannot unsubscribe before `run` resolves). It is fine and tested by guard A4.
- Snapshot over active subscribers: stock `emit` iterates `Object.values(subscriptions)` and calls entries without re-checking (`createSubscription.js:55-62`). A removed subscriber is still called in that pass, and an added one is never in the same pass (stock adds asynchronously). The slice matches.
- Reentrant subscribe: called only after return, once (A11, with an explicit "no same-pass call" checkpoint). The closure is assigned before replay (A3).
- Finite re-arm: no in-pass loop (snapshot), no stack recursion (each replay starts on a fresh microtask stack), no stale-off leak (the closure is returned before activation). One subscriber is retained. The hard re-subscribe ceiling makes the test independent of timeouts. That matters because a microtask-starved loop also blocks vitest's timer-based timeout.
- Stock termination bar: the stock chain is pure promise continuations (`configurePromise.then`, `new Promise`, `.then`). An unconditional re-arm is therefore an endless microtask chain in stock as well. Airlock's chain is equivalent, not worse. This is settled by `c2-c3-replay-scheduling-adjudication.md` (known residual, not a finding).
- Historical pin scope: (b) is genuinely forced. In the current test at `:2155-2158`, three subscribers are registered and `w.emit` delivers synchronously (`RecordingWorker.emit`, `:60`). Under the fix, all three would still be pending, and "first"'s replay would cancel "later"'s activation, keeping `not.toContain("later")` true for the wrong reason. Awaiting activation first is the correct, scoped change.
- R1-R4, Z1-Z8 and the page-contract tests stay byte-identical and should stay green. Each one registers and then calls `w.emit` synchronously with no await in between, so each emission lands while the subscriber is pending, and each subscriber gets exactly one activation replay of that emission (see the note below).

## Notes (non-blocking)

1. Coverage drift: after the fix, R1-R4, Z1-Z8 and the page-contract tests exercise the activation-replay path, not live fan-out, because subscription precedes a synchronous `w.emit` without an await. They pass byte-identical, and the shared notify path keeps filtering and grouping covered. Live fan-out of grouped, filtered payloads is witnessed only by A7, A11-A13 and the revised characterization test. State this in the slice so "unchanged" is not read as "still witnessing live fan-out". Optionally, have one A-case await activation and then assert R1-style grouping in a live pass.
2. A5's discrimination depends on `w.emit` -> host `caps.decisions.deliver` -> `rulesetItems` running synchronously. The chain is synchronous at `wrapped-sdk-host.js:744-745`, `index.js:1613-1614`, and `deliver`'s body before its first await (`:1554`). The worker-listener -> host `onMessage` hop was not traced (the graph is pending). Confirm it at the red witness: A5 must assert zero calls synchronously after `w.emit` returns.
3. Disclosure precision (Craft bar): say plainly that an endless microtask chain starves the event loop (no rendering or input) exactly as stock's does. Then the combined craft review reads the literal unconditional pattern as stock parity, not as "removed". The slice's own claim is scoped correctly to the in-pass traversal. This only makes the user-visible consequence explicit.
4. Activation-time replay sits outside `personalization.track`, so the redirect navigation gate (`index.js:2392-2396`) does not wait for replays. That is harmless (replays are page callbacks, not egress), but worth one line in the reconciliation.
5. C1 (`c695c3d8`) must not publish alone. The slice's publication hold, combined reconciliation and guarded fast-forward gates stay correct.
