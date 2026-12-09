> Status: Draft. Campaign manifest for the Alloy delivery plan. One row per child. Session handles are role names, bound by the successor in its own durable coordination record. No session IDs live here.

# Campaign manifest

Plan: [delivery plan](alloy-delivery-plan.md). Reporting: [status](status.md).

## Rules

- Flat. A global coordinator (**Sol, default tier**) owns integration, shared contracts, formal validation, the single live lane, status, and every change to common docs or the spec board. Children use **Sonnet 5.5, default tier**. Start every session on the default tier.
- Children are created with `notify_on_idle` once or omitted, never always. Each child returns **one** result line per bounded result: `passed`, `stuck` or `blocked`, a link, one sentence. No polling, no routine chatter.
- Code changes go only through an isolated owned lane. A child edits only its owned paths.
- Retry: diagnose, make a justified correction, retry. Stop at 3 consecutive non-improving failures. Harness work: 4 hour cap, one coherent correction and one targeted retry per named tooling issue. No weakened checks, no counter resets.
- The coordinator binds the owner-facing conversation privately at launch and sends consolidated updates per the plan's reporting section.
- Live, browser or network effects need a fresh narrow owner grant. The 2026-12-08 local-fixture verification below is the only current browser grant; no live authority exists.
- Review gates stay as in [workflow](../workflow.md). Nobody fakes a review or status.

## Items

