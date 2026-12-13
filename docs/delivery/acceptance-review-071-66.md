# Per-ID acceptance review (071-66)

Review date: PENDING

> DRAFT: written by the slice author; the independent Opus review is pending. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 4 rows accepted by [slice 071-66](../specs/071-alloy-full-parity-completion/slice-66-h4-replay-batch.md) (9 rows tried), each replayed through Airlock in real Chromium against committed recorded stock captures only (`test/fixtures/adobe-capture/`); no new recording and no network. Every fulfilled body is a recorded body at its recorded URL.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `93a02b61905b35bcdd34191228eea56d8082b286` (second guarded run; the first at `7ef132f7` is superseded); run record: [run-record-071-66.md](offline-replay-evidence/run-record-071-66.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-01 | PASS | "071-66 SR-01 ..." | `configure` resolves in the chamber and every key of the recorded stock `getLibraryInfo` configs (all but the function-valued `onBeforeEventSend`) has the same value in Airlock's effective configs; the recording keeps only effective configs, so the one non-default input, `clickCollectionEnabled: false`, is taken from the recording and passed at boot. |
| SR-10.3 | PASS | "071-66 SR-10.3 ..." | `getIdentity` with no options returns an identity holding the ECID namespace only, the same key set and result as the recorded stock answer, though the wire asked the Edge for ECID and CORE. |
| SR-28.4 | PASS | "071-66 SR-28.4 ..." | with `thirdPartyCookiesEnabled: false` the identity query fetches `["ECID"]`, equal to the recorded stock arm (`s10-base`); the default fetches `["ECID","CORE"]`, equal to the recorded default (`s6-in`). |
| SR-41.1 | PASS | "071-66 SR-41.1 ..." | with `renderDecisions: true` every returned proposition is render-attempted, the proposition ids equal the recorded ones, and the display notification carries `decisioning.propositionDisplay` for them as recorded. |

Rows tried and kept open: SR-12.5 (no-replay-assertion: the test boots with the consent hold on and the recorded `s6-in` order is an initial pending-queue flush, not `consent.suspend` while `setConsent` is in flight; no recording starts at consent in and sends in the in-flight window; reopened by the first review), S-12.4 (partial: a beacon send resolves under 1.5 s with an empty result before the delayed recorded 204 is served, but that 204 is still relayed as one response, so "no response is processed" is not shown; reopened by the first review), SR-41.3 (partial: the `personalization` scopes and surfaces reach `query.personalization`, but the `applyResponse` half has no capture of its own; owner ruling B, record `owner-decision-sr413-B.md`, sha256 `0d90e77c3f7c1b927ed2911dcdf14b139133a94961ed57318585feba63116e77`: keep open, partial, no follow-up slice), S-13 (no read-back of a merged region; the beacon edge header is recorded in `s10-base` only) and SR-03.3 (merge order across components is not observable in a one-response capture).

Points for the reviewer: SR-28.4's stock-arm configuration is not recorded as such, so the `thirdPartyCookiesEnabled: false` setting is inferred from the recorded wire (an `["ECID"]` fetch against `edge.adobedc.net`); S-12.4's "immediately" half is asserted by resolving before a delayed 204; SR-01 takes `clickCollectionEnabled: false` from the recording because only effective configs are kept.

Count: **43 of 304** accepted once the review passes; 261 open; release closeout blockers 3 and 4 remain open.
