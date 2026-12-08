---
status: Proposed
dependencies: []
last_verified:
frame_review: true
---

# ADR-0067: Shared gap placement and delivery boundary

## Status

Proposed (2026-12-08)

**Disposition (2026-12-08): declined as an ADR.** The owner classified this as an orchestration decision, not a product decision. The [delivery plan](../delivery/alloy-delivery-plan.md#gap-register) now owns the dispatch guidance. This draft is retained as history, is not awaiting acceptance, and is not a gate for implementation.

## Context

The [Alloy delivery plan](../delivery/alloy-delivery-plan.md) runs several lanes in parallel: an adopter demo, full pinned Alloy parity completion and a later library port. Each will find gaps. The [conventions](../conventions.md) code-home rule says where vendor-free helpers go, and [ADR-0061](adr-0061-definition-of-done-vendor-compatibility.md) and [ADR-0062](adr-0062-stock-default-parity.md) say what counts as done. None of them says where a gap found by a lane gets fixed, or who owns a fix that several lanes need. Without that, one gap gets fixed twice in two layers, or a vendor rule leaks into the shared host.

The layers today are `core/`, the shared wrapped-SDK host (`core/wrapped-sdk-host.js`), the Alloy connector and chamber, the EDS adapter (`adapters/eds/`) and the capture and compare tooling (`rig/`, `probes/`).

## Decision Options Considered

### Option A: Fix each gap in the lane that finds it
- **Pros:** No coordination, fastest first fix.
- **Cons:** Duplicate fixes, shared behavior diverges per lane, vendor logic can end up in shared code.

### Option B: Place every gap once, by what it is, with one owner
- **Pros:** Simple when the whole fix fits one layer.
- **Cons:** A cross-layer behavior needs either duplicate register rows or a change outside one lane's owned paths.

### Option C: Track each outcome once, with linked work for each layer it actually touches
- **Pros:** One owner and one end-to-end check per outcome; paths and contract changes remain explicit. A single-layer fix needs no extra work item.
- **Cons:** A short placement step before code. The coordinator serializes shared-contract changes.

### Option D: A new shared compatibility framework first
- **Pros:** One place for all compatibility behavior.
- **Cons:** Speculative, large, and not needed by any gap we can name today.

## Recommended Decision

Option C. Every outcome gets one row in the gap register ([delivery plan](../delivery/alloy-delivery-plan.md#gap-register)) with a primary placement, a reason, an end-to-end check and one accountable owner. When proof requires changes in another layer, record each dependency's owner, paths, boundary contract, landing branch and integration order under that row. Linked work is not a second outcome. The coordinator reviews shared contract changes and sequences integration; the accountable owner owns the result, not every file. For work outside `vendor-adobe`, the coordinator records the hold and brings the exact branch, scope and landing owner to the repository owner for approval. Only the separately authorized landing owner can execute that dependency. Dependent implementation stays held until the dependency lands; this ADR authorizes no branch mutation.

- Shared-neutral behavior (no vendor names, no EDS) lands once in `core/` or the shared wrapped-SDK host.
- Vendor SDK behavior stays in its connector or chamber. The EDS adapter owns page-to-vendor translation at its existing boundary; that translation can legitimately use vendor-shaped input without teaching shared core about the vendor.
- EDS page behavior stays in `adapters/eds/`. For example, [ADR-0064](adr-0064-stock-adobe-consent-path.md) puts consent translation and the page handle in the adapter, and the vendor call in the chamber. That change alone did not modify the shared host. The broader consent outcome also needed [068-03's vendor-neutral host check](../specs/068-seam-consent-follow-up/slice-03-opt-out-consent-check.md), landed on `main` before the Adobe-specific 064-33 work on `vendor-adobe`. Track the dependency without counting or owning the outcome twice.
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

- One accountable owner with explicit per-layer work is enough to keep a cross-layer fix moving without duplicating acceptance evidence; evaluate that against the kill criteria below.

## Kill criteria

- The register becomes a bottleneck: more than a few gaps wait on a placement call for more than a working day.
- Two lanes still end up fixing one gap despite the register.
- An end-to-end check waits more than a working day on shared work whose landing owner, branch or order was not recorded.
- A cross-branch request remains undecided after one working day: pause the affected lane, show the missing decision in delivery status, and keep the outcome in scope.

## Open questions

- None for this draft. Actual product or architecture decisions are handled separately.
