---
status: ready
dependencies: [072-01]
last_verified:
---

## Slice 072-04 — OpTel variant switch and checkpoint assertion

**Goal:** The demo can run OpTel through airlock `bootHelixRum` (default) or stock `sampleRUM` (behind a flag), and a test asserts the checkpoints each variant sends.

**Acceptance Criteria:**

1. **Variant switch.** A documented flag (the testbed's `?rum=airlock` pattern is the starting point) selects the variant. Default is airlock `bootHelixRum`; the flag selects stock `sampleRUM`. In airlock mode stock egress is neutralized so no hit is sent twice.
2. **Airlock checkpoints.** Hermetic real-Chromium test: `top`, `error` and `cwv` reach only `ot.aem.live`, sampling is minted on the main thread, and an explicit `measurement` purpose deny holds at the seal.
3. **Stock checkpoints.** Same page with the flag: stock `sampleRUM` sends its checkpoints, including enhancer experiment checkpoints, and the martech library's `sampleRUM` bridge still works.
4. **Known loss stated.** The README names what the airlock variant drops (enhancer interaction and lifecycle checkpoints, spec 030 bounds) and that the live `ot.aem.live` wire shape stays unchecked until a grant.
5. **No new allowlist.** The connector's own ceiling is the only egress for OpTel.

**Check command:** `npm test -- test/adobe-072-optel.test.js` and `bash oracle.sh`.
