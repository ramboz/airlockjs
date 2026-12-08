---
slice: 071-03 — T-CFG config forwarding characterization
pass: frame-critique
verdict: pass
reviewer: jig:reviewer
reviewed_at: 2026-12-08T19:38:32Z
prompt_source: review.py frame-critique 071-03 at 3b420ce2 (corrected draft)
---

VERDICT: pass

REASONING:
The load-bearing assumption holds when checked against the source. The host side can capture the posted init message with no I/O: bootAlloy builds `config` from a fixed list (index.js:2048), `host.init` posts it (index.js:2132, wrapped-sdk-host.js:829-831), and the only host fetch is on the intercepted-dispatch path (index.js:1842). The existing RecordingWorker/`initOf` pattern in test/eds-boot-alloy.test.js already does this. On the worker side, `boot` installs the queue, calls `self.importScripts` once through the raw-URL branch when `trustedTypes` is absent (:120-132), revokes it (:527), confines egress (:534), then passes `self.alloy` to the connector after the handover (:556-560). So an `importScripts` mock that assigns a recorder resolving `{}` lets `configure` settle without stock code or network. The fetch shim captures the fake `self.fetch` at module load and never calls it on this path. The joined path with one routing negative control is feasible and useful within a one-hour spike, because it can find a drop in the middle that two endpoint stubs would miss.

SPECIFIC ISSUES:
- slice-03 AC1 / hop 1 (index.js:2915,2966) — Non-blocking. Hop 1 is cited at `bootConnector`, which is not exported (defined at :2911, called only from `boot()` at :3064). AC1 says the test boots "through `bootAlloy`". If the test calls `bootAlloy` directly, the hop-1 presence check only looks at the test's own input, and the `...rest` spread is checked by reading the code, not at runtime. Say which entry the test uses (`boot({connectors:[{type:"alloy",…}]})` or `bootAlloy` directly). If it is direct, label hop 1 as checked statically.
- slice-03 Harness "fake self" — Non-blocking. The order of host and worker is not stated. Recommend running bootAlloy and capturing init before setting `globalThis.self` and importing the worker under `vi.resetModules()`. That keeps the fake `self` out of host-side code, so any host code that checks for `self` cannot pick it up. Also delete `self` afterwards, as the 064-30 AC7 block does (test/alloy-adobe-consent.test.js:549-555).

RECONCILIATION NOTES:
- Status of the earlier review record (reviews/slice-03-frame-critique.md):
  - Finding 1 (`install()` replaces the injected `self.alloy`): **resolved**. The draft uses option (a): the `importScripts` mock stands in for the bundle handover by assigning the recorder to `self.alloy`.
  - Finding 2 (`configure` never settles): **resolved**. The recorder resolves `{}`.
  - Finding 3 (no precedent for sending `init` under a fake `self`): **resolved**. The draft says "these needs are new".
  - Finding 4 (false-stop risk in Stop (blocked)): **resolved**. The Stop (blocked) text now says a command that never settles means the stub handover did not occur.
  - The extra fake-`self` members needed for boot are still marked UNKNOWN until the first run. They are covered by the stop condition, which is acceptable for a spike.
- The deviation log should say that the `importScripts` mock assigns `self.alloy` (a stand-in for the handover that loads no code). It should also list every inert fake-`self` member that boot needed.
- Results should be recorded as a characterization with T-CFG still UNPROVEN. If the test calls `bootAlloy` directly, hop 1 should be labelled as checked statically.
- Scout was not available, so this is a source-only review (UNINDEXED). Scout's impact and affected-test analyses were not run, so their results are unknown, not negative. No tests were run.
