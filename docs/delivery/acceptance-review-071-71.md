# Per-ID acceptance review (071-71)

Review date: 2026-12-14

> Confirmed: written by the slice author and passed by a fresh independent Opus review. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 5 rows accepted by [slice 071-71](../specs/071-alloy-full-parity-completion/slice-71-sink-request-batch-1.md) (10 rows tried). Each row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares the two requests.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `7703267062e2a2c7e80af4aea0e8810b4b7228bf`; run record: [run-record-071-71.md](offline-replay-evidence/run-record-071-71.md); sink ledger: `offline-replay-evidence/sink-ledger-071-71.json` (23 received, 23 served, 0 refused).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-04.2 | PASS | "071-71 SR-04.2 ..." | `sendEvent` `data` is on the request as `events[0].data`, equal to the stock request's, and the two bodies differ only in generated fields. |
| SR-04.3 | PASS | "071-71 SR-04.3 ..." | `sendEvent` `type` is `events[0].xdm.eventType`, equal to the stock request's; bodies equal apart from generated fields. |
| SR-12.3 | PASS | "071-71 SR-12.3 ..." | every `setConsent` `identityMap` entry passed is in the consent request's `identityMap` for both stock and chamber, and the two consent bodies are equal. |
| SR-30.5 | PASS | "071-71 SR-30.5 ..." | with `context: ["web", "highEntropyUserAgentHints"]` both requests carry `xdm.environment.browserDetails.userAgentClientHints`, equal, and the bodies are equal; with `["web"]` neither carries it. |
| SR-30.8 | PASS | "071-71 SR-30.8 ..." | with `context: ["web"]` neither request carries the device, environment or placeContext data, both carry `xdm.web`, and the bodies are equal. |

Rows tried and kept open: SR-04.4 (partial: stock sends `xdm.eventMergeId`, the chamber does not; option not forwarded), SR-30.6 (partial: on the recorded s1-referrer fixture, with `web` and `oneTimeAnalyticsReferrer` both listed both requests carry the same referrer; with only `oneTimeAnalyticsReferrer` stock still sends it and the chamber does not, `stock-shim.js:32-34`), SR-41.6 (partial: with `adobe_authoring_enabled` in the page URL both requests send `query.personalization.enabled: false`, but the logged warning and the absence of personalization work are not asserted), S-04.3 (partial: with a stale stored consent hash and no cookies stock sends the consent again, the chamber sends none), SR-25.1 (no recorded non-default edge host for the sink to serve), SR-04.4's `mergeId` is the only option not forwarded.

Points for the reviewer: the only drop-out at batch start is SR-04.4 (option not forwarded, ADR-0073 line 124, no product change); SR-30.5, SR-30.6 and SR-41.6 were first dropped wrongly and are now run with both arms; only SR-30.5 passes, SR-30.6 and SR-41.6 stay open with the gaps named above. SR-30.8 asserts absence of the left-out groups on both sides; check the "whole clause" reading.

Count: **48 of 304** accepted; 151 open, 105 de-scoped (48 of 199 in scope); release closeout blockers 3 and 4 remain open.

**Review record.** Fresh independent Opus reviews (`opus-fresh-reviewer`), files `review-07171-v1.md` to `review-07171-v5.md` in the coordinator's session files:
- v1 FAIL, sha256 `f5f03daed82fee5dc7c475b49147ad3874a2613af40537654aeab714074e6d2e` (SR-30.5, SR-30.6, SR-41.6 wrongly dropped; status history rewritten; a wrong sum).
- v2 FAIL, sha256 `4ea0333bb42f947dab20434faffc5d0841cbbb082b6fe29538389731eb12ee35` (SR-30.6 and SR-41.6 had to stay open with named gaps; counts).
- v3 FAIL, sha256 `ed4384d4902baae7465138db4195dd28abc3903d7d892b24fd9f3623dd74d23a` (slice summary and outcome wording, in-scope counts).
- v4 FAIL, sha256 `fd94f0b09a681e3ac81eac16591600341a475857a8a156bd83696d1950cfa907` (product-change count, open-in-scope history).
- v5 PASS on content, sha256 `7d2b44f0580bc5565e7b09b66e5992e5ce9235b64c21796ca971cd1385bf7f33`: no content findings; it failed only on commit trailers (a blank line hid `Jig-Spec`), fixed by a message-only rewrite that left every tree identical.

The `Jig-Review: pass tree:7185fa12ae68739ef50e458749ca11f8245e925f opus-fresh-reviewer covers:071-71` trailer is on the commit with that tree.

Three Tier A rows need a product change (SR-04.4, SR-30.6, S-04.3). That is exactly at the ADR-0073 limit, not over it.
