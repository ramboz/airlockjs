# Per-ID acceptance review (071-99)

Review date: 2026-12-16

> Draft: written by the slice author; no independent review yet. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 2 rows tried by [slice 071-99](../specs/071-alloy-full-parity-completion/slice-99-debug-followups.md). Both rows replay the stock bundle and the airlock chamber in real Chromium and compare the two arms; requests are served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)). No product change, no new recording.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-99.md](offline-replay-evidence/run-record-071-99.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-41.6 | PASS | "071-99 SR-41.6 ..." | with `adobe_authoring_enabled` in the page URL and debug on, both arms log one "Rendering is disabled for authoring mode." line, send `query.personalization = {enabled:false}` with equal request bodies, and return no proposition although the sink served the same recorded response (two propositions) as to the plain control, where both arms return two; without the URL parameter neither arm logs it. |
| S-06 | PASS | "071-99 S-06 ..." | after `setDebug(true)` the page's `instance.<name>.debug` session-storage key is present and equal on both arms, and after `setDebug(false)` it is equal again. |

Points for the reviewer: "no personalization work runs" is shown by the absent propositions (the same recorded response gives two without the URL parameter) plus the equal request body; the prehiding style is not claimed, as neither arm sets one in the recorded config, not by a call count. The chamber result of the SR-41.6 `sendEvent` adds `decisions: []`, the known result-shape difference pinned by 071-83 E-16, and is asserted explicitly.

Count: **95 of 304** accepted once reviewed; 104 open, 105 de-scoped (95 of 199 in scope); release closeout blockers 3 and 4 remain open.

The RED at `aeaccc3c` was result-shape calibration of the new test (the slice has no product change), not a row failure. The review-v1 fix replaced the style assertion, which could not fail because neither arm sets `prehidingStyle`, with a plain-control pair (same URL without the parameter, two propositions on both arms) beside the authoring pair, which returns none.

The authoring pair sends `renderDecisions: true`; the plain control does not, because with it on the control would send display notifications the recorded response set does not hold and the sink would refuse them. The control only shows that the same recorded response yields two propositions on both arms without the URL parameter, so the difference in calls is deliberate and does not change what the authoring pair asserts.
