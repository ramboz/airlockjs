# Release Plan: Alloy full parity completion

## Status

`candidate`

Allowed statuses: `candidate`, `committed`, `shipping`, `shipped`, `dropped`.
Do not move a plan from `candidate` to `committed` without an explicit user decision.
## Problem / Baseline

- The pinned Alloy 2.31.1 compatibility bar is not met. The 2026-12-05 closeout records 123 inventory rows: 51 compared-clean, 12 differential, 20 recorded, 5 source-derived, 2 synthetic, 10 incompatible, 7 gap, 1 live-only and 15 not claimed. Open items include live-only A-11, A-13 and DS-12, measured-head applicability and source/build identity. Nothing says which gap belongs in core, the shared wrapped-SDK host, the Alloy connector, the EDS adapter or tooling.
## Appetite

- Day 1 deliverable is the complete gap register with one classification, placement, reason, regression check and owner per gap. Mapping is a milestone, not parity completion. Closure work follows in owned lanes after the register is reviewed, with an evidence-based completion range and confidence or a named bounded feasibility task. No finish date is promised. Architecture appetite is a ceiling: at most fixes in the existing layers, one fix once.
## Solution Outline

- Map every open row and required pinned behavior to a classification (implemented and proven, implemented and unproven, missing, incompatible), placement and owner, then close gaps one vertical slice at a time. Reuse accepted work; a classification neither proves nor forbids acceptance by itself. Shared-neutral fixes land once in core or the shared wrapped-SDK host, vendor semantics stay in the Alloy connector, EDS behavior stays in the adapter, harness tooling stays outside the runtime. The full pinned parity bar is unchanged. Owner-authorized execution priority is separate from release qualification: this plan stays a candidate until the owner commits it.

### Vertical Scopes (delivery order)

Ordered thinnest-demoable-path-first. Each scope must deliver end-to-end,
demoable value on its own (not "just the data model" / "just the parser").

1. The register: a reviewed artifact that lists every open inventory row and every required pinned behavior (commands, options, results, errors, callbacks, side effects, and the currently excluded or unclaimed areas including media, push and streaming) with a classification, placement, reason, regression and a single owner
2. Demonstrated closure: one open gap, from register row to fixed behavior, passes its recorded real-tag request and response check with a regression test in the placed layer, followed by further closure in bounded batches along the dependency critical path
## Risks / Rabbit Holes

- Fixing a gap in the wrong layer and duplicating it later. Mitigation: placement decision first, reviewed before code.
- Live-only items cannot close without a new live grant. They stay required, open and visible, not silently accepted and not deferred from the full bar.
## No-Gos

- Lowering or redefining the pinned parity bar
- Reopening closed 064-15, 064-16, 064-32 or bug 008
- Duplicating tracked bugs or specs
- Silently merging the private notification candidate into vendor-adobe
## Cutline

### Include

| Item | Evidence | Rationale |
|---|---|---|
| Gap register with placement, owner and regression | [Closeout](adobe-compatibility-closeout.md) open gaps | Without it every fix risks the wrong layer |
| Shared-gap fixes with regression per gap | [Spec 064](../specs/064-adobe-parity-inventory/spec.md) inventory | Shared fixes unblock several rows at once |

### Defer

| Item | Evidence | Rationale |
|---|---|---|
| Order of closure batches beyond the first | Register critical path | Batches follow the dependency critical path once it exists |

### Split

| Item | Evidence | Rationale |
|---|---|---|
| Live-only rows A-11, A-13, DS-12 (required, blocked for authority) | Closeout | They remain required for the full bar. Live authority is spent; they stay open and visible, and no full label is possible while they are unproven |
| Vendor semantics versus shared fixes | [ADR-0067](../decisions/adr-0067-shared-gap-placement-and-delivery-boundary.md) (Proposed) | Each lands once, in its own layer |

### Risk-First

| Item | Evidence | Rationale |
|---|---|---|
| Shared-neutral gaps that block several rows | Register (day 1) | Highest reuse, lowest rework |

## JIG Handoff

- [Spec 071](../specs/071-alloy-full-parity-completion/spec.md), [spec 064](../specs/064-adobe-parity-inventory/spec.md), [spec 069](../specs/069-airlock-martech-library/spec.md) and [ADR-0067](../decisions/adr-0067-shared-gap-placement-and-delivery-boundary.md) (Proposed). Delivery order: [delivery plan](../delivery/alloy-delivery-plan.md). Architecture appetite: at most the existing layers.

### Architecture appetite

A leanness ceiling jig reads before drafting specs. Appetite / no-gos /
spike pointer only — shaper never names an ADR, module boundary, mechanism,
or design; jig decides those. This is the prospective half; jig's
leanness/YAGNI review lens is the retrospective complement, enforced at jig
review — not here.

- Investment posture (upper bound — "at most", never "at least"): At most fixes inside existing layers; no new framework
- Over-investment no-gos (over-builds to refuse): A speculative shared framework
- Spike (architectural risk to retire early): None
## Release-Check Criteria

- Every required pinned behavior (commands, options, results, errors, callbacks, side effects, and the currently excluded or unclaimed areas including media, push and streaming) is accepted on applicable source
- No required row is held, incompatible or unproven, including live-only rows blocked for authority. If any remains, the literal "full" label is not available and the release stays unshipped
- Mapping all rows to a placement is a milestone only and does not satisfy this release

_Last shaped: 2026-12-08_
