---
status: Proposed
dependencies: []
last_verified:
frame_review: true
---

# ADR-0067: Shared gap placement and delivery boundary

## Status

Proposed (2026-12-08)

## Context

The [Alloy delivery plan](../delivery/alloy-delivery-plan.md) runs several lanes in parallel: an adopter demo, full pinned Alloy parity completion and a later library port. Each will find gaps. The [conventions](../conventions.md) code-home rule says where vendor-free helpers go, and [ADR-0061](adr-0061-definition-of-done-vendor-compatibility.md) and [ADR-0062](adr-0062-stock-default-parity.md) say what counts as done. None of them says where a gap found by a lane gets fixed, or who owns a fix that several lanes need. Without that, one gap gets fixed twice in two layers, or a vendor rule leaks into the shared host.

The layers today are `core/`, the shared wrapped-SDK host (`core/wrapped-sdk-host.js`), the Alloy connector and chamber, the EDS adapter (`adapters/eds/`) and the capture and compare tooling (`rig/`, `probes/`).

## Decision Options Considered

### Option A: Fix each gap in the lane that finds it
- **Pros:** No coordination, fastest first fix.
- **Cons:** Duplicate fixes, shared behavior diverges per lane, vendor logic can end up in shared code.

### Option B: Place every gap once, by what it is, with one owner
- **Pros:** One fix per gap. The code-home rule is applied up front. Parallel lanes share a single register.
- **Cons:** A short placement step before code. The coordinator serializes shared-contract changes.

### Option C: A new shared compatibility framework first
- **Pros:** One place for all compatibility behavior.
- **Cons:** Speculative, large, and not needed by any gap we can name today.

## Recommended Decision

Option B. Every gap gets one row in the gap register ([delivery plan](../delivery/alloy-delivery-plan.md#gap-register)) with a placement, a reason, a regression check and a single owner:

- Shared-neutral behavior (no vendor names, no EDS) lands once in `core/` or the shared wrapped-SDK host.
- Vendor semantics stay in the connector or chamber for that vendor.
- EDS page behavior stays in `adapters/eds/`.
- Harness, capture and measurement tooling stays outside the runtime (`rig/`, `probes/`).
- The delivery boundary: a lane may change only the paths it owns. A change to a shared contract goes through the global coordinator.

No ADR per release is required. This does not add a framework or a new module.

## Consequences

**Becomes easier:**
- Parallel lanes without duplicate fixes.
- Review: the register row names the layer and the regression.

**Becomes harder:**
- Shared-contract changes wait for the coordinator.
- A gap can't be fixed "while we're here" in another layer.

## Assumptions

<!-- Spec 064-02 / ADR-0020 §1–§2 — grounding-by-probe (risk-gated). -->

_Load-bearing factual claims about runnable surfaces (library/API capability,
version/perf behavior, behavior of existing code) must be backed by an executed
probe (run a command, read source/`node_modules`) or a citation — or listed
here explicitly as an assumption. Never assert an unverified claim as fact._

_Risk-gated: omit this section (or write "None") when the decision has no
unverified load-bearing assumptions — do not pad with boilerplate._

- The layer list above matches the current tree. I read `core/wrapped-sdk-host.js`, `adapters/eds/` and `adapters/eds/alloy-bridge.js` through the code index, not by running them.
- Existing ADRs 0060 to 0066 do not already cover gap placement. I checked their headings, not every paragraph.

## Kill criteria

- The register becomes a bottleneck: more than a few gaps wait on a placement call for more than a working day.
- Two lanes still end up fixing one gap despite the register.

## Open questions

- Frame review and owner acceptance are pending. This ADR stays Proposed until then.
