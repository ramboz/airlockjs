> Status: Draft. Delivery plan for the Alloy work, prepared 2026-12-08. It sets order, owners and reporting. It does not change release status, the parity bar or any permission.

# Alloy delivery plan

Front door for the three tracks below. Start here, then read [status](status.md) and the [campaign manifest](campaign-manifest.md).

## In plain words

Three things run in this order of priority:

1. **Demo and value** (3 working days). Does an adopter site get a better result through Airlock than through competent phased stock `aem-martech`?
2. **Full Alloy parity completion**, in parallel. Close the remaining gaps to the pinned Alloy 2.31.1 bar. The first deliverable is a gap register, due in the first working day.
3. **Next-library port trial** (48 hours), only after the owner records a value decision on the demo.

The parity bar does not change. No finish date is promised. Nothing here approves numeric performance bands or live access. Agent work the owner asked for is authorized, with its cost reported, and needs no extra approval.

**Owner-authorized execution priority is not release qualification.** The owner told us to execute in this order. The three release plans stay `candidate` until the owner commits them. The existing [Adobe Compatibility & Adoption](../releases/adobe-compatibility.md) plan (committed) and its history are untouched.

## Records

| Track | Release plan (candidate) | Spec | Other |
|---|---|---|---|
| Demo and value | [Alloy adopter value demo](../releases/alloy-adopter-value-demo.md) | [070](../specs/070-adobe-adopter-demo-value-experiment/spec.md) (DRAFT), reuses [057](../specs/057-adobe-adoption-release-qualification/spec.md), [069](../specs/069-airlock-martech-library/spec.md) | |
| Full parity | [Alloy full parity completion](../releases/alloy-full-parity-completion.md) | [071](../specs/071-alloy-full-parity-completion/spec.md), reuses [064](../specs/064-adobe-parity-inventory/spec.md), [069](../specs/069-airlock-martech-library/spec.md) | [Coordinator dispatch rules](#gap-register) |
| Port trial | [Next-library port trial](../releases/library-port-trial.md) | none yet, drafted after the library is chosen | [Porting playbook](porting-playbook.md) |

Evidence base: [closeout](../releases/adobe-compatibility-closeout.md), [report](../releases/adobe-compatibility-report.md), [slate](../releases/README.md). Specs 070 and 071 and ADR-0067 carry provisional local numbers reserved with `--no-push`. They are not on `origin/main`, and the owner or the integrating session decides when they are published.

## Order and dependencies

```mermaid
flowchart LR
  A[Day 1: freeze contract, access, baseline, rules] --> B[Day 2: run journey and measurements]
  B --> C[Day 3: independent clean reproduction and recommendation]
  C --> D{Owner value decision}
  D -->|continue or revise| E[Port trial, 48 h]
  D -->|stop| F[Port trial not started]
  G[Day 1: gap register] --> H[Shared-gap closure lanes]
  G --> I[Status denominator for parity]
```

- The demo and the gap register start together. They share no files, except that shared-contract changes go through the coordinator.
- The port trial waits for the value decision. It is not started speculatively.
- Closure lanes (071-02 onward) wait for the register and for placement review. The [bounded shared-core rule](campaign-manifest.md#what-can-start-now) separates implementation from recorded acceptance for admitted fixes. 069-04 (READY, low priority) is not started unless the register puts it in scope.

## Gap register

One register at `docs/delivery/gap-register.md`, created by slice 071-01. One row per open inventory row or gap, no duplicates of tracked specs or bugs. Closed 064-15, 064-16, 064-32 and bug 008 stay closed.

| Column | Meaning |
|---|---|
| Row | Inventory row or contract item |
| Placement | Primary layer: shared runtime, shared wrapped-SDK host, Alloy connector, EDS adapter, or tooling outside the runtime. Link supporting work in other layers without counting it again. |
| Reason | Why that layer owns the change and which evidence supports that placement |
| Regression | The check that fails without the fix |
| Owner | One lane or role handle |
| State | open, held (with blocker), closed (with evidence link) |
| Linked work | For a dependency in another layer, record or link its owner, paths, boundary contract, landing branch, integration order and state. Do not count it as another outcome. |

Coordinator dispatch rule: shared-neutral behavior is fixed once in core or the shared wrapped-SDK host. Vendor SDK behavior stays vendor-side; EDS page translation stays in the adapter. Harness tooling stays out of the runtime. A cross-layer outcome still has one owner and one end-to-end check. Supporting work names its owner, paths, boundary contract, landing branch and integration order. The coordinator dispatches ready, in-plan work to the owning lanes and records out-of-plan work as deferred, with the reason and a trigger to revisit it. A required outcome stays visible even when some work is deferred. Changes outside `vendor-adobe` still need separate repository-owner approval; actual product or architecture changes still follow their own review gates.

Evidence limits that carry over: the 51 compared-clean rows are not "51 of 123 behaviors covered", and differential rows are not accepted. The accepted `vendor-adobe` source differs from a private notification candidate, so nothing from the candidate is merged or claimed here. The measured source and the all-12 identity rule stay as the existing report states them. Performance bands for the Adobe path are not approved.

## Pending decisions

Not silent gates. Each is an open question for the owner.

| Decision | Needed by | State |
|---|---|---|
| Numeric performance bands for the Adobe path | Before any pass or fail claim | Not approved. The demo reports differences only. |
| Paid services, tool purchases or scope expansion | Before buying or expanding | Not approved. Requested agent work is authorized with no numeric ceiling set; the coordinator reports its cost. |
| Live or hosted access | Before any live step | None. The V19 hosted attempt failed its first identity check and its grant is spent. The cause is unverified. The coordinator asks for a new narrow grant if needed. |
| Value decision on the demo | End of day 3 | Pending, opens the port trial |
| Which library to port | Before the trial | Pending |
| Commit the three release plans (candidate to committed) | Owner's choice | Pending |
| Publishing provisional spec and ADR numbers | Integration | Pending |

## Reporting

Short and event-driven. It is not a project of its own.

**When.** The global coordinator sends one concise update to the owner-facing conversation on each substantive child completion, accepted milestone, new or resolved blocker, or required owner decision. Simultaneous results go in one update. The coordinator binds the owner-facing conversation privately at launch (the current front door), and keeps [status](status.md) current in the repo.

**What.** Overall status and each of the three tracks, each with percent complete, green, yellow or red, the one-line outcome achieved and the next step or blocker. Later updates show changed items only. The full one-level breakdown lives in status. No helper or test-count narrative.

**Percent.** The denominator is the accepted required outcomes of the track, frozen and visible in status before work starts. It is not effort, time spent, tests passing or inventory evidence classes. Milestone weights follow the number of required outcomes in each milestone, not the number of labels. A historical outcome counts only with applicable evidence. Partial work counts as incomplete. Until the baseline mapping is reconciled, status shows **baseline pending**, not an invented number. Full-Alloy coverage is never inferred from 51 of 123 compared-clean rows or by treating differential as accepted.

**Overall.** Equal weight per active track (a track not yet admitted is left out and marked, not counted as 0%), rounded down to a whole percent. Any change of scope, weight or denominator is recorded in status with the date and the reason, and is never made silently, for example by cutting scope to raise a number.

**RAG.**

- Green: on track inside the agreed scope and appetite.
- Yellow: at risk, or a decision is pending.
- Red: blocked, failed or past appetite.

Planned downstream waiting (for example the port trial before the value decision) is shown as queued, not as a blocker. Overall RAG follows the critical path, not the task count.

**Authority.** Status links short evidence and carries a last-update date. It does not copy JIG lifecycle state; the spec board and slice files stay the authority. Each child returns exactly one actionable native handoff per bounded result. No `notify_on_idle: always`, no polling of children.

## Working rules

- Orchestration is flat. A global coordinator (Sol, default tier) owns integration, shared contracts, formal validation and the single live lane. Children (Sonnet 5.5, default tier) own bounded lanes. See the [manifest](campaign-manifest.md).
- Code changes go through isolated lanes with owned paths. Common docs and the spec board are changed only by the coordinator.
- Retry: diagnose, make a justified correction, retry. Stop at 3 consecutive non-improving failures. Harness work has a stricter 4 hour cap, with one coherent correction and one targeted retry per named tooling issue. No weakened checks and no counter resets.
- A blocked result is not delivery. See the [playbook](porting-playbook.md).
