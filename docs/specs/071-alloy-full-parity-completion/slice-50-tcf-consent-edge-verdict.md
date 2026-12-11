---
status: ready
frame_review: false
dependencies: [071-49, 071-34, 068-02, 068-03, 064-30, 064-27, ADR-0070]
last_verified: 2026-12-11
---

## Slice 071-50 — a TCF `setConsent` is recorded with the Edge and the Edge's verdict opens the seal (ADR-0070)

**Goal:** (Status: ready; base `33404f7964c1e27b60330ef5ba8500e29e05e13d` on `vendor-adobe`; ADR-0070 is Accepted at `3c98d560`.) Source, owner decision 3 verbatim (`owner-decisions-hold-batch-071-47.md`): "TCF-only setConsent: ADR FIRST — draft an ADR on how TCF fits the ADR-0007 consent model, get it reviewed/Accepted, then slice the implementation." The owner accepted [ADR-0070](../../decisions/adr-0070-tcf-consent-edge-verdict.md) (record `owner-decision-adr-0070.md`, sha256 `0b8d27aa…174d`): Option D, the four amendments (TCF calls on vector boots only), the four accepted residuals, and the recommended defaults for the open questions: **(a)** a TCF `general=in` does not grant `personalization`; **(b)** a declared strict regime keeps the TCF entry held; **(c)** `consentHold:false` refusals stay out of scope; **(d)** the `sendEvent` `xdm.consentStrings` route stays out of scope. This slice implements ADR-0070's "Implementation (slice 071-50)" and "Pinnable offline" sections, nothing else.

**Plain summary.** A page that calls `setConsent` with only an `IAB TCF 2.0` entry gets a silent no-op here: the bridge warns and resolves `{}`, and the seal stays pending forever. Stock sends the entry to the Edge and lets the Edge's `general=in|out` decide. This slice does the same on vector boots: the entry is forwarded whole through one narrow seal exemption, the main thread reads the Edge's verdict from the real response, and only that moves `analytics_storage`. **Main tradeoff:** TCF becomes one general verdict (analytics), not per-purpose control, and every page load re-sends the TCF record (one small extra Edge call), in exchange for no TC-string decoding and no divergence from stock. The TCF round trip is **synthetic** offline; a real Edge answer is a release-time live check (deferred, like H2). No live, browser or network work here.

### Mechanism checklist (each row is answered by a numbered AC)

| Mechanism | Answer | AC |
|---|---|---|
| Stale verdict (register B, then A) | A verdict applies only from the response to the latest registration with none newer outstanding; otherwise pending | AC6 |
| Repeat visit (new page, hash stored/granted) | The `IAB TCF.2.0` hash is not granted, so stock re-sends every page and a verdict always arrives | AC7 |
| Identity relay | The forwarded request has no `query.identity.fetch` and no `meta.state.entries`; from the response only the `kndctr_<org>_consent` entry is relayed, whatever the verdict | AC4, AC5 |
| Mid-session change | A changed TCF hash resets the seal to pending and re-registers; `in`→`out` and `out`→`in` both reach the seal | AC8 |
| Retries (429/5xx, host failover) | Registration persists until a verdict and is restored on failure; the mirror rollback may add a reset, never remove one | AC9 |
| Boot modes | Vector boots only. `consentHold:false` boots keep today's behaviour (owner default c). Strict regime: entry held (owner default b) | AC10, AC11 |
| One message per call | Exactly one vector message and exactly one `privacy/set-consent` per call | AC3 |

### Stock evidence (executed offline; `probes/alloy-tcf-stock/stock-tcf-offline.mjs`)

Local stock `~/Projects/misc/alloy` 2.21.1 `src`, real modules with a stubbed network: validation accepts any non-empty array (`validateSetConsentOptions.js:19`); the entry travels verbatim (`createConsentRequestPayload.js:33-35`); `consent.suspend()` at `createComponent.js:62`, send only if the hash is new (`:63-76`); the Edge's cookie decides (`readCookieIfQueueEmpty`, `:42-50`); hashes are per `standard.version` (`createConsentHashStore.js:35-43`). Probe cases: `stateAfterEdgeCookie` (in/out/none → in/out/pending), `repeatVisit` (hash hit: 0 sent, state `in`), `repeatedCall` (real hash store: identical repeat sends nothing, changed string sends, 2 sends for 3 calls). `alloy-core` 1.2.2 is not installed here (`probes/alloy-worker/node_modules` absent); the 2.31.1 pin is re-probed at the start of the build (ADR assumption 1).

### Current behavior at base (cites at `33404f79`)

