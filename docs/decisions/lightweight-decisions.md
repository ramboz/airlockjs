# Lightweight Decisions

> Status: Draft (wizard-generated)

Small shipped decisions that fall outside spec slices but carry durable rationale:
brand/icon swaps, cosmetic CSS polish, UI string or translation choices, scoped
visual decisions, and "future sessions should/should not override this" notes.

## Routing rubric — where does this decision land?

Triage each settled decision to exactly **one** home:

| Route | Criterion |
|---|---|
| **ADR** | A load-bearing design choice with rejected alternatives — one a future agent would need to know about to avoid undoing it — warrants an ADR even when it changes no module boundary or public contract. Also: any change to a module boundary, public contract, or cross-cutting policy. |
| **Lightweight record (here)** | Settled, local, bounded (one screen / component / string / asset), with no real rejected alternatives — and a future agent would need to know it to avoid undoing it. |
| **`refinement-todo.md`** | Still *open* — has a resolution trigger; not shipped yet. |
| **Drop (write nothing)** | Ephemeral / trivial / already obvious from the code or a commit message. |

The **ADR** row's trigger sentence is single-sourced — the *same* wording appears
in both reconcile checklists and the memory-sync session-end prompt, so the "when
is an ADR required?" policy can't drift across surfaces.

Record a lightweight entry with the helper (idempotent append):

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/skills/memory-sync/decisions.py" add-lightweight \
  --title "<short title>" --decision "<what>" --context "<why>" --scope "<where>"
```

## Template

```markdown
### [Date] — [Short title]

**Decision:** _what was decided_

**Context:** _why — constraint, user feedback, design call_

**Scope:** _which screen / component / string / asset — not product-wide_

