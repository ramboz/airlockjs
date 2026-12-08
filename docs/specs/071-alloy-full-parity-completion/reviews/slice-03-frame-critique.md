---
slice: 071-03 — T-CFG config forwarding characterization
pass: frame-critique
verdict: needs-changes
reviewer: jig:reviewer
reviewed_at: 2026-12-08T19:36:17Z
prompt_source: review.py frame-critique 071-03 at 45fe30c5
---

VERDICT: needs-changes

REASONING:
The slice depends most on this assumption: "`self.alloy` is a `vi.fn()` … the worker passes it to the connector at `:556-560`." That assumption is wrong. Once the worker receives `init`, `boot()` calls `install()` before anything else, and `install()` replaces `self.alloy` with Alloy's base-code queue function. Normally the stock bundle loaded by `importScripts` takes over that queue. With the inert `importScripts` the slice asks for, nothing does. So the injected mock is never called, the connector's `configure` call sits in `self.alloy.q`, and `await host.init(caps)` never finishes. The rest of the frame holds up: the host side already has `RecordingWorker` and `initOf` in `test/eds-boot-alloy.test.js`, the hop map matches the code, and the joined path plus the one negative control fit a spike. Without the fix, criterion 2 fails against a mock with zero calls. That is easy to mistake for the "Stop (blocked)" case, even though the data is there and no stock bundle is needed.

SPECIFIC ISSUES:
- connectors/alloy/alloy-chamber.worker.js:484-491 (`install`): `self.alloy = function () { … (self.alloy.q = …).push([resolve, reject, args]) }` replaces any fake `self.alloy` before `loadStockBundle` (:519). The connector is then given this queue function (`alloy: self.alloy`, :556-560). This contradicts the slice's "Injected `alloy`" harness bullet and AC1's "The injected `self.alloy` records the `configure` call."
- connectors/alloy/connector.js:351-355 + worker :563: `await getAlloy()("configure", …)` returns a promise that nothing resolves under an inert `importScripts`. Boot never reaches `configureSettled`, consent, or the later steps. The test must not wait for boot to finish.
- test/alloy-adobe-consent.test.js:549-553 (the borrowed "064-30 AC7" pattern) works only because it never sends `init`, so `install` never runs. There is no existing precedent for an `init` sent under a fake `self`. The slice's "these needs are new" note is right, but the `alloy` bullet is not.
- slice-03 "Stop (blocked)" wording: with the current harness, a hanging `configure` or a mock with zero calls could be logged as "needs the stock bundle". That would be a false stop.

Smallest revision (pick one, and state it in the Harness requirements):
(a) Make the `importScripts` mock stand in for the bundle's handover: `importScripts: vi.fn(() => { self.alloy = recorder; })`, where `recorder = vi.fn(async () => ({}))`. The connector reads `self.alloy` after `loadStockBundle`, so it gets the recorder. No code is loaded, the call count is still exactly 1, and `configure` resolves. Or:
(b) Keep `importScripts` fully inert and read hop 5 from the retained queue: `self.alloy.q.find(e => e[2][0] === "configure")[2][1]`, after a few ticks and without awaiting settlement. Record that boot does not complete by design. Note that after `install` the fake `self` is still the same object, so `self.alloy.q` stays reachable. It is not revoked the way `importScripts` is.
Also update AC1's wording to match. Add to Stop (blocked) that a queued `configure` that never settles is expected harness behaviour, not a missing prerequisite.

Remaining risk (unchanged, acceptable for a spike): `applyEgressConfinement(self)` and the module-level `winBack`/`navBack` setup may need more inert members on `self`. The slice already marks these UNKNOWN and covers them with a stop condition.

RECONCILIATION NOTES:
- If the implementer picks (a), the deviation log should say the `importScripts` mock stands in for the bundle's `self.alloy` handover. It loads no code, but it is not a pure no-op. That keeps "no stock bundle evaluated" an honest claim.
- If (b), the log should say boot stops at `configure` and that `summary.configureSettled` and the later boot steps are never run.
- Scout was not available in this session. These findings come from reading source only (UNINDEXED). Scout's impact and affected-test analyses were not run, so their results are unknown, not negative.
