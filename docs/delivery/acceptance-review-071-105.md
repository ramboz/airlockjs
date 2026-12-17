# Per-ID acceptance review (071-105)

Review date: 2026-12-16

> Draft: written by the slice author; no independent review yet. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 1 row accepted by [slice 071-105](../specs/071-alloy-full-parity-completion/slice-105-personalization-options.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-105.md](offline-replay-evidence/run-record-071-105.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-06 | PASS | "071-105 SR-06 ..." | the recorded s1-base interact response body is applied through `applyResponse` on stock and on the chamber, no request is made, and both arms end with the same identity (ECID), the same cookies and the same returned decisions. |

Question for the reviewer (SR-06, ADR-0073): the body fed to `applyResponse` is **Adobe-sent recorded bytes**: the `/v1/interact` response already stored in `test/fixtures/adobe-capture/s1-base.json` (the `/v1/interact` request's `response_body`), read by the test and handed to both arms. No response is served, invented or fetched, and `applyResponse` makes no network request. If the reviewer rules that this does not count as recorded under ADR-0073, SR-06 stays open and the row must go back to open.

Points for the reviewer: SR-29.1 and SR-29.2 are deliberately not accepted, both pinned open in `test/adobe-071-105-personalization-options.test.js` against the zero-outbound held-request recording `test/fixtures/adobe-capture/local-recording-071-105.json` (owner decision OD-4 = (a)). SR-29.1: with `renderDecisions` true both arms hold the `alloy-prehiding` style in head while the request is pending, and with the option unset neither has it; but for an event with `renderDecisions` false or unset stock adds no style and the chamber applies it at boot. SR-29.2: `meta.target.migration` matches, but stock also forwards the `mbox` cookie in `meta.state.entries` and the `mboxEdgeCluster` in the URL path (`/ee/t34/`) and the chamber sends neither. No product change was made; both are Tier A questions.

Count: **100 of 304** accepted; 99 open, 105 de-scoped (100 of 199 in scope); release closeout blockers 3 and 4 remain open.
