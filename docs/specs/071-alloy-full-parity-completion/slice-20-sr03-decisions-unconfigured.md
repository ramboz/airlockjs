---
status: IN_PROGRESS
frame_review: true
dependencies: [071-19, 071-18, 069-01]
last_verified: 2026-12-10
---

## Slice 071-20 — SR-03.1/.2 and SR-09.6 residual: real decisions reach the `sendEvent` result on an unconfigured boot (C9)

**Goal:** (Status: IN_PROGRESS; base `66945368`, RED pending SHA.) an analytics-only Alloy boot (no `placements`, no `reservedPlacements`, no `onDecisions`) resolves `sendEvent` with the Target propositions and decisions the **fetched Edge answer** carried, as stock does for fetched answers, as data, with no diagnostics. Rendering on such boots is unchanged (none); that is a scope choice pending an owner ruling (D2/R1), not parity.

**Plain summary.** Stock's `sendEvent` result carries what the Edge returned. Today an analytics-only Airlock page gets `propositions: []`, `decisions: []` even when Target answered, because the host drops every non-ruleset, non-destination entry unless personalization is "configured". That gate is a 033-03 slice choice, not a law. The fix wires the existing decisions sink on every boot, with rendering off where nothing is configured, so the result carries the data. Host-only (`adapters/eds/index.js`); no new capability, egress or ADR. Two things stay open for the owner: explicit-render on unconfigured boots (R1) and warm-view-cache data (R2).

**Decisions**

