# Spec Status Board

> Status: Draft (wizard-generated)
>
> Current state of all specs for airlock. Update after each slice transition.
>
> A leading 🔬 in the Slice column flags slices marked `kind: spike` in
> their frontmatter — timeboxed investigation, not feature work. The
> marker is recomputed from each slice's `kind:` field on every regen
> by `workflow.py status-board`; it is never stored separately in this
> file.
>
> Related: [Bug Status Board](../bugs/README.md). Check both boards before
> folding reported defects into spec acceptance criteria.

**Use-case traceability:** the [product-vision catalog](../product-vision.md#use-cases) covers customer,
integrator, and operator goals. Each spec's `use_cases:` frontmatter records its contribution to those
goals, not completion of every adoption proof. Run `workflow.py progress --project-dir .` for linked
slice progress and `workflow.py coverage --project-dir .` for reference coverage. Scaffolding and
internal mechanisms can remain unanchored; live-validation residuals and release gates are not retired
by a DONE slice or a green coverage report.

**Adobe-first portfolio:** [064](064-adobe-parity-inventory/spec.md) (owner decisions D1-D7 recorded 2026-11-12;
its live slices are READY_FOR_IMPLEMENTATION and the spec rolls up as IN_PROGRESS) is the frozen Adobe parity inventory for Alloy 2.31.1
and the capture plan under [ADR-0061](../decisions/adr-0061-definition-of-done-vendor-compatibility.md).
Its slices are on the board below, in this order: 064-02 T2 (datastream setting list and command reconcile),
064-03 B0 (capture tooling and shared comparator field rules), 064-04 CAP (the capture session), then
064-17 to 064-22 for B1 (pilot) through B6, 064-27 (Alloy storage grant), and 064-15 B7 and 064-16 B8 (release-check wiring). 064-01 (T1) and
064-05 to 064-14 are abandoned with a note (Alloy-source simplification, 2026-11-13). Specs 065
and 066 are reserved for the Google and Meta inventories.

Spec 064 section 7 sets the disposition of the earlier Adobe specs. [051](051-adobe-integration-proving-ground/spec.md)
stays in progress only until its slices are dispositioned: 051-02 and 051-03 are abandoned,
051-09 is reframed as B1 plus the built part of B2 (new numbering), and 051-01, 04, 05, 06, 07 and 08 stay DONE
and are reused. One [configured stock/chamber positive](051-adobe-integration-proving-ground/slice-09-configured-positive-witness.md)
remains as evidence. Specs 052-055 are superseded by slices B1-B6, 057 is reframed as B7 and B8,
and 056 stays as the nonblocking follow-up. Each carries a dated rescope note.

[ADR-0039](../decisions/adr-0039-airlock-boundary-acceptance.md) requires actual
stock/chamber wire, governed egress, native notifications and real response and
rendering, partly superseded by ADR-0061 (recorded real-tag fixtures prove each slice; live
checks run at the release check). Further reporting is a [nonblocking follow-up](../releases/adobe-reporting-follow-up.md);
full SDK coverage, adoption and performance remain required. Historical
preflight and partial-smoke evidence is preserved in the
[051 task history](051-adobe-integration-proving-ground/tasks.md). Source checks
do not grant live authority.

| Spec | Slice | Status | Notes |
|------|-------|--------|-------|
| [001-adopt-jig](001-adopt-jig/spec.md) | 001-01 — bootstrap | **DONE** | worked example; review boxes satisfied by deterministic completion check |
| [002-first-spec](002-first-spec/spec.md) | 002-01 — replace-me | UNKNOWN | replace with your first real spec — run `/jig:spec-workflow` |
| [003-risk-retirement-spike](003-risk-retirement-spike/spec.md) | 🔬 003-01 — baseline + measurement rig | **DONE** |  |
| [003-risk-retirement-spike](003-risk-retirement-spike/spec.md) | 🔬 003-02 — the airlock worker path | **DONE** |  |
| [003-risk-retirement-spike](003-risk-retirement-spike/spec.md) | 🔬 003-03 — scoreboard + the answer | **DONE** |  |
| [004-uc2-ga4-eds](004-uc2-ga4-eds/spec.md) | 🔬 004-01 — Worker + Trusted Types under the EDS CSP | **DONE** |  |
| [004-uc2-ga4-eds](004-uc2-ga4-eds/spec.md) | 004-02 — bundle + lazy-phase boot + `push()` contract | **DONE** |  |
| [004-uc2-ga4-eds](004-uc2-ga4-eds/spec.md) | 004-03 — GA4 ctx from `_ga` cookies (mediated cookie capability) | **DONE** |  |
| [004-uc2-ga4-eds](004-uc2-ga4-eds/spec.md) | 004-04 — end-to-end GA4 + before/after Lighthouse | **DONE** |  |
| [005-uc1-pzn-exposure](005-uc1-pzn-exposure/spec.md) | 005-01 — exposure capture → GA4 + no-flicker invariant | **DONE** |  |
| [006-uc3-block-decoration](006-uc3-block-decoration/spec.md) | 006-01 — block instrumenter → `view_block` GA4 | **DONE** |  |
| [007-servo-oracle-ci](007-servo-oracle-ci/spec.md) | 007-01 — `ga4_mp_conformance` oracle component (hermetic + live complement) | **DONE** |  |
| [007-servo-oracle-ci](007-servo-oracle-ci/spec.md) | 007-02 — `isolation_invariant` real-Worker assert (browser realm; run in CI by 07-05) | **DONE** |  |
| [007-servo-oracle-ci](007-servo-oracle-ci/spec.md) | 007-03 — `cwv_budget` oracle component + resolve OQ6 (flicker routing) | **DONE** |  |
| [007-servo-oracle-ci](007-servo-oracle-ci/spec.md) | 007-04 — hermetic CI on GitHub Actions (vitest + contracts) | **DONE** |  |
| [007-servo-oracle-ci](007-servo-oracle-ci/spec.md) | 007-05 — browser CI (Playwright rigs + Lighthouse CI) | **DONE** |  |
| [008-ga4-purchase-conversion](008-ga4-purchase-conversion/spec.md) | 008-01 — purchase-conversion validation in the GA4 connector | **DONE** |  |
| [009-chamber-throw-isolation](009-chamber-throw-isolation/spec.md) | 009-01 — per-descriptor isolation in the chamber | **DONE** |  |
| [009-chamber-throw-isolation](009-chamber-throw-isolation/spec.md) | 009-02 — chamber failure observability (surface drops + crashes) | **DONE** |  |
| [010-ga4-purchase-conformance](010-ga4-purchase-conformance/spec.md) | 010-01 — purchase schema shape + golden + validator coverage | **DONE** |  |
| [011-mvp2-coherency-probe](011-mvp2-coherency-probe/spec.md) | 🔬 011-01 — coherency rig + concurrent two-chamber writes | **DONE** |  |
| [011-mvp2-coherency-probe](011-mvp2-coherency-probe/spec.md) | 🔬 011-02 — out-of-band write coherency | **DONE** |  |
| [011-mvp2-coherency-probe](011-mvp2-coherency-probe/spec.md) | 🔬 011-03 — coherency scoreboard + resolving ADR | **DONE** | **OQ9 coherency axis → [ADR-0008](../decisions/adr-0008-oq9-coherency-sync-access.md): conditional GO** — retired by broker-side async mint coalescing (no SAB); wire-protocol (GA4) ready, wrapped-SDK (Alloy) freeze-held on vendor-`fetch` interception + XDM mint-recognition; B-vs-C unconstrained. Result analytical, not rig-measured. |
| [011-mvp2-coherency-probe](011-mvp2-coherency-probe/spec.md) | 🔬 011-04 — async-mint coalescing needs broker-proxied egress (the OQ9 mechanism + its condition) | ABANDONED |  |
| [012-mvp2-alloy-chamber](012-mvp2-alloy-chamber/spec.md) | 012-01 — wrapped-SDK host + alloy boots + one Analytics event | **DONE** |  |
| [012-mvp2-alloy-chamber](012-mvp2-alloy-chamber/spec.md) | 012-02 — concurrent-chamber mint coalescing (lift ADR-0008's hold) | **DONE** |  |
| [012-mvp2-alloy-chamber](012-mvp2-alloy-chamber/spec.md) | 012-03 — Target personalization, decisions-as-data (headless) | **DONE** |  |
| [012-mvp2-alloy-chamber](012-mvp2-alloy-chamber/spec.md) | 012-04 — manifest declaration-shape + alloy behaviour characterization | **DONE** |  |
| [013-mvp3-live-alloy-reprobe](013-mvp3-live-alloy-reprobe/spec.md) | 🔬 013-01 — real Edge round-trip + mint-recognizability | **DONE** |  |
| [013-mvp3-live-alloy-reprobe](013-mvp3-live-alloy-reprobe/spec.md) | 🔬 013-02 — egress-breadth fan-out | **DONE** |  |
| [013-mvp3-live-alloy-reprobe](013-mvp3-live-alloy-reprobe/spec.md) | 🔬 013-03 — config-integrity / same-host-tenant re-routing | **DONE** |  |
| [014-mvp3-wrapped-sdk-core-integration](014-mvp3-wrapped-sdk-core-integration/spec.md) | 014-01 — round-trip egress + generic hosting in core (alloy driver) | **DONE** |  |
| [014-mvp3-wrapped-sdk-core-integration](014-mvp3-wrapped-sdk-core-integration/spec.md) | 014-02 — concurrent-chamber coalescing in core | **DONE** |  |
| [014-mvp3-wrapped-sdk-core-integration](014-mvp3-wrapped-sdk-core-integration/spec.md) | 014-03 — converge connector-hosting (GA4 retrofit) | **DONE** |  |
| [015-mvp3-config-integrity-enforcement](015-mvp3-config-integrity-enforcement/spec.md) | 015-01 — fail-closed enforcement (hold + alert) | **DONE** |  |
| [015-mvp3-config-integrity-enforcement](015-mvp3-config-integrity-enforcement/spec.md) | 015-02 — override availability option | **DONE** |  |
| [016-mvp3-endpoint-ceiling-enforcement](016-mvp3-endpoint-ceiling-enforcement/spec.md) | 016-01 — GA4: confine the chamber + wire-protocol endpoint ceiling (the EXACT archetype) | **DONE** |  |
| [016-mvp3-endpoint-ceiling-enforcement](016-mvp3-endpoint-ceiling-enforcement/spec.md) | 016-02 — alloy: wrapped-SDK endpoint ceiling reconciled with config-integrity (the FLOOR archetype) | **DONE** |  |
| [017-mvp3-purpose-vector-consent](017-mvp3-purpose-vector-consent/spec.md) | 017-01 — data-use consent reshape + the consent machinery (the grounded first point) | **DONE** |  |
| [017-mvp3-purpose-vector-consent](017-mvp3-purpose-vector-consent/spec.md) | 017-02 — storage consent deny (cookie capability + ephemeral id) | **DONE** |  |
| [017-mvp3-purpose-vector-consent](017-mvp3-purpose-vector-consent/spec.md) | 017-03 — seal hold-pending + strict-drop | **DONE** |  |
| [018-reservespace-security](018-reservespace-security/spec.md) | 018-01 — the active-markup sanitizer boundary | **DONE** |  |
| [018-reservespace-security](018-reservespace-security/spec.md) | 018-02 — reserveSpace hardening (overflow-clip + shared accessor + contract loudness) | **DONE** |  |
| [019-payload-governance](019-payload-governance/spec.md) | 019-01 — input-side payload denylist governance (all crossings, GA4 E2E) | **DONE** |  |
| [020-alloy-xdm-governance](020-alloy-xdm-governance/spec.md) | 🔬 020-01 — alloy XDM-governance feasibility probe | **DONE** |  |
| [020-alloy-xdm-governance](020-alloy-xdm-governance/spec.md) | 020-02 — implement alloy consent enforcement (seam drop + setConsent) + the optional payload strip | **DONE** |  |
| [021-mvp4-hardening](021-mvp4-hardening/spec.md) | 021-01 — dispose() + idempotent-boot guard | **DONE** |  |
| [021-mvp4-hardening](021-mvp4-hardening/spec.md) | 021-02 — egress transport pin (http-downgrade), grounding-first | **DONE** |  |
| [021-mvp4-hardening](021-mvp4-hardening/spec.md) | 021-03 — adopt ESLint + delint the alloy chamber | **DONE** |  |
| [022-helix-rum-connector](022-helix-rum-connector/spec.md) | 022-01 — governed page-view RUM beacon (+ A/B grounding) | **DONE** |  |
| [022-helix-rum-connector](022-helix-rum-connector/spec.md) | 022-02 — error checkpoints + sampling-rate fidelity | **DONE** |  |
| [022-helix-rum-connector](022-helix-rum-connector/spec.md) | 022-03 — page-side sampleRUM cutover + integration proof | DEFERRED |  |
| [022-helix-rum-connector](022-helix-rum-connector/spec.md) | 022-04 — CWV checkpoint via `web-vitals` (native runtime capture) | **DONE** |  |
| [023-dom-cost-containment-poc](023-dom-cost-containment-poc/spec.md) | 023-01 — costly tag contained + measured (the INP scoreboard) | **DONE** |  |
| [024-worker-dom-compat-spike](024-worker-dom-compat-spike/spec.md) | 🔬 024-01 — worker-dom feasibility spike (POC-B) | **DONE** |  |
| [025-worker-dom-mirror](025-worker-dom-mirror/spec.md) | 🔬 025-01 — Tier-0 mechanism de-risk gate (GO / KILL) + GA4 adoption litmus | **DONE** |  |
| [025-worker-dom-mirror](025-worker-dom-mirror/spec.md) | 025-02 — the mirror core: synthetic tag off-thread through airlock's own mirror, INP-safe | **DONE** |  |
| [025-worker-dom-mirror](025-worker-dom-mirror/spec.md) | 025-03 — a real tag (Prism) through the mirror: `innerHTML` + a sanitized apply, INP-measured | **DONE** |  |
| [026-generic-pixel-connector](026-generic-pixel-connector/spec.md) | 026-01 — Meta Pixel through the generic connector, governed + dispatched (the archetype proof) | **DONE** |  |
| [026-generic-pixel-connector](026-generic-pixel-connector/spec.md) | 026-02 — more vendors as configs: the archetype generalises across real GET pixels | **DONE** |  |
| [026-generic-pixel-connector](026-generic-pixel-connector/spec.md) | 026-03 — the config contract (`PixelVendorConfig`): pin + validate + conformance | **DONE** |  |
| [026-generic-pixel-connector](026-generic-pixel-connector/spec.md) | 026-04 — Meta advanced matching (worker-hashed, eager, unload-cached) | **DONE** | `ud[external_id]`+`em`/`ph`/… normalized+SHA-256-hashed in the confined worker (eager), main-cached (hashes only), merged onto steady-state + the 042 unload beacon; raw identity feeds via a dedicated `setIdentity`/`init` channel that bypasses governance to hash — only the hash egresses ([ADR-0022](../decisions/adr-0022-pixel-advanced-matching-hashing.md)). |
| [026-generic-pixel-connector](026-generic-pixel-connector/spec.md) | 026-05 — live-shippability: the `pixel-chamber.worker.js` bundle entry + N-worker build assertion | **DONE** |  |
| [026-generic-pixel-connector](026-generic-pixel-connector/spec.md) | 026-06 — Meta custom-data `cd[...]` wire-fidelity fix | **DONE** | `meta.js` emits custom data as `cd[value]`/`cd[currency]`/… (real-capture-confirmed); closes the inbox:27 wire-fidelity gap, parity-harness gap flipped to a match. |
| [027-mvp4-residuals](027-mvp4-residuals/spec.md) | 027-01 — tbd | ABANDONED |  |
| [028-enforcement-inspector](028-enforcement-inspector/spec.md) | 028-01 — the decision-stream read-layer + query | **DONE** | Inspector = read-layer over 009-02; ONE collector MUST wire all 3 `onDiagnostic` seams (createAirlock + createWrappedSdkHost + createDomApplyCoordinator) — a createAirlock-only wiring is blind to config-integrity. |
| [028-enforcement-inspector](028-enforcement-inspector/spec.md) | 028-02 — per-beacon correlation | **DONE** |  |
| [028-enforcement-inspector](028-enforcement-inspector/spec.md) | 028-03 — the drop-in dev panel | **DONE** |  |
| [029-cwv-scoreboard](029-cwv-scoreboard/spec.md) | 029-01 — the INP scoreboard artifact | **DONE** | Scoreboard is HONEST: naive/deferred/worker triple; fast arms reported BELOW the 16ms Event-Timing floor (not a false-precise p75); durable card `docs/scoreboard.md` in tolerance bands; advisory (ADR-0005), NOT in oracle.sh. |
| [029-cwv-scoreboard](029-cwv-scoreboard/spec.md) | 029-02 — the load-CWV arm + CI | **DONE** |  |
| [029-cwv-scoreboard](029-cwv-scoreboard/spec.md) | 029-03 — a realistic martech load (the honest synthetic-representative version) | **DONE** |  |
| [030-rum-subsume](030-rum-subsume/spec.md) | 030-01 — the connector-generic unload dispatcher | **DONE** |  |
| [030-rum-subsume](030-rum-subsume/spec.md) | 030-02 — the production RUM authority | **DONE** |  |
| [030-rum-subsume](030-rum-subsume/spec.md) | 030-03 — the page-side replace + no double-count | **DONE** |  |
| [030-rum-subsume](030-rum-subsume/spec.md) | 030-04 — the scoped-replace boundary + the decision landed | **DONE** |  |
| [031-distribution-setup](031-distribution-setup/spec.md) | 031-01 — the distributable build target + subtree-install proof (boots on a clean EDS checkout, CWV preserved) | **DONE** |  |
| [031-distribution-setup](031-distribution-setup/spec.md) | 031-02 — the update path: versioning marker + `git subtree pull` (generated-release overwrite) | **DONE** | Closes spec 031 (distribution, [ADR-0015](../decisions/adr-0015-distribution-git-subtree.md) / architecture OQ8). Channel: git-subtree of a **dist-rooted `dist` branch** (root = `eds.js` + 4 `*.worker.js` + VERSION) consumed at **`scripts/airlock/`** same-origin (004-01), buildless. Immutable per-release **`dist-vX.Y.Z` tag** pin (marker==tag; non-force push, `--force-tag` to re-cut); `git subtree add`/`pull … dist-vX.Y.Z --squash`. Targets: `build:dist` → `dist/`, `publish:dist --target <t> [--release]`, proof `rig:subtree`. |
| [032-instrumentation-config](032-instrumentation-config/spec.md) | 032-01 — the config-driven `boot(config)`: connector dispatch + collapse the pixel-boot duplication | **DONE** |  |
| [032-instrumentation-config](032-instrumentation-config/spec.md) | 032-02 — the config contract (validated JSON Schema, pre-1.0) + breadth + the few-lines-instrument story | **DONE** | Closes spec 032 (config-driven instrumentation, the MVP6 authoring ergonomic). `boot(config)`: a project JSON config declares connectors (ga4 / pixel-vendors / helix-rum) + consent + governance; collapses the per-vendor boots; returns a composite `window.airlock` handle whose `push` fan-out is gated by each connector's `manifest.events` (helix-rum gets only its RUM checkpoints). Pinned **PRE-1.0** (not frozen) schema `contracts/instrumentation-config.schema.json` + hand-rolled runtime validation (no `ajv` in `dist`). README "Configure airlock". **alloy config-wiring DEFERRED** to its own spec (its first adapter boot — spike-sized; refinement-todo) — the config surface covers GA4+pixels+RUM, NOT Adobe/alloy, until then. |
| [033-alloy-config-wiring](033-alloy-config-wiring/spec.md) | 🔬 033-01 — spike: de-risk alloy adapter-boot + distribution + the composite-handle reconciliation (GO/KILL) | **DONE** | **GO.** Classic `importScripts` alloy worker + same-origin stock bundle *load* under the enforced EDS CSP — the block is Trusted Types (not `strict-dynamic`), fixable with a ~4-line worker-realm TT policy in airlock's own worker (also explains the shipped worker's `fatal{phase:"load"}` today); `driveEvent`→composite reconciliation feasible (adapter-owned Worker teardown + a sequential single-slot queue); distribution = a 5th classic-IIFE dist entry; stock-bundle load → **[ADR-0016](../decisions/adr-0016-alloy-stock-bundle-site-supplied.md)** (adopter-supplied `bundleUrl`; same-origin recommended, cross-origin supported). 3 real CSP probes under `probes/alloy-csp-spike/`. Unblocks 033-02. |
| [033-alloy-config-wiring](033-alloy-config-wiring/spec.md) | 033-02 — build: config-boot alloy (the analytics vertical) — `{type:"alloy"}` in `boot(config)` | **DONE** |  |
| [033-alloy-config-wiring](033-alloy-config-wiring/spec.md) | 033-03 — build: config-boot alloy (the personalization vertical) — decisions-as-data → `reserveSpace` | **DONE** |  |
| [034-alloy-config-followups](034-alloy-config-followups/spec.md) | 034-01 — coarse-consent split: analytics flows when only personalization is denied | **DONE** |  |
| [034-alloy-config-followups](034-alloy-config-followups/spec.md) | 034-02 — multi-scope personalization: `decisionScopes` + N placements | **DONE** |  |
| [034-alloy-config-followups](034-alloy-config-followups/spec.md) | 034-03 — composite/exposure refinements: `accepts(name)` + a wired emit hook | **DONE** |  |
| [035-cookie-grant-wrapper](035-cookie-grant-wrapper/spec.md) | 035-01 — name-scope + name-validate the live alloy cookie grant | **DONE** |  |
| [036-real-site-validation-harness](036-real-site-validation-harness/spec.md) | 036-01 — live CWV before/after harness (two-URL) + procedure | **DONE** |  |
| [036-real-site-validation-harness](036-real-site-validation-harness/spec.md) | 036-02 — supported-subset live smoke (GA4 + alloy) + residuals checklist + run-procedure | **DONE** |  |
| [037-one-point-oh-api-pin](037-one-point-oh-api-pin/spec.md) | 037-01 — the capstone 1.0-API-pin ADR + contract-stability enforcement | **DONE** |  |
| [038-parity-harness](038-parity-harness/spec.md) | 038-01 — vendor-generic harness core + same-protocol oracle (Meta Pixel) | **DONE** |  |
| [038-parity-harness](038-parity-harness/spec.md) | 038-02 — semantic field-map oracle (GA4) | **DONE** |  |
| [038-parity-harness](038-parity-harness/spec.md) | 038-03 — credential/cookie transport-parity report (feeds E10) | **DONE** |  |
| [038-parity-harness](038-parity-harness/spec.md) | 038-04 — confirm Meta advanced-matching parity (retire the `ud[...]` 026-04 gap) | **DONE** | Confirms `ud[external_id]` field-**presence** parity via redact-both-sides (per-user hashes → shared `SYNTHETIC_HASH` sentinel → `maps`), retiring the 026-04 gap (ADR-0020 commitment 1). `ud[em]`/`ph` re-owned to the signed-in-capture follow-up; same-input **efficacy** named as an MVP9 residual. Last MVP7 release-check piece. |
| [039-ga4-gtag-connector](039-ga4-gtag-connector/spec.md) | 039-01 — core /g/collect page_view beacon | **DONE** |  |
| [039-ga4-gtag-connector](039-ga4-gtag-connector/spec.md) | 039-02 — Consent Mode state carriage (gcs) | **DONE** |  |
| [039-ga4-gtag-connector](039-ga4-gtag-connector/spec.md) | 039-03 — session-state reproduction + `_ga_<stream>` writer (closes OQ13-2) | **DONE** |  |
| [039-ga4-gtag-connector](039-ga4-gtag-connector/spec.md) | 039-04 — batched POST transport (per-cycle event coalescing) | DEFERRED |  |
| [039-ga4-gtag-connector](039-ga4-gtag-connector/spec.md) | 039-05 — Consent-Mode defaults carriage (gcd derivation) | **DONE** |  |
| [040-core-egress-batching](040-core-egress-batching/spec.md) | 🔬 040-01 — request-count measurement gate (spike) | **DONE** |  |
| [040-core-egress-batching](040-core-egress-batching/spec.md) | 040-02 — core coalescing seam (post-verdict, per-cycle, protocol-pluggable) | **DONE** |  |
| [040-core-egress-batching](040-core-egress-batching/spec.md) | 040-03 — GA4 multi-`en` POST coalesce adapter (revives 039-04) | **DONE** |  |
| [040-core-egress-batching](040-core-egress-batching/spec.md) | 040-04 — coalesced-dispatch failure semantics + observability | **DONE** |  |
| [040-core-egress-batching](040-core-egress-batching/spec.md) | 040-05 — payload-ceiling split (per-adapter) | **DONE** |  |
| [041-ga4-gtag-boot](041-ga4-gtag-boot/spec.md) | 041-01 — gtag connector boots + egresses (Connector wrapper + chamber + createAirlock branch + minimal boot) | **DONE** |  |
| [041-ga4-gtag-boot](041-ga4-gtag-boot/spec.md) | 041-02 — session-state + Consent-Mode carriage on the live path | **DONE** |  |
| [041-ga4-gtag-boot](041-ga4-gtag-boot/spec.md) | 041-03 — batching on the live path (coalesceGa4 wired) | **DONE** |  |
| [041-ga4-gtag-boot](041-ga4-gtag-boot/spec.md) | 041-04 — declarative instrumentation-config selection | **DONE** |  |
| [042-get-critical-unload-dispatcher](042-get-critical-unload-dispatcher/spec.md) | 042-01 — GET-critical dispatcher + ga4-gtag unload flush | **DONE** | `requestMapper` GET-critical unload path added to `createCriticalDispatcher`; `fetchInit` shared to `core/egress.js`; gtag ring tail flushes `/g/collect` GET at teardown. |
| [042-get-critical-unload-dispatcher](042-get-critical-unload-dispatcher/spec.md) | 042-02 — generalize the GET-critical unload flush to pixel | **DONE** | Pixel flushes vendor `/tr` GET at teardown; `workerMappedGetEgress` gate retired. **Invariant:** every worker-mapped connector supplies its own critical mapper (POST `mapper` / GET `requestMapper`) or its teardown tail mis-maps through `mapToMp`. |
| [043-cookie-pair-scan-accessor](043-cookie-pair-scan-accessor/spec.md) | 043-01 — extract `getCookieValue` + repoint the two exact-name copies | **DONE** |  |
| [044-google-ads-connector](044-google-ads-connector/spec.md) | 044-01 — core AW page-load beacon off-thread (Consent-Mode + auid, parity-confirmed) | **DONE** |  |
| [044-google-ads-connector](044-google-ads-connector/spec.md) | 044-02 — g-ads opts into hold-until-granted (denied-consent parity) | **DONE** |  |
| [045-consent-hold-until-granted](045-consent-hold-until-granted/spec.md) | 045-01 — the core seal `holdOnDenied` opt-in mode (egressVerdict + createAirlock) | **DONE** |  |
| [045-consent-hold-until-granted](045-consent-hold-until-granted/spec.md) | 045-02 — apply hold-until-granted to alloy (via alloy's native `defaultConsent:"pending"` queue, preserving 034-01) | **DONE** |  |
| [045-consent-hold-until-granted](045-consent-hold-until-granted/spec.md) | 045-03 — seal N-beacon fan-out re-map (per-beacon `remapKey`) | **DONE** |  |
| [046-floodlight-connector](046-floodlight-connector/spec.md) | 046-01 — core DC ccm/collect beacon off-thread (query-delimited, reuse-complete) | **DONE** |  |
| [046-floodlight-connector](046-floodlight-connector/spec.md) | 046-02 — core DC activity beacon off-thread (;-delimited, Floodlight-native identity) | **DONE** |  |
| [046-floodlight-connector](046-floodlight-connector/spec.md) | 046-03 — DC opts into hold-until-granted, both forms (ad_storage-denied parity) | **DONE** |  |
| [047-onetrust-consent-input-driver](047-onetrust-consent-input-driver/spec.md) | 047-01 — OneTrust boot consent vector → the seam's `consent` param | **DONE** |  |
| [047-onetrust-consent-input-driver](047-onetrust-consent-input-driver/spec.md) | 047-02 — OneTrust consent-change → `handle.setConsent` (accept-flow flush) | **DONE** |  |
| [048-ad-connector-boot-wiring](048-ad-connector-boot-wiring/spec.md) | 048-01 — bootGoogleAds + worker chamber + `{type:"google-ads"}` config type + composite membership (consent-gated) | **DONE** |  |
| [048-ad-connector-boot-wiring](048-ad-connector-boot-wiring/spec.md) | 048-02 — bootFloodlight + worker chamber + `{type:"floodlight"}` config type + composite membership (consent-gated) | **DONE** |  |
| [048-ad-connector-boot-wiring](048-ad-connector-boot-wiring/spec.md) | 048-03 — `onetrust` as a `boot(config)` governance field → composite consent fan-out (end-to-end accept-flow) | **DONE** |  |
| [049-native-tag-suppressor](049-native-tag-suppressor/spec.md) | 049-01 — runtime-`<script>` suppression (CWV-win core, dist-shipped) | **DONE** |  |
| [049-native-tag-suppressor](049-native-tag-suppressor/spec.md) | 049-02 — direct-beacon-transport suppression (egress-parity completeness) | **DONE** |  |
| [050-mvp9-reference-site-rewire-trial](050-mvp9-reference-site-rewire-trial/spec.md) | 050-01 — the reference-site `?martech=airlock` rewire arm | **DONE** |  |
| [050-mvp9-reference-site-rewire-trial](050-mvp9-reference-site-rewire-trial/spec.md) | 050-02 — measured Lighthouse/TBT + parity evidence + scripted adoption path | **DONE** |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-01 — read-only access preflight | **DONE** |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-02 — reproducible stock wire baseline | ABANDONED |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 🔬 051-03 — bounded SDK compatibility decision | ABANDONED |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-04 — scoped workspace confirmation | **DONE** |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-05 — local stock journey harness | **DONE** |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-06 — deployed stock smoke journey | **DONE** |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-07 — checking recorded stock wire semantics | **DONE** |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-08 — observing browser request and response bytes | **DONE** |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-09 — one focused Analytics and Target chamber journey | IN_PROGRESS (adobe-adoption-goal) |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-01 — T1: close the command inventory | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-02 — T2: datastream setting list and completeness table | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-03 — B0: capture tooling | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 🔬 064-04 — CAP: the capture session | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-05 — B1: configure, getLibraryInfo, page-view sendEvent (pilot) | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-06 — B2: custom sendEvent, mergeId, onBeforeEventSend | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-07 — B3: response handling and applyResponse | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-08 — B4: identity and storage | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-09 — B5: consent | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-10 — B6: personalization commands | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-11 — B7: proposition rendering and notifications | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-12 — B8: aem-martech, ACDL, Launch bridge | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-13 — B9: media commands | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-14 — B10: push, conversation and debug | ABANDONED |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-15 — B7: compatibility report and perf budget | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-16 — B8: release check wiring | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-17 — B1: Environment snapshot and storage seeding (pilot) | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-18 — B2: Egress bridge | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-19 — B3: Command coverage and callbacks | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-20 — B4: Personalization and host DOM | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-21 — B5: aem-martech, ACDL and Launch | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-22 — B6: Out-of-default-surface disposition | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-23 — SPA view cache and first-event-only decisionScopes | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-24 — Redirect display notification | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-25 — Interact notification parity | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-26 — H1: Host command entry | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-27 — Alloy storage grant | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-28 — applyResponse warms the host view cache | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-29 — first push after applyResponse matches stock | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-30 — stock Adobe consent path (set-consent body and host match stock) | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-31 — stock `alloy()` wrapper parity (identity list, `sendEvent` result, hook argument, configure diagnostics, `setConsent` promise) | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-32 — first push query edge cases match stock | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-33 — the opt-out forward carries only the consent the page gave | **DONE** |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-34 — an opt-out in flight for a superseded consent update still forwards | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-01: ADR status lines and docs rewording | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-02: Consent hold on every track, with a no-consent-input warning | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-03: Alloy holds and flushes, and an empty `egressPurposes` holds and warns | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-04: Default egress allowlist is the stock destination set | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-05: Default cookie and storage grant is the stock set | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-06: Limits never drop or delay stock output by default | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-07: The stock-context channel | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-08: Alloy `context` defaults to the stock list | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-09: The credentials denylist stays on, with an explicit override | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-10: Input governance at the wrapped-SDK seam | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-11: A privacy-safe measurement purpose for helix-rum | **DONE** |  |
| [067-shared-seal-defaults](067-shared-seal-defaults/spec.md) | 067-12: Default localStorage and sessionStorage grant is the stock set | **DONE** |  |
| [068-seam-consent-follow-up](068-seam-consent-follow-up/spec.md) | 068-01: A pending seam hold flushes on grant | **DONE** |  |
| [068-seam-consent-follow-up](068-seam-consent-follow-up/spec.md) | 068-02: Forward the opt-out after an explicit refusal | **DONE** |  |
| [068-seam-consent-follow-up](068-seam-consent-follow-up/spec.md) | 068-03: The opt-out forward carries only the consent the adapter registered (core and main adapter) | **DONE** |  |
| [068-seam-consent-follow-up](068-seam-consent-follow-up/spec.md) | 068-04: The host tells the caller when its own timeout answered a pending dispatch | **DONE** |  |
| [069-airlock-martech-library](069-airlock-martech-library/spec.md) | 069-01 — the handle returns what stock returns (`sendEvent` result, hook argument, `viewName`, consent outcome) | **DONE** |  |
| [069-airlock-martech-library](069-airlock-martech-library/spec.md) | 069-02 — Airlock's generic data layer, plus an opt-in `adobeDataLayer` migration proxy | **DONE** |  |
| [069-airlock-martech-library](069-airlock-martech-library/spec.md) | 069-03 — `adapters/eds/martech.js`: the `aem-martech` exports on the `bootAlloy` handle | **DONE** |  |
| [069-airlock-martech-library](069-airlock-martech-library/spec.md) | 069-04 — Trap-free rejection of a pushed `Proxy` | READY_FOR_IMPLEMENTATION |  |
| [069-airlock-martech-library](069-airlock-martech-library/spec.md) | 069-05 — Real-Chromium display flows of the martech library (required for 069-03 AC6) | **DONE** |  |
| [070-adobe-adopter-demo-value-experiment](070-adobe-adopter-demo-value-experiment/spec.md) | 070-01 — Three-arm adopter journey | DRAFT |  |
| [070-adobe-adopter-demo-value-experiment](070-adobe-adopter-demo-value-experiment/spec.md) | 070-02 — Independent reproduction and recommendation | DRAFT |  |
| [070-adobe-adopter-demo-value-experiment](070-adobe-adopter-demo-value-experiment/spec.md) | 070-03 — Offline preflight runner (authoring only) | **DONE** |  |
| [070-adobe-adopter-demo-value-experiment](070-adobe-adopter-demo-value-experiment/spec.md) | 070-04 — Preflight input check (checkout and fixture) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-01 — Gap register | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-02 — First shared-gap closure | RECONCILED (airlock-delivery-coordinator) |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 🔬 071-03 — T-CFG config forwarding characterization | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-04 — Device orientation fallback | RECONCILED (airlock-delivery-coordinator) |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-05 — Egress diagnostic isolation | RECONCILED (airlock-delivery-coordinator) |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-06 — Hook environment projection | RECONCILED (airlock-delivery-coordinator) |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-07 — Ungrouped Activity Collector filters | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-08 — Transient same-page click grouping | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-09 — Activity-map-only click grouping | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-10 — Click session persistence | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-11 — SR-09 grouped ruleset emission | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-12 — SR-09 zero-survivor callback | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-14 — SR-09 explicit-empty subscription filters (C4) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-15 — SR-09 stock `Promise<{unsubscribe}>` return and `collectEvent` (C5) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-16 — SR-09 `subscribeRulesetItems` options validator and bridge route (C6) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-17 — SR-09 callback-throw parity and validator residuals (C7) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-18 — SR-03.4 `sendEvent` result `destinations` and SR-03.3 key-set guard (C8) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-19 — SR-09.6 / d4: ruleset items reach `subscribeRulesetItems` on an unconfigured boot (C8) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-20 — SR-03.1/.2 and SR-09.6 residual: real decisions reach the `sendEvent` result on an unconfigured boot (C9) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-21 — SR-03 residual: an explicit per-call `renderDecisions: true` renders on an unconfigured boot (C10) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-22 — R2 residual: a warm view-named event returns the cached view as data on an unconfigured boot (C11) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-23 — configured-boot redirect pick: only page-wide or current-view propositions, page-wide first (C12) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-24 — SR-41.5: per-call `personalization.decisionContext` reaches the chamber's Alloy (C13) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-25 — SR-41.7: a failed first personalization query still starts the cache, so a later plain call is not marked cold (C14) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-26 — a notification-shaped `sendEvent` forwards the page's `personalization.decisionContext`, so an invalid value rejects as in stock (C13) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-27 (C15) — a redirect with content is selected as "render only this" even when its URL is refused (N3 selection-only) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-28 (C16) — on a configured boot a direct call renders only with an explicit per-call `renderDecisions:true` | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-29 — a non-boolean per-call personalization flag reaches Alloy and rejects the call, as in stock (R-F connector subset of 071-26) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-30 — a non-boolean personalization flag on a pure notification `sendEvent` reaches Alloy and rejects the call, as in stock (R-F remainder of 071-29) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-31 — the main-thread renderer selects a redirect by content, so a refused redirect renders alone on the `applyPropositions`, view-display and finish-event paths too (071-27 renderer-level residual) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-32 — `sendDisplayEvent:false` holds the display back and a later `includeRenderedPropositions:true` sends it, as in stock (071-21 inherited difference; owner option (c)) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-33 — a selected redirect that shares a proposition with an html item renders alone instead of filling the reserved box (071-27 residual "still fills it") | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-34 — pin the connector's `viewCacheCold` → `defaultPersonalizationEnabled:true` override (071-25 leftover; test-gap only) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-35 — the stock-shaped `alloy("sendEvent")` bridge hands Alloy the validated `personalization` values as the caller passed them, and forwards a non-object `personalization` and unknown top-level options for validation (R-G, 071-29 bridge items) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-36 — a grouped click is consumed only after Alloy's option validation passes; a validation-rejected named event leaves it saved (R-E) | **DONE** |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-37 — a page-called display notification on a cold view cache sends stock's default personalization query (R-D(b)) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-38 — a validation-rejected named event leaves the remembered page name unchanged (R1, 071-36 residual 1) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-39 — a non-conforming top-level `decisionScopes`, `renderDecisions`, `documentUnloading` or `type` reaches Alloy and is rejected, as in stock (R2, 071-35 residual) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-40 — a selected current-view redirect on a reserved scope renders alone: no box fill, no exposure, only the view loop navigates (R3, 071-33 residual) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-41 — a function or Symbol entry in an array `decisionScopes` is rejected before the hook runs, as in stock (R1, 071-39 residual 2) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-42 — a JSON-lossy entry in an array `decisionScopes` reaches Alloy as given, so it is rejected as in stock (R1; corrects 071-41 D3) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-43 — `personalization.decisionScopes` / `surfaces` entries are not rewritten by the JSON fallback, and a `decisionContext` stock accepts always resolves (R1, R2; 071-41/071-42 gap on the nested keys) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-44 — a top-level `decisionScopes` keeps `undefined`/holes as `undefined`, and an explicit `xdm.eventType` wins over `type` (R4, R3; 071-42 residual 1, 071-43 residual 1) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-45 — personalization and `sendEvent` options shape verdicts as in stock (R1, R2, 071-43 residual 0a/0b, N1; 071-44 getter pin) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-46 — a `decisionContext` stock rejects also rejects when the failing object itself is reached again, or sits on a non-index array key (071-45 residuals 8 (partly) and 6) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-47 — a non-object `xdm` or `data` rejects before the hook, as in stock (hold H4b) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-48 — a call the page's `onBeforeEventSend` drops still spends the saved grouped click, as in stock (hold H5) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-49 — a cold page display notification returns the default query's propositions, as in stock (hold H1; reverses 071-37 D5) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-50 — a TCF (or Adobe 1.0) `setConsent` is recorded with the Edge and the Edge's verdict opens the seal on vector boots (ADR-0070) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-51 — a non-object `edgeConfigOverrides` rejects before the hook, and a valid `advertising` lets a dropped call spend the grouped click, as in stock | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-52 — `setConsent` validates its `identityMap` before applying consent, and a valid map rides the Adobe 2.0 consent call (in and out) through a checked opt-out forward; ADR-0062 amendment | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-53 — a late TCF `in` verdict cannot re-grant after a later page-side refusal; TCF exempt body allowlisted; opt-out forward filters identity entries (cross-slice review fixes) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-54 — one scope-list cloner instead of two near-duplicates (cross-slice review finding 4) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-55 — acceptance count: every one of the 304 required outcomes mapped to reviewed head evidence under a written rule (113 of 304 accepted on head evidence (071-125 added S-04.4 (a consent hash is written for each `standard.version` key: after Adobe 2.0 then Adobe 1.0 both arms write both keys with the recorded hashes; the chamber after the Tier A grant of the Adobe 1.0 key under OD-C57-7 and the Tier A boot seed of the adapter's hash mirror under OD-C57-8; review commit PENDING-REVIEW-COMMIT); 071-123 added E-36.2 (Identity ID-sync failure does not reject sendEvent: the failure is BUILT BY THE TEST, a sink opt-in aborts the recorded ID-sync image hops; it is not recorded behaviour; owner decision OD-14, test sink only); 071-122 added E-39 (a corrupt ECID cookie falls back to the server; test config edgeDomain adobedc.demdex.net under OD-13; no product change); 071-121 added E-20 (with no identity cookie in the answer the queued second request still goes out, both arms, on the s6-in recording with thirdPartyCookiesEnabled off; response trigger only, test-side); 071-120 added SR-10.1 (getIdentity resolves null for a namespace the server did not return, shown on the recorded s2-base; no product change); 071-117 added SR-29.2 (targetMigrationEnabled forwards the mbox cookies and uses the t34 path; Tier A under OD-7); 071-116 added SR-29.1; 071-115 added 1 row (SR-25.4, client side: the configured orgId selects which of two organisations' cookies are read and is in no URL; the names written after an answer are the Edge's state:store keys, not client-derived (identity, cluster and consent names only read, consent cleared; pinned 2.31.1 min.js K(e,t) at byte 6348)); 071-113 added 2 rows (SR-37 and S-07 through the sink); 071-114 added 1 row (S-05); 071-119 added 1 row (SR-35.2); 071-118 added 1 row (S-09, the stored click is overwritten with the page name on both arms, after the owner-granted Tier A change OD-8); 071-105 added 1 row (SR-06; SR-29.1 and SR-29.2 stay open, pinned); 071-101 added 2 rows (SR-04.4 and SR-12.4 through the sink; SR-12.4 needs the host `allowEdgeConfigOverrides` opt-in); 071-102 added 1 row (SR-30.6 by the sink replay); 071-103 added 1 row (S-04.3 through the sink); 071-99 added 2 rows (SR-41.6 by the logged authoring-mode warning, the `enabled:false` request and no returned proposition, and S-06 by the session-storage debug key after `setDebug` true and false, both through the ADR-0073 sink with no product change); 071-104 added 8 rows (SR-26.1 to SR-26.8 by local stock recordings of click collection, 0 outbound; S-09 stays open); 071-110 added 3 rows (SR-09.2, SR-09.4 and SR-09.6, subscribeRulesetItems through the sink on recorded s1-base, counted under owner decision OD-3 = (b), sha256 e11d2cdb…; SR-09.1, SR-09.3 and SR-09.5 stay open); 071-97 added 1 row (SR-35.1; SR-35.2 stays open: the local getIdentity override is not forwarded); 071-98 added 2 rows (SR-28.1 and SR-28.2 by chamber-file `idMigrationEnabled` replays); 071-100 added 1 row (SR-25.1 by a local stock recording, 0 outbound); 071-87 added 2 rows (SR-25.2 and SR-35.3 by local stock recordings, 0 outbound); 071-84 added 7 rows (SR-22.1 to SR-22.3, SR-23.1 to SR-23.4); 071-85 added 3 rows; 071-95 added 1 row (SR-12.5 by the offline replay of the 071-95 pending-boot live capture); 071-83 added 6 rows (E-15, E-16, SR-21.1 to SR-21.4); 071-94 added 1 row (SR-27.2 by the offline replay of the 071-92 capture; the owner-approved stored general=in cookie seam change); 071-93 added 1 row (E-19.4 by the offline replay of the 071-92 capture; SR-12.5, SR-12.6 and SR-27.2 stay open); 071-86 added 2 rows; 071-90 added 3 rows; 071-74 added 1 row; 071-72 added 3 rows; 071-71 added 5 rows; 071-66 added 4 rows; 071-65 added 1 row; 071-63 added 9 rows; recounted by 071-56: SR-14.1, SR-41.2; 071-60 added 9 rows, 071-61 added 8, 071-62 added 7 and 071-64 added 3); release closeout blockers 3 and 4 remain open) or open with a reason | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-58 — step-3 live batch: five owner-authorised live checks run once each against the real Edge with redacted evidence; H2, 071-47 bridge text, ADR-0070 TCF round trip and `initializePersonalization` pass, S4 cold notification stays open as fail (missing observation, AC3) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-59 — S4 cold notification rerun: one owner-authorised live run, no retries, decisions compared to propositions by ID; the run passed (2 propositions, decisions match by ID), replacing 071-58 item 2's open fail | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-65 — REC-2: second local recording batch: the pinned stock bundle recorded locally with no network; 12 rows tried, 1 accepted (SR-13; 39 of 303 accepted on head evidence) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-66 — H4 replay batch: 9 rows tried on existing recorded fixtures with no new recording, 3 accepted (SR-01, SR-10.3, SR-28.4, SR-41.1; SR-12.5, S-12.4, SR-41.3 (partial, owner ruling B), S-13 and SR-03.3 stay open; 43 of 303 accepted on head evidence) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-67 (de-scope the 105 R55-5 rows by owner decision, ADR-0072; 43 of 199 in scope) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-68 — design-limit classification: 28 open rows sorted (14 product-change candidates, 2 intentional non-parity, 12 not design limits), with an owner decision list (docs only; no row status changes) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-69 — sink design ADR (docs only): a local receiving sink as an ADR-0039 evidence layer, 0 outbound; no product or contract change, no row moved | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-70 — sink harness, no rows: local receiving sink (loopback only), matching rule, ledger, run-record fields; offline guard still fails an unmatched request; harness only, no row moved | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-71 — sink request batch 1: 10 request-side rows through the local receiving sink, 5 accepted (SR-04.2, SR-04.3, SR-12.3, SR-30.5, SR-30.8); SR-04.4 (`mergeId` not forwarded), SR-30.6 (referrer only with `web` listed), SR-41.6 (warning half not asserted), SR-25.1 and S-04.3 stay open; no product change | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-72 — sink request batch 2: 10 request-side rows through the local receiving sink, 3 accepted (SR-30.7, SR-11.2, S-04.5); SR-10.1, SR-12.5, SR-27.2, S-04.4, SR-12.6, SR-25.4 and S-12.4 stay open; no product change in this slice, no new Tier A row | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-73 — sink response batch: 10 response-side rows through the local receiving sink, 0 accepted; all stay open; chamber differs from stock on E-17.1 and E-17.2 (flagged, not fixed) and on SR-25.7 (intentional non-parity under ADR-0011, awaiting the owner); no product change, no new Tier A row | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-74 — sink remainder and closeout recount: S-04.1 and S-14 through the local receiving sink, 1 accepted (S-04.1), S-14 stays open, no-evidence; totals recounted to 52 of 304 accepted, 52 of 199 in scope, 147 open, 105 de-scoped; no product change, no new Tier A row | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-80 — chamber config file ADR (docs only): ADR-0074 settles the override, failure modes, accepted options, CSP/TT, D1-D4 split and slice plan 071-81 to 071-89; no code or row change | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-81 — chamber config file loader: `defineChamberConfig` and the fixed load order, cached Trusted Types policy, `config` boot phase, failure modes 1, 2, 3, 5 and 6 reject `bootAlloy` and `initMartech`; no parity row moves | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-82 — page `chamberConfig` override and precedence, function hard error (`bootAlloy`, `initMartech`, bridge `configure`), library hook moved to an internal bridge, `shouldProcessEvent` removed; no parity row moves | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-84 — link filters from the chamber file (ADR-0074): plain-data click copy to the chamber, `filterClickDetails` / `onBeforeLinkClickSend` run there; SR-22.1 to SR-22.3 and SR-23.1 to SR-23.4 accepted by real-Chromium replays against stock recordings (76 of 304); `clickedElement` is plain data (owner-accepted divergence) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-90 — owner-decision rows: SR-25.7 documented as intentional non-parity under ADR-0011 (no code change); E-17.1 and E-17.2 match stock (`{}` after consent out), S-12.4 drops the served 204 for beacon sends; 3 rows accepted (55 of 304, 55 of 199 in scope, 144 open, 105 de-scoped) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-92 — live capture staging: runner, dry run and note for the one granted live run, which ran once at 2026-12-15 04:58Z; no row change | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-94 — a stored Alloy `general=in` consent cookie of the configured org opens the seam (SR-27.2 accepted by the offline replay of the 071-92 capture; owner-approved 5th Tier A change, row-only; stored out, missing, malformed or other-org cookie still waits; 59 of 304 accepted, 59 of 199 in scope, 140 open) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-93 — offline stock-vs-Airlock replay of the 071-92 live capture: E-19.4 accepted (58 of 304); SR-12.5, SR-12.6 and SR-27.2 stay open, SR-27.2 a divergence for the owner; no product change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-83 — `onBeforeEventSend` in the chamber config file: E-15, E-16, SR-21.1 to SR-21.4 accepted (65 of 304); no product change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-96 — the path-budget chamber arm accepts the stock aem-martech hook; Adobe-path record refreshed; no product change, counts unchanged (65 of 304) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-85 — debug (ADR-0074 D1): `debugEnabled` in the chamber file, scrubbed debug log, `setDebug` as the sixth host command; SR-02.1, SR-02.2 and E-19.2 through the sink (69 of 304 accepted, 130 open in scope, reviewed); E-03 stays open | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-95 — SR-12.5 with both arms booted consent pending: one live stock capture then an offline replay of both arms; SR-12.5 accepted (66 of 304, 66 of 199 in scope, 133 open), reviewed | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-63 — REC: local recording batch: the pinned stock bundle recorded locally with no network; 20 rows tried, 9 accepted after the independent review (38 of 303 accepted on head evidence) | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-88 — D4 intentional non-parity documented (docs only): E-05, E-06.1, E-06.3, E-06.4, E-06.9 stay open, partial; no count change | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-89 — migration guide for the chamber config file (docs only): callbacks to the file, `shouldProcessEvent` removed, create `data.__adobe.analytics` first, stock `aem-martech` over the public wrapper refused; no parity row moves | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-86 — default consent out (ADR-0074 D2): a page `defaultConsent:"out"` holds until the consent manager grants, never reset to "pending"; bad values rejected like stock, "in" refused; E-18 and E-19.3 through the sink (57 of 304 accepted, 142 open in scope); E-06.6 stays open | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-91 — strict-mode banner: every iife chamber worker bundle starts with "use strict" (build guarantee); no row change | done |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-87 — edgeBasePath and configuration-level edgeConfigOverrides (ADR-0074 D3): page data, mirrored; edgeBasePath feeds the egress allowlist, the overrides are host-vetted under ADR-0071; SR-25.2 and SR-35.3 by local stock recordings (78 of 304 accepted, 121 open in scope) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-112 — AC7 differential replay rule (owner decision OD-3 = b): a differential-owned row counts only on the 071-56 replay conditions; checker enforces it; no rows accepted, 78 of 304 unchanged | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-100 — a custom edgeDomain is the request host: SR-25.1 by one zero-outbound local stock recording of a held request (79 of 304 accepted, 120 open in scope) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-109 — E-11 network failure pin: same rejection on stock and the chamber, plus the pre-hiding divergence pinned; E-11 stays open, no rows accepted, 79 of 304 unchanged | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-97 — global and local edgeConfigOverrides on events, getIdentity and setConsent through the ADR-0073 sink; SR-35.1 accepted, SR-35.2 open (local getIdentity override not forwarded) (80 of 304 accepted, 119 open in scope) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-98 — idMigrationEnabled from the chamber config file (ADR-0074): SR-28.1 and SR-28.2 by stock-versus-chamber replays through the sink, no runtime change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-110 — subscribeRulesetItems on recorded responses: SR-09.2, SR-09.4 and SR-09.6 accepted through the sink on s1-base (85 of 304 accepted, 114 open); SR-09.1, SR-09.3 and SR-09.5 stay open and pinned | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-104 — click-collection keys (SR-26.1 to SR-26.8, S-09): each key compared between a local stock recording (held request, 0 outbound) and the real chamber; no product change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-99 — debug follow-ups: SR-41.6 and S-06 through the sink, no product change (95 of 304 accepted, 104 open in scope) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-103 — a stale stored consent hash is cleared as stock does (chamber storage lists its keys); S-04.3 through the sink (96 of 304 accepted, 103 open in scope) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-101 — per-call `mergeId` (SR-04.4, test-only) and `setConsent` `edgeConfigOverrides` under the host opt-in (SR-12.4) through the ADR-0073 sink (99 of 304 accepted, 100 open in scope) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-102 — one-time analytics referrer without `web` (SR-30.6): `oneTimeAnalyticsReferrer` alone carries the referrer, as stock does (owner decision OD-2, Tier A, row-only); 97 of 304 accepted, 102 open in scope | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-115 — orgId namespaces the cookie names, read side (SR-25.4): two-organisation cookie replay through the sink on both arms; no product change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-111 — click-collection failure is logged, not rejected (E-35): a throwing link filter compared between a local stock recording (held request, 0 outbound) and the real chamber; no product change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-105 — prehidingStyle, targetMigrationEnabled and applyResponse handles (SR-29.1, SR-29.2, SR-06): compared between a local stock recording (held request, 0 outbound) and the real chamber; no product change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-116 — prehidingStyle only on a rendering request (SR-29.1): applied when an event that renders is sent, not at boot (Tier A, OD-6) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-117 — Target migration forwards the mbox cookies (SR-29.2): granted only when targetMigrationEnabled is on (Tier A, OD-7 and its extensions); 108 of 304 accepted on head evidence, 108 of 199 in scope, 91 open | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-130 — `personalizationStorageEnabled` exposed and `<org>.decisioning.events` granted only when set (OD-C57-2, Tier A); unit and host tests, no traffic; no row flips (112 of 304) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-129 — OD-C57-1 pin: `advertising` already reaches the connector's Alloy `sendEvent` call via `unknownOptions` (host and chamber segments); test and docs only, no Tier A, no row, no count change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-124 — S-04.4 live capture staging (REC-2): one-run probe cloned from 95 (stock pending, setConsent Adobe 2.0 then 1.0, edge-only allowlist, cap 6, stop on violation), staging tests, zero-outbound dry run; the one live run is done (2 edge set-consent POSTs, both 200; staged evidence kept for 071-125); no row flips (112 of 304) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-131 — docs: OD-C57-6 planned gap for the 8 Advertising rows (follow-up spec 073), OD-C57-5 (S-02) and OD-C57-3 (E-36.1) denial notes; 126–128 reserved by the ext plan, 129–132 by the next-slices plan; no row flips (112 of 304) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-125 — S-04.4 fixture derivation and replay of both arms: stock writes a hash key per `standard.version` and both arms follow the cluster path; the chamber's storage seal drops the Adobe 1.0 hash key (grant lists only Adobe 2.0), so S-04.4 stays open (112 of 304) | READY |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-125 — S-04.4 fixture derivation and replay of both arms: both arms follow the cluster path and write a hash key per `standard.version` after the OD-C57-7 grant of the Adobe 1.0 key (Tier A, one line); S-04.4 accepted, 113 of 304 accepted on head evidence, 113 of 199 in scope, 86 open | READY |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-125 — S-04.4 fixture derivation and replay of both arms: both arms follow the cluster path and write a hash key per `standard.version` after the OD-C57-7 grant of the Adobe 1.0 key (Tier A, one line); S-04.4 accepted, 113 of 304 accepted on head evidence, 113 of 199 in scope, 86 open | REVIEW PENDING |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-123 — ID-sync failure does not reject sendEvent (E-36.2): sink opt-in aborts the recorded ID-sync hops (OD-14); test-constructed failure, test sink only; 112 of 304 accepted on head evidence, 112 of 199 in scope, 87 open | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-121 — "Identity cookie not found" lets queued events through (E-20): test-side only, no Tier A; 110 of 304 accepted on head evidence, 110 of 199 in scope, 89 open | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-118 — stored click carries the page name (S-09): the chamber's stored click entry takes the next page-view event's name as stock's does (Tier A under OD-8) | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-114 — apex-domain probe cookie cleanup (S-05): probe write then expiry on stock and the real chamber; no product change | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-119 — local getIdentity edgeConfigOverrides (SR-35.2): host-vetted under allowEdgeConfigOverrides (OD-9 row-only product change); compared with stock on the recorded s5-fresh identity/acquire | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-120 — getIdentity returns null for a namespace the server did not return (SR-10.1): recorded s2-base holds only ECID; test-side only, no Tier A | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-122 — a corrupt ECID cookie falls back to the server (E-39): compared with stock on the recorded s5-fresh identity/acquire; edgeDomain is a disclosed test config (OD-13); no product change; 111 of 304 accepted on head evidence, 111 of 199 in scope, 88 open | DONE |  |
| [071-alloy-full-parity-completion](071-alloy-full-parity-completion/spec.md) | 071-113 — Assurance validation token and stored client id (SR-37, S-07): stock and the real chamber compared, answered only by the ADR-0073 sink from the recorded s1-base body; no product change | DONE |  |
| [072-eds-target-demo](072-eds-target-demo/spec.md) | 072-01 — Demo site on the martech library path | done |  |
| [072-eds-target-demo](072-eds-target-demo/spec.md) | 072-02 — Martech library hero reserve pass-through | done |  |
| [072-eds-target-demo](072-eds-target-demo/spec.md) | 072-03 — Offline acceptance of the demo's actions | blocked |  |
| [072-eds-target-demo](072-eds-target-demo/spec.md) | 072-04 — OpTel variant switch and checkpoint assertion | done |  |
| [072-eds-target-demo](072-eds-target-demo/spec.md) | 072-05 — Grant-bound live run and cleanup (blocked on owner) | DRAFT |  |
| [073-alloy-advertising-identity-bridge](073-alloy-advertising-identity-bridge/spec.md) | 073 — spec stub, no slices: bridge Advertising vendor script/iframe loads (OD-C57-6 planned gap) | DRAFT |  |

## Deferred slices

> Slices parked with a stated resolution trigger. Re-open by transitioning to DRAFT.

| Spec | Slice | Resolution trigger |
|------|-------|--------------------|
| [022-helix-rum-connector](022-helix-rum-connector/spec.md) | 022-03 — page-side sampleRUM cutover + integration proof |  |
| [039-ga4-gtag-connector](039-ga4-gtag-connector/spec.md) | 039-04 — batched POST transport (per-cycle event coalescing) |  |

## Abandoned slices

> Slices permanently dropped, with a stated reason. This is distinct from Deferred (parked, resumable) — re-open by transitioning to DRAFT.

| Spec | Slice | Abandonment reason |
|------|-------|---------------------|
| [011-mvp2-coherency-probe](011-mvp2-coherency-probe/spec.md) | 🔬 011-04 — async-mint coalescing needs broker-proxied egress (the OQ9 mechanism + its condition) |  |
| [027-mvp4-residuals](027-mvp4-residuals/spec.md) | 027-01 — tbd |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 051-02 — reproducible stock wire baseline |  |
| [051-adobe-integration-proving-ground](051-adobe-integration-proving-ground/spec.md) | 🔬 051-03 — bounded SDK compatibility decision |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-01 — T1: close the command inventory |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-05 — B1: configure, getLibraryInfo, page-view sendEvent (pilot) |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-06 — B2: custom sendEvent, mergeId, onBeforeEventSend |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-07 — B3: response handling and applyResponse |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-08 — B4: identity and storage |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-09 — B5: consent |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-10 — B6: personalization commands |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-11 — B7: proposition rendering and notifications |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-12 — B8: aem-martech, ACDL, Launch bridge |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-13 — B9: media commands |  |
| [064-adobe-parity-inventory](064-adobe-parity-inventory/spec.md) | 064-14 — B10: push, conversation and debug |  |

## Richer-skill selection audit (spec 096-05)

Advisory (ADR-0040 auditability — never blocks). Regenerated from `reviews/slice-*.md` `substrate:` fields.

- **20** pass(es) recorded `not-shown` (selection step did not run — the kill-criterion-1 defect signal).
- **117** pass(es) recorded `non-interactive` (declared no-orchestrator / CI).
- **61** shown-and-declined anomaly(ies) (a high-confidence richer skill was shown and not applied):
  - `011-mvp2-coherency-probe/slice-03-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `012-mvp2-alloy-chamber/slice-01-arch.md` — applied `none`; declined: arch-review
  - `012-mvp2-alloy-chamber/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `012-mvp2-alloy-chamber/slice-02-arch.md` — applied `none`; declined: arch-review
  - `012-mvp2-alloy-chamber/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `012-mvp2-alloy-chamber/slice-03-arch.md` — applied `none`; declined: arch-review
  - `012-mvp2-alloy-chamber/slice-03-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `012-mvp2-alloy-chamber/slice-04-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `026-generic-pixel-connector/slice-04-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `026-generic-pixel-connector/slice-06-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `035-cookie-grant-wrapper/slice-01-arch.md` — applied `none`; declined: arch-review
  - `035-cookie-grant-wrapper/slice-01-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `036-real-site-validation-harness/slice-01-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `036-real-site-validation-harness/slice-02-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `037-one-point-oh-api-pin/slice-01-arch.md` — applied `none`; declined: arch-review
  - `037-one-point-oh-api-pin/slice-01-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `038-parity-harness/slice-04-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `039-ga4-gtag-connector/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `039-ga4-gtag-connector/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `039-ga4-gtag-connector/slice-03-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `039-ga4-gtag-connector/slice-05-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `040-core-egress-batching/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `040-core-egress-batching/slice-02-arch.md` — applied `none`; declined: arch-review
  - `040-core-egress-batching/slice-02-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `040-core-egress-batching/slice-03-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `040-core-egress-batching/slice-04-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `040-core-egress-batching/slice-05-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `041-ga4-gtag-boot/slice-01-arch.md` — applied `none`; declined: arch-review
  - `041-ga4-gtag-boot/slice-01-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `041-ga4-gtag-boot/slice-02-arch.md` — applied `none`; declined: arch-review
  - `041-ga4-gtag-boot/slice-02-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `041-ga4-gtag-boot/slice-03-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `041-ga4-gtag-boot/slice-04-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `042-get-critical-unload-dispatcher/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `042-get-critical-unload-dispatcher/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `043-cookie-pair-scan-accessor/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `044-google-ads-connector/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `044-google-ads-connector/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `045-consent-hold-until-granted/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `045-consent-hold-until-granted/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `045-consent-hold-until-granted/slice-03-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `046-floodlight-connector/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `046-floodlight-connector/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `046-floodlight-connector/slice-03-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `047-onetrust-consent-input-driver/slice-01-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `047-onetrust-consent-input-driver/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `049-native-tag-suppressor/slice-02-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `050-mvp9-reference-site-rewire-trial/slice-01-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `050-mvp9-reference-site-rewire-trial/slice-02-craft.md` — applied `none`; declined: pr-review, scout-pr-review
  - `051-adobe-integration-proving-ground/slice-04-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `051-adobe-integration-proving-ground/slice-05-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `051-adobe-integration-proving-ground/slice-09-craft.md` — applied `pr-review`; declined: scout-pr-review
  - `070-adobe-adopter-demo-value-experiment/slice-03-craft.md` — applied `pr-review`; declined: independent-review
  - `070-adobe-adopter-demo-value-experiment/slice-04-craft.md` — applied `pr-review`; declined: independent-review
  - `071-alloy-full-parity-completion/slice-01-craft.md` — applied `none`; declined: independent-review
  - `071-alloy-full-parity-completion/slice-02-craft.md` — applied `none`; declined: independent-review
  - `071-alloy-full-parity-completion/slice-03-craft.md` — applied `none`; declined: independent-review
  - `071-alloy-full-parity-completion/slice-04-craft.md` — applied `none`; declined: independent-review
  - `071-alloy-full-parity-completion/slice-05-craft.md` — applied `none`; declined: independent-review
  - `071-alloy-full-parity-completion/slice-06-craft.md` — applied `none`; declined: independent-review
  - `071-alloy-full-parity-completion/slice-07-craft.md` — applied `pr-review`; declined: independent-review