| Handle | Deliverable | Check | Depends on | Owned paths | Model |
|---|---|---|---|---|---|
| `coordinator` | Integration, shared contracts, formal validation, status updates, live lane | `workflow.py check-board`, `adr.py check-index`, spec lint on touched specs | none | `docs/delivery/status.md`, `docs/specs/README.md`, `docs/decisions/README.md`, `docs/releases/README.md` | Sol, default |
| `demo-value` | Spec 070: 070-01 three-arm record, then 070-02 reproduction by a second lane | `npm test` for touched suites, `npm run rig:alloy-decisions`, the offline measurement runner `node rig/adobe-path-budget.mjs` | none for day 1 freeze | `docs/specs/070-adobe-adopter-demo-value-experiment/`, new files under `probes/` or `rig/` named in the day 1 freeze | Sonnet 5.5, default |
| `demo-preflight-frame` | Finish the 070-03 runner-only response matrix; reconcile its offer scope check with the default-scope observation | [Independent frame critique](../specs/070-adobe-adopter-demo-value-experiment/reviews/slice-03-frame-critique.md), Jig readiness, spec lint and board audit | Passed on draft `dbc5df1d`; formal full-demo gates remain separate | Existing demo writer `adedaf36-4580-45cb-b5db-30e7927e6bb0` closed the frame correction; coordinator recorded and verified readiness | Sonnet 5.5, default |
| `demo-preflight-author` | Implement the 070-03 runner with SDK-free stubs, including the frozen journey, pre-Chrome checks and evidence | Coordinator ran `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-demo-preflight.test.js` (79 passing) and changed-file lint; independent compliance and craft passed | Compliance reviewed `00a6fac2`; craft reviewed `7c4a54e4`, which removed one unused helper. No Chromium or SDK load | Existing demo writer `adedaf36-4580-45cb-b5db-30e7927e6bb0`; coordinator owns reconciliation and publication | Sonnet 5.5, default |
| `demo-preflight-input-check` | Give the operator a repeatable SDK-free check of the actual checkout and committed fixture before requesting execution | `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-demo-preflight.test.js`; witness rejection of wrong revision, dirty checkout and wrong fixture bytes, and confirm the plain runner remains blocked | Published [input handoff](../specs/070-adobe-adopter-demo-value-experiment/preflight-run-card.md#129-input-provenance-handoff); draft 070-04 and review readiness before implementation. Build and launcher inputs stay out of scope | Existing demo writer owns the 070-04 draft, then `rig/adobe-demo-preflight-check.mjs` and `test/adobe-demo-preflight.test.js` after readiness. Original runner unchanged; coordinator owns validation and publication | Sonnet 5.5, default |
| `parity-map` | Spec 071-01: the gap register at `docs/delivery/gap-register.md`, status denominator proposal | Register covers each open inventory row and required pinned behavior once, each with classification, placement, regression, owner, plus critical path and batches | none | `docs/specs/071-alloy-full-parity-completion/`, `docs/delivery/gap-register.md` | Sonnet 5.5, default |
| `demo-reproducer` | 070-02 clean reproduction | Clean checkout reproduces or reports each difference | `demo-value` result | read-only plus its own result file | Sonnet 5.5, default |
| `shared-gap-<n>` | One closure lane per register gap (071-02 onward) | The row's recorded real-tag check plus a regression that fails without the fix | `parity-map` register reviewed, placement reviewed | The row's placed-layer paths only | Sonnet 5.5, default |
| `shared-gap-viewport` | 071-02 only: WIRE-01 / SR-30.3, preserve measured zero viewport dimensions in the existing environment context group | `AIRLOCK_REAL_CHROMIUM= npm test -- test/stock-context.test.js test/alloy-stock-shim.test.js test/adobe-069-01-handle-results.test.js`; witness red before green | Implemented and reviewed; recorded stock comparison pending | `core/stock-context.js`, `test/stock-context.test.js` | Sonnet 5.5, default |
| `shared-core-next` | Identify one existing shared-core behavior that diverges from pinned source and can be fixed without changing the contract | Cite both sources, the observable defect, exact owned paths and a focused offline red-to-green check; no edits during selection | Register and viewport fix published; frame and readiness before coding | Read-only until the selected candidate is recorded | Sonnet 5.5, default |
| `shared-gap-orientation` | 071-04: WIRE-01 / SR-30.2, fallback for missing or unrecognized device orientation | `AIRLOCK_REAL_CHROMIUM= npm test -- test/stock-context.test.js test/alloy-stock-shim.test.js test/adobe-069-01-handle-results.test.js`; witness red before green | Pinned source verified; independent frame/readiness before dispatch; recorded comparison required only for parity credit. Stop at three consecutive non-improving failures or any scope expansion | `core/stock-context.js`, `test/stock-context.test.js` only | Sonnet 5.5, default |
| `shared-gap-egress-diagnostic` | 071-05: NET-01/C7, preserve successful response if the unknown-handle diagnostic callback throws | `AIRLOCK_REAL_CHROMIUM= npm test -- test/egress-bridge-seam.test.js`; witnessed red before green | Implemented and reviewed; recorded stock comparison pending | `core/wrapped-sdk-host.js`, `test/egress-bridge-seam.test.js` only | Sonnet 5.5, default |
| `hook-environment-projection` | 071-06: WIRE-01 / SR-30.3 hook projection only; core collection unchanged | `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-069-01-handle-results.test.js test/stock-context.test.js`; red then green | Implemented and reviewed; recorded stock comparison pending | `adapters/eds/before-event-send.js`, `test/adobe-069-01-handle-results.test.js` | Sonnet 5.5, default |
| `viewport-stock-plan` | Prepare the recorded comparison for WIRE-01 / SR-30.3 | One run card with exact missing evidence, environment prerequisites, proposed commands, pass/fail rules, and permission boundary | Reviewed viewport fix published; preparation only | `docs/delivery/viewport-stock-comparison-plan.md` | Inherited planning session |
| `port-trial` | Port trial following the playbook | Playbook outcomes, [status](status.md) track 3 | Owner value decision, library choice, a drafted spec | Chosen by its spec | Sonnet 5.5, default |
| `ungrouped-activity-filters` | [071-07](../specs/071-alloy-full-parity-completion/slice-07-ungrouped-activity-filters.md): honor configured Alloy filters on the existing ungrouped link path | Existing SDK-free `eds-boot-alloy`, `adobe-b3-commands` and hermetic `adobe-b4-personalization` selectors; witness red and green; lint touched files; independent review | Published adopter guidance at `e0900b0c`; stock characterization and 064-25 contract. No storage or SDK change | `adapters/eds/link-click.js`, `adapters/eds/index.js`, existing tests named in check; coordinator owns integration and records | Sonnet 5.5, default |
| `ungrouped-activity-filters` follow-through | Forward the existing host-only filters at `initMartech` boot. Supplied handles keep their creation-time options | SDK-free `adobe-069-03-martech` and `eds-boot-alloy`; witness red and green; scoped lint and independent review | Published 071-07 at `c2b17cfa`. No grouping, storage, SDK, capability or reconfiguration support | Existing click-filter writer; `adapters/eds/martech.js` and focused existing tests; coordinator owns integration and records | Sonnet 5.5, default |
| `transient-click-grouping` | 071-08: with the existing explicit `clickCollection.eventGroupingEnabled` opt-in, hold the latest eligible internal link properties in one per-handle, data-only, same-page memory snapshot and merge them once into the next named event, as pinned Alloy 2.31.1 does. Target stays in the single immediate click event; grouping off or ineligible links keep current output | SDK-free `eds-boot-alloy`, `adobe-b3-commands`, hermetic `adobe-b4-personalization` and `adobe-069-03-martech`; witness red and green; deny, pending, revocation, disposal and handle isolation through the existing fake worker; scoped lint; frame review before code and independent review after | Published 071-07 follow-through at `ab9e1b37`; 064-25 AC1, AC2 and AC4 unchanged; pinned source `a175b806` (static read only). No storage, `clickData` grant, new public API, SDK, browser or live run | New single writer; `adapters/eds/link-click.js`, `adapters/eds/index.js`, `adapters/eds/martech.js`, new 071-08 slice, adopter click guidance and the named existing tests; coordinator owns integration and records | Sonnet 5.5, default |
| `activity-map-grouping` | 071-09: under the existing `clickCollection.eventGroupingEnabled` opt-in, save a click whose (filtered) properties are not a valid link but are valid activity-map data (page, link name, region, page ID type), as pinned Alloy 2.31.1 `createInjectClickedElementProperties.js:76-77` does, and recall only its activity-map `data` once into the next named event (`createRecallAndInjectClickedElementProperties.js:23-34`). Recall merges each part only when that part is valid. Document the pre-existing `minimalXdm` limitation exactly | SDK-free `eds-boot-alloy`, `adobe-b3-commands`, hermetic `adobe-b4-personalization` and `adobe-069-03-martech`; witness red and green; consent, revocation, disposal and grouping-off unchanged; scoped lint; frame review before code and independent review after | Published 071-08 at `d1f4eabc`; 064-25 AC1 unchanged (Target stays immediate); pinned source `a175b806` (static read only). No storage, `clickData` grant, new public API or DOM capability, SDK, browser or live run | New single writer; `adapters/eds/link-click.js`, new 071-09 slice, adopter click guidance and the named existing tests; coordinator owns integration and records | Sonnet 5.5, default |
| `dataset-id` | Honor Alloy 2.31.1 `sendEvent.datasetId` in the Airlock library, without broadening other event overrides | `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-069-03-martech.test.js test/adobe-069-01-handle-results.test.js test/adobe-b5-martech.test.js test/alloy-connector.test.js`; witness failure before fix, then verify the real adapter-to-connector path with the existing SDK-free seam and review the scoped diff | Owner approved this option only on 2026-12-08; use the [stock characterization](remaining-frontier.md#contained-stock-datasetid-check), no new SDK run | Alloy bridge, EDS Alloy send path, Alloy connector, and the named existing tests; coordinator owns integration and delivery records | Sonnet 5.5, default |

**Dataset option decision (2026-12-08):** Allow the page to select the event
dataset through Alloy 2.31.1's `sendEvent.datasetId` option. This replaces the
drop for that option in [069-03 AC6](../specs/069-airlock-martech-library/slice-03-martech-library.md).
Alloy still owns validation and mapping. Airlock drops page-supplied
`edgeConfigOverrides`, so stock precedence over an explicit page override
does not apply here. The exception does not change the datastream or endpoint,
or bypass consent or egress controls.

The independent review passed on `455ce57b`. The tests failed on the old
path and passed with the fix: 158 SDK-free tests passed, with 32 browser cases
skipped. The tests stop at Alloy's command boundary. They do not establish
wire behavior or count as accepted stock parity.

**C7 continuation boundary (2026-12-08):** No adjacent NET-01 fix was admitted.
Adjacent NET-01 residuals do not meet the bounded criteria: C3 lacks a pinned
non-string body case, C4 is chamber-specific, C5 needs an endpoint policy
decision without a demonstrated stock failure, and C8 changes cross-instance
quota ownership. Other diagnostic call sites do not inherit C7 authorization.
The [viewport run card](viewport-stock-comparison-plan.md) records the owner's
hold for real-page evidence; it does not authorize an SDK or browser run.

The [remaining-frontier pass](remaining-frontier.md) uses the register's existing closure batches 1–6
and proof groups (a)–(e). The parity-map lane records what is already done, the
first eligible implementation or hermetic regression, and the specific gates
for what remains. In parallel, the function-contract lane prepares the open
SR-17 tracker-helper choice in the existing options note. Neither lane changes
the outcome count or authorizes execution outside the existing scope.

Formal runtime checks (full suites, spec lint, board and index checks) belong to the coordinator and run once after a settled batch. A lane runs its own TDD or targeted commands only when its kickoff explicitly delegates them. Repo-relative check commands come from `package.json` (`npm test`, `npm run lint`, `npm run rig:*`). The spec helpers are `workflow.py` and `adr.py` from the jig spec-workflow and adr-workflow skills.

## Local-fixture verification

Admitted 2026-12-08 on `e5797842`. This is a serial, coordinator-owned lane. The grant does not lift the real-page viewport hold or authorize demo measurement.

The local-fixture grant also lifts the former offline-preflight hold for one bounded adopter smoke: run the existing 069-05 eager/lazy display pattern once per arm with verified local assets and the same synthetic answer, under the proven containment. Check page view, rendered offer and exactly one display report. This is not the 070 ten-load preflight or a comparative performance sample.

The continuation covers one distinct stock case: `sendEvent.datasetId` on the existing empty-state `s1-base` replay, with synthetic responses and a fresh containment check. Verify the warning, mapping, conflicting override precedence and rejected type. This does not repeat `configure.edgeConfigId`, reopen E-07 or modify 069-03's config pin. The [receipt](remaining-frontier.md#contained-stock-datasetid-check) records the result.

| Step | Check | Depends on |
|---|---|---|
| Verify containment with no SDK | Use installed controls only; prove a clean Chromium process can read a loopback fixture while browser and descendant traffic to external IPv4, IPv6 and UDP destinations is denied at the process boundary. Page interception is not the boundary. Preserve failures and stop before SDK load on any unverified path. | Local browser, runner and default-deny control available |
| Run applicable fixture comparisons | Reuse existing fixtures and the replay harness after inspecting their request rules and SDK paths. Run in the same verified containment; record source tree, SDK digest, fixture identities, environment, exact commands and observed outcomes. | Verified containment; applicable local inputs |
| Review and publish | Preserve prior receipts and source-identity failures. Distinguish replay evidence from matched stock outcomes; no acceptance credit without applicable proof. Use a guarded fast-forward to `vendor-adobe`. | Recorded check results |

No downloads, live calls, credentials, deployment, activation, host-wide security changes, or new public contracts. Keep attempts and stop after three consecutive non-improving failures on one issue or a genuine blocker.

The [verification receipt](remaining-frontier.md#contained-local-fixture-verification-2026-12-08) records what ran and what remains blocked.

## What can start now

- **Bounded shared-core continuation:** the coordinator advances each eligible dependency after its preceding result, without waiting for routine owner approval. For each admitted fix, record the pinned-source discrepancy, existing contract, owned paths, local check, and stop conditions before dispatch. Independent review and isolated regression can finish implementation before stock evidence; the fix remains implemented but unverified until its recorded comparison passes. Retire a candidate that needs a new feature, bridge, public contract, or architecture decision. Stop when no bounded safe path remains or a product decision or permission is needed. No browser, stock SDK, live capture, deployment, or change to the demo hold is authorized by this rule.

- **Safe to start:** `demo-value` day 1 (freeze contract, access, baseline and rules; docs only until the freeze is reviewed) and `parity-map` (docs only). Both start on the first working day. The successor records the actual start.
- **Waits for readiness or review:** any new code change under `core/`, `adapters/eds/`, `connectors/` or `rig/` needs the applicable [workflow](../workflow.md) gates before dispatch. See the [spec board](../specs/README.md) for current slice states. A `shared-gap-<n>` lane waits on the register, a scoped placement review, and any actual contract or branch dependency. The coordinator dispatches in-plan work or records the reason and revisit trigger for deferral.
- **Waits for the owner:** the port trial (value decision, library), any live step, any paid service or tool purchase or scope expansion, any numeric band. Agent work the owner already requested needs no further ask.

## Successor binding record

The coordinator creates a durable record (outside this repo or in its own private notes) that binds each handle to its session, the start time of the 3 day experiment and the owner-facing conversation. It is not committed here.
