---
status: Accepted
dependencies: [ADR-0006, ADR-0007, ADR-0026, ADR-0062, ADR-0064, 064-27]
last_verified: 2026-12-11
frame_review: false
---

# ADR-0070: A TCF `setConsent` is recorded with the Edge, and the Edge's verdict opens the seal

## Status

Accepted (2026-12-11) by owner decision (record owner-decision-adr-0070.md, sha256 0b8d27aa…174d): Option D, the four amendments (TCF calls on vector boots only), the four accepted residuals, and the recommended defaults for open questions a–d. Written for owner decision 3 of the 071 hold batch: "TCF-only setConsent: ADR FIRST — draft an ADR on how TCF fits the ADR-0007 consent model, get it reviewed/Accepted, then slice the implementation."

Amended by [ADR-0075](./adr-0075-thin-host-shell-trusted-hub-worker.md) (2026-12-19), as a relocation only: edge-verdict parsing and opt-out generations move from `bootAlloy` to the hub. The ordering invariants are unchanged.

## Summary

**What changes.** A page that calls `setConsent` with only an `IAB TCF 2.0` entry (ordinary EU page code) is a silent no-op today. Under the hold, events stay held forever; with `consentHold: false`, the page's refusal is ignored and events keep flowing. We would send the TCF entry to Adobe's Edge as stock Alloy does, and let the Edge's answer (`general=in` or `general=out`) decide whether the seal opens. We would not decode the TC string.

**Why it matters.** Under the default hold, a TCF-only call leaves the page held forever and Adobe never learns the visitor's choice. (On `consentHold: false` boots a refusal is ignored today, as an Adobe `collect:"n"` is; see point 4 below. That is a property of that boot mode and this ADR does not change it.)

**Main tradeoff.** We trust Adobe's Edge to read the TC string, so TCF consent resolves to one general verdict (analytics) and not to per-purpose control. Per-purpose TCF mapping needs a TC-string decoder and a vendor list, which this ADR defers.

## Context

**The gap.** `consentToVector` (`adapters/eds/alloy-bridge.js:32-43`) only reads the first `standard: "Adobe"` entry whose `value` is an object. A call with only a TCF entry gives `null`, so `setConsent` (`alloy-bridge.js:366-373`) warns `unsupported-consent`, applies nothing, and resolves `{}`. Spec 064-27 (`slice-27-alloy-storage-grant.md:42`) defers the `IAB TCF.2.0` consent hash until "a TCF consent path exists". [ADR-0064](./adr-0064-stock-adobe-consent-path.md) point 2 says "other standards are not forwarded alone". [ADR-0007](./adr-0007-consent-purpose-model.md) left the TCF driver and the strict TCF regime open (its Option C, kill criterion 1, open question 2).

**What stock does** (Alloy 2.21.1, `~/Projects/misc/alloy/src`; offline probe `probes/alloy-tcf-stock/stock-tcf-offline.mjs` runs the real modules, no network; `probes/alloy-worker/node_modules/@adobe/alloy-core` is not installed here, so 1.2.2 was not checked):

