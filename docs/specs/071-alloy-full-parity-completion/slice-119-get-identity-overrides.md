---
status: in-progress
frame_review: false
dependencies: [071-97, 071-101]
last_verified: 2026-12-16
---

## Slice 071-119 — local getIdentity edgeConfigOverrides (SR-35.2)

**Goal:** Compare a per-call `edgeConfigOverrides` on `getIdentity` between stock Alloy 2.31.1 and the real chamber (ADR-0073 sink, recorded `s5-fresh` identity/acquire, real Chromium), and vet it under the host's `allowEdgeConfigOverrides` like `setConsent`'s.

**Plain summary.** 071-97 reported that the chamber "loses" a local `getIdentity` override. The drop site, pinned here, is not in the product: the options cross `handle.command` unchanged to Alloy, which merges them as stock does. The rig's own recorded `getIdentity` ran first (without the override) and the call under test then hit the identity cache, so the only request seen was the rig's. The real gap was the opposite: the override crossed with no host vetting, so a page could send it without `allowEdgeConfigOverrides`. This slice adds the vetting (row-only product change) and tests all three behaviours.

**Decision record.** Owner decision OD-9 (`owner-decision-c51-batch4-approval.md`, sha256 `17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb`) grants a Tier A change for SR-35.2 only, limited to `adapters/eds/index.js` host vetting; it supersedes the 071-97 "not now". [ADR-0071](../../decisions/adr-0071-host-opt-in-edge-config-overrides.md), [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md). No new recording, no live run.

### Acceptance criteria

1. **SR-35.2 merge.** With a global and a local `getIdentity` override and the host allow, the chamber's identity/acquire `meta.configOverrides` equals stock's (local wins per top-level key).
2. **Allow list.** With `allowEdgeConfigOverrides` an array, only the listed keys cross; the rest are dropped and diagnosed (`unsupported-option`).
3. **No opt-in.** Without `allowEdgeConfigOverrides`, a local override is dropped and diagnosed, and the request carries no `configOverrides`.
4. **No override.** A `getIdentity` without a local override is unchanged (global only).
5. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; failure set equal to the base by id; 0 outbound; the Adobe-path record is regenerated because `adapters/` changed. The map, status, gap register, spec, README and CHANGELOG count 102 of 304.
6. **Fresh review.** The head carries `Jig-Spec: 071-119`; the coordinator records `Jig-Review`.

### Development note

Tests first (`test/adobe-071-119-get-identity-overrides.test.js`): RED on the vetting cases, GREEN after the `adapters/eds/index.js` change. The 071-97 pin is kept as is and still passes (its chamber arm reads the rig's own getIdentity).

### After 071-119

102 of 304 accepted on head evidence (102 of 199 in scope), 97 open, 105 de-scoped. SR-35.2 is accepted.
