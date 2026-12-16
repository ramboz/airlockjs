---
status: in-progress
frame_review: false
dependencies: [071-87]
last_verified: 2026-12-16
---

## Slice 071-97 — global and local edgeConfigOverrides on events, getIdentity and setConsent

**Goal:** Try SR-35.1 and SR-35.2 through the ADR-0073 sink, with `allowEdgeConfigOverrides: true` on the chamber arm and the recorded `s1-base` interact, `s5-fresh` identity/acquire and `s6-in` set-consent bodies. No runtime change, no new recording, no live run.

**Plain summary.** A configuration-level `edgeConfigOverrides` reaches the request meta of an event, of `getIdentity` and of `setConsent`, the same as on stock, so SR-35.1 is accepted. A local override on `sendEvent` also wins per top-level key over the global one, but a local override on `getIdentity` is not forwarded by the chamber, so SR-35.2 stays open and is pinned. Changing that is a Tier A decision that this slice does not have.

**Decision record.** [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (sink), [ADR-0071](../../decisions/adr-0071-host-opt-in-edge-config-overrides.md) (host allow), 071-87 (configuration-level overrides forwarded). Owner decision: "start_free = yes: start 071-97, 98, 99 and 109 now."

### Acceptance criteria

1. **SR-35.1, sink-served.** With a global `edgeConfigOverrides` on both arms, the chamber's interact, identity/acquire and set-consent requests carry the same `meta.configOverrides` as stock's.
2. **SR-35.2, events.** A local `sendEvent` override replaces the global value per top-level key (shallow, no deep merge) on both arms.
3. **SR-35.2, getIdentity (open).** Stock merges a local `getIdentity` override over the global one; the chamber request keeps only the global one. The row stays open, pinned by a test that is not acceptance evidence. The Tier A question (forward a vetted local override through `command("getIdentity")`) is answered: the owner decided (decision file sha256 4c8a381c) that there is no product-change exception for SR-35.2. A getIdentity override fix needs its own later slice and a new owner decision.
4. **Evidence.** The guarded offline run is regenerated as the last non-docs commit, failure set equal to the base by test id, 0 outbound. Acceptance map, status, gap register, spec, README and CHANGELOG count 80 of 304 accepted (119 open in scope).
5. **Fresh review.** The head carries `Jig-Spec: 071-97`; the coordinator records `Jig-Review` and flips the slice to `done`.
