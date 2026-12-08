# Release Plan: Next-library port trial

## Status

`candidate`

Allowed statuses: `candidate`, `committed`, `shipping`, `shipped`, `dropped`.
Do not move a plan from `candidate` to `committed` without an explicit user decision.
## Problem / Baseline

- Airlock has wire-protocol connectors for Ads, GA4 and Pixel, but those reimplement beacons and are not ports of the official SDKs. There is no measured, repeatable way to take another vendor library through the airlock, so adoption cost for the next library is unknown.
## Appetite

- 48 elapsed hours for one trial, counted from admission and including any blocked time. It starts only after the owner records a value decision on the demo. The 48 hour budget, a 4 hour cap on unplanned harness work and a one hour adopter target are unvalidated process budgets, not promises. Architecture appetite is a ceiling: at most the existing wrapped-SDK host and bridge.
## Solution Outline

- Follow the porting playbook for one named library, state up front whether the contract is full or a declared subset, and produce an adopter path that works end to end. A trial that ends blocked is reported as closed failed, never as a shipped port or as process proof. A delivered outcome needs the complete agreed contract, independent reproduction, the required real evidence, and recorded time, cost and human interventions. No arbitrary SDK compatibility is promised. Owner-authorized execution priority is separate from release qualification: this plan stays a candidate until the owner commits it.

### Vertical Scopes (delivery order)

Ordered thinnest-demoable-path-first. Each scope must deliver end-to-end,
demoable value on its own (not "just the data model" / "just the parser").

1. One chosen library runs a real adopter journey through the airlock with a declared contract, recorded request and response checks and a short adopter guide
## Risks / Rabbit Holes

- Promising arbitrary SDK compatibility. Mitigation: the contract names a pinned version and a declared subset or full surface.
- Harness trouble eats the trial. Mitigation: the 4 hour harness cap and one correction plus one targeted retry per named tooling issue.
## No-Gos

- Starting before the owner records the demo value decision
- Claiming compatibility with any SDK beyond the pinned tested version
- Treating the existing GA4, Ads or Pixel wire connectors as ports
## Cutline

### Include

| Item | Evidence | Rationale |
|---|---|---|
| One named library with a declared contract | [Playbook](../delivery/porting-playbook.md) | The smallest trial that gives a real cost number |
| Adopter guide | Playbook | The adopter path is the point of the trial |

### Defer

| Item | Evidence | Rationale |
|---|---|---|
| Second library and field data | Owner value decision pending | Not before the first trial ends |

### Split

| Item | Evidence | Rationale |
|---|---|---|
| Harness tooling from runtime | Playbook harness cap | Tooling stays outside the runtime |

### Risk-First

| Item | Evidence | Rationale |
|---|---|---|
| Contract and access check in the first hours | Playbook | A blocked trial should show up early |

## JIG Handoff

- [Porting playbook](../delivery/porting-playbook.md) and the [delivery plan](../delivery/alloy-delivery-plan.md). No spec yet: the library is chosen after the value decision, then a spec is drafted with spec-workflow. Architecture appetite: at most the existing wrapped-SDK host.

### Architecture appetite

A leanness ceiling jig reads before drafting specs. Appetite / no-gos /
spike pointer only — shaper never names an ADR, module boundary, mechanism,
or design; jig decides those. This is the prospective half; jig's
leanness/YAGNI review lens is the retrospective complement, enforced at jig
review — not here.

- Investment posture (upper bound — "at most", never "at least"): At most the existing wrapped-SDK host and bridge
- Over-investment no-gos (over-builds to refuse): A generic any-SDK porting framework
- Spike (architectural risk to retire early): None
## Release-Check Criteria

- Trial ends as delivered or subset-delivered only with the complete agreed contract, independent reproduction, the required real evidence, and recorded elapsed time, cost and human interventions
- A trial that ends blocked or out of budget is reported as closed failed, not as delivery or process proof

_Last shaped: 2026-12-08_
