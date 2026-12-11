---
status: ready
frame_review: false
dependencies: [071-50, 071-51, 064-30, 064-34, 068-02, 068-03, ADR-0062, ADR-0064, ADR-0070]
last_verified: 2026-12-11
---

## Slice 071-52 — `setConsent` validates its `identityMap` before applying consent, and a valid map rides the Adobe 2.0 consent call (in and out), as in stock (H7)

**Goal:** (Status: ready; base `686f44f58a7e5fbec0a9c6ee5075296ed9cc6fe6` on `vendor-adobe`.) Source: the H7 section "B. setConsent with identityMap" of `queue-screen-071-50.md`; owner decision H7 (below, verbatim). Authority: the spec-071 parity bar; ADR-0062 (amended by this slice, see below); ADR-0064; ADR-0070 (not amended).

> **Owner decision H7 (verbatim; record sha256 `2532dcb74821707d55f0462a2eb74a8883c68d8f9b090b812d28def231d31ec2`):** "Owner decision H7: BOTH. (1) Validate the setConsent identityMap and reject a malformed one before consent is applied. (2) Carry a valid map on the Adobe 2.0 consent call, for both in and out, as stock does. The ADR-0070 TCF exempt request stays identity-stripped. Check whether (2) amends an accepted ADR's egress rule. If it does, record that amendment in the slice or ADR with its review gate. Otherwise slice it normally after 071-51. No live runs."

**Plain summary.** Two gaps in the page `setConsent` call. (1) A malformed `identityMap` such as `{CRM:"u1"}` is rejected by stock before anything runs; the bridge resolves and applies the consent. Fix: reject it in the bridge, before any consent is applied. (2) A valid map is silently dropped; stock puts it on the consent request. Fix: carry it to the chamber on the Adobe 2.0 call (in and out). The map reaches the Edge only through the existing seal rules: ordinary egress when consent is granted, and, after a refusal, the opt-out forward only when the map equals what the adapter registered from the page's own validated call.

**Main tradeoff.** Carrying the map on a refusal widens ADR-0062's opt-out exemption from `consent`+`meta` to `consent`+`meta`+a checked `identityMap` (an ADR-0062 amendment note, recorded with this frame, with a fresh review gate before any code). A TCF-bearing call stays identity-stripped, which is a deliberate stock gap.

### Stock evidence (executed offline; no live, browser or network SDK run)

(N) = `probes/alloy-worker/node_modules` `@adobe/alloy-core` 1.2.2. (O) = `~/Projects/misc/alloy` 2.21.1.

- Validator: `components/Consent/validateSetConsentOptions.js` (N): `objectOf({consent: arrayOf(anything()).required().nonEmpty(), identityMap: validateIdentityMap, edgeConfigOverrides: validateConfigOverride}).noUnknownFields().required()`. `validateIdentityMap` (`utils/validateIdentityMap.js`) is `mapOfValues(arrayOf(objectOf({authenticatedState: enumOf(ambiguous, authenticated, loggedOut), id: string(), namespace: objectOf({code: string()}).noUnknownFields(), primary: boolean(), xid: string()}).noUnknownFields()).required())`.
- Executed against N's `validateSetConsentOptions` with an Adobe 2.0 `collect:"y"` consent: RESOLVE for `{CRM:[{id:"u",authenticatedState:"authenticated"}]}`, `{}`, `null`, `undefined`, `{CRM:[]}`, `{CRM:[null]}`, `{CRM:[{}]}`, `{CRM:[{namespace:{code:"x"}}]}`. REJECT for `"x"`, `[1]`, `5`, `{CRM:"u1"}`, `{CRM:null}`, `{CRM:undefined}`, `{CRM:{id:"a"}}`, `{CRM:["a"]}`, `{CRM:[{authenticatedState:"x"}]}`, `{CRM:[{id:"a",foo:1}]}`, `{CRM:[{namespace:{code:"x",y:1}}]}`, `{CRM:[{id:5}]}`, `{CRM:[{primary:"y"}]}`. This is exactly the shape the existing bridge helper `identityMapRejected` (`adapters/eds/alloy-bridge.js:216`, written for `xdm.identityMap` in 071-48) already answers for each row, so (1) reuses it (D1); nothing new is mirrored.
- Request: `injectSendSetConsentRequest.js` (N): `if (isObject(identityMap)) Object.keys(identityMap).forEach((key) => identityMap[key].forEach((identity) => payload.addIdentity(key, identity)))`; `createConsentRequestPayload.js`: `addIdentity` builds `content.identityMap[ns] = [...]`, a top-level body key (after `consent`, with the usual `meta`/`query`). So the wire has top-level `identityMap` only when some list is non-empty: `{}` and `{CRM:[]}` add nothing; `{CRM:[null]}` adds `{CRM:[null]}`.
- Hash: `components/Consent/createComponent.js` (N): `consentHashStore.lookup(consentOptions).isNew()` decides whether to send. The hash is of the consent options only, so the same consent with a different `identityMap` sends no request (D5).
- Run order: the options validator runs before `run` (nothing is queued, hashed or sent for a rejected call).