- **Validation.** `validateSetConsentOptions.js:19` accepts `consent: arrayOf(anything()).required().nonEmpty()`. A TCF entry, even with `value: "not-a-tc-string"`, passes; `[]` is rejected. Nothing reads `value`.
- **Sent.** `createComponent.js:55-77` runs `consent.suspend()` (state goes `pending`), then, if the hash is new, `sendSetConsentRequest`. `injectSendSetConsentRequest.js:32` puts the array verbatim in `body.consent` (`createConsentRequestPayload.js:33-35`), action `privacy/set-consent` (`createConsentRequest.js:20-21`). The probe output shows `{standard, version, value, gdprApplies, gdprContainsPersonalData}` unchanged. The identity map is added only if the page passes one (`injectSendSetConsentRequest.js:33-39`); the ECID `query.identity.fetch` that the 068 amendment strips is added elsewhere by the Identity component.
- **No client decode.** The only consent value the client understands is `general` (`constants/consentPurpose.js:13`: `GENERAL`; `createConsent.js:22-37`). The Edge decides. Stock's own functional tests assert that the Edge's reply sets cookie `general=in` or `general=out` for TCF input, `in` for `C224670.js:65` and `out` for `C224671.js:69` (via `setConsent`, no later Edge request: the direct grounding for this ADR). `C224673.js:65` and `C224674.js:65` are `gdprApplies:false` cases; the event-level `xdm.consentStrings` route gives `in` (`C224676.js:74`) or `out` (`C224678.js:75`).
- **Verdict.** After the request, `readCookieIfQueueEmpty` (`createComponent.js:42-50`, `:82`, `:88`) reads the consent cookie. `in` runs the queue; `out` rejects it with `declinedConsent` (`createConsentStateMachine.js:36-42, 52-53, 82-100`). Probe: with no `Set-Cookie` the state stays `pending`.
- **Hash.** `createConsentHashStore.js:14-16, 36-43` keys per `standard.version`, so `IAB TCF.2.0` and `Adobe.2.0` are separate entries; a repeated identical TCF call sends nothing. Probe case `repeatVisit`: with the hash stored and the cookie seeded, stock sends 0 requests and the state is already `in`. A verdict read only from a set-consent response never arrives for a returning visitor. Probe `repeatedCall` (real hash store): an identical repeat in the same page sends nothing, a changed string sends again (2 sends for 3 calls), which is why point 9 resets and registers on every call, and why point 7 relies on the hash being ungranted across pages only.

**What the seal does today** ([ADR-0062](./adr-0062-stock-default-parity.md) exception (a) and its amendments, `core/wrapped-sdk-host.js`):

- It decides from the live consent ref on the main thread (`adapters/eds/index.js:1933, 1950-1956`), only from the ADR-0007 vector (`core/consent.js:72-78`; pending holds, `:132`).
- Under pending, every Alloy request is held, including `privacy/set-consent`. The one exemption is the declared opt-out (`collect: "n"`) after an explicit denial, with `consent` checked against a value the adapter registered (`wrapped-sdk-host.js:385, 544, 965-1012`; `index.js:2318-2335`).
- The chamber is untrusted. It posts `cookie-writeback` messages, gated only by name (`wrapped-sdk-host.js:747-775`). The main thread's dispatcher makes the real fetch (`intercepted-fetch`, `:19-25, 414`), so it sees the real response body.
- Recorded S6/S10 fixtures already carry the Edge's answer as a `state:store` entry `kndctr_<org>_consent = general=in|out` plus a `consent:preferences` handle (`test/fixtures/adobe-capture/s6-in.json`, `s6-out.json`; `connectors/alloy/connector.js:70-90`). No fixture records a TCF `setConsent`.

**Consequence today.**

| Boot | TCF-only `setConsent` | Result |
|---|---|---|
| Hold (default) | no vector, nothing applied | Events held until a vector arrives. Fail-closed, but no measurement and Adobe never learns the choice. |
| `consentHold: false` | warns, nothing applied | No consent ref exists on this boot, so any refusal (TCF or Adobe `n`) is a no-op and events flow. A boot-mode property, not a TCF one. |

## Decision Options Considered

### Option A: Opaque pass-through, Edge verdict drives the vector

Forward the TCF entry to the Edge as stock does. When the Edge answers, derive the vector from its `general` verdict.

- **Seal before the Edge answers:** events stay held (pending). The set-consent itself needs a new exemption, because pending holds it; without one the Edge is never asked and nothing ever opens.
- **After:** `general=in` grants `analytics_storage`; `general=out` denies it.
- **Egress and privacy:** one extra request to the already-allowlisted Edge, carrying the visitor's own TC string. The risk is what rides with it (identity fetch, chamber-supplied fields) and who reports the verdict.
- **Identity writes:** not safe by default. Today `cookieWriteDenied` (`core/wrapped-sdk-host.js:258-264`, used `:779`) blocks only an explicit denial, so pending passes, and the set-consent response itself can carry a `kndctr_<org>_identity` entry (recorded in `s6-out.json`; stock tests `C224671`/`C224673` assert `identity:result`). A needs the fence in D point 5.
- **Mixed call:** unspecified by A alone.
- **Pinnable offline:** body shape (stock probe), request/response handling against a synthetic `state:store` response, seal ordering (hermetic tests).
- **071-50 would touch:** the bridge (stop dropping the entry), the adapter handle (a TCF-aware path), the seal (a pending exemption and a verdict reader). A worker message for the entry.

