---
status: in-progress
frame_review: false
dependencies: [071-97]
last_verified: 2026-12-16
---

## Slice 071-101 — per-call mergeId and setConsent edgeConfigOverrides

**Goal:** Accept SR-04.4 (a per-call `mergeId` on `sendEvent` is on the request as `xdm.eventMergeId`) and SR-12.4 (a vetted per-call `edgeConfigOverrides` on `setConsent` reaches the request meta) through the ADR-0073 sink, on the recorded `s1-base` interact and `s6-in` set-consent bodies. No new recording, no live run.

**Plain summary.** The earlier "mergeId is not forwarded" pin (071-71) called the handle directly and so skipped the page bridge, which is the real `alloy()` command surface. Through the bridge, `mergeId` already lands on `events[0].xdm.eventMergeId`, equal to stock, so SR-04.4 needs no runtime change. A per-call `setConsent` `edgeConfigOverrides` was dropped by the bridge. It now crosses to the chamber only under the host opt-in `allowEdgeConfigOverrides` ([ADR-0071](../../decisions/adr-0071-host-opt-in-edge-config-overrides.md)); without it the override is dropped and diagnosed, as before.

**Honest note on SR-04.4.** SR-04.4 is test-only. Current product behavior already satisfied it through the page bridge, so no product change exists for it and there was no RED for SR-04.4 (commit f31439f3 only moved the harness onto the bridge). Only SR-12.4 has a product change and a RED->GREEN.

**Decision record.** [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (sink), ADR-0071 (host allow). Owner decision OD-2 approves a Tier A change for SR-04.4 and SR-12.4 only, each limited to its own row: "pass vetted per-call overrides on setConsent". The change touches `adapters/eds/alloy-bridge.js` (forward), `adapters/eds/index.js` (vet and post) and `applyConsent` in `connectors/alloy/alloy-chamber.worker.js` (pass through), for SR-12.4 only.

### Acceptance criteria

1. **SR-04.4, sink-served.** Through the page bridge, `mergeId` on `sendEvent` is `events[0].xdm.eventMergeId` on the chamber's interact, equal to stock's, with no body difference.
2. **SR-12.4, sink-served.** With `allowEdgeConfigOverrides: true`, a local `setConsent` `edgeConfigOverrides` is the chamber request's `meta.configOverrides`, equal to stock's.
3. **Default unchanged.** Without the host opt-in the chamber request carries no override; stock's does. A test pins this.
4. **SR-35.2 precedence (reused from 071-97, rows unchanged).** A local `setConsent` override wins per top-level key over the global one on both arms. SR-35.2 stays open (the local `getIdentity` override is still not forwarded).
5. **Evidence.** The guarded offline run is regenerated as the last non-docs commit, failure set equal to the base by test id, 0 outbound. Acceptance map, status, gap register, spec, README and CHANGELOG count 82 of 304 accepted (117 open in scope).
6. **Fresh review.** The head carries `Jig-Spec: 071-101`; the coordinator records `Jig-Review` and flips the slice to `done`.