- D1. The gate is not a law. `docs/specs/033-alloy-config-wiring/slice-03-alloy-decisions.md:156-159` (deviation 6 / arch #3) chose "unconfigured means unwired" for 033-02 byte-parity; `adapters/eds/index.js:2006-2007` and `:2133` implement it. ADR-0010:47 and :115 define only `decisions.deliver`; the manifest declares `decisions: true` (`connectors/alloy/connector.js:328`). ADR-0063:38 is a Cons bullet of rejected Option B: context only, not a decision clause. The slice supersedes the gate for result data, as 071-19 did for ruleset items.
- D2. **Rendering boundary: data-only; a scope choice, not a source-backed limit.** Nothing in a law forbids rendering on unconfigured boots, and the frame does not claim rendering parity. Data-only is chosen because rendering needs more than the sink (full per-event context, the view cache, DOM mutation) and would change page-visible behavior on existing analytics-only pages. Owner ruling requested; registered as a new Open decision in `docs/delivery/gap-register.md` § Open decisions (`:1629-1637`) and on the SR-09.6 and SR-03.2 rows. Alternatives:
  - A (permanent): data-only; explicit `renderDecisions: true` on an unconfigured boot is documented as non-parity.
  - B: render when `renderDecisions === true`, per event or boot option; unflagged stays no-render. Stock-faithful for the flag (`createFetchDataHandler.js:82-131`, flag from `createPersonalizationDetails.js:58`, no default). Needs the full `eventContext` plus a view-cache fill on unconfigured boots (larger slice, changes later requests).
  - C: boot default `opts.renderDecisions !== false` (`index.js:2345`). Not stock-faithful (stock has no default); not recommended. Remains an owner option.
  This slice implements A's behavior and does not foreclose B.
- D3. `onDecisions` on an unconfigured boot is vacuous by definition: supplying it makes `personalizationConfigured` true (`:2006-2007`). Not a residual.
- D4. Configured boots stay byte-identical in behavior (guard tests).

**Supersedes (DONE slice docs 071-11..19 are not edited; only test files change).** Verified by running the full SDK-free suite on a scratch copy of `66945368` with a draft of the design: exactly four tests flip, no others:
1. `test/adobe-071-18-send-event-destinations.test.js` G1 (`:281`, "an analytics-only boot still ignores real decisions silently") → real decisions now appear.
2. `test/adobe-071-19-ruleset-unconfigured.test.js` R9 (`:172-183`, expects `{propositions: [], decisions: [], destinations: [A]}` with a `__view__` entry in the answer) → `propositions`/`decisions` now carry the view data; destinations unchanged.
3. same file G2 (`:197-207`, "real decisions alone … stay silent") → data now present.
4. `test/adobe-069-01-handle-results.test.js:107-112` ("resolves empty arrays when personalization is not configured") → assert the empty case with an empty answer, plus the real-answer case.
Stay green: 071-19 G3 (`:209-218`), G4 (`:220-229`), R7 (`:144-156`), `test/eds-boot-alloy.test.js:939` (no `decisions` diagnostic on an analytics-only boot). The 071-18/071-19 prose that says real decisions stay ignored is superseded for result data; the slice docs themselves are untouched.

## Evidence (pinned stock `a175b806`, read only, `packages/core/src`)

- S1. `components/Personalization/createComponent.js:55`: `onResponse(() => ({ propositions: [] }))` — every `sendEvent` result carries `propositions` (SR-03.1, executed by 069-01).
- S2. `components/Personalization/createFetchDataHandler.js:55-147` (response handler); both render branches assign `returnedPropositions`/`returnedDecisions` (`:82-87` rendering, `:132-141` non-rendering); result `{ propositions: returnedPropositions, decisions: returnedDecisions }` at `:143-146`. So the return does not depend on the render flag.
- S3. `components/Personalization/handlers/injectCreateProposition.js:99-117`: `addToReturnValues` pushes `{...payload, items, renderAttempted}` to `propositions` and, when `renderAttempted` is false, the same without the flag to `decisions` (SR-03.2).
- S4. Stock `sendEvent` has no `renderDecisions` default: `components/DataCollector/index.js:25-35,72` → `core/createEventManager.js:49-67` → `components/Personalization/createComponent.js:48,66-68` → `createPersonalizationDetails.js:58`, which returns the raw value (`undefined` is falsy). `components/DataCollector/validateUserEventOptions.js:39` is `boolean()` with no default. (`createEventManager.js:109` and `DataCollector/index.js:82` are `applyResponse` defaults and are not used as evidence.)
- S5. The fetch happens on an analytics-only boot: `createPersonalizationDetails.js:120-136` (071-19 S5) — the default `__view__` query is sent unless `defaultPersonalizationEnabled` is false and nothing else asks.
- S6. `components/Personalization/createViewChangeHandler.js:46-49` returns cached-view propositions as data when not rendering; Airlock does the same on configured boots (`index.js:2381`). Basis for R2.
- S7. Airlock side, at `66945368`: `personalizationConfigured` `:2006-2007`; gate `:2133`; 071-18 splitter `:2136-2158` (the `!decisionsSink` branch `:2147-2154` routes only ruleset entries); `deliverBody` `:1551-1619` (ruleset first `:1563`, view skip `:1571`, silent `!render` path `:1572-1574`, fills `ctx.collected` `:1618`); `personalization.decided` `:2112` (no-op without `onDecisions`/displayed); `eventContext` `:2338-2351` (default render `:2345`); `sendResult` `:2376-2384`; `currentEvent` `:2415`; warm-cache render `:2424`; `finishEvent` `:2367-2373`.
- S8. `adapters/eds/alloy-bridge.js:122`: page `sendEvent` always carries `renderDecisions: renderDecisions === true`, already stock's `false` default; the `:2345` default applies only to events without the flag (e.g. `push`).
- S9. View cache: `cacheViewPropositions` on the fetch path is gated on `personalizationConfigured` (`:1967`), but `applyResponse` warms the same cache on every boot (`:2036-2042`, `cacheAppliedResponse` → `viewCache.store`, `onApplyResponse` `:2042`). So `cacheWarmFor` (`:2399`) can already be true on unconfigured boots; `cacheColdFor` `:2401`, consumed as `viewCacheCold` at `connector.js:451` (`viewCacheWarm` `:433`).

## Design (FIX)

All in `adapters/eds/index.js`:

1. Always call `wireAlloyDecisions`. On an unconfigured boot pass `reserved = {}` and `renderDecisions: false`, so `deliverBody` takes the `!render` path: pushes `content` to `sink`, skips view/unreserved decisions silently, no `dropped` diagnostic. Configured boots pass exactly today's arguments.
2. Unconfigured events get a minimal context built only when `eventContext(event, false)` is non-null: `const c = eventContext(event, false); currentEvent = c ? { ...c, render: false, warm: false } : null`. Spreading `null` would yield a non-null object, so a renderless display notification (query-less, `eventContext` returns `null`, `:2339`) keeps `null` and collects nothing, as on configured boots (`test/adobe-notification-delivery.test.js:66-72`). The `warm: false` is a **deliberate override** of the context, not a consequence of `:1967` (S9): it keeps the warm-cache render and `finishEvent` render inert and leaves the request-side view-cache state (`cacheWarmFor`/`viewCacheCold`) exactly as today. A late message outside any event keeps today's silent drop.
3. The 071-18 splitter loses its unconfigured *ruleset* branch (ruleset entries now travel through `deliverBody`, which calls `deliverRulesetEntries` first and synchronously, `:1563`, keeping 071-19 grouped emission, null marker and rethrow: the throw surfaces from `deliver`'s `finally` `:1623-1629` as `Promise.reject(raw)`, 071-19 R7). **The splitter keeps a `personalizationConfigured`-conditional non-array branch returning `undefined`**: a non-array payload must never reach `deliverBody`, because `deliverRulesetEntries` (`:1487`) would throw on it. Guard: 071-19 G4 (`unhandled` must be `[]`).
4. `personalization.decided` with no `onDecisions` and nothing displayed does nothing, so no per-event noise; `exposureReporter` is never reached.
5. `contracts/capability.d.ts`, the connector and the chamber are untouched; no new egress; ADR-0063 allowlist unchanged. Comments to update: `:1495-1499` JSDoc, `:1995-1997`, `:2000-2005`, `:2134-2135`, the stale bootAlloy JSDoc note at `:1775` ("the host already ignores `{type:"decisions"}`"), and the `sendEvent` JSDoc `:2635-2641` (remove "otherwise both arrays are empty", `:2638-2640`).

## Test plan (RED)

New `test/adobe-071-20-decisions-unconfigured.test.js`, driven through the real boot path (`boot({configured:false})` helper pattern of `adobe-071-18…test.js:65-77`: `bootAlloy` + stub `Worker`, `worker.answers.push({decisions:[…]})`); no static/helper proxies. RED runs the **full SDK-free suite** and enumerates every flip against the list above.

- **Red parity (unconfigured; fail on today's code with empty arrays):** R1 one page-wide Target proposition → `propositions` has it with `renderAttempted: false`, `decisions` has it without the flag, zero `decisions` diagnostics; R2 a `__view__` proposition from the fetched answer is returned as data; R3 several scopes keep order and dedupe by `id|scope`; R4 two events, each result carries its **own** item (positive assertion on both events: first has A, second has B, neither has the other's); R5 mixed answer (destinations + ruleset + real decisions): all three channels delivered on one boot.
- **Red, hold guards, not parity (R1-hold):** R6 explicit per-event `renderDecisions: true` on an unconfigured boot: data returned, `renderAttempted: false`, zero renders using the real `renderSpy` harness (per-file delegating `vi.mock` at `test/eds-boot-alloy.test.js:32-46`, used by A23 at `:2735`; the 071-20 file must declare the same mock, since `vi.mock` is file-scoped), no diagnostic; R7 boot option `renderDecisions: true`: same. These document option A; they would change under owner option B. They are red today only on the data assertion.
- **Edited flips (4):** 071-18 G1, 071-19 R9, 071-19 G2, 069-01 `:107-112`, as listed under Supersedes.
- **Green guards:** G1 a configured boot resolves its propositions and feeds `onDecisions` as today (fill and exposure on configured boots stay covered by `eds-boot-alloy.test.js:901,914`); G2 configured boot with `onDecisions` gets the same propositions, result unchanged; G3 `eds-boot-alloy.test.js:939` analytics-only case keeps zero `decisions` diagnostics; G4 non-array and junk `decisions` payloads (`"x"`, `5`) on unconfigured and configured boots: only observable, byte-identical outcomes are asserted (no sync throw, `unhandled` stays `[]`, no subscriber call, no `decisions` diagnostic); the return value is not asserted (configured boots return a handled tracked Promise, `:2141`, `:1631-1636`, and `core/wrapped-sdk-host.js:745` discards it; `undefined` is only the unconfigured-branch intent of design step 3); G5 late message after settle dropped silently (071-18 T13b); G6 destinations-only answer still resolves `propositions: []`, `decisions: []` (was R8); G8 an unconfigured renderless display notification (`xdm` display event, no query) whose answer carries a real decision resolves `{ propositions: [], decisions: [], destinations: [] }` with one event to the chamber, mirroring `adobe-notification-delivery.test.js:66-72` on configured boots (guards design step 2's `null` preservation); G7 the 071-19 suite is green **except the four named flips**.
- Expected: 5 red parity + 2 red hold guards (7 new red), 4 edited red, 6 new green (G1, G2, G4, G5, G6, G8) plus existing tests that must stay green (G3 `eds-boot-alloy.test.js:939`, G7 the 071-19 suite minus the flips); exact counts reported at RED. Baseline (scratch, this machine): 3860 pass; the draft change gives 3856 pass with exactly the four flips above (plus baseline environment failures in adobe-compat-report and dist-build-publish that are unrelated).

## Retained limits and open residuals

- R1 (owner decision): explicit `renderDecisions: true` on an unconfigured boot renders nothing. Not a law; a scope choice (D2), registered as a new Open decision in the gap-register with alternatives A/B/C.
- R2 (open data residual, ordinary correction deferred): a later `sendEvent` naming a cached view returns its cached propositions as data on configured boots (S6, `index.js:2381`) but not on unconfigured boots, because the unconfigured context forces `warm: false`. Enabling it touches request-side `viewCacheCold` (S9) on analytics-only pages, so it is split out. Recorded on SR-03.2.
- R3: whether a real server answers an analytics-only datastream with Target propositions is live-only; not claimed. d3 async callback timing unchanged.

## FIX file list

Product: `adapters/eds/index.js` only. Tests: new 071-20 file; edited 071-18 G1, 071-19 R9/G2, 069-01 `:107-112`.

**Non-goals / holds:** 304 required / 0 accepted, no acceptance credit; consent decline/default-out `{}` edge HELD (owner Q2); no b4, browser, real-SDK, live, deployment, download or infrastructure work; no new capability or egress; ADR-0063 allowlist unchanged; owner callback decision (`sr09-live-callback-error-owner-decision.json`, sha `cba397f7`) stays scoped to subscription; no reset of failed or historical records.

## Reconciliation carry-forwards (later; DONE docs 071-11..19 are not edited)

- (a) 071-19 is published at `66945368` but live summaries say "local and unpublished": `docs/specs/071-alloy-full-parity-completion/spec.md:47`, `docs/delivery/status.md:111`, `docs/delivery/remaining-frontier.md:507` (also check `:487` d4 text).
- (b) gap-register: SR-09.6 `:722` and SR-03.2 `:1266` (real decisions closed on unconfigured boots; R1/R2 open), new Open decision for the render boundary in § Open decisions `:1629-1637` (alternatives A/B/C stay open; C worded "not stock-faithful; not recommended", never "rejected"), note `:1675`.
- (c) SR-16.26 stock evidence, docs-only, `docs/delivery/gap-register.md:911` (row), `:924`, `:971`: `components/StreamingMedia/validateMediaEventOptions.js:23-40` (second `anyOf` arm `playhead` + `sessionID`, no `playerId`); `createTrackMediaEvent.js:47-49` (`getSession(playerId)` then `sessionPromise.then`); `createMediaSessionCacheManager.js:16-19` and `:46-51` (`mediaSessionCache` undefined until `storeSession`). Two TypeError paths: no session stored → `getSession` throws at `:19`; another player's session stored → `getSession` returns `{}` and `sessionPromise.then` throws (`createTrackMediaEvent.js:49`); row `:911` names only the second. `core/injectExecuteCommand.js:100-107` wraps the executor in a Promise, so both reject. Airlock media stays unconfigured/held (`rig/adobe-compat-rows.mjs:68,71,74`, C-13..C-15); no product change, no acceptance.
- Plus standard 071-20 rows: spec bullet, status row, remaining-frontier row.