### Option B: Client-side TC-string decode into ADR-0007 purposes

An airlock driver decodes the TC string, maps TCF purposes to ADR-0007 purposes, and drives the vector before any Edge call (ADR-0007 Option C as a driver).

- **Seal before the Edge:** the vector is known at once, so the seal allows or denies immediately.
- **Egress and privacy:** most precise, and per purpose. But airlock, not Adobe, becomes the adjudicator. A wrong mapping over-grants. TCF consent is also vendor-scoped (Global Vendor List, vendor id, legitimate interest, publisher restrictions); `general=in` from the Edge is Adobe's own reading, and ours could disagree with it.
- **Identity writes:** gated by the decoded `analytics_storage`/`ad_storage` purposes.
- **Mixed call:** needs a merge rule between decoded TCF purposes and the Adobe vector.
- **Pinnable offline:** TC-string decoding is pure and fixture-friendly, but the mapping policy has no stock reference to diff against (stock does not decode), so it cannot be proven against stock.
- **071-50 would touch:** a decoder, a vendor-list source (a network or bundle choice), a mapping table, the bridge, the seal, a possible new consent-input driver message. Largest.

### Option C: Keep rejecting, docs only

Leave `consentToVector` as is; document that TCF alone is unsupported.

- **Seal:** hold (default) or nothing (`consentHold: false`).
- **Privacy:** the fail-open row above stays. Adobe never records the visitor's TCF choice.
- **Identity writes, mixed call:** unchanged (Adobe entry only).
- **Offline:** nothing to pin.
- **071-50:** a docs slice, plus a warning change. Cheapest, but it leaves a gap on ordinary EU pages that stock handles.

### Option D: Option A with fences (chosen)

A, with these constraints, because the seal is the only thing between an untrusted chamber and the Edge:

