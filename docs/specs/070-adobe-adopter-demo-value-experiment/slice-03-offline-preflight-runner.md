---
status: DRAFT
frame_review: true
dependencies: []
last_verified:
---

## Slice 070-03 — Offline preflight runner (authoring only)

**Goal:** A small offline runner exists, with SDK-free tests, that can run the 5 stock and 5 library fidelity loads of the [preflight run card](preflight-run-card.md) once a separate browser grant exists. This slice writes and tests code. It opens no browser and loads no SDK.

**What changes in plain words:** one new runner file and its stub tests. The tests prove the checks fail closed. Running Chromium, the performance experiment and any live access stay outside this slice and keep their own approvals.

**DoR:**
- ⬜ Independent frame review of this slice, including the unresolved assumption below. Not started.
- ⬜ A real Jig readiness check for this slice. Nothing here asserts it.
- ✅ The Day 1 freeze and the run card exist as DRAFT records. They are inputs, not approvals.
- Not required for authoring: live vendor access, the locked toolchain, a verified egress control, approved bands and any browser grant. Those gate running, not writing.

**Acceptance Criteria:**

1. **Product entry.** The library arm calls `initMartech(webSDKConfig, martechConfig)` from `adapters/eds/martech.js` with `martechConfig.airlock = { bundleUrl, workerUrl }` and no handle. It uses no `AIRLOCK_BOOT` and no pre-booted chamber, and changes no frozen journey value ([run card section 12.2](preflight-run-card.md)).
2. **Strict local replay.** An intercepted vendor host is answered only from the fixed, finite, ordered synthetic response matrix of [run card section 12.4c](preflight-run-card.md), shared by both arms. Rows are classified by method, path suffix and body behavior: consent with a `state:store` handle, the offer interact (structural `propositionFetch` for exactly the frozen scope, at most once per sample), an explicit non-offer interact with an empty handle (only a body with no personalization query), collect or beacon, and a CORS preflight admitted only for the listed `POST` paths. Every matched response carries one fixed common header set: the exact approved fixture origin only, credentials `true`, explicit methods and headers, JSON content type on 200s. A foreign origin aborts. A malformed or wrong-scope offer body aborts and never falls through to the non-offer row. A missing or malformed harness response is harness-invalid, not a product negative. Row 1 shows locally supported consent only. It waives no revocation or failure control of 070-01. Identity and any other row appear only if source or frozen fixture evidence names them. An unknown host, or a method, path or payload on a vendor host that no row classifies, aborts and fails the sample before any answer is chosen. An explicit matched 204 is a matrix row, not a fallback. The recorded capture and a default answer never answer a request. Every request is recorded in order before it is answered ([section 12.4b](preflight-run-card.md)).
3. **Pre-Chrome checks fail closed.** The checks of section 12.5 run before any browser launch and stop the run on the first miss. The negative matrix of section 12.6 passes against stubs. It includes one stub test per matrix row asserting the exact header policy, a foreign-origin rejection, an `OPTIONS` for an unlisted path, a malformed or wrong-scope offer body, an unclassified request on a vendor host, a second offer query, an identity request and a `GET`, each aborting, and a check that every 204 comes from a matrix row.
4. **SDK-free proof.** The tests load no pinned SDK file, no Chromium and no network. A test fails if any of them is touched.
5. **Evidence record.** One JSON record per run: pins by role and hash, revision, toolchain versions, per-load request list, display placement, rendered `#offer` text and the stop reason if any. It holds no timings, no private paths and no secrets.
6. **Zero retries, strict count.** The runner is written for 5 stock loads then 5 library loads, no retry, stop at the first invalid sample, and it checks agreement within each arm.
7. **Claim limit.** The slice states it is local-fixture authoring, not acceptance, not a performance result and not vendor confirmation.

**Separate gates (not part of this slice):**

- 070-01 full demo: its own DoR (Day 1 freeze and live access), real vendor confirmation and approved bands. Finishing 070-03 does not check any of them.
- Run card section 8: the owner gates and a separate, fresh browser grant naming a verified egress control and the locked toolchain, needed to execute the formal run.
- Section 8 of the Day 1 freeze: live access rungs.
- Owner approval of the numeric bands before any comparative sample.

## Assumptions

- Unverified, for frame review: the full `#offer` journey. The contained smoke ([receipt](../../delivery/remaining-frontier.md#contained-adopter-smoke), retained script SHA-256 `2eff23d3ef6d03b32ea46ede91eef11e15f7fdd098bafd1e3ee0d52e9f5441fb`, read not run) shows at its lines 28 to 30, 38 to 54 and 56 to 70 the same product entry with no extra placements, rendering `#hero`, with a responder that always answered synthetically and never from a recorded fallback. It proves neither the strict finite matrix nor the `#offer` timing and geometry (reserved height, hero image as LCP). If the library cannot render into `#offer` through the entry, the runner stops and records it. It does not add a key or a handle.
- Unverified: the finite response matrix of run card section 12.4c is adequate for the full journey (consent, query, offer, page view, display, link event, revocation, failure). A real request outside it stops the run and is recorded. It grants nothing and is not acceptance.
- Unverified: the helper in `rig/adobe-b1-replay.mjs` can take an opt-in strict mode without changing existing tests. The alternative is a copy of the route logic inside the runner.
- Unverified: the `#offer` slot choice of the run card keeps a reserved height and the hero image as the LCP element.