1. Bridge `adapters/eds/alloy-bridge.js:32-44` `consentToVector` reads only the first `standard:"Adobe"` entry with an object `value`; `:51-81` `classifyAdobeConsent` sends the whole object only for a single first Adobe 2.0 entry; `:366-374` `setConsent` with a null vector warns `unsupported-consent` ("nothing was applied") and resolves `{}`.
2. Adapter `adapters/eds/index.js:2852-2886` `setAdobeConsent`: `none` rejects, `send` posts `adobeConsent` then `applyVector` (`:2883`); `applyVector` (`:1950-1957`) mutates the live ref, calls `host.setConsent`, and on a denial runs `uninstallClicks.clear()` and `addOptOutGeneration()`; with `consentRef` null (`:1933`, `consentHold:false`) it returns early (`:1951`) and the seal's purposes are `[]` (`:2238`; `core/wrapped-sdk-host.js:516`).
3. Seal `core/wrapped-sdk-host.js:542-546`: only a denial forwards a request matching `ALLOY_CONSENT_OPT_OUT` (`connectors/alloy/connector.js:209-213`; match path `["consent",0,"value","collect","val"]` equals `"n"`, `:211`, positional) and only when the `consent` value was registered (`optOutExpected`, `:385`; registrations `adapters/eds/index.js:2323-2333`). A refusal-shaped request held while pending is dropped, never parked (`:615-617`, `:658-659`). Pending holds everything else, including `privacy/set-consent`.
4. Host `setConsent` (`:883-886`) posts `{type:"setConsent"}` to the chamber and re-runs parked requests. Chamber `alloy-chamber.worker.js:810-811` routes that message to `applyConsent`; `:637-675` skips stock `setConsent` while the vector is pending (`:650-657`); `adobeConsent` only stores the array (`:814-818`).
5. Identity write-backs are denied only on an explicit purpose denial, not on pending (`cookieWriteDenied`, `core/wrapped-sdk-host.js:258-264`, used `:779`).
6. `docs/specs/064-adobe-parity-inventory/slice-27-alloy-storage-grant.md:42` says the TCF hash is not granted and to "add them when a TCF consent path exists".

### Decisions (all from ADR-0070; this slice adds no new policy)

- **D1** forward every `IAB TCF` entry (alone or mixed, any array order) whole; Adobe-entry rules of ADR-0064 point 2 apply only to deriving the vector (ADR points 1, "Mixed call").
- **D2** the exemption, registration and strip (ADR points 1, 5); **D3** main-thread verdict, fail-closed on none (points 2, 3); **D4** vector boots only (point 4); **D5** seal-only verdict update, with `clear()`/`addOptOutGeneration()` only on `out` (point 6); **D6** hash not granted, 064-27:42 amended (point 7); **D7** strict regime holds the entry (point 8); **D8** hash-mirror reset and one vector message per call (point 9); **D9** latest-registration rule (point 10).

### Acceptance criteria (hermetic: fake Worker, fake dispatcher responses, real bridge/adapter/host; synthetic TCF request/response fixtures labelled SYNTHETIC; no real-SDK run, no acceptance credit; R rows fail at base by assertion, G rows pass before and after)

1. **AC1 (R50-a, bridge).** `setConsent({consent:[TCF]})` on a vector boot is no longer "nothing applied": it posts the entry whole (`adobeConsent` with the array, then one vector message). RED at base (warn plus `{}`). `[TCF, Adobe 2.0 n]` and `[Adobe 1.0, TCF]` also send whole; `[Adobe 2.0 y/n]` alone is unchanged (G50-a).
2. **AC2 (R50-b, exemption).** While pending, the chamber's `privacy/set-consent` whose `consent` equals the registered array is forwarded; any other value, any other path and any other request stays held; held events stay held. Request carries `consent` only plus `meta` reduced to the `kndctr_<org>_consent` entry; `query.identity.fetch` is absent. Includes a returning visitor whose `meta.state.entries` carries an identity cookie: stripped. RED at base (held). Credentialed first-party `edgeDomain`: credentials omitted and `Cookie` stripped, else the entry stays held with a diagnostic.
3. **AC3 (R50-c, one message).** One TCF-only call produces exactly one vector message and exactly one `privacy/set-consent`; `[Adobe n, TCF]` produces exactly one `privacy/set-consent` and one vector message (the deny-early `applyVector`); `applyConsent` calls stock `setConsent(array)` while the vector is pending. RED at base.
4. **AC4 (R50-d, verdict).** The main thread reads `kndctr_<org>_consent` `general=in|out` from the real response: `in` grants `analytics_storage` and leaves `personalization` as it was (owner default a), `out` denies (and runs `uninstallClicks.clear()` and `addOptOutGeneration()`), no verdict stays pending with a `consent-verdict-missing` diagnostic, no timeout, no retry. A chamber `cookie-writeback` of the consent cookie is never a signal. The verdict sends no vector message to the chamber, so no second `privacy/set-consent` (Adobe 2.0) follows it. Fixtures: recorded S6 `general=in|out` entries plus SYNTHETIC TCF request/response. RED at base.
5. **AC5 (R50-e, identity fence).** The verdict is applied before the response is relayed; from any exempt response, whatever the verdict, only the consent entry is relayed and every `kndctr_*` identity entry and write-back is dropped. A returning visitor who gets `in` keeps the original ECID (SYNTHETIC fixture whose response mints a fresh ECID). RED at base.
6. **AC6 (R50-f, stale verdict).** Register B, then A; B's verdict arrives: the seal stays pending and A's verdict decides. B `in` then A revoke does not release parked requests; B `out` then A re-grant is not dropped by the denied matcher. RED at base.
7. **AC7 (R50-g, repeat visit).** The `IAB TCF.2.0` hash key is not in the granted storage set (064-27 amended: not granted by decision); a second page load that calls `setConsent` with the same array re-sends and gets a verdict (probe `repeatVisit`/`repeatedCall` carried into a test). G50-b: the `Adobe.2.0` grant is unchanged.
8. **AC8 (R50-h, mid-session).** A changed TCF hash sets `analytics_storage` pending (the pending vector message, no `uninstallClicks.clear()`, no `addOptOutGeneration()`), so `in`→`out` and `out`→`in` both resolve from the new verdict; an identical repeat, a reordered array and `[Adobe y, TCF A]`→`[TCF A]` cause no reset and keep the last verdict. The reset never drops the grouped click or its `clickData`. RED at base.
9. **AC9 (R50-i, retries).** A 429/503 retry or host failover still matches the registration; the registration is restored on failure; A sent, 503, rolled back to X, stock's retry succeeds, page returns to X: X still resets. The mirror updates on send and rolls back on the request's own outcome at the dispatcher, never on the chamber's `consent-outcome` message (`adapters/eds/index.js:2717`). RED at base.
10. **AC10 (G50-c, boots).** On `consentHold:false` and other non-vector boots a TCF call behaves as today (owner default c; `setAdobeConsent` `consentRef` null path); the exemption and verdict reader are not installed. Pinned unchanged, no RED.
11. **AC11 (R50-j, strict regime).** Under a declared ADR-0007 strict/no-processing regime the TCF entry is not forwarded and stays held (owner default b). RED at base is not applicable (G row): today nothing is forwarded; the test pins that the exemption does not widen strict.
12. **AC12 (R50-k, matcher).** The denied-state matcher is content-based: `[TCF, Adobe 2.0 n]` (any position) forwards the refusal (`connector.js:211`, `wrapped-sdk-host.js:544`). RED at base for a non-first Adobe `n`.
13. **AC13 (docs).** ADR-0070 stays Accepted; 064-27:42 amended; `docs/memory/` and the glossary untouched unless a term is added; the "Amends" list of the ADR is the changelog for ADR-0062 068-02/068-03 and ADR-0064 point 2.