1. **Recording request exemption.** While pending, the seal lets out every `privacy/set-consent` request whose `consent` array equals a value the adapter registered from the page's call (the 068-03 check, widened from `collect: "n"` to "the registered consent array"). "Every" matters: stock retries 429/5xx and fails over hosts (`slice-34-opt-out-registration-overlap.md:54`), so the registration is kept until a verdict arrives and restored on failure, like `optOutGenerations` (`adapters/eds/index.js:2323-2333`). The forwarded request is stripped of `query.identity.fetch` (as 068-02) **and of `meta.state.entries`**, keeping only the `kndctr_<org>_consent` entry. Stock copies namespaced cookies, including `kndctr_<org>_identity`, into `meta.state.entries` when the endpoint is not first-party (`createCookieTransfer.js:29-56`, `injectShouldTransferCookie.js`), so without the strip a returning visitor's ECID would leave on every page while pending (point 7). A credentialed first-party `edgeDomain` sends the cookies in headers instead; the dispatcher must omit credentials and strip `Cookie` for the exempt request, and if it cannot, that boot is excluded from the exemption (the TCF entry stays held, with a diagnostic). Held events stay held.
2. **The main thread reads the verdict, not the chamber.** The dispatcher parses the real response of that one request for the `kndctr_<org>_consent` `state:store` entry. `general=in` sets `analytics_storage: "granted"`; `general=out` sets it `denied`. No verdict is **pending for the page**: the dispatcher emits a diagnostic (`consent-verdict-missing`), nothing else opens, there is no retry and no timeout, so it fails closed. A chamber `cookie-writeback` is never a consent signal. Stock itself decides from the cookie jar, not the body handle; the body entry is our trusted proxy for what the jar will hold, and if the two disagree the chamber's own consent queue still holds (fail-safe).
3. **TCF gives one verdict.** `general=in` grants `analytics_storage` only; `general=out` denies `analytics_storage` and `personalization` (amended 2026-12-11, 071-53, finding 3: the wording matched `in` only; the code and the decision are unchanged, and the safe direction was already the behavior). `personalization` stays whatever the vector already holds (pending by default). TCF purposes are not translated.
4. **Vector boots only.** The seal has a consent ref only on boots that pass a consent input or hold (`consentRef` is null on `consentHold: false`, `adapters/eds/index.js:1933`; `applyVector` returns early at `:1951`; the seal's purposes are `[]` at `:2238`, `wrapped-sdk-host.js:516`). There is nothing for a verdict to deny, so a TCF refusal on `consentHold: false` stays a no-op, exactly like an Adobe `collect:"n"` (`setAdobeConsent`, `index.js:2857`; ADR-0064 point 3). This ADR neither changes nor fixes that; hold-off boots remain the page's explicit opt-out of the seal's consent control.
5. **Identity fence.** (a) The seal applies the verdict *before* relaying the response to the chamber. (b) From any exempt set-consent response, whatever the verdict, the dispatcher relays **only** the `kndctr_<org>_consent` `state:store` entry and drops every other entry and any `kndctr_*` identity write-back (cookie and storage). The stripped request carries no identity, so the Edge mints a fresh ECID (`s6-in.json`, `s6-out.json`), and stock's `responseToCookies` (`createCookieTransfer.js:64-91`) would overwrite the visitor's real cookie; dropping it keeps the original. Identity then comes from the next `interact` under the normal granted rules.
6. **The verdict updates the seal only.** A **new seal-only host method** mutates the live ref and re-runs parked requests. It must not reuse host `setConsent`, which posts `{type:"setConsent"}` to the chamber (`core/wrapped-sdk-host.js:883-884`), the very trigger of a second Adobe 2.0 `privacy/set-consent` (a new hash, via `applyConsent`, `alloy-chamber.worker.js:650-662`) that stock never sends. The adapter must still do what `applyVector` does today (`index.js:1950-1957`): on `out`, `uninstallClicks.clear()` and `addOptOutGeneration()`. The chamber learns the state from the relayed consent cookie, as stock does.
7. **Returning visitors.** The `IAB TCF.2.0` consent hash is deliberately **not** granted (064-27:42 stays as written, now by decision). The chamber's hash store then never persists it, so stock re-sends the TCF entry on every page load that calls `setConsent`, and there is always a request to carry a verdict. Cost: one extra small Edge call per page. The alternative, granting the hash and seeding the verdict from the stored `kndctr_<org>_consent` cookie at boot, trusts a cookie the chamber could have written; rejected for v1.
8. **Strict regime.** The exemption is not applied under a declared ADR-0007 strict/no-processing regime (its AC3: "no beacon at all"). The TCF entry is then not forwarded and stays held. Whether strict should instead allow the record is an owner question below.
9. **Every TCF-bearing call that changes a hash resets, mid-session too.** The adapter mirrors stock's per-`standard.version` last-sent hashes (`createConsentHashStore.js:35-43`). The mirror updates when the request is sent and rolls back to the last successfully saved hashes on failure, as stock's `save()` runs only on `.then` (`createComponent.js:63-76`); otherwise B-fails-then-A or A-B-A would leave the adapter wrong. A rollback may add a reset but never remove one: reset if the array differs from either the optimistic hashes or the last-saved ones (A sent, 503, rolled back to X, stock's retry succeeds, page returns to X: X still resets, so X's `out` is read). The failure signal is the request's own outcome at the dispatcher, never the chamber's consent-outcome message (`adapters/eds/index.js:2717`). If any entry's hash differs, stock will send (after `consent.suspend()`, `createComponent.js:62`), so the adapter sets `analytics_storage` to `pending` in the seal and registers the new array. If no hash differs (identical repeat, a reordered array, `[Adobe y, TCF A]` then `[TCF A]`), stock sends nothing, so there is no reset and the last verdict stands. The reset posts the vector message carrying the pending state (`host.setConsent` of the pending ref, which also re-parks held requests): without it the chamber never runs `applyConsent` (`alloy-chamber.worker.js:812`; `adobeConsent` alone only stores the array, `:814-815`) and stock `setConsent` would never be called, so no request and no verdict. It does **not** run `uninstallClicks.clear()` (that would drop the grouped click and its `clickData` on every TCF page, `link-click.js:337-344`) or `addOptOutGeneration()`; those run only on an `out` verdict. With the 071-50 change, `applyConsent` calls stock `setConsent(array)` while the vector is pending (it skips today, `:650-657`), so that one vector message is what produces the single `privacy/set-consent`. Only the *verdict* sends no vector message (point 6). Each `setConsent` call posts exactly one vector message: the reset's pending `host.setConsent` (no `applyVector`) when the outcome is pending, or `applyVector` with the deny-early vector on an Adobe `n` (no reset needed). The trailing `applyVector` of `setAdobeConsent` (`index.js:2883`) is replaced on the pending path. `in`→`out` then reaches the seal; `out`→`in` is not dropped by the denied matcher because pending governs while the new record is outstanding. A page that revokes via Adobe `n` is unchanged (deny at once). Residual: events are held until the new verdict, and a failed or missing verdict leaves them held (fail-closed).
10. **Only the latest registration's verdict counts.** Stock queues requests (`createComponent.js:64-76`) and decides only when its queue is empty (`readCookieIfQueueEmpty`, `:42-50`). The seal does the same: a verdict is applied only from the response to the latest registered TCF value and only when no newer registration is outstanding; otherwise the seal stays pending. Register B, register A, B's verdict arrives: still pending; A's verdict then decides.

**Mixed call, strictest wins, Edge adjudicates.**

| Call | Vector before the Edge answers | After the Edge answers |
|---|---|---|
| `[TCF]` | pending | verdict (point 2) |
| `[Adobe 2.0 n, TCF]` | denied at once (deny early) | Edge `out` agrees; `in` cannot widen a page-side denial |
| `[Adobe 2.0 y, TCF]` | pending until the verdict, including any `personalize.content` from the Adobe entry | `in` grants analytics and applies the entry's personalization; `out` denies both (the Edge sees both) |
| `[Adobe 1.0 or 2.0, ...]` Adobe-only | unchanged (ADR-0064) | unchanged |
| `[TCF, Adobe 2.0 n]` (TCF first) | denied at once | the denied matcher is positional today (`connectors/alloy/connector.js:211`, `wrapped-sdk-host.js:544`); 071-50 must make it content-based |

An Adobe 1.0 entry (`{general: "in"}`) has no `collect`, so it is treated like TCF: opaque, sent with the array, adjudicated by the Edge. The first-entry and single-Adobe-entry rules of ADR-0064 point 2 apply only to the vector-derivation step, and a mixed array is now sent whole as stock sends it.

Why D beats A: A leaves the pending exemption, the verdict source, the identity fence and returning visitors unspecified, and those are exactly the new trust decisions. Why not B now: it re-implements an adjudication Adobe already performs and can disagree with it, and nothing in stock pins it. It stays the ADR-0007 follow-on for per-purpose control. Why not C: it leaves the fail-open row.

## Recommended Decision

We will adopt Option D (points 1-10 above), including the mid-session reset on a changed TCF hash and the latest-registration rule. On vector boots, a `setConsent` containing an `IAB TCF` entry (alone or with Adobe entries) is sent whole to the Edge as stock does. A registered-value, identity-stripped `privacy/set-consent` is exempt from the pending hold, and only the main thread's reading of that request's real response (`general=in|out`) moves `analytics_storage`. Only the consent entry is relayed from an exempt response, whatever the verdict, the verdict updates the seal only, and the `IAB TCF.2.0` hash is not granted so returning visitors re-send. A page-side Adobe `n` denies at once and the Edge cannot widen it. No TC-string decoding in this ADR.

## Consequences

**Easier:** ordinary EU pages on vector boots work and Adobe records the TCF choice. A TCF refusal is honoured by the seal. 064-27 line 42 is closed as a decision: the TCF hash stays ungranted.

**Harder:**
- The seal gains a second pending exemption and a response reader on the main thread. This widens the trust surface the 068-03 review already flagged (`meta` still unchecked).
- TCF consent is one general verdict. A page that wants "analytics yes, personalization no" via TCF gets no per-purpose enforcement until an Option B driver exists.
- The verdict arrives after a network round trip, so events wait longer than on the Adobe path, and returning visitors pay one extra Edge call per page.
- `consentHold: false` boots still ignore a TCF refusal (see point 4).

**Implementation (slice 071-50), no code in this ADR:**
- `adapters/eds/alloy-bridge.js`: `consentToVector`, `classifyAdobeConsent` and `setConsent` stop treating a TCF/Adobe-1.0 entry as "nothing applied"; mixed arrays are sent whole.
- `adapters/eds/index.js` `setAdobeConsent`: register the array for the exemption; apply the deny-early vector or post the single pending vector (exactly one vector message per call); call the seal-only host method with `uninstallClicks.clear()` and `addOptOutGeneration()` on `out`.
- `connectors/alloy/connector.js:211` and `wrapped-sdk-host.js:544`: make the denied-state matcher content-based.
- `core/wrapped-sdk-host.js`: the pending exemption (extends `optOutExpected`), the response reader and identity strip (point 5), a seal-only verdict update (point 6), the strict-regime check.
- Chamber/worker: no new message type expected beyond `adobeConsent` carrying the whole array; `applyConsent` must call stock `setConsent` with the page's array while the vector is pending (today it skips the call, `alloy-chamber.worker.js:650-657`); the verdict itself sends no vector message (point 6).
- 064-27: no storage grant; amend line 42 to say the TCF hash is deliberately not granted.

**Pinnable offline (no live runs):** the stock probe (validation, body, hash key, state transitions); the recorded `state:store` consent entries from S6 (`general=in`, `general=out`); synthetic TCF-shaped set-consent request and response fixtures, labelled synthetic; the probe's `repeatVisit` case (hash hit, nothing sent, init `in`), carried into 071-50 as a test (a returning visitor re-sends and gets a verdict); hermetic seal tests (`[Adobe n, TCF]` produces exactly one `privacy/set-consent`; A sent, 503, retry success, back to X still resets; one TCF-only call produces exactly one `privacy/set-consent`; hash mirror rolls back on failure; returning visitor gets `in` and keeps the original ECID; register B then A, B's verdict arrives, the seal stays pending; reorder and `[Adobe y, TCF A]`→`[TCF A]` cause no reset; reset does not clear clicks; in→out and out→in mid-session; returning visitor with `meta.state.entries` carrying an identity cookie, stripped; a 429 retry still matches; the positional-matcher change; hold before verdict, identity write-back while pending is dropped, the verdict applied before the response is relayed, no second set-consent from the verdict, missing verdict stays pending with a diagnostic, strict regime sends nothing, exemption only for the registered value, identity stripped, chamber writeback not a signal, deny-early, `consentHold: false` unchanged). Not pinnable offline: a real Edge reply to a TCF string. That needs the once-per-release live check, and until then the TCF round trip is **synthetic**, not recorded.

