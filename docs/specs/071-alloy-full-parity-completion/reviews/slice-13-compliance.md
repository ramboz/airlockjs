---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: compliance
verdict: needs-changes
reviewer: independent Opus 5.5 jig:reviewer (coordinator-run), combined 071-12 pass + 071-13 needs-changes at f0ab1095
reviewed_at: 2026-12-09T18:18:10Z
prompt_source: final-compliance-review-prompt-071-12-13.md
---

Source: fresh independent Opus5.5/default jig:reviewer compliance at f0ab1095.

**Scout coverage:** Scout tools weren't available in this session, so every finding below came from reading the source directly at f0ab1095 and the pinned stock checkout at a175b806 (UNINDEXED). No Scout impact, review or affected-test analysis was done; treat those results as unknown, not negative. I had no git access, so I couldn't recheck the coordinator's byte-identity claims (tests unchanged from red to fix; R1-R4 and Z blocks unchanged).

=== Slice 071-12 — zero-survivor callback ===
```
VERDICT: pass

REASONING:
In the final source, the shared notify path no longer skips subscribers with no survivors. It calls each one once with a fresh `{propositions: []}`, keeps the sink-threw isolation and passes one argument (adapters/eds/index.js:1949-1959). The ruleset call still only happens when the batch has ruleset entries (index.js:1554-1555). Z1-Z8 and the inverted pin (test:2130) assert real behaviour and would fail if the empty call were removed. One caveat: since 071-13, Z1-Z6 reach subscribers through the activation-replay path, not live fan-out. Live fan-out is shown by A7, A8b, A12 and the revised characterization test. The live-Set text in AC5/AC8 and the AC8 retained-C2 text are superseded by 071-13, as declared.

SPECIFIC ISSUES:
- (coupled) This slice can only be published with 071-13, whose timing deviation is not yet logged (see the 071-13 envelope).

RECONCILIATION NOTES:
- Record that 071-13 supersedes going forward: the live-Set reentrancy text in AC5/AC8, AC8's "empty producer emissions are not delivered (C2)" and "registration replay (C3)", and AC7's statement that connector.js:379 only drops empty emissions (the connector now sends a marker).
- Record that Z1-Z6 now test the deferred replay, not live fan-out.
- C4 (explicit `[]` matches nothing in stock; stock createSubscribeRulesetItems.js:130-131 uses `instanceof Array`) and C5 remain held. 304 required / 0 accepted is unchanged.
```

=== Slice 071-13 — empty emission, same-handle replay, snapshot fan-out ===
```
VERDICT: needs-changes

REASONING:
The connector marker (K1-K4), the deliver partition, the per-handle cache, snapshot fan-out, terminal dispose and handle isolation all match the ACs, and A1-A20 mostly test real behaviour. The design differs from the approved frame and from AC4 as written. Activation happens one microtask after subscribe and the replay a second microtask later (index.js:2522-2528). The frame and AC4 say activation and replay happen together, one microtask later. Pinned stock also does the add and the replay together in one `run` inside a single `configurePromise.then` (createSubscribeRulesetItems.js:131-137; injectExecuteCommand.js:62-77). I confirmed the writer's explanation: A13's per-step counts force two hops, because `await tick()` actually advances two microtask turns. With add+replay in one hop, n would jump from 1 to 3 per step. So the frozen test encodes the deviation; the frame does not approve it. The new `served` flag protects against the "live call plus duplicate replay" risk that the frame named, but no test reaches the window it covers. This deviation is not in the deviation log.

SPECIFIC ISSUES:
- adapters/eds/index.js:2522-2528 — Activation and replay are split across two microtasks. This conflicts with AC4 ("activated and called once, one microtask later") and with the Design bullet ("Activation and replay are deferred together, never replay alone"). Behaviour is still exactly-once, deferred and non-recursive, but the replay runs one hop later than stock. (High)
- adapters/eds/index.js:1990, 2526 — `sub.served` only matters if a live emission lands after activation and before the replay. No test reaches that window. A5 (test:2393-2403) covers the subscribe-to-activation window, where the subscriber isn't in the Set yet, so A5 passes with or without `served`. Deleting `sub.served = true` would fail no test, so the AC4 "never a live call plus duplicate replay" guarantee is unproven for the implemented design. Needs a test that queues `Promise.resolve().then(() => emitSync(...))` right after subscribe with a cache present, or a logged acceptance. (High)
- adapters/eds/index.js:2519-2520 — The comment says stock's promise chain is why there is "a microtask and … a further one". Stock adds and replays in the same microtask, so this misattributes the two-hop design to stock. (Medium)
- test/eds-boot-alloy.test.js:2343 — The comment "One microtask hop per await" is wrong: `await tick()` goes through an async-function wrapper and advances two turns. A13 (test:2509-2533) relies on this V8 await-hop detail, which makes it fragile. (Medium)
- adapters/eds/index.js:1555 — `.filter((d) => d.content)` treats any falsy content (undefined, false, 0, "") as the marker. The Design says "Only `content === null` is a marker; other malformed content fails as at base". For example, an Alloy result like `[undefined]` used to fail and now becomes an empty emission. (Medium)
- docs/specs/071-alloy-full-parity-completion/slice-13-sr09-empty-emission-replay.md, "Deviation log" — There is no entry for the two-hop activation/replay with `served` suppression, or for the falsy-content marker. (High)

RECONCILIATION NOTES:
- Log the deviation from AC4 and the Design: activation at +1 microtask and replay at +2. A live emission in between serves the subscriber and skips the replay. The reason is that frozen A13 step counts depend on two-hop `await tick()` behaviour. This is not stock parity: stock adds and replays atomically at +1. Either amend the AC4 wording or record the deviation as accepted, and add coverage for the `served` window as a follow-up (tests are frozen from red to fix).
- Log that marker detection is falsy-content, not `=== null`.
- Per the Craft bar, note that activation replays run outside `personalization.track`, so the redirect navigation gate doesn't wait for them, and that an endless caller-driven re-subscribe chain is a disclosed stock-parity behaviour.
- Record that C2/C3 are lifted, that C4/C5 stay held, and that 304 required / 0 accepted is unchanged. The adobe-b4 control's possible replay is reasoned, not run.
- The green run (47 pass) establishes test conformity only, not conformity to the frame.
```

Coordinator disposition: do not accept two-hop or falsy-marker deviations.
Keep the approved atomic scheduling and exact null marker. Correct the
self-authored incidental A13 cadence through a separately reviewed, immutable
test-only epoch, add meaningful regressions, witness its red, then authorize
product correction. Preserve f0ab1095 and all prior hashes and results.
