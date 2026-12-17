# Per-ID acceptance review (071-117)

> DRAFT: no independent review yet (review commit PENDING-REVIEW-COMMIT); written by the slice author.

Review date: 2026-12-17

Per-ID review of the 1 row accepted by [slice 071-117](../specs/071-alloy-full-parity-completion/slice-117-target-migration-cookies.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-117.md](offline-replay-evidence/run-record-071-117.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-29.2 | PASS | "071-117 SR-29.2 with the option on and the cookies present, both arms forward the mbox cookie and use the t34 path" | on the 071-105 local recording, with `targetMigrationEnabled` on and an `mbox` cookie present, the stock arm and the chamber both send `meta.state.entries` `[{key:"mbox",value}]` and the path `/ee/t34/v1/interact`; with no cookies both send the same `meta.target` and no entries; with the option off neither forwards the cookies, but their paths differ (stock still honours an existing `mboxEdgeCluster` hint and sends `/ee/t34/v1/interact`; the chamber is granted no cookie then and sends `/ee/v1/interact`; pinned and disclosed, outside the row's on-case claim); and a site's `cookieGrantNarrowing` removes them |

Product change (Tier A, owner decision OD-7 and its two extensions): the cookie grant helpers in `connectors/alloy/connector.js` (the default grant is returned by reference unless the option is `true`; exactly `mbox` and `mboxEdgeCluster`, purpose `personalization`), the option carried through `adapters/eds/chamber-config.js`, `connectors/alloy/chamber-config.js` and `adapters/eds/martech.js`, the gated seeding in `adapters/eds/index.js` (including carrying the option into the chamber config clone), and one ceiling entry `https://adobedc.demdex.net/ee/{hint}/v1/interact` (owner-decision-07117-demdex-ceiling.md). Superseded test: the SR-29.2 pin in 071-105 retired.

Count: **108 of 304** accepted; 91 open, 105 de-scoped (108 of 199 in scope); release closeout blockers 3 and 4 remain open.