## Assumptions

- Stock Alloy 2.21.1 behaviour carries to the pinned 2.31.1 (the consent component moved from `Privacy` to `Consent`, per 064-27). Not re-checked offline here; 071-50 must re-run the probe against the pinned source before building.
- The Edge's reply to the stripped TCF `privacy/set-consent` may carry a fresh identity entry (recorded S6 fixtures do); point 5 drops it, so the assumption is no longer needed. Whether a consent record against a fresh ECID is acceptable to Adobe is not verified offline (a release-time live check).
- The recorded `kndctr_<org>_consent` entry in `state:store` is the stable place for the verdict; if the Edge moves it, the reader fails to pending (safe).
- `general` is Adobe's own reading of the TC string (vendor and purpose checks included). If a deployment needs airlock's own TCF reading, revisit with Option B.

## Open questions

- Should `general=in` from a TCF call also grant `personalization`? Recommended no (TCF personalization purposes are not visible to us); the owner may prefer to grant it for TCF. Owner: accepted (2026-12-11).
- Under a declared strict/no-processing regime, should TCF recording be allowed (a consent record is not a beacon) or stay held per AC3? Recommended: held, until the owner says otherwise. Owner: accepted (2026-12-11).
- Should `consentHold: false` boots get a consent ref so refusals work there? Out of scope; it would amend ADR-0062 exception (a) and ADR-0064 point 3. Owner: accepted (2026-12-11).
- The sendEvent route (`xdm.consentStrings`, stock tests C224676/C224678) carries TCF with an event and is out of scope; it needs its own look. Owner: accepted (2026-12-11).