**Commit:** _optional — git SHA or PR; may be added retroactively_
```

This matches what `decisions.py add-lightweight` emits (one blank line between
fields), so the documented shape and the helper output agree.

---

## Entries

### 2026-08-25 — Commit directly to main; Conventional Commits

**Decision:** All work commits directly to the main branch (no feature-branch or PR flow), and every commit message follows the Conventional Commits format: type(scope): summary (types e.g. feat, fix, docs, chore, refactor, test).

**Context:** User direction 2026-08-25 at scaffold time. Solo greenfield repo — direct-to-main keeps the loop tight and is cheaply reversible; the rejected alternative is a branch-and-PR flow. Overrides the assistant's default 'branch first on the default branch' posture for this project.

**Scope:** Repo-wide VCS workflow (all commits in this repo)

### 2026-08-26 — esbuild pinned exact (0.21.5), no caret

**Decision:** devDependency "esbuild": "0.21.5" is an exact pin, unlike the sibling caret ranges.

**Context:** Slice 004-02's bundle assumptions were probe-grounded against exactly 0.21.5 (no auto worker bundling; literal new URL worker reference preserved), and build.mjs's layout assertions are calibrated to that behavior. A silent minor bump could change worker-reference rewriting and invalidate the 004-01 CSP envelope enforcement.

**Scope:** package.json devDependencies; revisit deliberately (re-run npm run build + rig:bundle) when bumping esbuild

### 2026-08-31 — Adopt ESLint (flat config) on the recommended baseline

**Decision:** JavaScript is linted with ESLint 10 (flat config, `eslint.config.js`) on the `@eslint/js` **recommended** ruleset — a real-bug baseline, not a stylistic one. `npm run lint` runs it; CI gates on it. Per-environment globals are set by glob (browser / worker / node / vitest); vendored `probes/` and build output `rig/out/` are ignored. Whole-file `/* eslint-disable */` is disallowed — the one that lived in `connectors/alloy/alloy-chamber.worker.js` (from the read-only 014-01 era) was removed; disables must be scoped to a rule + line with a justification.

**Context:** User direction "add the linter now" (2026-08-31) resolved the long-`Deferred` Code-style convention. Spec 021-03 had assumed a linter already existed (from the AEM/Airbnb-flavored disable comments); grounding at implementation showed none was ever wired. Chose `recommended` over the heavier AEM/Airbnb ruleset deliberately: it catches genuine defects (undefined globals, dead code, unreachable branches) without a repo-wide stylistic cleanup. The stricter ruleset remains a deferred option. This is a convention change, made with explicit human approval per CLAUDE.md.

**Scope:** repo-wide JS linting (`eslint.config.js`, `npm run lint`, CI); see [conventions.md](../conventions.md) → Code style. Delivered under spec 021-03.

### 2026-08-31 — RUM is a distinct governance class: confined, not consent-gated

**Decision:** The `helix-rum` connector's egress is governed as **performance telemetry**, not marketing analytics: airlock confines it (endpoint ceiling pinned to `ot.aem.live` + a payload-hygiene guard) but does **NOT** put it behind the consent seam (`egressVerdict(..., {strict})`) that gates GA4/alloy. RUM beacons fire regardless of consent.

**Context:** Maintainer direction (2026-08-31): "RUM is not consent gated. It's fully PII compliant and not subject to consent." Grounded against `sampleRUM` (eds-testbed `aem.js`): sampled, an **ephemeral per-page** `id` (`crypto.randomUUID().slice(-9)`, not a cross-site/persistent identifier), no PII — and it fires regardless of consent today. Consent-gating it would make airlock collect *less* RUM than the unmodified page, defeating the parity goal of hosting it. Establishes that airlock's seal is **class-appropriate** per connector, not one-size-fits-all — a reusable precedent for future performance/observability connectors (mPulse, etc.). If a future RUM variant carried a persistent identifier or PII, this decision is revisited.

**Scope:** the `helix-rum` connector (spec 022) and the RUM/observability connector class; not GA4/alloy (which stay consent-gated).

### 2026-09-01 — CWV metrics collected via Google's `web-vitals` library

**Decision:** airlock's runtime CWV capture (the `cwv` RUM checkpoint, spec 022-04) sources LCP/CLS/INP from **Google's `web-vitals` library — the `web-vitals/attribution` build** (`onLCP`/`onCLS`/`onINP`), added as a dependency — NOT a hand-rolled `PerformanceObserver`. The **attribution** build is chosen deliberately for the richer data (LCP element + sub-part timings, CLS shift sources, INP interaction target + timings). `web-vitals` runs in the **main-thread capture layer** (see the nuance below); its metric values feed the connector's `cwv` checkpoint, whose mapping + egress happen behind the airlock (in the chamber).

**Context:** Maintainer direction (2026-09-01): "collect CWV via web-vitals.js from Google, so we have a reliable source for CWV metrics — this is also what Adobe RUM uses behind the scenes"; and "use the attribution build to have more data … properly isolated in a chamber and should not impact perf too much." `web-vitals` correctly handles the subtleties a hand-rolled observer gets wrong (LCP finalization on interaction/visibility, CLS session windows, INP interaction attribution), so airlock's numbers match the AEM RUM pipeline's. It's a small, focused library (not a framework) — compatible with airlock's "vanilla ES modules, no framework in the core" posture — treated as the CWV measurement source, while `aem-cwv-helper`'s scheduling primitives stay the drain scheduler.

**Perf/architecture nuance (grounded correction, so the build is honest):** `web-vitals` (attribution or not) MUST run in the main-thread capture layer, **not** inside the chamber — LCP/CLS/INP come from `PerformanceObserver` entry types scoped to the page's document, which a Worker cannot observe. What the chamber isolates is the **mapping + egress** of the captured metric, not the measurement. The perf conclusion still holds: the attribution build's extra cost lands at **metric finalization** (visibility-change / page-hide), off the interaction hot path — so INP is unaffected (airlock's INP-safe-by-construction thesis). If the attribution payload is large, the chamber keeps the beacon-shaping off-main-thread.

**Scope:** the `helix-rum` connector's `cwv` checkpoint (spec 022-04); the CWV/observability capture class. Pin the `web-vitals` major when added (mirrors the esbuild pin discipline). Note a potential **parity divergence** to confirm at implementation: if the stock enhancer's `cwv` payload is lighter than the attribution build's, airlock's `cwv` is a deliberate **superset** — verify the AEM RUM collector accepts the extra attribution fields.

### 2026-09-01 — RUM connector scope: governance exemplar, not full native reproduction

**Decision:** The `helix-rum` connector (spec 022) ships as an **egress-governance exemplar** — the core checkpoints (`top`/`error`/`cwv`) reproduced natively and governed (confined to `ot.aem.live`, not consent-gated, no-exfil). airlock will **NOT** pursue full parity by natively reproducing the enhancer's entire (evolving, plugin-extended) checkpoint set. Full parity + the page-side cutover (slices 022-03/05) are **DEFERRED** to the future worker-dom compatibility layer (host the real enhancer off-thread and govern its egress/mutations) **or** a community-contributed connector — plus the creds-gated live-collector wire-shape check.

**Context:** brainstorm 2026-09-01. Native reproduction (X) proved the *core governance* story cleanly on a well-coded enhancer, but "full parity" revealed the enhancer is a large, plugin-extended, **evolving** surface — reimplementing and perpetually chasing Adobe's RUM is the wrong bet for a *governance* runtime. And hosting the enhancer as-is on the main thread (Y) proves nothing about airlock's **performance** thesis (a well-coded tag stays well-coded; a badly-coded one still tanks INP). The real thesis — *containing costly-DOM martech* — needs a different proof (the nasty-tag POC) and a different mechanism: a **worker-dom compatibility layer** short-term (documented limits; some tags won't work), and **govern+schedule connectors, community-driven**, as the end-state. See [R-008](../research/R-008-costly-dom-martech-containment.md).

**Scope:** spec 022 (RUM); the connector-onboarding strategy. Supersedes the earlier "remove `sampleRUM` / reproduce natively for full parity" direction (022-03/05 recast as deferred).

### 2026-09-03 — Worker-dom mirror (Lever 2): triage posture, pause deeper infra

**Decision:** The worker-dom mirror (Lever 2 / spec 025) adopts a **triage posture**: mirror only the tags it **measurably helps** — the **chunkable-write** subset, where many structured DOM ops let the frame-budgeted apply coordinator spread work across frames — and **leave `innerHTML`-heavy tags on the main thread**. Deeper worker-dom infrastructure is **PAUSED**: **025-04** (ambient-global proxies — `screen`/`sendBeacon`/`cookie`) and **Tier-1 SAB** (sync-read tags, at the cost of re-incurring the AD-4 embed breakage ADR-0014 ruled out for Tier 0) are not pursued now. Energy redirects to the **proven 026 pixel-connector leverage** (the common-tag case, ~10 vendors). The mirror mechanism stays shipped and supported for the subset it helps; this is a **prioritization** call, not a KILL.

**Context:** Maintainer direction (2026-09-03), grounded in the [025-03](../specs/025-worker-dom-mirror/slice-03-real-tag-innerhtml.md) measurement: a **real** `innerHTML`-heavy tag (Prism) routed through airlock's own mirror is a **~2× NET INP REGRESSION** vs the naive main-thread `innerHTML` (governed apply-window p75 **24.1ms** vs naive **11.5ms**) — the sanitized apply's main-thread `DOMParser` parse + whole-tree walk + reserialize over the **148KB output** exceeds the off-thread tokenization saved on the **12KB input**. Both review passes confirmed the rig is fair. This is exactly the Tier-0-viability boundary [ADR-0014](adr-0014-worker-dom-compat-minimal-mirror.md) warned about ("Tier 0 covers a *minority* of costly tags"), now measured on real work with an adverse result; the ADR is **recorded-against, not amended** (immutable). Given the mirror's realized value is narrow and the pixel connector's leverage is proven and broad, further worker-dom infra is the wrong next spend. The `innerHTML`-class escape hatches (a cheaper streaming sanitizer, or chunked DOM-building that turns a blob into budget-schedulable ops) remain **named options in [refinement-todo](../refinement-todo.md)**, not pursued.

**Scope:** spec 025 (worker-dom mirror); Lever 2 direction. 025-04 (ambient globals) + Tier-1 SAB **paused**; the mirror stays for the chunkable-write subset. Cross-cutting **Lever-3** (budget/circuit-breaker) is a **separate** deferral, unaffected by this call. Revisit if a cheap-sanitize or chunked-DOM-building prototype shows the `innerHTML` class can be won, or if the chunkable-write subset proves large enough in a real-stack breadth survey to justify resuming infra.

### 2026-09-03 — helix-rum adoption: **replace** (core checkpoints), feed/coexist remain

**Decision:** The MVP4 helix-rum **feed / replace / coexist** question resolves to **replace, scoped to the core checkpoints** (`top`/`error`/`cwv`): where a deployment wants **one governed, off-thread RUM authority**, airlock **replaces** the inline `sampleRUM` tag — the page neutralizes `sampleRUM`'s egress and boots `bootHelixRum`, which emits the core checkpoints (incl. INP at page-hide) confined to `ot.aem.live`, not consent-gated. **Feed** (airlock forwards to a still-present `sampleRUM`) and **coexist** (both run, accepting the double-count) remain available adoption modes, but **replace is the recommended default** because it is the only mode that gives one governed authority **without double-counting**. This **builds on, and does not supersede,** the 2026-09-01 "governance exemplar" decision — the *scope* of "replace" is exactly that decision's core-checkpoint set.

**Context:** [030-02](../specs/030-rum-subsume/slice-02-rum-authority.md) made airlock bootable as a complete governed RUM authority (`bootHelixRum`); [030-03](../specs/030-rum-subsume/slice-03-page-replace.md) demonstrated the replace **end-to-end** on the testbed — a rig proves **exactly one** governed beacon per checkpoint (no double-count), attributed by transport (inline `sampleRUM` egresses via `navigator.sendBeacon`; airlock via `fetch`). Of the three modes, only **replace** simultaneously (a) avoids the double-count the AEM pipeline would otherwise see and (b) puts RUM egress under airlock's governance (endpoint ceiling + payload hygiene + off-thread mapping). But "replace" is **bounded** (see [`connectors/helix-rum/README.md`](../../connectors/helix-rum/README.md) for the adopter contract): it covers the **core** checkpoints only — it does **NOT** reproduce the rum-enhancer's interaction/lifecycle set (`click`/`viewblock`/`enter`/`leave`/`navigate`/`formsubmit`/…), which stays deferred to the future worker-dom compat layer or a community connector (the 2026-09-01 boundary). A deployment needing those checkpoints keeps `sampleRUM` (coexist) or waits.

**Hard deferral — the creds-gated live wire-shape gate (unchanged, re-stated for the cutover):** a **real production cutover** must first confirm the **live** `ot.aem.live` collector accepts airlock's `cwv` **superset** shape (the `web-vitals/attribution` build's extra fields — flagged in the 2026-09-01 web-vitals decision, **never verified live**). The 030-03 in-repo demonstration network-**stubs** `ot.aem.live` (hermetic; it proves the page-side no-double-count, **not** live acceptance). This gate is named in the README's "before a real cutover" section; do not read "replace is demonstrated" as "replace is live-verified."

**Scope:** spec 030 (RUM subsume) — resolves the MVP4 `helix-rum` feed/replace/coexist open item (release plans updated). The interaction/lifecycle parity + the creds-gated live wire-shape check stay **deferred** (per 2026-09-01). **Not to be misread:** this is a **core-checkpoint** page-side replace — it is **not** the *full-parity* page-side cutover (the deferred 022-03/05 "remove `sampleRUM` + reproduce the entire enhancer checkpoint set" work), which stays deferred. "Replace" here means "airlock owns the core checkpoints on the page," not "airlock reproduces the whole enhancer." Revisit the mode default if a deployment's needs (full checkpoint parity, or a feed-into-existing-pipeline requirement) make feed/coexist the better fit.

### 2026-09-07 — Release process auto-cuts the dist-vX.Y.Z distribution tag (postversion hook)

**Decision:** A package.json `postversion` hook runs `release:dist` (= `build:dist && publish:dist --target origin --release`), so `npm version X.Y.Z` publishes the immutable `dist-vX.Y.Z` tag + updates the `dist` branch on origin automatically. The source commit + `vX.Y.Z` tag stay the maintainer's explicit `git push --follow-tags` (so briefly dist-vX.Y.Z is on origin before the source tag; the source push catches it up). `release:dist` is also runnable standalone.

**Context:** Spec 031 / ADR-0015 added the git-subtree distribution channel (a dist-rooted `dist` branch + per-release immutable `dist-vX.Y.Z` tags). Tying the dist cut to the version bump keeps a source release and its distribution cut in lockstep and removes a manual step to forget. Kept lightweight (not an ADR): tooling ergonomics with no load-bearing rejected alternatives; the mechanism itself is ADR-0015.

**Scope:** package.json (`release:dist` + `postversion` scripts); README 'Cutting a release' section; CHANGELOG.md

**Commit:** dcff878

### 2026-09-11 — Google Ads / gtag-family connector shape

**Decision:** Google Ads (AW) ships as a NEW connectors/google-ads/ connector that reuses the gtag-family Consent-Mode encoders (connectors/consent-mode.js) + spec 026's governed GET egress + the 017-03 seal — NOT a pixel vendor config (no Consent-Mode carriage) and NOT an extension of the 039 GA4-gtag connector (no shared _ga session semantics). Recorded as a lightweight decision (owner chose convention-not-ADR, 2026-09-11) rather than the ADR-0019-analogue the 044-01 arch review suggested; the extraction rule-of-three home is the new docs/conventions.md 'Code' convention.

**Context:** 044-01 arch review flagged the connector-shape as load-bearing with rejected alternatives (ADR-worthy); owner ruled convention-not-ADR to keep it light. Floodlight will be the gtag-family sibling.

**Scope:** connectors/google-ads/, connectors/consent-mode.js (gtag family)

### 2026-09-14 — OneTrust both-fire double stays pinned-benign at composite scale (not coalesced)

**Decision:** boot(config)'s onetrust governance field (spec 048-03) wires ONE subscribeOnetrustConsentChanges call at the composite, but the driver itself registers through BOTH grounded surfaces (OnConsentChanged + OptanonWrapper), so one real OneTrust change still drives composite.setConsent TWICE -- 2xN member setConsent calls (N = booted connectors). This stays PINNED-BENIGN, NOT coalesced, at composite scale: each connector's own core/airlock.js heldBeacons.length guard makes the 2nd call a no-op, so every connector flushes its held beacon EXACTLY once. Proven end-to-end with two ad connectors (Google Ads + Floodlight) booted together under the real composite (test/eds-boot-config-onetrust.test.js, AC4), mutation-proven (a per-connector guard regression turns the exactly-once assertion red).

**Context:** Extends the SAME both-fire decision 047-02 pinned for a single bootGa4Core instance (docs/refinement-todo.md Sec 047-02 review nits) to the composite fan-out scale, where the multiplier is 2xN instead of 2x1 -- revisited per 047-02's own resolution trigger once the composite subscription landed (048-03), rather than re-decided from scratch. The underlying mechanism (heldBeacons.length) is unchanged, so the conclusion carries over unchanged; a future coalesce (or a setConsent that reshapes unconditionally) remains a deliberate, test-visible change.

**Scope:** adapters/eds/index.js boot(config)'s OneTrust composite subscription (spec 048-03); core/airlock.js's setConsent heldBeacons guard (unchanged, spec 045-01)

### 2026-09-14 — boot(config) rejects unknown top-level config keys (runtime honors the schema's additionalProperties:false)

**Decision:** validateConfig (adapters/eds/index.js) now REJECTS any top-level config key outside the closed set BOOT_CONFIG_TOP_LEVEL_FIELDS (connectors, consent, consentStrict, payloadDenylist, onetrust) with a loud, actionable "unknown config field X -- expected one of: ..." error, surfacing the set the same way KNOWN_CONNECTOR_TYPES surfaces the connector-type set. A typo'd key (e.g. `connetcors`) or an opts-arg field misplaced into `config` now fails loud instead of silently no-op'ing. This makes the schema<->runtime governance-field cross-check TWO-SIDED (test/instrumentation-config-contract.test.js reads the runtime set back off the error and asserts set-equality with the schema's top-level properties). Rejected alternative: export-the-const-only (import it in the test) -- weaker, since a field added to boot() but not the const still wouldn't self-detect; the runtime must OWN the enumeration for the guard to be genuinely two-sided.

**Context:** Resolves the "one-sided governance-field cross-check" residual (docs/refinement-todo.md Sec Spec 048-03). NOT a new public contract: the pinned contracts/instrumentation-config.schema.json already declares top-level `additionalProperties: false`, and validateConfig documents itself as "a documented SUBSET of the schema" -- this tightens the runtime toward the already-pinned contract, it does not change the contract. Verified no existing caller passes an extra top-level key (full suite green after enforcement). Future agent: do NOT relax this back to lenient -- the two-sided drift guard depends on the runtime rejecting (and thus enumerating) unknown keys.

**Scope:** adapters/eds/index.js validateConfig + the BOOT_CONFIG_TOP_LEVEL_FIELDS const; test/instrumentation-config-contract.test.js (the two-sided cross-check + the unknown-field rejection test)

### 2026-12-11 — Adobe command bridge copies `personalization` with structuredClone and forwards unknown options (evidence under ADR-0060)

**Decision:** `createAlloyCommandBridge`'s `sendEvent` copies the stock-validated `personalization` values with `structuredClone` (a Date, NaN, Infinity or BigInt reaches Alloy as given), falling back to the JSON copy where `structuredClone` throws on a value stock accepts (Proxy, nested function or Symbol); a function or Symbol given as a flag, `decisionScopes` or `surfaces` value stays strict and rejects with `DataCloneError`. A non-object `personalization` and unknown top-level options (event field `unknownOptions`, filtered at the connector of bridge-consumed and host-owned keys) are forwarded so Alloy's validation rejects them. Never add a rejection stock does not make. `xdm` and `data` keep the JSON copy.

**Context:** Owner decision "R-G bridge clone: (b)" (071-35). Evidence under ADR-0060 ("clone-safe values", adr-0060-governed-adobe-sdk-command-bridge.md:53); closes R-G of 071-26 and the 071-29 bridge items.

**Scope:** adapters/eds/alloy-bridge.js, connectors/alloy/connector.js; test/adobe-071-35-bridge-structured-clone.test.js

### 2026-12-11 — Cold page-called display notification sends stock's default personalization query (R-D(b))

**Decision:** When a page calls `sendEvent` (or the ruleset `collectEvent`) with a pure proposition notification on a cold view cache (no warm cache, no query sent yet, no apply in flight), the host marks it `viewCacheCold` and the Alloy connector turns `defaultPersonalizationEnabled` on, as stock Alloy a175b806 does. An explicit page `false` wins. Warm, host-internal (`notifyDisplayed`, redirect display), `push` and `pushCritical` notifications are unchanged. The query's answer is not rendered or returned.

**Context:** Owner decision R-D(b) = FIX (071-37), accepting the new egress and a later live re-record of the 064-20 S4 fixture. No new message type, capability or contract (`viewCacheCold` is reused from 071-34), so no ADR.

**Scope:** adapters/eds/index.js, connectors/alloy/connector.js; test/adobe-071-37-cold-display-notification.test.js

### 2026-12-11 — A rejected named event leaves the remembered page name unchanged (071-38, R1)

**Decision:** The adapter keeps one page-name record per named call. When the chamber's ADR-0069 `validationRejected` verdict (with a non-empty `dropped` array) comes back, the call's record is unlinked, so the next link click reports the newest name that was not rejected (or the page URL). A validated call cuts the older chain; any other outcome keeps the name as before.

**Context:** Stock stores the page name only after validation, so a rejected call never changes it. No new message type, capability or contract, so no ADR; ADR-0069's consequences line is updated.

**Scope:** adapters/eds/index.js; test/adobe-071-38-rejected-event-page-name.test.js

### 2026-12-11 — Non-conforming top-level `sendEvent` options reach Alloy and are rejected (071-39, R2; evidence under ADR-0060)

**Decision:** `createAlloyCommandBridge`'s `sendEvent` forwards a non-array `decisionScopes` (own key) and a non-string `type`, non-boolean `renderDecisions` or non-boolean `documentUnloading` (event field `invalidOptions`, structuredClone, before the hook) so Alloy's validation rejects the call, as stock does. `null` and `undefined` still pass. The connector copies from `invalidOptions` only through an object gate, own properties, one read per key, and only a value that is still non-conforming. Site pushes can reach `invalidOptions`; the only possible outcome there is a rejection, never rendering or a new option. Never add a rejection stock does not make.

**Context:** Stock validates every top-level field (`validateUserEventOptions.js`). Supersedes 071-35 G35-c's non-array `decisionScopes` drop. No new message type, capability or contract, so no ADR. `xdm`/`data` (H4) and hook order (H3) untouched.

**Scope:** adapters/eds/alloy-bridge.js, connectors/alloy/connector.js; test/adobe-071-39-option-validation.test.js

### 2026-12-11 — A function or Symbol entry in an array `decisionScopes` is rejected before the hook (071-41, R1; evidence under ADR-0060)

**Decision:** `createAlloyCommandBridge`'s `sendEvent` walks an array `decisionScopes` (entries, and anything nested in an object or array entry) and, for a function or Symbol, calls `structuredClone` on that value so the call rejects with `DataCloneError` before the hook runs, as stock's `arrayOf(string())` does. The payload is still the JSON clone, so request bytes do not change. `[undefined]`, holes, Proxy arrays and Proxy entries still pass; no whole-array `structuredClone`, which would reject Proxies stock accepts.

**Context:** Closes 071-39 residual 2. No new message type, capability or contract, so no ADR.

**Scope:** adapters/eds/alloy-bridge.js; test/adobe-071-41-decision-scopes-entries.test.js

### 2026-12-11 — A JSON-lossy entry in an array `decisionScopes` reaches Alloy as given (071-42, R1; evidence under ADR-0060)

**Decision:** `createAlloyCommandBridge`'s `sendEvent` forwards an array `decisionScopes` per entry with the `lenient` copy (structuredClone; JSON fallback only for an entry structuredClone throws on; one that still becomes null or a string is sent as `{}`) (`undefined` and holes to `null`, strings and `null` as is), so `NaN`/`Infinity`/`-Infinity`, a `Date`, a `toJSON`-string object and a boxed `String` are rejected by Alloy as in stock, matching `personalization.decisionScopes`. Arrays of strings, `null` and `undefined` give the same bytes as the JSON clone.

**Context:** Corrects 071-41 D3, which held that all other non-string entries reach Alloy through the JSON clone. Residual (unverified, next release live check): `[undefined, null]` becomes `[null, null]` and may trip `uniqueItems`; behavior unchanged. No new message type, capability or contract, so no ADR.

**Scope:** adapters/eds/alloy-bridge.js; test/adobe-071-42-decision-scopes-json-lossy.test.js

### 2026-12-11 — `personalization.decisionScopes` / `surfaces` entries and `decisionContext` fallbacks (071-43, R1 and R2; evidence under ADR-0060)

**Decision:** `createAlloyCommandBridge`'s `sendEvent` walks an array `personalization.decisionScopes` / `surfaces` for function and Symbol entries (`DataCloneError` before the hook), copies it with `structuredClone` and, only when that throws (a Proxy array or entry), copies per entry (`undefined` kept, non-string entry that copies to `null` or a string, or throws, sent as `{}`). A flag, scope or surface object or array value (non-array `decisionScopes`/`surfaces` included) whose fallback copy changes type (primitive, `null`, or array-ness) is sent as `{}`. `decisionContext` falls back to a copy that drops function and Symbol values, keeps cycles and rebuilds Proxies from their keys, instead of the JSON copy that threw on a BigInt or cycle.

**Context:** Closes the 071-41/071-42 gap on the nested keys and corrects slice-35's "passes in both" note. A `decisionContext` too deep for `structuredClone` still falls back to the JSON copy, as before. A `decisionContext` fallback now keeps `Date`, `NaN`, `Map` and `Set` instead of JSON-ing them (stock accepts any object there). No new message type, capability or contract, so no ADR.

**Scope:** adapters/eds/alloy-bridge.js; test/adobe-071-43-personalization-scopes.test.js

### 2026-12-11 — Top-level `decisionScopes` keeps `undefined`; an explicit `xdm.eventType` wins over `type` (071-44, R4 and R3; evidence under ADR-0060)

**Decision:** `createAlloyCommandBridge`'s `sendEvent` sends `undefined` and holes of an array top-level `decisionScopes` as `undefined` (not `null`), as the nested `personalization` path does, and seeds `type` into `xdm.eventType` only when the original `xdm` has neither an own enumerable `eventType` key (`Object.keys(xdm).includes("eventType")`) nor a defined `xdm.eventType` on a single property read; a value that was only read (inherited, non-enumerable, Proxy `get`) is carried into the cloned xdm.

**Context:** Authority: owner decision 1 (R-G, "forwards bridge values to validation"). Stock's `isUnique` keys on `String(item)` (retained copies: `@adobe/alloy-core` `utils/isUnique.js:21,24`; alloy `src/utils/isUnique.js:21,24`), so `[undefined, null]` is valid and `[undefined, "undefined"]` is not; the old `null` mapping flipped both verdicts. Stock merges `type` before the user xdm (`DataCollector/index.js:42-48`, `core/createEvent.js:114-115`) and the options validator reads `eventType` with a full property read and writes it back as an own key (`validateCommandOptions.js:24`, `createObjectOfValidator.js:23,28-29`) before `deepAssign` (`utils/deepAssign.js:20`), so the user's `eventType` wins whatever its value, inherited or hidden included. The pinned `a175b806` tree is not on disk. Request bytes are unchanged. Closes 071-42 residual 1 and 071-43 residual 1; revises the G41-a and G42-a pins. Residuals: a `NaN`, Symbol or function `eventType` is changed by the H4 clone (`null` or absent) and no longer seeds `type`; stock rejects all three. A non-string inherited `eventType` is carried as an own key that `string()` rejects, so the verdict matches stock; only the rejection site and error text differ.

**Scope:** adapters/eds/alloy-bridge.js; test/adobe-071-44-scopes-undefined-eventtype.test.js

### 2026-12-11 — `sendEvent` options and `personalization` shape verdicts match stock (071-45, R1, R2, N1, 0a/0b; evidence under ADR-0060)

**Decision:** `createAlloyCommandBridge`'s `sendEvent` copies each unknown `personalization` key on its own and drops one that cannot be serialized; returns the opaque-stripped `decisionContext` copy directly (so ~2000-deep values resolve) and lets errors from reading it propagate, except a real stack overflow at depth 1000 or more and non-plain nested leaves stock never reads; rejects a function, Symbol or Proxy(function) `decisionContext` or `personalization` with `DataCloneError`; and rejects non-object options with a bridge-written `Error`, before any hook.

**Context:** Evidence is the executed verdicts of the local stock copies (`@adobe/alloy-core` 1.2.2 and alloy 2.21.1, identical) through the options validator and the run-stage `flattenObject`. The rejection text for the new paths is bridge-written (following `host-command.js`); the real-SDK text is held to the H2 release live check. Cycles through plain objects or arrays still resolve here and reject in stock's run stage (coordinator decision (Option B), pending owner confirmation; recorded as a residual).

**Scope:** adapters/eds/alloy-bridge.js; test/adobe-071-45-personalization-options-shape.test.js (flips R35-7 and G43-c)

### 2026-12-11 — a failing `decisionContext` object rejects when reached again, and arrays copy non-index keys (071-46, 071-45 residuals 8 and 6; evidence under ADR-0060)

**Decision:** `stripOpaque` removes the half-built `seen` entry of a frame that rethrows and remembers its error (and `st.at`, and depth), so a later reference to that object rethrows at once as stock's re-read does; a recorded stack overflow is replayed only for a reference at least as deep. A leaf that swallows its error caches its fallback copy. Arrays also copy their own non-index enumerable keys, so a throwing one rejects as in stock.

**Context:** Executed verdicts of the local stock copies (1.2.2 and 2.21.1, identical) through the validator and `flattenObject`. Known gaps kept as residuals in the slice doc: unreliable cleanup after a stack overflow, a failing object cached inside a successful descendant, Proxy `ownKeys` gaps, and slower worst cases for shared `RangeError` shapes.

**Scope:** adapters/eds/alloy-bridge.js; test/adobe-071-46-seen-array-extra.test.js

### 2026-12-11 — a non-object `xdm` or `data` rejects before the hook (071-47, hold H4b; evidence under ADR-0060)

**Decision:** `sendEvent` in `adapters/eds/alloy-bridge.js` throws when `xdm` or `data` is non-nil and not an object (stock `isObject` negated: `typeof !== "object"` or an array), right after the options destructure, so the hook does not run and the handle is not called. `null` and `undefined` pass.

**Context:** Executed verdicts of the local stock copies (1.2.2 and 2.21.1, identical) through `validateUserEventOptions`: every string, number, boolean, array, JSON-string and `Proxy([])` `xdm`, and every string, number, boolean and array `data`, rejects; Date, null-proto, boxed `String`, `Proxy({})` and `Map` resolve. At base the bridge resolved, ran the hook and egressed `xdm: {}` with `data` dropped. Within owner decision 1 post-071-34 (R-G) and the 071-45 D4 precedent. Not changed: H3 (hook before the chamber's own validation for other invalid shapes) and the Date/boxed-String-with-`type` verdict difference (G-edge).

**Scope:** adapters/eds/alloy-bridge.js; test/adobe-071-47-non-object-xdm-data.test.js

### 2026-12-11 — a hook-dropped named call spends the saved grouped click (071-48, hold H5; evidence under ADR-0060)

**Decision:** when the page's `onBeforeEventSend` returns `false` or throws for a named `sendEvent`, `adapters/eds/alloy-bridge.js` calls the handle's new optional `consumeClick(xdm)`, which recalls and discards the saved click (`adapters/eds/index.js`), as stock does before it runs the hook. A guard (`clickReachable`) keeps the click when Alloy would validation-reject the options, since stock never reaches the recall then. Main thread only; no worker protocol change; ADR-0069's decision is unchanged.

**Context:** Executed against the local stock copies (1.2.2 and 2.21.1): stock spends the click before `finalize(onBeforeEventSend)`. At base the click stayed saved (the reverse of the hold's wording). Known residuals in the slice doc: stock's string-coerced duplicate check (`[null, "null"]`), the dropped call's page name, and the hook not seeing `webInteraction`.

**Scope:** adapters/eds/alloy-bridge.js; adapters/eds/index.js; test/adobe-071-48-hook-drop-click.test.js; probes/h5-hook-drop-mutants.mjs; probes/h5-validator-differential.mjs

### 2026-12-11 — a cold page display notification returns its default query's propositions (071-49, hold H1; reverses 071-37 D5)

**Decision (implemented):** a page-called `sendEvent`/`collectEvent` display notification on a cold view cache, which since 071-37 sends stock's default personalization query, will return that query's propositions (`renderAttempted:false`, rendered only with an explicit `renderDecisions:true`), deliver them once to `onDecisions`, and end prehiding, as stock does. An explicit `personalization.defaultPersonalizationEnabled:false` still sends no query and returns none. The connector will keep the answer only when it made the query (`connectors/alloy/connector.js`), and the host will treat the cold queried notification as a direct call (`adapters/eds/index.js`). At base nothing renders for it in production (the connector drops the answer); 071-28 residual B and ADR-0063 §5 get a pointer line, since that notification now has a direct context.

**Context:** owner decision 1 of `owner-decisions-hold-batch-071-47.md` (sha 835941ac…): "H1: FIX — fetch and return cold page-called display-notification propositions as stock; reverses that part of 071-37 D5." Stock verdicts were executed offline against the local 2.21.1 (`probes/h1-cold-display-stock-differential.mjs`, 21 rows). The query is unchanged, but with an explicit `renderDecisions:true` the rendered proposition's display notification is now sent (held with `sendDisplayEvent:false`), as stock does: new egress versus base. No new message or capability, so no ADR. The S4 recorded fixtures are untouched; the pending live re-record note is extended.

**Scope:** connectors/alloy/connector.js; adapters/eds/index.js; test/adobe-071-49-cold-display-returns-propositions.test.js; probes/h1-cold-display-mutants.mjs; probes/h1-cold-display-stock-differential.mjs (committed)

### 2026-12-11 — a cyclic `decisionContext` keeps resolving (071-45 residual 5, 071-46 residual 1; accepted-intentional)

**Decision:** a cycle through plain objects or arrays in `decisionContext` resolves here, while stock rejects it with `RangeError` at its run stage (`flattenObject` recurses forever). Kept as is; no code change.

**Context:** owner decision 2 of `owner-decisions-hold-batch-071-47.md` (sha 835941ac…): "Residual 5: ACCEPT — keep resolving cyclic decisionContext; document as intentional residual." Executed earlier for slice 071-45 (root, nested and array cycles: stock REJECT, here RESOLVE); a class-instance cycle resolves everywhere. The slice-45 residual 5 and slice-46 residual 1 rows are marked accepted-intentional.

**Scope:** adapters/eds/alloy-bridge.js (unchanged); docs/specs/071-alloy-full-parity-completion/slice-45-personalization-options-shape.md; slice-46-seen-array-extra.md

### 2026-12-11 — `edgeConfigOverrides` "host-owned, not reopened" now covers object values only (071-51)

**Decision:** the 071-42 queue-screen ruling that per-event `edgeConfigOverrides` is host-owned (warned, not carried) stands for object values. A non-nil non-object value (string, number, boolean, array) is rejected by `sendEvent` before the hook and any egress, as stock's `validateConfigOverride` (`objectOf({})`) does. The warning (`unsupported-option`) applies to `sendEvent` only: on `setConsent` an object `edgeConfigOverrides` is dropped silently (no diagnostic, not carried), with no behaviour change (source: queue-screen-071-52 Hygiene).

**Context:** the ruling lives in `queue-screen-071-42.md` and the 071-42 slice, not in this file; 071-47 (H4b, same validator class for `xdm`/`data`) and 071-48's click path had already moved past it. Queue screen `queue-screen-071-50.md`, READY 071-51.

**Scope:** adapters/eds/alloy-bridge.js; docs/specs/071-alloy-full-parity-completion/slice-51-options-writer.md; test/adobe-071-51-options-writer.test.js

**Note (2026-12-12):** ADR-0071 adds a host opt-in (`allowEdgeConfigOverrides`) that carries per-event overrides; the drop stays the default.

### 2026-12-12 — page function options reach `getLibraryInfo().configs` host-side (bug 009, SR-14.2)

**Decision:** the command bridge's `getLibraryInfo` case merges the source text of the configured `onBeforeEventSend`, and the `command` entry in `adapters/eds/index.js` merges the boot `onBeforeLinkClickSend` (top-level only; nested `clickCollection` filters are not stringified by stock) into a copy of a successful `getLibraryInfo` reply, on the main thread.

**Context:** ADR-0063 kill criterion 1 is not tripped: the function source text is merged host-side, no function and no source text crosses the boundary, and `init`, `COMMAND_MESSAGE` and `connectors/alloy/host-commands.js` are unchanged.

**Scope:** adapters/eds/index.js; adapters/eds/alloy-bridge.js; adapters/eds/before-event-send.js; test/adobe-bug-009-page-function-configs.test.js; rig/adobe-b1-replay.mjs (`bootExpr`)

## 2026-12-12 — Bug 010: `caps.cookies.reconcile` takes an optional attribute form (owner decision A)

**Decision:** `reconcile(safe, withServerAttrs?)` may carry only an allowlisted `SameSite` (Lax/Strict/None, case-insensitive; other values fall back to the safe form with a diagnostic) and `Secure` (None forces it). `Domain` is never honoured, consent and name-scope checks are unchanged, and the sink picks the form by `isSecureContext`.

**Context:** Owner chose option A (relayed by parent29, 2026-12-12 19:10 PT; decision file sha256 5b2be42a…) after review v1 found the first attempt changed a pinned capability signature and its name-presence fallback could lose updates on http. S-01 stays open; the 26/304 count is unchanged.

**Scope:** core/wrapped-sdk-host.js; adapters/eds/index.js; contracts/capability.d.ts; test/contract-stability.test.js; test/adobe-bug-010-cookie-samesite.test.js

## 2026-12-12 — Acceptance gate R55-8: a FAIL is superseded only by an explicit later review

**Decision:** An accepted row needs a non-draft `PASS` review line and no unsuperseded `FAIL`. A `FAIL` for an ID in review file F is superseded only by a `PASS` line for the same ID in a different review file that is strictly later (a later `Review date:`, or the same date and a higher slice number) and whose line names F's exact stem ("supersedes acceptance-review-071-NN"; `071-610` does not match `071-61`). A missing `Review date:` on either side leaves the FAIL. The header block (first 10 lines) is the only place DRAFT (case-insensitive) and `Review date:` are read. A non-draft `PASS` is required once the cell holds a commit SHA; while the cell is exactly `PENDING-REVIEW-COMMIT`, a DRAFT named-supersession `PASS` counts (coordinator C31 addendum, 2026-12-12). A FAIL then PASS in one file stays a FAIL. This replaces a first, too broad "latest verdict wins" idea.

**Context:** Re-acceptance rows (071-64: SR-14.2, S-01, SR-04.5) had earlier independent FAILs in the 071-60, 071-61 and 071-62 reviews, and the old rule (any `FAIL` rejects, forever) could never accept them after their bug fixes. Coordinator C31 decision with the reviewer's v1 fail finding; the owner may veto.

**Scope:** acceptance gate R55-8 only (`test/helpers/acceptance-map-check.js`, `test/adobe-071-56-acceptance-checker.test.js`, the `Review date:` line of review files); no other gate or row rule changes.

**Owner confirmation:** 2026-12-12 — the owner decided to KEEP this named-supersession rule (owner decision, sha256 `1393437b56d1472ede1af01cec2d31e6d276e71dd59770418992abf41bb1de46`: "Owner decision: KEEP the R55-8 named-supersession rule (C31's lightweight decision of 2026-12-12). Record it as owner-confirmed."). Status: owner-confirmed.

## 2026-12-16 — Acceptance rule AC7 amended: differential-owned rows count on the replay conditions (071-112, OD-3 = b)

**Decision:** An accepted row owned by a differential item (CMD-04, CMD-10, CMD-11, CMD-12, WIRE-02, PERS-01, LIFE-01, LAUNCH-01) is allowed only when its evidence meets the 071-56 replay conditions: the pinned stock bundle (`alloyBundleSha256` equals the pin), a recorded or held real-tag request (the rule 3 anchor), zero outbound, and no synthetic response (a passed executed evidence entry with `nonFixtureRequests` 0 and `syntheticFulfils` 0). This replaces the blanket ban in AC7 of slice 071-55 (ADR-0073 section d, "64 differential rows").

**Context:** The blanket ban kept compared-clean differential rows out even when they were replayed offline against recorded captures.

**Scope:** `slice-55-acceptance-count.md` AC7, `test/helpers/acceptance-map-check.js` (R55-7). No row status changes; 78 of 304 stays; every other acceptance rule is unchanged.

**Owner confirmation:** Owner decision OD-3 = (b), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a: "a differential-owned row counts only when it meets the 071-56 replay conditions: pinned stock bundle, recorded or held real-tag request, zero outbound, no synthetic response. Update the 071-55 AC7 rule and the checker accordingly." Status: owner-decided.

## 2026-12-18 — ADR-0073 (b) scoped test-sink exception: E-36.2 ID-sync failure (071-123, OD-14)

**Decision:** ADR-0073 (b) (any unanswered request fails the test) is unchanged. `test/helpers/airlock-sink.js` gains an explicit per-sink opt-in, `idSyncFailure`, off by default. Only the 071-123 test turns it on. With it on, a GET to `cm.everesttech.net/cm/dd` or `dpm.demdex.net/ibs` that the chosen fixture recorded but the sink cannot serve is aborted and ledgered as `constructed-failure`. Every other unmatched request is still refused and still fails the run.

**Context:** E-36.2 needs the ID-sync image hop to fail so `sendEvent` can be shown to resolve anyway. No recording contains such a failure, so the test builds it. The failure is built by the test; it is not recorded behaviour, and the gap register, acceptance map and review say so.

**Scope:** E-36.2 only. Test sink only; no product-code or Tier A change. The reviewer must check that the ADR-0073 (b) rule still holds everywhere else (`test/adobe-071-123-id-sync-failure.test.js` proves the default and the narrow scope).

**Owner confirmation:** Owner decision OD-14, sha256 e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef, granted against the coordinator's recommendation.

## 2026-12-18 — OD-C57-1 premise was wrong: `advertising` already reaches the connector (071-129)

**Decision:** OD-C57-1 granted 2026-12-17. Its premise (option dropped) was wrong: the 071-129 pin shows the option reaches the connector's Alloy `sendEvent` call via `unknownOptions`. That pinned 2.31.1 accepts it is a source reading, not a run. The grant is not used.

**Scope:** `test/adobe-071-129-advertising-forward.test.js` only. No product change, no validation added, `STOCK_OPTION_KEYS` unchanged, no row and no count change.

## 2026-12-18 — Advertising planned gap, S-02 and E-36.1 denials (071-131, OD-C57-6, OD-C57-5, OD-C57-3)

**Decision:** OD-C57-6: the eight Advertising rows (SR-31.1, SR-31.2, SR-31.3, E-33, S-18, S-19.1, S-19.2, S-22) are a planned gap, not a non-parity ADR. They stay `open` (not de-scoped, not closed) and a follow-up spec (073, DRAFT stub) will cover bridging vendor script and iframe loads. SR-31.3 is added by coordinator analysis; the owner listed seven. OD-C57-5 denied: the cookie grant list stays fixed (ADR-0007), so S-02 stays open. OD-C57-3 denied: E-36.1 stays blocked.

**Context:** Stock's Advertising component loads RampID and ID5 scripts and a SurferID iframe from the page; the chamber has no DOM and no ambient loads, so these are not bridged and no recording serves their responses.

**Scope:** reason text in the acceptance map and gap register, the status note, spec 073 stub. No row status, category or count changes (112 of 304 stays); no product code.

**Owner confirmation:** 2026-12-17 owner answers (owner-decision-c57-ext-ods.md, sha256 1c783f6a32eea5008924846ee2b1e958a6d6aef4a5a8ee623a1975c4332a9851): "3 no", "od5=no", "od6=planned_gap".

## 2026-12-18 — 072-05 demo skips A4T

**Decision:** The 072 EDS Target demo and its live run (072-05) skip A4T. The live record claims only Analytics hit emission and Target decisioning and display notifications. A4T, Target and Analytics reporting, and count parity stay in the [reporting follow-up](../releases/adobe-reporting-follow-up.md). The live-run plan doesn't include A4T.

**Context:** The development tenant isn't provisioned for Analytics for Target: Target's Administration > Reporting offers only Adobe Target.

**Scope:** slice 072-05 text and AC6, the live-run plan. No product code.

**Owner confirmation:** 2026-12-18, relayed by the 072 coordinator: "ok, let's skip it then".