### Current behavior (cites at base `686f44f5`)

1. `setConsent` in the bridge (`adapters/eds/alloy-bridge.js:384-393`) reads only `options.consent`. An `identityMap` of any shape is ignored, so `{CRM:"u1"}` resolves and applies consent (screen row SC-IDM bad).
2. `handle.setAdobeConsent(consent)` (`adapters/eds/index.js:2928`) takes no map; the chamber message `adobeConsent` (`connectors/alloy/alloy-chamber.worker.js:818`) and `applyConsent` (`:643-685`, `self.alloy("setConsent", {consent: object})`) carry none. The screen records "identity in any chamber message=false" for a valid map.
3. The opt-out forward keeps only `ALLOY_CONSENT_OPT_OUT.forward = ["consent","meta"]` (`connectors/alloy/connector.js:209-214`; `core/wrapped-sdk-host.js:optOutForward`), so a map would be stripped from a refusal anyway.
4. The ADR-0070 exempt forward (`ALLOY_CONSENT_EDGE`, `connector.js:221-225`) drops only `query.identity.fetch` and filters `meta.state.entries`; a top-level `identityMap` is not named.

### Decisions

- **D1 (part 1, reject).** In the bridge `setConsent`, before the vector is computed, before any diagnostic and before any handle call: `if (identityMapRejected(options.identityMap)) throw new Error(...)` (a plain `Error`; no stock text pinned). It runs on every boot mode and for every consent shape, because stock validates options before anything else. A call with both a bad map and a bad consent rejects. `identityMap` of `null` or `undefined` is as if absent. The `undefined`-valued-key and nil-element rows follow the executed table above.
- **D2 (part 2, carry).** The bridge passes a JSON copy of a valid map to `handle.setAdobeConsent(consent, { identityMap })` (second argument; a handle without the second parameter ignores it). The handle posts it inside the one existing `adobeConsent` chamber message (no extra message) only for kinds `send` and, per D4, never `edge`. The chamber hands it to Alloy as `self.alloy("setConsent", { consent: object, identityMap })` and not on the vector-shaped retry (D6). The chamber treats the field as plain data and drops a non-plain value, like `consent`.
- **D3 (seal, ADR-0062 amendment).** Core `host.expectOptOutConsent(values, companions)` gets an optional second argument: an array parallel to `values`, each element `null` or an object of companion keys (here `{identityMap}`). The connector declares which top-level keys may follow a checked companion: `ALLOY_CONSENT_OPT_OUT.forwardChecked = ["identityMap"]` (core stays vendor-neutral). `optOutForward` forwards a declared `forwardChecked` key present in the request only when some registered entry whose `consent` deep-equals the request's `consent` also holds a deep-equal companion for that key (object key order ignored, as `jsonEqual`); otherwise that key is stripped and the refusal still forwards (a mismatched or injected map is not a reason to hold the opt-out, which would delay Adobe recording the refusal). Absent a registration or a request map, behavior is as today. `meta` keeps today's unchecked behavior.
- **D4 (ADR-0070 case, defined).** A call whose `consent` array holds a TCF or Adobe 1.0 entry (`isEdgeConsent`), whether alone or mixed (`[Adobe 2.0 n, TCF] + identityMap`, `[Adobe 2.0 y, TCF]`, `[TCF] + identityMap` on a vector boot), never carries the map. The handle posts none and registers none; it emits one `warn` diagnostic `consent-identity-dropped` (reason: "the identity map is not sent with a TCF / Adobe 1.0 consent call"). Defense in depth: `ALLOY_CONSENT_EDGE.dropPaths` gains `["identityMap"]`, so a chamber that adds a map to the pending exempt request is stripped by the existing `edgeForward`; and the mixed refusal (forwarded through the opt-out path, D3) carries no registered companion, so a map on it is stripped. The Edge-exempt response filter (`relayConsentOnly`) is unchanged. This is a deliberate stock gap (Residual 1), as the owner decided.
- **D5 (mid-session change of the map).** Stock hashes the consent only, so the same consent with a new map sends nothing. The adapter mirrors that: `lastUpdateKey` stays keyed on the consent values alone, so a repeat consent adds no generation and its new map is not registered. A changed consent registers a new generation holding its map.
- **D6 (vector fallback).** A call that takes the vector-shaped fallback (non-plain object, more than one Adobe entry, version not 2.0, ...) carries no map (the chamber drives Alloy with the vector, not the page's object). The handle emits the same `consent-identity-dropped` warn. The chamber's retry after Alloy rejects the object also carries none (the object-call registration keeps its map; the retry's wire value is the registered vector-shaped value without one).
- **D7 (generation unit).** A generation is `[pageObject, shapedVector]` (064-34). Its map pairs with `pageObject` only (a `companions` entry at the page object's index; `null` for the vector value). Consumption, restore after failure (by array identity, including `onTimeout`) and the next-generation clear move the generation as a unit, so the map's lifetime is the consent value's lifetime. `retireOptOutGenerations` matches the oldest generation whose consent equals the sent one and, when the request carries an `identityMap`, prefers one whose map also equals it, else the consent-only match as today (a chamber-altered map is stripped at the seal; it must not leave a stale generation unconsumed).
- **D8 (what is not carried).** No change to the in path's egress rules: a granted call is ordinary egress (the map rides as stock puts it); a pending-held `in` call is held and flushed (068-01); the seal still decides from the vector only (ADR-0064 point 4). The map is not governed by `payloadDenylist` (as today, top-level body keys outside `events[]`/`query`/`meta` are not governed); it is page-supplied data on a call the page made, as in stock.

### Mechanism checklist (answered explicitly; lesson from ADR-0070's five review rounds)

| # | Mechanism | Answer / decision | AC |
|---|---|---|---|
| 1 | Stale registration / verdict | A map lives only in its consent generation (D7): consumed when its request leaves, restored once on failure, cleared by the next matching request. A stale map never matches a later refusal with a different map (pair compare), and a replay of an already-sent body is held (064-34 rule, unchanged). There is no verdict for this path (not ADR-0070). | AC6, AC8 |
| 2 | Repeat visit | Alloy sends nothing for an already-stored consent hash, so no request carries the map; the adapter registers a generation that lingers and matches nothing. Same as stock (no request) and as today. Nothing persists across visits in the adapter. | AC8 |
| 3 | Identity relay, request direction | In: ordinary egress carries the chamber's map (as stock). Out: the checked forward (D3). TCF: never (D4, two layers). Chamber-built maps are untrusted. | AC3-AC5 |
| 4 | Identity relay, response direction (`kndctr_*` write-back) | Unchanged paths. An `in`/`out` Adobe 2.0 request is not `edgeConsent`, so its response goes to the chamber whole and the chamber's cookie shim writes `kndctr_*_identity` back as for any response (the page's mapped identities may make the Edge return a different ECID; that is stock). The ADR-0070 exempt response stays filtered to the consent entry by `relayConsentOnly`, so a TCF call's response can never write identity back. Test both. | AC9 |
| 5 | Mid-session change of the map | Same consent, new map: no request, no registration (D5, stock hash). Changed consent: new generation with its own map; the older generation's map cannot ride the newer request (pair compare, D3/D7). | AC6 |
| 6 | Retries and failover (429/5xx, network, timeout, `onTimeout`) | The generation (with its map) is restored as a unit, so the re-send (Alloy's retry or its other-host fallback) matches again and still carries the map. A newer generation is untouched. | AC7 |
| 7 | Boot modes | Vector boot: the full path. No consent input: `consentRef` is `{}` (pending), the call posts and registers as a vector boot; an `in` request is held and flushed, an `out` forwards (checked). `consentHold:false` without a vector: `setAdobeConsent` resolves `{}` and posts nothing, so no map is carried (as today) but a bad map still rejects in the bridge. Strict regime (`consentStrict`): the same seal rules; the map follows the consent. | AC10 |
| 8 | One chamber message per call | The map rides inside the existing single `adobeConsent` message (then the one vector message). A rejected call posts nothing. A repeat consent posts as today. No new message type. | AC11 |
| 9 | Chamber that alters or injects `identityMap` | Core compares the wire map to the registered companion (D3): altered, extra or injected maps are stripped and the refusal still forwards; a map with nothing registered is stripped; a TCF exempt request drops it by path. An `in` request's map is not compared (ordinary egress, as stock puts whatever the chamber's Alloy builds; the chamber is trusted no more than for any other body field, residual 4). | AC4, AC5 |
| 10 | Ordering of reject vs apply | The bridge validates first (D1): before the vector, the `unsupported-consent` diagnostic, `handle.setAdobeConsent` and any chamber message. A bad map beside a bad consent rejects. | AC1 |

### Acceptance criteria (R rows fail at base by assertion; G rows pass before and after; every bridge/handle row goes through `createAlloyCommandBridge(handle)` and a real `bootAlloy` handle with a recording `Worker`, like `test/adobe-071-51-options-writer.test.js`; seal rows use real `createWrappedSdkHost` with a declared opt-out)

1. **AC1 (R52-1..N).** Each bad map in the executed table above (13 shapes) makes `setConsent` reject with an `Error` on a vector boot: 0 chamber messages, the handle's consent unchanged (`getState` before == after), no `unsupported-consent` or other diagnostic, and the same with an invalid `consent` (reject, not the warn). RED at base: resolves, consent applied.
2. **AC2 (G52).** Nil and valid maps resolve and apply as today: `undefined`, `null`, `{}`, `{CRM:[]}`, `{CRM:[null]}`, `{CRM:[{}]}`, a full valid entry. (Green at base for the apply; the carry is AC3.)
3. **AC3 (R52-a..).** A valid non-empty map on an Adobe 2.0 `y` and on an Adobe 2.0 `n` call (vector boot): the single `adobeConsent` chamber message holds `identityMap` deep-equal to the page's (a copy, not the same object); the chamber's Alloy `setConsent` receives `{consent, identityMap}`. Seal: an `out` request whose body carries the same map forwards `{consent, meta, identityMap}`; an `in` request (granted) carries the map as sent. RED at base: no map in any message.
4. **AC4 (R52-b..).** Opt-out forward, untrusted chamber: (a) a map different from the registered one (value, extra key, extra identity, key order is equal), (b) a map with nothing registered, (c) a map when the call carried none, (d) a map that matches only an older generation's consent: each is stripped and `consent`+`meta` still forward. (e) A map reordered by key equals and forwards. Core test of `expectOptOutConsent(values, companions)` plus an adapter-level test.
5. **AC5 (R52-c..).** TCF-bearing calls: `[TCF]+map` (vector boot), `[Adobe 2.0 n, TCF]+map`, `[Adobe 2.0 y, TCF]+map`, `[Adobe 1.0]+map`: the handle posts no `identityMap`, registers none, and emits one `consent-identity-dropped` warn; the exempt pending request forwarded by `edgeForward` has no top-level `identityMap` even when the chamber adds one; the mixed refusal forwards stripped of it. The ADR-0070 suite (071-50) stays green.
6. **AC6 (R52-d).** Sequence `in`+mapA then `out`+mapB: the `out` request forwards mapB, never mapA. Same consent twice with different maps: one chamber carry, no new generation (D5). `in`+mapA, `out`+mapB, `in`+mapC: each request matches its own pair.
7. **AC7 (R52-e).** A refusal request that fails (HTTP 429/500, a thrown fetch, the host's `onTimeout`) restores its generation with its map; the re-send (same body) forwards with the map again; a different map never matches the restored one.
8. **AC8 (R52-f).** Repeat visit and stale state: a generation registered for a request that never left lingers and does not forward a later refusal whose map differs; after the request leaves, a replay of the same body is held (064-34).
9. **AC9 (R52-g).** Response direction: an `in` call carrying a map whose response holds `state:store` `kndctr_x_identity` (plus consent entry) is relayed whole to the chamber; the TCF exempt response keeps only the consent entry (the 071-50 filter, with a map-bearing call).
10. **AC10 (R52-h).** Boot modes: (a) no consent input (`consentRef` `{}`): an `out` call forwards the checked map, an `in` request is held/flushed; (b) `consentHold:false`, no vector: a bad map rejects, a valid map resolves with no chamber message; (c) strict regime: as vector boot.
11. **AC11 (R52-i).** One `adobeConsent` message per call (map inside it) followed by the one vector message, in that order; a rejected call and a vector-fallback call post no map; no third message type.
12. **AC12.** The 071-50, 071-51, 064-34, 068-02/03 and 064-30 suites stay green; no stock message text is pinned.

### AC → test map plan

New `test/adobe-071-52-consent-identity-map.test.js` (bridge + `bootAlloy` + recording `Worker`; real `bootAlloy` seal for the AC3/AC9/AC10 end-to-end rows through the existing request-dispatch harness used by `adobe-071-50-tcf-consent-edge-verdict.test.js`): AC1, AC2, AC3 (chamber-message half), AC5 (handle half), AC6, AC10, AC11. New `test/wrapped-sdk-host-opt-out-identity.test.js` (real `createWrappedSdkHost`, mirroring the 068-03 tests): AC3 (seal half), AC4, AC5 (edge half), AC7 (with the adapter-level restore through the `bootAlloy` dispatch), AC8, AC9 (core half). Chamber-side `{consent, identityMap}` is asserted through the connector-chamber fake `alloy` used by the 064-30 tests. RED commit first: AC1, AC3, AC4(a-d), AC5, AC6, AC7 fail by assertion at base; G rows (AC2, AC4e, AC8, AC12) pass.

### Mutations (each alone, reverted; `probes/consent-identity-mutants.mjs`, every mutant killed)

- M1: drop the bridge reject (revives AC1). M1b: reject only an object top-level (not a bad list/entry).
- M2: validate after `handle.setAdobeConsent` / after the vector (revives the ordering row).
- M3: do not pass the map to the handle (revives AC3).
- M4: post a second chamber message for the map (breaks AC11).
- M5: forward `identityMap` unchecked (revives AC4). M5b: compare the map to any registered map, not the one paired with the matched consent (revives the older-generation row). M5c: hold the refusal on a mismatched map instead of stripping (breaks AC4).
- M6: carry the map on a TCF/Adobe 1.0 call (revives AC5). M6b: drop `["identityMap"]` from `ALLOY_CONSENT_EDGE.dropPaths`. M6c: register the map for the mixed refusal.
- M7: key `lastUpdateKey` on consent+map (a new generation per map change, breaks AC6 D5).
- M8: do not restore the map with the generation (revives AC7). M8b: retire without pair preference (leaves a stale generation).
- M9: carry the map on the vector fallback or retry (breaks D6).
- M10: filter identity out of an `in` response (breaks AC9).

### Files to change (Phase B)

1. `adapters/eds/alloy-bridge.js` (D1, D2 call); `adapters/eds/index.js` (`setAdobeConsent(consent, opts)`, the post, the generation/companion registration, the diagnostic, `retireOptOutGenerations`); `connectors/alloy/alloy-chamber.worker.js` (the message field, the `setConsent` options); `connectors/alloy/connector.js` (`ALLOY_CONSENT_OPT_OUT.forwardChecked`, `ALLOY_CONSENT_EDGE.dropPaths`); `core/wrapped-sdk-host.js` (`expectOptOutConsent` companions, `optOutForward` checked keys).
2. New tests as above (RED commit first) and `probes/consent-identity-mutants.mjs`.
3. Docs: this slice (mark done), `spec.md` index, `docs/specs/README.md`, `CHANGELOG.md`, and the ADR-0062 amendment note (recorded now; Phase B marks it implemented).

### Residuals (out of scope)

1. A TCF/Adobe 1.0-bearing call drops the page's map (owner decision; stock would send it). G-edge, accepted; revisit only if the owner widens ADR-0070.
2. A vector-fallback call carries no map (D6): stock would send it with the object. Rare shapes (non-2.0 Adobe entry, non-plain object); G-edge.
3. `setConsent` with an unknown option key or a non-object `edgeConfigOverrides`: stock rejects, ours applies (071-51 Residual 1, unchanged).
4. An `in`/ordinary request's `identityMap` comes from the chamber's Alloy and is not compared to the page's map (the ordinary seal compares nothing on any other body key either). A compromised chamber could place other data in a granted consent body to an allowlisted Adobe endpoint; the endpoint ceiling, config-integrity and denylist gates still apply. Not new in kind; widened only by the request carrying one more stock key.
5. `meta` on the opt-out forward stays unchecked (ADR-0062 2026-11-23 remaining risk, unchanged).
6. A refusal whose map is stripped for a mismatch still records the refusal with Adobe but without the identity, so Adobe cannot link it to the page's identity. Intentional (fail-safe).

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, download, push or PR work. Phase B starts only after a fresh review PASSes this frame and the ADR-0062 amendment.
