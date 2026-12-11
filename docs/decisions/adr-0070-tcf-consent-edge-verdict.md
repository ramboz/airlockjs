---
status: Proposed
dependencies: [adr-0006, adr-0007, adr-0026, adr-0062, adr-0064]
see_also: [064-27, 071-50]
last_verified: 2026-12-11
frame_review: false
---

# ADR-0070: A TCF `setConsent` is recorded with the Edge, and the Edge's verdict opens the seal

## Status

Proposed (2026-12-11). Written for owner decision 3 of the 071 hold batch: "TCF-only setConsent: ADR FIRST — draft an ADR on how TCF fits the ADR-0007 consent model, get it reviewed/Accepted, then slice the implementation." No frame critique yet; it runs before `Accepted`.

## Summary

**What changes.** A page that calls `setConsent` with only an `IAB TCF 2.0` entry (ordinary EU page code) is a silent no-op today. Under the hold, events stay held forever; with `consentHold: false`, the page's refusal is ignored and events keep flowing. We would send the TCF entry to Adobe's Edge as stock Alloy does, and let the Edge's answer (`general=in` or `general=out`) decide whether the seal opens. We would not decode the TC string.

**Why it matters.** The fail-open case: a visitor who refuses in the page's TCF banner is still measured on a `consentHold: false` boot. Stock Alloy would stop.

**Main tradeoff.** We trust Adobe's Edge to read the TC string, so TCF consent resolves to one general verdict (analytics) and not to per-purpose control. Per-purpose TCF mapping needs a TC-string decoder and a vendor list, which this ADR defers.

## Context

**The gap.** `consentToVector` (`adapters/eds/alloy-bridge.js:32-43`) only reads the first `standard: "Adobe"` entry whose `value` is an object. A call with only a TCF entry gives `null`, so `setConsent` (`alloy-bridge.js:366-373`) warns `unsupported-consent`, applies nothing, and resolves `{}`. Spec 064-27 (`slice-27-alloy-storage-grant.md:42`) defers the `IAB TCF.2.0` consent hash until "a TCF consent path exists". [ADR-0064](./adr-0064-stock-adobe-consent-path.md) point 2 says "other standards are not forwarded alone". [ADR-0007](./adr-0007-consent-purpose-model.md) left the TCF driver and the strict TCF regime open (its Option C, kill criterion 1, open question 2).

**What stock does** (Alloy 2.21.1, `~/Projects/misc/alloy/src`; offline probe `probes/alloy-tcf-stock/stock-tcf-offline.mjs` runs the real modules, no network; `probes/alloy-worker/node_modules/@adobe/alloy-core` is not installed here, so 1.2.2 was not checked):

- **Validation.** `validateSetConsentOptions.js:19` accepts `consent: arrayOf(anything()).required().nonEmpty()`. A TCF entry, even with `value: "not-a-tc-string"`, passes; `[]` is rejected. Nothing reads `value`.
- **Sent.** `createComponent.js:55-77` runs `consent.suspend()` (state goes `pending`), then, if the hash is new, `sendSetConsentRequest`. `injectSendSetConsentRequest.js:32` puts the array verbatim in `body.consent` (`createConsentRequestPayload.js:33-35`), action `privacy/set-consent` (`createConsentRequest.js:20-21`). The probe output shows `{standard, version, value, gdprApplies, gdprContainsPersonalData}` unchanged. The identity map is added only if the page passes one (`injectSendSetConsentRequest.js:33-39`); the ECID `query.identity.fetch` that the 068 amendment strips is added elsewhere by the Identity component.
- **No client decode.** The only consent value the client understands is `general` (`consentPurpose.js`: `GENERAL`; `createConsent.js:22-37`). The Edge decides. Stock's own functional tests assert that the Edge's reply sets cookie `general=in` or `general=out` for TCF input, including `gdprApplies: false` opt-out (`test/functional/specs/Privacy/IAB/C224673.js:65`, `C224674.js:65`) and for the event-level `xdm.consentStrings` route (`C224676.js:73`, `C224678.js:75`).
- **Verdict.** After the request, `readCookieIfQueueEmpty` (`createComponent.js:42-50`, `:82`, `:88`) reads the consent cookie. `in` runs the queue; `out` rejects it with `declinedConsent` (`createConsentStateMachine.js:36-42, 52-53, 82-100`). Probe: with no `Set-Cookie` the state stays `pending`.
- **Hash.** `createConsentHashStore.js:14-16, 36-43` keys per `standard.version`, so `IAB TCF.2.0` and `Adobe.2.0` are separate entries; a repeated identical TCF call sends nothing.