## Amends

Accepting this ADR changes these owner-decided rules, for TCF-bearing `setConsent` calls on vector boots only:

- **ADR-0062, 068-02** ("a pending state does not qualify" for the opt-out forward): new rule: a pending state qualifies for every request matching a registered TCF value, stripped of identity fetch and `meta.state.entries`.
- **ADR-0062, 068-03** (refusal-shaped requests held while pending are "dropped, never parked"; `core/wrapped-sdk-host.js:615-617`, `:658-659`): new rule: the registered TCF consent record is sent at once, not held or dropped. Other requests keep the rule.
- **ADR-0064 point 2** (line 93: other standards are "not forwarded alone"): new rule: an `IAB TCF` entry, alone or mixed, is forwarded whole; the single/first-Adobe-entry conditions apply only to deriving the vector.
- **064-27 line 42** ("add them when a TCF consent path exists"): new rule: the `IAB TCF.2.0` hash stays ungranted by decision (point 7).
- **Residuals accepted:** the Edge stores the TCF choice against a fresh ECID (the stripped request carries none), not the visitor's own;  a credentialed first-party `edgeDomain` is excluded unless credentials can be omitted (point 1); `meta` is otherwise still forwarded unchecked.
- **ADR-0062 exception (a) and ADR-0064 point 3** are not amended (point 4).

