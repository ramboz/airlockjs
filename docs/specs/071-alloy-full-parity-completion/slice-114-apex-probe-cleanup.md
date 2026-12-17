---
status: in-progress
frame_review: false
dependencies: [071-56, 071-70]
last_verified: 2026-12-16
---

## Slice 071-114 — apex-domain probe cookie cleanup (S-05)

**Goal:** Stock Alloy 2.31.1 finds the cookie domain by writing `com.adobe.alloy.getTld` at each host suffix and expiring it once the jar reads it back (`utils/getApexDomain.js:36,39`). S-05 is accepted when, on the pinned stock bundle and the Airlock chamber in real Chromium, every probe write is followed by its expiry and the probe is absent from the final jar. No product change (Tier A): if the behavior diverges, S-05 stays open with a pinning test.

**Plain summary.** The register says the probe cookie is set and then removed. This slice hooks `document.cookie` writes on both arms on the real routed host, and checks each probe write is expired and nothing is left behind.

**Decision record.** Rows owned by a differential item count only on the 071-56 replay conditions (owner decision OD-3 = (b), sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`); the batch-4 list was approved by the owner (sha256 `17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb`). No new recording; the recorded Edge answer is served by the ADR-0073 local sink. No file under `adapters/`, `connectors/`, `core/` or `drivers/` changes.

### Acceptance criteria

1. **Hook.** `rig/adobe-cookie-probe-hook.mjs` provides an init script that records every `document.cookie` write before any other script runs.
2. **S-05 cleanup.** On s1-base and s2-base, on both arms, the probe is written, every probe write is expired at its own scope (Domain or host-only) unless the browser refused it (a Domain that is a proper suffix of the settled apex, such as the public suffix `aem.page`), and no probe cookie is in the final jar.
3. **Scope divergence pinned.** On s1-base the surviving cookies have the same names, but stock writes them with the apex Domain and the chamber host-only (as 071-98 pinned). Not claimed by S-05; pinned by a passing test as a Tier A question.
4. **Divergence rule.** The write sequences differ (main-thread probe versus chamber write-back). Only cleanup is claimed.
5. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound.
6. **Counts.** Docs add only this slice's entries and every count list totals the acceptance map.
7. **Fresh review.** The head carries `Jig-Spec: 071-114`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-114-apex-probe.test.js`): RED while the hook helper is missing, then GREEN once it exists.