### Tests (named; RED commit first)

`test/adobe-071-50-tcf-consent-edge-verdict.test.js` (AC1-AC12, using `test/fixtures/adobe-capture/s6-in.json` and `s6-out.json` for the consent entry shapes and synthetic TCF fixtures under `test/fixtures/synthetic/tcf-*.json`, marked SYNTHETIC), plus `test/adobe-storage-grant.test.js` unit assertion for AC7. The probe `probes/alloy-tcf-stock/stock-tcf-offline.mjs` is already committed with the ADR; a mutation probe `probes/tcf-consent-mutants.mjs` lists each mutation (exemption widened to any `privacy/set-consent`; verdict read from a chamber writeback; identity entry relayed; stale verdict applied; reset runs `clear()`; mirror not rolled back; matcher positional) and the test that kills it.

### Files to change

`adapters/eds/alloy-bridge.js` (`consentToVector`, `classifyAdobeConsent`, `setConsent`); `adapters/eds/index.js` (`setAdobeConsent`: register, mirror hashes, one vector message, seal-only verdict call; verdict-driven `uninstallClicks.clear()`/`addOptOutGeneration()`); `core/wrapped-sdk-host.js` (pending exemption extending `optOutExpected`, response reader, identity strip, seal-only verdict method, strict-regime check); `connectors/alloy/connector.js` and `wrapped-sdk-host.js:544` (content-based matcher); `connectors/alloy/alloy-chamber.worker.js` (`applyConsent` calls stock `setConsent(array)` while pending); `docs/specs/064-adobe-parity-inventory/slice-27-alloy-storage-grant.md` (line 42).

### Recorded-fixture impact

None to any recorded file. S6 consent entries are read, not edited. No recorded TCF round trip exists; the TCF request/response fixtures are SYNTHETIC.

### Residuals (out of scope)

1. **The TCF round trip is synthetic.** A real Edge reply to a TCF string is a release-time live check, deferred like H2.
2. The Edge stores the TCF choice against a fresh ECID, not the visitor's own (the stripped request carries none); a credentialed first-party `edgeDomain` is excluded unless credentials can be omitted; `meta` is otherwise forwarded unchecked.
3. `consentHold:false` boots still ignore a TCF refusal (owner default c).
4. The `xdm.consentStrings` route on `sendEvent` is untouched (owner default d).
5. `general=in` does not grant `personalization` (owner default a); TCF purposes are not decoded (ADR-0007 Option B stays deferred).
6. Events are held until a new verdict after a hash change; a failed or missing verdict leaves them held (fail-closed).
7. Stock 2.31.1 behaviour is assumed equal to 2.21.1 until re-probed at build start.

### Holds

No live, browser, real-SDK, download, re-record, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.
