---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: frame-critique
verdict: pass
reviewer: independent reviewer (coordinator-run), attempt 3
reviewed_at: 2026-12-09T18:05:46Z
prompt_source: 071-13-frame-review-prompt-3.md
---

# 071-13 formal frame critique, attempt 3 (C2+C3): SR-09 empty emission, same-handle replay, snapshot fan-out

Pass: frame critique (before implementation, adversarial). This is a narrow correction re-review of the docs-only fix to attempt 2's test table. Reviewer: fresh and independent; no prior discussion used beyond the cited artifacts.
Target: `/Users/ramboz/Projects/misc/airlock/.worktrees/vigilant-invention` @ `ae875eb83b9599c54ea83e4f6e6f1212c38fe33c`. Clean tree (0 porcelain lines). The intended published base is `0d398cc703b0dd54740325f60af0e6a91c29b4af`, not `main`. The source head is still `c695c3d8`.
Artifact: `docs/specs/071-alloy-full-parity-completion/slice-13-sr09-empty-emission-replay.md`, sha256 `6c60012abb94ffc6b77a8e1a72a33c024831fb5ab9ad46d5951097b5c6f53f0f` (matches the expected hash).
Read order: I read the current slice first, then the prior verdict `c2-c3-formal-frame-2.md` (attempt 2, NEEDS-CHANGES), then `git diff f117d039..ae875eb8`, which changes only this slice (+9/-7). The formal prompt was `071-13-frame-review-prompt-3.md`.
Indexed source: Scout `ensure_fresh(since=ae875eb8)` returned `verified_current` through the tracked manifest, with `indexed_through=ae875eb8` and `since_satisfied=true`. I read `test/eds-boot-alloy.test.js:40-70`, `core/wrapped-sdk-host.js:700-760` and `:831`, `adapters/eds/index.js:1540-1562,1605-1620,1791-1795,1955-1990`, and `adapters/eds/personalization-render.js:85-110`. I also used a Scout regex for the message-listener wiring.
Stock: I needed no new stock read. The design and stock grounding were already adjudicated and approved in attempt 2 at the exact pin `a175b806b3573d0c758ad6c8316c25f648500b56`.
Evidence limits: Scout graph catch-up is pending (`graph_repair_pending`, 771 paths, `graph_memory_deferred`), so Scout impact, call-graph and affected-test analyses are **unknown**, not negative. The A5 hop was traced by reading indexed source line by line, not by a call graph. Peer review is **unknown**. I made no repo edits and ran no tests, build, SDK, browser, live call, download or push. The only file I wrote is this artifact.

```
VERDICT: pass

REASONING:
The load-bearing assumption from attempt 2 was that the red table discriminates C1 from the fix. It now
holds. A13 reads the in-pass count synchronously right after `w.emit` (1 at the fix, k+1 at C1) and
explicitly bans the `setTimeout(r,0)` drains for that check. A8 and A9 are each split into a guard and a
FAIL case that fails for the right reason. The last open premise was A5's timing: whether the fake
`emit` reaches `rulesetItems` before `emit` returns. Indexed source shows the whole hop is synchronous,
so A5, A11 and A13 can discriminate at the sync checkpoint. The design is unchanged from the approved
attempt 2, and every attempt-2 note is closed in the slice.

SPECIFIC ISSUES:
- None blocking. The primary assumption, "the sync checkpoint right after `w.emit(...)` sees fan-out
  already done at C1", is grounded in indexed source (trace below). The slice correctly says the
  red witness must confirm it, not assume it.
```

## A5 delivery-hop timing: closed (indexed source, not inference)

The chain from the fake worker's `emit` to subscriber fan-out has no microtask or macrotask boundary. Every step is a plain call:

1. `RecordingWorker.emit(msg)` calls `for (const h of this.handlers.slice()) h({ data: msg })` synchronously (`test/eds-boot-alloy.test.js:60`). Handlers come from `addEventListener("message", fn)` (`:57`).
2. The adapter's chamber shim registers `worker.addEventListener("message", (e) => cb(e.data))` (`adapters/eds/index.js:1793`). The host wires `chamber.onMessage(handleMessage)` (`core/wrapped-sdk-host.js:831`).
3. `handleMessage` branches on `m.type === "decisions"` (`:734`) and calls `caps.decisions.deliver(m.decisions)` inside a sync try (`:744-745`).
4. `caps.decisions.deliver` calls `const run = deliver(decisions)` first, and only then `personalization.track(run)` (`index.js:1613-1616`). An `async` function body runs synchronously until its first `await`. Lines `:1543-1554` (`getContext`, `hasRedirect`, filter) contain no `await`, so `personalization.rulesetItems(...)` (`:1554`) runs before `deliver` returns.
5. `rulesetItems` iterates `rulesetSubscribers` and calls each callback synchronously (`index.js:1970-1979`).

