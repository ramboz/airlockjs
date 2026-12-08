> Status: Draft. Campaign manifest for the Alloy delivery plan. One row per child. Session handles are role names, bound by the successor in its own durable coordination record. No session IDs live here.

# Campaign manifest

Plan: [delivery plan](alloy-delivery-plan.md). Reporting: [status](status.md).

## Rules

- Flat. A global coordinator (**Sol, default tier**) owns integration, shared contracts, formal validation, the single live lane, status, and every change to common docs or the spec board. Children use **Sonnet 5.5, default tier**. Start every session on the default tier.
- Children are created with `notify_on_idle` once or omitted, never always. Each child returns **one** result line per bounded result: `passed`, `stuck` or `blocked`, a link, one sentence. No polling, no routine chatter.
- Code changes go only through an isolated owned lane. A child edits only its owned paths.
- Retry: diagnose, make a justified correction, retry. Stop at 3 consecutive non-improving failures. Harness work: 4 hour cap, one coherent correction and one targeted retry per named tooling issue. No weakened checks, no counter resets.
- The coordinator binds the owner-facing conversation privately at launch and sends consolidated updates per the plan's reporting section.
- Live, browser or network effects need a fresh narrow owner grant, requested by the coordinator. None exists today.
- Review gates stay as in [workflow](../workflow.md). Nobody fakes a review or status.

## Items

| Handle | Deliverable | Check | Depends on | Owned paths | Model |
|---|---|---|---|---|---|
| `coordinator` | Integration, shared contracts, formal validation, status updates, live lane | `workflow.py check-board`, `adr.py check-index`, spec lint on touched specs | none | `docs/delivery/status.md`, `docs/specs/README.md`, `docs/decisions/README.md`, `docs/releases/README.md` | Sol, default |
| `demo-value` | Spec 070: 070-01 three-arm record, then 070-02 reproduction by a second lane | `npm test` for touched suites, `npm run rig:alloy-decisions`, the offline measurement runner `node rig/adobe-path-budget.mjs` | none for day 1 freeze | `docs/specs/070-adobe-adopter-demo-value-experiment/`, new files under `probes/` or `rig/` named in the day 1 freeze | Sonnet 5.5, default |
| `parity-map` | Spec 071-01: the gap register at `docs/delivery/gap-register.md`, status denominator proposal | Register covers each open inventory row and required pinned behavior once, each with classification, placement, regression, owner, plus critical path and batches | none | `docs/specs/071-alloy-full-parity-completion/`, `docs/delivery/gap-register.md` | Sonnet 5.5, default |
| `demo-reproducer` | 070-02 clean reproduction | Clean checkout reproduces or reports each difference | `demo-value` result | read-only plus its own result file | Sonnet 5.5, default |
| `shared-gap-<n>` | One closure lane per register gap (071-02 onward) | The row's recorded real-tag check plus a regression that fails without the fix | `parity-map` register reviewed, placement reviewed | The row's placed-layer paths only | Sonnet 5.5, default |
| `shared-gap-viewport` | 071-02 only: WIRE-01 / SR-30.3, preserve measured zero viewport dimensions in the existing environment context group | `AIRLOCK_REAL_CHROMIUM= npm test -- test/stock-context.test.js test/alloy-stock-shim.test.js test/adobe-069-01-handle-results.test.js`; witness red before green | 071-01 done, pinned source anchored, independent frame/readiness, locked local runner; recorded stock comparison required for acceptance, not this implementation | `core/stock-context.js`, `test/stock-context.test.js` (may exercise the two existing projection helpers here; no production edits outside core) | Sonnet 5.5, default |
| `port-trial` | Port trial following the playbook | Playbook outcomes, [status](status.md) track 3 | Owner value decision, library choice, a drafted spec | Chosen by its spec | Sonnet 5.5, default |

Formal runtime checks (full suites, spec lint, board and index checks) belong to the coordinator and run once after a settled batch. A lane runs its own TDD or targeted commands only when its kickoff explicitly delegates them. Repo-relative check commands come from `package.json` (`npm test`, `npm run lint`, `npm run rig:*`). The spec helpers are `workflow.py` and `adr.py` from the jig spec-workflow and adr-workflow skills.

## What can start now

- **Bounded 071-02 exception:** only `shared-gap-viewport` may implement before recorded stock evidence. Its reviewed fix is tracked as implemented but unverified until the recorded request/response comparison passes. This does not change any other lane's gate or authorize a new capture.

- **Safe to start:** `demo-value` day 1 (freeze contract, access, baseline and rules; docs only until the freeze is reviewed) and `parity-map` (docs only). Both start on the first working day. The successor records the actual start.
- **Waits for readiness or review:** any code change under `core/`, `adapters/eds/`, `connectors/` or `rig/`. The slice must be READY_FOR_IMPLEMENTATION, and 070-01 and 071-02 are DRAFT today. Moving them forward needs the owner or reviewer gates in [workflow](../workflow.md). `shared-gap-<n>` waits on the register, a scoped placement review, and any actual contract or branch dependency. The coordinator dispatches in-plan work or records the reason and revisit trigger for deferral.
- **Waits for the owner:** the port trial (value decision, library), any live step, any paid service or tool purchase or scope expansion, any numeric band. Agent work the owner already requested needs no further ask.

## Successor binding record

The coordinator creates a durable record (outside this repo or in its own private notes) that binds each handle to its session, the start time of the 3 day experiment and the owner-facing conversation. It is not committed here.
