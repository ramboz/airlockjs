# Release Plan: Alloy adopter value demo

## Status

`candidate`

Allowed statuses: `candidate`, `committed`, `shipping`, `shipped`, `dropped`.
Do not move a plan from `candidate` to `committed` without an explicit user decision.
## Problem / Baseline

- Airlock has shown it can run the supported Alloy page-view and offer journey, but not that an adopter site gets a better result than competent phased stock aem-martech. The only measurement so far is an offline lab with a synthetic offer and synthetic latency (0 ms TBT in both arms, journey about 92 ms longer, LCP +12 ms). That is neither a business win nor a whole-product failure. The owner needs a value decision, not another capability claim.
## Appetite

- 3 working days for the experiment, with the start and each checkpoint recorded by the successor coordinator. Day 1 freeze contract, access, baseline and rules. Day 2 run the equivalent journey and measurements. Day 3 independent clean reproduction and a continue, revise or stop recommendation. Architecture appetite is a ceiling: at most the existing shared and Alloy surfaces, no new runtime layer.
## Solution Outline

- Run one supported adopter journey through three equivalent arms: no martech (no SDK, no vendor traffic), competent phased stock aem-martech, and Airlock. The journey uses the pinned unmodified SDK through the actual product entry, with explicit consent and context, a real owned non-empty Target offer with native display semantics, a correctly routed Analytics page event, a trusted interaction, and revocation and failure governance. Required vendor semantics compare stock against Airlock. Controlled measurement is separate from the genuine vendor confirmation; a synthetic or replay record alone cannot close the strong demo, and blocked live access means a blocked demo. Preregister workload, device, repetitions, noise handling, analysis and numeric benefit and regression rules before comparative outcomes (calibration may come first). Metrics: startup, main-thread work, interaction, LCP, CLS, completeness and end-to-end latency. Owner-authorized execution priority is separate from release qualification: this plan is a candidate until the owner commits it.

### Vertical Scopes (delivery order)

Ordered thinnest-demoable-path-first. Each scope must deliver end-to-end,
demoable value on its own (not "just the data model" / "just the parser").

1. One adopter page runs the same journey in all three arms with real vendor confirmation and a preregistered measurement, and produces a frozen, reproducible record
2. A second session reproduces the record from a clean checkout and writes a continue, revise or stop recommendation for the owner
## Risks / Rabbit Holes

- Synthetic offer or latency gets read as a business win or as the vendor confirmation. Mitigation: label every synthetic input; synthetic or replay evidence never closes the strong demo.
- The accepted vendor-adobe head differs from the private notification candidate. Do not merge candidate code or claim its measurements for vendor-adobe without proving applicability.
- Live access is not available. Any live step needs a new narrow owner grant; the last hosted attempt (V19) failed its first identity check and its grant is spent.
## No-Gos

- Comparative outcomes before the numeric benefit and regression rules are preregistered (the owner approves bands before any success claim)
- Buying paid services or tooling, or expanding scope, without an explicit owner decision. Requested agent work is authorized; report its cost.
- Any live, browser or network acquisition without a fresh narrow grant
- Treating the demo as full Alloy parity or as a verdict on the whole product
## Cutline

### Include

| Item | Evidence | Rationale |
|---|---|---|
| Three-arm journey on one adopter page | [Closeout](adobe-compatibility-closeout.md) lab limits | It is the smallest run that can show value |
| Independent clean reproduction and recommendation | Owner request | The owner needs a decision input, not a claim |

### Defer

| Item | Evidence | Rationale |
|---|---|---|
| Field data and production edge latency | Closeout lab limits | The strong demo needs real vendor confirmation, not field data |
| Extra libraries | [Porting trial](library-port-trial.md) | Waits for the value decision |

### Split

| Item | Evidence | Rationale |
|---|---|---|
| Live confirmation run (required, not deferrable) | V19 blocker receipt (private custody) | Needs a new narrow owner grant, handled by the coordinator. Blocked means the demo is blocked |

### Risk-First

| Item | Evidence | Rationale |
|---|---|---|
| Freeze equivalence rules, baseline and numeric benefit and regression rules on day 1 | Existing lab used synthetic inputs | A late rule change would invalidate the comparison |

## JIG Handoff

- [Spec 070](../specs/070-adobe-adopter-demo-value-experiment/spec.md), plus existing [spec 057](../specs/057-adobe-adoption-release-qualification/spec.md) and [spec 069](../specs/069-airlock-martech-library/spec.md). Delivery order and owners: [delivery plan](../delivery/alloy-delivery-plan.md). Architecture appetite: at most reuse of the existing shared wrapped-SDK host and martech library.

### Architecture appetite

A leanness ceiling jig reads before drafting specs. Appetite / no-gos /
spike pointer only — shaper never names an ADR, module boundary, mechanism,
or design; jig decides those. This is the prospective half; jig's
leanness/YAGNI review lens is the retrospective complement, enforced at jig
review — not here.

- Investment posture (upper bound — "at most", never "at least"): At most reuse of existing surfaces; no new runtime layer
- Over-investment no-gos (over-builds to refuse): A new framework or abstraction for the demo
- Spike (architectural risk to retire early): None
## Release-Check Criteria

- Genuine vendor confirmation exists on applicable source (real owned Target offer, Analytics page event, trusted interaction, revocation and failure governance)
- Preregistered rules exist before the frozen three-arm record, which is reproduced independently
- Recommendation states continue, revise or stop with the evidence and its limits

_Last shaped: 2026-12-08_