**What the seal does today** ([ADR-0062](./adr-0062-stock-default-parity.md) exception (a) and its amendments, `core/wrapped-sdk-host.js`):

- It decides from the live consent ref on the main thread (`adapters/eds/index.js:1933, 1950-1956`), only from the ADR-0007 vector (`core/consent.js:72-78`; pending holds, `:132`).
- Under pending, every Alloy request is held, including `privacy/set-consent`. The one exemption is the declared opt-out (`collect: "n"`) after an explicit denial, with `consent` checked against a value the adapter registered (`wrapped-sdk-host.js:385, 544, 965-1012`; `index.js:2318-2335`).
- The chamber is untrusted. It posts `cookie-writeback` messages, gated only by name (`wrapped-sdk-host.js:747-775`). The main thread's dispatcher makes the real fetch (`intercepted-fetch`, `:19-25, 414`), so it sees the real response body.
- Recorded S6/S10 fixtures already carry the Edge's answer as a `state:store` entry `kndctr_<org>_consent = general=in|out` plus a `consent:preferences` handle (`test/fixtures/adobe-capture/s6-in.json`, `s6-out.json`; `connectors/alloy/connector.js:70-90`). No fixture records a TCF `setConsent`.

**Consequence today.**

| Boot | TCF-only `setConsent` | Result |
|---|---|---|
| Hold (default) | no vector, nothing applied | Events held until a vector arrives. Fail-closed, but no measurement and Adobe never learns the choice. |
| `consentHold: false` | warns, nothing applied | Alloy keeps its default `in`; events flow after a refusal. **Fail-open.** |

## Decision Options Considered

### Option A: Opaque pass-through, Edge verdict drives the vector

Forward the TCF entry to the Edge as stock does. When the Edge answers, derive the vector from its `general` verdict.

- **Seal before the Edge answers:** events stay held (pending). The set-consent itself needs a new exemption, because pending holds it; without one the Edge is never asked and nothing ever opens.
- **After:** `general=in` grants `analytics_storage`; `general=out` denies it.
- **Egress and privacy:** one extra request to the already-allowlisted Edge, carrying the visitor's own TC string. The risk is what rides with it (identity fetch, chamber-supplied fields) and who reports the verdict.
- **Identity writes:** stay denied while pending. A granted verdict is what lets them through, as for Adobe consent.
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

1. **Recording request exemption.** While pending, the seal lets out one request: `privacy/set-consent` whose `consent` array equals a value the adapter registered from the page's call (the 068-03 check, widened from `collect: "n"` to "the registered consent array"). `query.identity.fetch` is stripped as in 068-02, and nothing else is forwarded except `consent` and `meta`. Held events stay held.
2. **The main thread reads the verdict, not the chamber.** The dispatcher parses the real response of that one request for the `kndctr_<org>_consent` `state:store` entry. `general=in` sets `analytics_storage: "granted"`; `general=out` sets it `denied` (the existing 068 refusal path). A missing or unparseable verdict leaves it pending. A chamber `cookie-writeback` is never a consent signal.
3. **TCF gives one verdict.** `general` maps to `analytics_storage` only. `personalization` stays whatever the vector already holds (pending by default). TCF purposes are not translated.
4. **`consentHold: false` boots** get the same request and the verdict, so a TCF refusal is honoured there too: `out` denies, closing the fail-open row.

**Mixed call, strictest wins, Edge adjudicates.**

| Call | Vector before the Edge answers | After the Edge answers |
|---|---|---|
| `[TCF]` | pending | verdict (point 2) |
| `[Adobe 2.0 n, TCF]` | denied at once (deny early) | Edge `out` agrees; `in` cannot widen a page-side denial |
| `[Adobe 2.0 y, TCF]` | pending until the verdict | `general=in` grants; `out` denies (the Edge sees both) |
| `[Adobe 1.0 or 2.0, ...]` Adobe-only | unchanged (ADR-0064) | unchanged |
| `[TCF, Adobe 2.0 ...]` (TCF first) | as above by content, not position | whole array sent as given |