So the delivery tracker does not run `rulesetItems`. `createDeliveryTracker.track` (`personalization-render.js:97-101`) only wraps the already-returned promise with `.catch(() => {})` after fan-out has finished. Its only timing role is swallowing the rejection (relevant to A8a, below). At C1, then, every subscriber in the live `Set` has been called by the time `w.emit(...)` returns.

What each test discriminates, given this trace:

- **A5.** At C1 the subscriber was added synchronously to the live `Set`, so the sync read after `emit` is 1 and the assertion expecting 0 FAILS. At the fix the subscriber is still pending, so the read is 0, and after the flush it is 1. The after-flush count is 1 in both designs, so the sync read is the only discriminator. The slice pins that read.
- **A11.** At C1 a reentrant subscribe lands in the live `Set` and is visited in the same pass, so the sync read shows a same-pass call (FAIL). At the fix there is no same-pass call, then one deferred replay.
- **A13.** At C1 the sync read is k+1 (each `off(); subscribe()` re-adds to the live `Set`, and `for...of` visits it). At the fix it is 1. Eventual totals match in both designs (k+1 calls, one survivor), which is why the slice bans the `setTimeout` drains for the in-pass check.
- The trace is from indexed source. Keep the slice's own requirement that the red receipt record the actual sync-read values for A5, A11 and A13, so the witness is observed and not presumed.

## Corrections verified (all closed)

- **A13**, synchronous in-pass read right after `w.emit` and before any await: present, with the 1 vs k+1 values, step-by-step resolved-promise draining, a per-step and total count, one survivor, and the explicit ban on the `setTimeout(r, 0)` helpers. Activation is awaited before the emit, so the snapshot is exercised.
- **A8a / A8b.** A8a is a guard and is correct at C1: the marker's `null.items` throws at `index.js:1974`, outside the per-callback try, which only wraps `sub.callback`. The throw happens before the decision loop, so `onDecisions` and the renderer are never reached. The rejected `run` is caught by the tracker (`personalization-render.js:98`). A8b is a positive `{ propositions: [] }` assertion on an awaited active subscriber, and it FAILS at C1 for the right reason (the throw stops the call).
- **A9a / A9b.** A9a is a guard: `[]` or a view-only batch gives an empty `rulesetBatch`, so `:1554` is skipped and nothing is called at C1. A9b (earlier emission, then `[]` or view-only, then a late subscriber that replays the earlier emission) FAILS at C1 because there is no cache. That makes AC3's "cache untouched" observable.
- **Historical pin.** All three changes to the 071-11 live-set characterization test are named: (a) the inversion, (b) the awaited-activation setup and (c) the split added-check. The Evidence invariant is restated to match. Nothing else changes.
- **No Z7/Z8 relabel.** The conditional relabel was removed. Both titles already carry `adapter guard:` (`test/eds-boot-alloy.test.js:2276,2283`), so Z bytes stay identical.
- **Endless-chain freeze disclosed.** The Craft bar now says an endless microtask chain starves the event loop and freezes the page exactly as stock's promise chain does: stock parity, not "removed". It also records the `personalization.track` / navigation-gate note for the reconciliation.
- **Coverage drift note adopted.** R1-R4, Z1-Z8 and the page-contract tests exercise the activation-replay path after the fix. Live fan-out is witnessed by A7, A8b, A11-A13 and the revised characterization test.
- **Source and test bytes untouched.** `git diff --quiet c695c3d8 ae875eb8 -- adapters connectors core test` is clean. Commits after C1 are docs only.

## Notes (non-blocking)

1. Design unchanged from attempt 2's approval: a marker on the existing `ruleset-items` channel, a latest-per-handle cache, activation and replay deferred together by one microtask with the synchronous unsubscribe shape preserved, snapshot over active subscribers, pending-cancel and terminal dispose. No new API, capability or policy.
2. C1 (`c695c3d8`) must still not publish alone. C4 (`[]` filters) and C5 (`Promise<{unsubscribe}>` and the `collectEvent` argument) stay held. The publication hold, combined reconciliation and guarded fast-forward gates are correct.
3. The A5 trace depends on the fake `RecordingWorker`. A real `Worker` delivers `message` events as tasks, so real-browser timing differs. That is irrelevant to this SDK-free red/green witness, and the slice claims no real-worker timing.
