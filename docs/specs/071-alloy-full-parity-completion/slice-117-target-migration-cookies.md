---
status: in-progress
frame_review: false
dependencies: [071-105, 071-116]
last_verified: 2026-12-17
---

## Slice 071-117 — Target migration forwards the `mbox` cookies (SR-29.2)

**Goal:** With `targetMigrationEnabled: true`, make the chamber forward the Target `mbox` cookie in `meta.state.entries` and send the request to the `/ee/{hint}/` path built from `mboxEdgeCluster` (`/ee/t34/`), as stock Alloy does. Row SR-29.2 only.

**Plain summary.** `targetMigrationEnabled` tells Alloy to carry the old Target cookies (`mbox`, `mboxEdgeCluster`) into its first request. Airlock only ever shows the chamber a short list of cookies, and these two were not on it, so the option set a flag but sent no cookies. This slice adds the two names to that list only when the page turns the option on. Without the option nothing changes.

**Decision record.** Tier A for SR-29.2 only: OD-7 (`owner-decision-c51-batch4-approval.md`, sha256 `17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb`) for `adapters/eds/martech.js`, `adapters/eds/chamber-config.js`, `connectors/alloy/chamber-config.js` and `connectors/alloy/connector.js`; the OD-7 extension (`owner-decision-07117-od7-extension.md`, sha256 `28e6dd8af017e0c27fcf57f21058a32a3b4598a7f3e3b38fb27294944b5b43fb`) adds the `bootAlloy` cookie seeding in `adapters/eds/index.js`, only for the `targetMigrationEnabled === true` seeding of those two cookies. Rows owned by a differential item count only on the 071-56 replay conditions (OD-3 (b)). The evidence is the existing held-request recording `test/fixtures/adobe-capture/local-recording-071-105.json` (0 outbound); no new recording.

The cookie grant is the narrowest that works: only when the page sets `targetMigrationEnabled: true`, only the names `mbox` and `mboxEdgeCluster`, each tagged with the `personalization` purpose. `cookieGrantNarrowing` still narrows it.

### Acceptance criteria

1. **Forwarded.** With `targetMigrationEnabled: true` and an `mbox` cookie on the page, the first request's `meta.state.entries` is `[{ key: "mbox", value }]` on both arms, and its path is `/ee/t34/v1/interact` when `mboxEdgeCluster` is `34`.
2. **Option on, no cookies.** With the option on and no Target cookies, both arms send the same `meta.target` and no `state.entries`.
3. **Option off.** With the option off and the cookies present, neither arm forwards them (`meta.target` absent, no entries). The paths differ and the divergence is pinned and disclosed: stock still honours an existing `mboxEdgeCluster` hint and sends `/ee/t34/v1/interact`, while the chamber is granted no cookie and sends `/ee/v1/interact`.
4. **Narrow grant.** The default cookie grant (`ALLOY_COOKIE_NAMES`, the manifest and the seed filter) is unchanged when the option is absent or false; when on, exactly `mbox` and `mboxEdgeCluster` are added, with the `personalization` purpose, and nothing else.
5. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound. The acceptance map, gap register, status, spec, README and CHANGELOG count SR-29.2 consistently (108 of 304).
6. **Fresh review.** The head carries `Jig-Spec: 071-117`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-117-target-migration-cookies.test.js` and a unit test for the grant helpers): RED against the current behaviour, GREEN after the change. The 071-105 pin of the divergence is retired and replaced by the converged assertions.