An Adobe 1.0 entry (`{general: "in"}`) has no `collect`, so it is treated like TCF: opaque, sent with the array, adjudicated by the Edge. The first-entry and single-Adobe-entry rules of ADR-0064 point 2 apply only to the vector-derivation step, and a mixed array is now sent whole as stock sends it.

Why D beats A: A leaves the pending exemption and the verdict source unspecified, and those are exactly the new trust decisions. Why not B now: it re-implements an adjudication Adobe already performs and can disagree with it, and nothing in stock pins it. It stays the ADR-0007 follow-on for per-purpose control. Why not C: it leaves the fail-open row.

## Decision

We will adopt Option D. A `setConsent` containing an `IAB TCF` entry (alone or with Adobe entries) is sent whole to the Edge as stock does. A registered-value, identity-stripped `privacy/set-consent` is exempt from the pending hold, and only the main thread's reading of that request's real response (`general=in|out`) moves `analytics_storage`. A page-side Adobe `n` denies at once and the Edge cannot widen it. No TC-string decoding in this ADR.

## Consequences

**Easier:** ordinary EU pages work, in both boots. Adobe records the TCF choice. The 064-27 TCF consent-hash key (`IAB TCF.2.0`) can be granted once a TCF path exists (071-50).

**Harder:**
- The seal gains a second pending exemption and a response reader on the main thread. This widens the trust surface the 068-03 review already flagged (`meta` still unchecked).
- TCF consent is one general verdict. A page that wants "analytics yes, personalization no" via TCF gets no per-purpose enforcement until an Option B driver exists.
- The verdict arrives after a network round trip, so events wait longer than on the Adobe path.

**Implementation (slice 071-50), no code in this ADR:**
- `adapters/eds/alloy-bridge.js`: `consentToVector`, `classifyAdobeConsent` and `setConsent` stop treating a TCF/Adobe-1.0 entry as "nothing applied"; mixed arrays are sent whole.
- `adapters/eds/index.js` `setAdobeConsent`: register the array for the exemption; apply the deny-early vector.
- `core/wrapped-sdk-host.js`: the pending exemption (extends `optOutExpected`), the response reader, `consentHold: false` handling.
- Chamber/worker: no new message type expected beyond `adobeConsent` carrying the whole array; `applyConsent` must call stock `setConsent` with the array while the vector is pending (today it skips the call, `worker.js:655-659`).
- `connectors/alloy/connector.js`: grant `IAB TCF.2.0` in the consent-hash storage set (064-27).

**Pinnable offline (no live runs):** the stock probe (validation, body, hash key, state transitions); the recorded `state:store` consent entries from S6 (`general=in`, `general=out`); synthetic TCF-shaped set-consent request and response fixtures, labelled synthetic; hermetic seal tests (hold before verdict, exemption only for the registered value, identity stripped, chamber writeback not a signal, deny-early, `consentHold: false`). Not pinnable offline: a real Edge reply to a TCF string. That needs the once-per-release live check, and until then the TCF round trip is **synthetic**, not recorded.

## Assumptions

- Stock Alloy 2.21.1 behaviour carries to the pinned 2.31.1 (the consent component moved from `Privacy` to `Consent`, per 064-27). Not re-checked offline here; 071-50 must re-run the probe against the pinned source before building.
- The Edge's reply to a TCF-only `privacy/set-consent` with identity fetch stripped carries the consent cookie and no identity cookie. This is the 068-02 assumption for `collect: "n"`, not yet shown for a TCF string.
- The recorded `kndctr_<org>_consent` entry in `state:store` is the stable place for the verdict; if the Edge moves it, the reader fails to pending (safe).
- `general` is Adobe's own reading of the TC string (vendor and purpose checks included). If a deployment needs airlock's own TCF reading, revisit with Option B.

## Open questions

- Should `general=in` from a TCF call also grant `personalization`? Recommended no (TCF personalization purposes are not visible to us); the owner may prefer to grant it for TCF.
- The ADR-0007 strict/TCF no-processing regime (drop vs hold when denied) is untouched: denied still takes the 068 refusal path.
- The sendEvent route (`xdm.consentStrings`, stock tests C224676/C224678) carries TCF with an event and is out of scope; it needs its own look.
