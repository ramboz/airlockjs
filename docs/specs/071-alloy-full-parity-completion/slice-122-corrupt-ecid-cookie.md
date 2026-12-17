---
status: in-progress
frame_review: false
dependencies: [071-87, 071-115, 071-119]
last_verified: 2026-12-17
---

## Slice 071-122 — a corrupt ECID cookie falls back to the server (E-39)

**Goal:** Compare `getIdentity` on a page whose ECID cookie cannot be decoded between stock Alloy 2.31.1 and the real chamber (ADR-0073 sink, recorded `s5-fresh` identity/acquire, real Chromium). Row E-39 only. No product change.

**Plain summary.** Alloy reads the ECID from the `kndctr_<org>_identity` cookie. If that cookie is damaged, the decoder logs a warning and returns nothing, so `getIdentity` asks the server instead of failing. The recording that answers an identity request lives on `adobedc.demdex.net`, so the test points both arms there. That is a test configuration, not a recommended site setting: what is shown is "a cookie that fails to decode makes `getIdentity` ask the server, without throwing", not anything about that host.

**Decision record.** Owner decision OD-13 (`owner-decision-c55-batch5-approval.md`, sha256 `e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef`; owner answer od13 = true) grants: "the 071-122 test may set edgeDomain `adobedc.demdex.net` for E-39 only". **Disclosure: the `edgeDomain` is a test config.** No Tier A change, no new ceiling entry (the host and its identity/acquire path are already in the stock ceiling and in `allowlistForEdgeDomain`), no new recording. [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md).

Stock bundle premises (pinned 2.31.1 min.js, byte offsets): the decoder `Ft` (17383) throws "Malformed kndctr cookie. Unknown wire type: " (18001) or "No ECID found in cookie." (18070) and catches both, warns "Unable to decode ECID from … cookie" and returns `null` (18129); `getIdentity` (41915) then sends an `identity/acquire`. The warning text is trace-only and not asserted.

### Acceptance criteria

1. **No ECID in the cookie.** With `kndctr_<org>_identity` seeded as `EgA=` (field 2, empty), both arms resolve `getIdentity({namespaces:["ECID"]})` without an error, send exactly one `identity/acquire` to the configured `edgeDomain`, and return the same server ECID.
2. **Unknown wire type.** The same with `Fw==` (wire type 7).
3. **Server cookie written.** After the fallback both arms' jars hold the recorded `state:store` identity cookie.
4. **Contrast.** With a valid identity cookie both arms send no request and return the cookie's ECID.
5. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; failure set equal to the base by id; 0 outbound, no synthetic responses. The map, status, gap register, spec, README and CHANGELOG count E-39 accepted. The test config is disclosed in the map cell and the review doc.
6. **Fresh review.** The head carries `Jig-Spec: 071-122`; the coordinator records `Jig-Review`.

### Development note

Tests first (`test/adobe-071-122-corrupt-ecid-cookie.test.js`). There is no product change, so there is no GREEN-after-fix step: the test is the evidence. Its discriminating power is shown by a mutation (the corrupt value replaced with the valid cookie makes the "one identity/acquire" assertion fail with zero requests). The seeded cookie is a domain cookie, so stock's own write can leave it next to the server one; the jar assertion is "contains the recorded value", not "replaced".

### After 071-122

111 of 304 accepted on head evidence (111 of 199 in scope), 88 open, 105 de-scoped. E-39 is accepted; the `edgeDomain` is a disclosed test config (OD-13).