**Amendment 2026-12-18 (071-125, OD-C57-7 and OD-C57-8; the decision is unchanged).** The Adobe 1.0 hash (`consentHashes.Adobe.1.0`) is now saved by the chamber (OD-C57-7, so S-04.4's per-`standard.version` hash keys are written); the `IAB TCF.2.0` hash stays ungranted (point 7). Because the saved 1.0 hash then reaches a returning visitor's boot, boot seeding is required (OD-C57-8, decision file sha256 3307f38aefc2a215559cc97f9d4e4137ad25c076634415419aef12db5545a92c): the adapter reads the saved consent-hash keys at boot and adopts one into its in-memory hash copy when an Adobe 1.0 or 2.0 `setConsent` entry's stock hash equals the saved value (adopted lazily per call; only while stock's identity cookie and a stored consent with a `general` entry exist, as stock clears its store otherwise), so an identical Adobe 1.0-only repeat resolves `{}` like stock and never resets the seal to pending with no Edge answer coming. The seed trusts chamber-writable hashes and cookies (ADR-0070 point 7's concern), so by owner decision OD-C57-9 (option b, decision file sha256 e71f9faab0702ac7bd61cdee24ae4e539e4f9a4bfe9cf68b2d92827e1e48d59b, within 071-125 only) it only ever skips a call made wholly of explicit grants. Review v3 (B3) replaced the first, refusal-only rule with an allowlist: a seeded hash is adopted, and the request skipped, only when EVERY entry in the call is an explicit grant (Adobe 1.0 `general: "in"`, Adobe 2.0 with every `val` "y"); any other entry (a refusal, pending, another standard, a mixed call) adopts nothing for that call and the whole call takes the normal path to the seal. A refusal that is not sent leaves the seal pending with events held: fail-safe, not denied. Repeated grants can still skip the request. Pinned by the planted-hash, mixed-call and pending replay tests. Accepted divergence: the seed's cookie gate is a `;`-split regex, not stock's full cookie parser; a malformed cookie can only make the seed apply less often.

**Amendment 2026-12-11 (071-53, cross-slice review 071-36..52; the decision is unchanged).** (1) A page-side refusal (analytics `denied` after `applyVector`) outranks an Edge answer still in flight: it bumps a consent epoch and marks every registration stale (kept only for the hash mirror and `outstanding()`), and a verdict `in` from a stale or older-epoch registration is ignored with a `consent-verdict-ignored` diagnostic; the refusal stands. A stale `out` still denies. (2) The exempt request body is rebuilt from an allowlist (`consent`, `query: {}`, and `meta` reduced to `state.domain`, `state.cookiesEnabled`, the key-filtered `state.entries`, bounded `configOverrides`, `sdkConfig.datastream.original`, `queueTimeMillis`); events and unknown keys are dropped. Residual: a stale `out` after a later explicit page grant still denies (fail-safe).
