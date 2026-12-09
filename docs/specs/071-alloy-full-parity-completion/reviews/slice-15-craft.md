---
slice: 071-15 — SR-09 stock `Promise<{unsubscribe}>` return and `collectEvent` (C5)
pass: craft
verdict: pass
reviewer: fresh independent code-review agent, claude-opus-5.5, read-only (coordinator-run) at 5f3e0196
reviewed_at: 2026-12-09T23:05:08Z
prompt_source: coordinator c5-final-review-2.md (UNINDEXED)
substrate: non-interactive
---

Source: coordinator record `c5-final-review-2.md`, copied below. Reviewer: fresh independent code-review agent, claude-opus-5.5, read-only, source-only (no tests run by the reviewer; tests were witnessed by the coordinator: focused 241/241). Diff reviewed: `42a0394b..5f3e0196`.

> # C5 slice 071-15 final-source review, attempt 2. Verdict: PASS.
> - A1 (A3 swallowed assertion): fixed; resolvedAtReplay is captured in the callback and asserted after await, and the test also asserts no sink-threw diagnostic.
> - A2 (sparse holes): fixed; propositions.forEach skips holes, null/undefined throw TypeError, join key and set marking match stock (createSubscribeRulesetItems.js 34-101).
> - R1: rejected promise for an invalid callback; replay runs inside the resolving microtask; no initial replay; unsubscribe is idempotent.
> - collectEvent reads disposed/sendOne only after the handle is built, so there is no TDZ hazard. No repo caller depends on the old closure return; b4 `__unsub` is never used.
> - SuppressDisplay regexes are consistent in the adapter and connector.

History kept, not erased: attempt 1 at `66cebb43` returned NEEDS-CHANGES with two findings (A3's assertion ran inside the subscriber and was swallowed by the adapter's try/catch; `for...of` threw on sparse-array holes where stock's `forEach` skips them). They were fixed test-first by `758786b3` (red witnessed: 1 of 185 failed, the hole test) and product `5f3e0196`.
