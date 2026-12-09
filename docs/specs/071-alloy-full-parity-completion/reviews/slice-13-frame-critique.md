---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: frame-critique
verdict: needs-changes
reviewer: independent Opus (frame attempt 4)
reviewed_at: 2026-12-09T18:24:13Z
prompt_source: 071-13-frame-review-prompt-4.md
---

VERDICT: needs-changes

REASONING:
The A13 and A21 revisions both hold up. A13's synchronous in-pass count still separates C1 (live `Set`, k+1) from the snapshot fix (1), and A21 tells the split design apart from the atomic one. A22 does not hold. The spec says non-null falsy content "fails as at base" and that A22 "passes at C1". Neither is true for `false`, `0` or `""`, and the A22 cache check cannot pass at C1. Correct A22's expected C1 result and the Design wording before the red commit; the rest of the frame stands. These findings come from source reads only (UNINDEXED). I did not use Scout, so Scout's impact and affected-test analyses are unknown, not negative.

SPECIFIC ISSUES:
- slice-13…md:30, :93 — the claim that malformed content "fails as at base: the whole batch is rejected" is false for `false`, `0` and `""`.
  - The host passes the batch straight through with no content check: `core/wrapped-sdk-host.js:745` calls `deliver(m.decisions)`.
  - At `adapters/eds/index.js:1949`, `(proposition.items || [])` only throws for `null` or `undefined`. For `false`, `0` or `""`, `.items` is undefined, so `items` is `[]`, the loop continues, and an active subscriber gets `{propositions: []}` from the intentional zero-survivor call.
  - So for those three values, base already gives the "silent empty" result that A22 says it guards against. Whole-batch rejection is a new behavior change, not "as at base", and should be labelled that way.
  - This is derived, not run: I assumed `callRulesetSubscriber` is unchanged from C1 `c695c3d8`. That fits A8a's own note about the swallowed `null.items` rejection, but I could not read C1 directly.
- slice-13…md:93 — "pass at C1 (guard)" cannot be right.
  - The cache check ("an earlier p1 emission still replays to a late subscriber") needs replay, which C1 does not have (A21's row itself says "FAIL at C1 (no replay)").
  - With an active subscriber, the falsy values above also produce `{propositions: []}` at C1.
  - The expected result should be FAIL at C1 (no replay; base gives `[]` for `false`/`0`/`""`), FAIL at `f0ab1095`, and pass at the fix. As written, the per-title red table would be wrong before it is witnessed.
- slice-13…md:30, :93 — diagnostics are left unstated.
  - The malformed rejection is silent. `deliveries.track` does `.catch(() => {})` (`personalization-render.js:98`), and the host wraps the call in `try {}` (`wrapped-sdk-host.js:745`), so the only visible proof is "nothing happened". No `sink-threw` or other existing diagnostic fires.
  - The spec should say plainly that this is a silent drop at both base and fix, or route it through the existing `diagnose` path. Either way, A22 should assert whichever one is chosen.
  - Whatever the choice, the validation must run before `rulesetLatest = …` (`index.js:1984`). That is feasible: validate all entries first, then assign. Line 117 says this, but no test checks the order directly beyond the replay of p1.
- A21 (slice:92) — sound. Job-queue trace:
  - Setup: cache holds p1. `subscribe` queues J1, then the test queues J2 (`emit p2`).
  - At `f0ab1095` (`index.js:2522-2526`): J1 adds the subscriber and queues J1b. J2 marks it `served` and calls cb(p2). J1b sees `served` and returns. Result: [p2], so the test FAILs.
  - Atomic fix: J1 adds and replays p1, then J2 delivers p2. Result: [p1, p2], so it passes.
  - Delivery is synchronous: `wrapped-sdk-host.js:745` → `deliver` reaches `rulesetItems` before any `await` (`index.js:1555`).
  - At C1: no replay, so it FAILs. It discriminates as claimed.
- A13 (slice:84, :113) — sound. Nothing left depends on hop counts.
  - The only discriminator is the synchronous read right after `w.emit`. The drain is timer-based, and only the finite eventual total and the single active subscriber are asserted.
  - It still FAILs at C1 and passes at both `f0ab1095` and the fix, as stated at :116.
  - Nit: the in-pass count is k+1 at C1 but the eventual total is k. Check that the ceiling and self-limit arithmetic in the test matches those numbers.
  - The stale `tick` comment ("One microtask hop per await") is at `test/eds-boot-alloy.test.js:2343`. The slice correctly lists it as a fix.
- Atomic design matches stock — confirmed: stock `createSubscribeRulesetItems.js:131-137` runs `subscriptions.add` and then `emitPropositions(id)` in the same `run`, and `run` is reached through one `configurePromise.then` (`injectExecuteCommand.js:61-77`).
- slice-13…md:95, :104 — I could not check that R1-R4, Z and the three pin changes stay byte-identical: they are asserted, and checking them needs a git diff, which read-only access does not allow. That check has to happen when the red commit is witnessed.

RECONCILIATION NOTES:
- Whole-batch rejection of `false`, `0` and `""` content is a behavior change from C1, which gave `{propositions: []}` to active subscribers. Log it as a deviation and do not describe it as "as at base".
- The malformed-content rejection stays silent: there is no diagnostic at base or at the fix unless the spec adds one.
