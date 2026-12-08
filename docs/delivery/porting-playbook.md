> Status: Draft. A proposed process for the next bounded library port. It changes no release scope, review convention or permission.

# Porting playbook

How to take one browser library through the airlock, with a budget. Used by the [library port trial](../releases/library-port-trial.md). Order and owners are in the [delivery plan](alloy-delivery-plan.md).

## Read this first

- The 48 hour target, the 4 hour cap on unplanned harness repair and the one hour adopter target are **unvalidated process budgets**. Nobody has measured them on a fresh port. They are things to test, not promises.
- The 48 hours are elapsed hours from admission, including blocked time. A blocked result is not delivery, and a trial that ends blocked is reported as closed failed. Reporting "blocked" inside the budget keeps the work bounded, and that is all it does.
- The Alloy work does not reset or count as a fresh 48 hour success. Its history stays as it is.
- The GA4, Ads and Pixel connectors already exist. They reimplement the wire protocol. They are **not** ports of the official SDKs unless a port is explicitly scoped and delivered.
- Nothing here promises compatibility with an arbitrary SDK.

## 1. Define the product before dispatch

Pick one exact library version and the adopter journey that makes the connector useful. State the contract as one of:

- **Full:** the complete pinned public API, with options, results and side effects.
- **Named subset:** approved before implementation, with explicit exclusions.

They are different products. A subset never turns into "full compatibility" because its tests pass, and nobody shrinks the contract after seeing a failure.

Start from one short job manifest that points at existing artifacts:

| Input | Required content |
|---|---|
| Library | Exact source or bundle, version, license, upstream tests |
| User outcome | A runnable adopter journey and its required behavior |
| Contract | Commands, options, results, callbacks, state, observable effects |
| Runtime | Airlock host and bridge version, existing extension points |
| Boundaries | Allowed endpoints, storage, rendering, consent, failure behavior |
| Checks | Existing test and build commands, the stock-versus-chamber comparison |
| Authority | Approved effects, targets, limits and expiry, if live work is needed |
| Limits | Time budget, cost reported (owner-set ceiling if any), repair limits, stop conditions |

Tools produce paths, hashes and receipts. The owner supplies the business contract, permissions and real policy decisions.

## 2. Schedule (proposed ceilings, measured from job admission)

Finishing a phase early starts the next one. These are not waiting periods.

| Elapsed | Work | Exit |
|---|---|---|
| 0 to 2 h | Feasibility and access check | Go, smaller contract, architectural blocker or external blocker |
| 2 to 6 h | Stock baseline, frozen comparisons | Reproducible stock behavior and a trustworthy comparator |
| 6 to 24 h | Thin connector on production entry points | One useful journey works, affected regressions pass |
| 24 to 36 h | Close the agreed contract, batch reviews | No unexplained differences or open safety blockers in claimed behavior |
| 36 to 48 h | Independent adopter reproduction, bounded live check if required | Installable artifact, instructions, evidence, rollback |

No working end-to-end journey by hour 24 means stop adding features and return the failed assumption and the smallest decision needed. At hour 48 the attempt ends with its real outcome. Continuing is a new, explicitly funded owner decision and does not erase the attempt.

## 3. Fail feasibility early

Answer with source or executable evidence:

- Can the official library run unchanged on the existing wrapped-SDK host?
- Which browser dependencies are reads, writes, callbacks or synchronous calls?
- Can existing capabilities keep semantics and ordering?
- Is a stock baseline available without new provisioning?
- Do credentials, fixture rights, assets and live permissions exist?
- Can upstream tests or a small stock differential serve as the oracle?

| Dependency | Route |
|---|---|
| Existing Airlock capability | Reuse it |
| Small vendor-specific translation | Connector |
| Safe existing page-side facility | Explicit bounded host integration |
| Missing shared runtime capability | Separate platform prerequisite, own owner decision |
| Arbitrary synchronous DOM access or incompatible callbacks | Prove a safe design or stop |

A new runtime architecture or a general compatibility framework is not a two-day connector task. Placement of any gap follows [ADR-0067](../decisions/adr-0067-shared-gap-placement-and-delivery-boundary.md) (Proposed). A Node VM is not a security sandbox.

## 4. Same scenarios against stock and Airlock

Each claimed behavior has an executable scenario, an expected observation and its evidence source. Reading source is not a runtime pass. Run each scenario through the pinned stock library, then through the production Airlock loader, connector, serialized boundary and host, with comparison rules frozen before implementation.

Compare more than request JSON: inputs, results, errors, event ordering, storage, consent changes, rendering, network effects, teardown. Reuse upstream tests where they cover the contract. Recorded responses drive the offline loop; where acceptance needs real vendor responses, provenance-bound recordings stay mandatory and synthetic results stay labelled. Replay rejects unknown or exhausted requests, with no last-response fallback. Each fixed defect keeps a failing actual-path case and its passing result.

## 5. Keep the team small

One persistent implementation session in one owned checkout, plus the repository's required review passes (compliance, craft, architecture when declared). The coordinator owns the contract, integration, formal validation and any live dispatch. Batch findings into one correction. No agent bypasses a gate to meet the deadline.

## 6. Cap infrastructure work

Use existing tools first. For a named failing condition: record it, allow one coherent correction and one targeted retry, then stop that lane and return the evidence and the decision needed. Do not restart the counter by renaming the defect or changing sessions. Cap unplanned harness repair at 4 hours in the attempt (unvalidated). A real safety defect still blocks. Reaching the cap means stop, never weaken the check. Unavoidable platform work becomes its own bounded deliverable and is not counted as a delivered connector.

## 7. Live work is a small, explicit final lane

Most work runs offline on retained fixtures. If live work is needed, it needs a fresh narrow owner grant for one reviewed finite operation: exact targets, allowed actions, traffic and time caps, retry allowance, latest start and independent cleanup. An expired grant is never reused. Changing targets, effects or limits needs a new decision. Raw evidence stays private; only validated, redacted data is exported. This playbook authorizes nothing.

## 8. Adopter result

A successful port supplies a connector referencing the unmodified pinned SDK where feasible, configuration and a minimal example on the shipped API, explicit consent, failure and unsupported-feature behavior, a conformance command on the existing runner, the required real evidence and an update and rollback path. Someone who did not write it reproduces the integration from a clean environment using only the published package and instructions. The one hour hands-on target is unvalidated; setup and blocked time are measured separately and both count toward total time.

## 9. Outcomes

| Outcome | Counts as delivery |
|---|---|
| Full contract delivered | Yes |
| Approved subset delivered, labelled precisely | Yes |
| Technically infeasible within constraints | No |
| Blocked or budget exhausted | No. Report the trial as closed failed, never as a shipped port or process proof |

Progress is reported as accepted required behaviors over a frozen total, with the [status format](status.md), not test counts.

## 10. Prove the process

Preregister one representative fresh library and its full agreed contract, run the process once, and publish the real elapsed time, spend, human interventions and exclusions. One success is preliminary. Repeat before promising anything about arbitrary libraries. Repeated failure on a reusable platform gap means the architecture or the adoption claim needs revision.

## Foundations

Reuses the wrapped-SDK host, the capability boundary and the connector archetypes in [architecture](../architecture.md), and the martech library and its stated differences in [ADR-0065](../decisions/adr-0065-airlock-martech-library.md). Review passes and transitions are in [workflow](../workflow.md).
