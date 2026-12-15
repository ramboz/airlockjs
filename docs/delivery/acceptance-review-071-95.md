# Per-ID acceptance review (071-95)

Review date: 2026-12-16

> Reviewed: independent fresh review v5 (PASS, sha256 `081ad1a078b5b40fa7143df4780f240b46c156c50d90acffbe20e21e8a2bcc19`) covers content tree 14d855f100fcd4ce870607fff8c1af9f4d6c93f8; review commit `49197fbd374cb295be8a27799aeaf46ca0e5ce86`.

Reviews, in order: delta review v2 FAIL (sha256 `f076b4405af483159f266f22d828d5ea2c079ec9b35b0e9d855e415f188ad5d2`; count clause rewritten, trailer block split, gap-register entry missing; all fixed); delta review v3 PASS (`review-07195-v3.md`, sha256 `4b5f2fd77db52ef100a91bc0e01ec67a415895240f51b7c634339c1c951d640a`); rebase review v4 PASS on the 071-83 base (sha256 `3f07c0e7a12d83239d31b7b53974d3e353c597d79832dd1cf155ae6add633634`, tree 6c8273d4, superseded by the rebase onto 071-96); rebase review v5 PASS on the 071-96 base (sha256 `081ad1a078b5b40fa7143df4780f240b46c156c50d90acffbe20e21e8a2bcc19`, tree 14d855f100fcd4ce870607fff8c1af9f4d6c93f8).

Per-ID review of the 1 row accepted by [slice 071-95](../specs/071-alloy-full-parity-completion/slice-95-sr-12-5-pending-boot-live-run.md). The row replays the stock bundle and the airlock chamber in real Chromium, both served only recorded bytes by the local receiving sink ([ADR-0073](../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), from a redacted fixture derived offline from the 071-95 live capture ([run record](live-capture-95/run-record.md)). Asserted in `test/adobe-071-95-pending-boot-replay.test.js`.
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-95.md](offline-replay-evidence/run-record-071-95.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-12.5 | PASS | "071-95 SR-12.5 ..." | on both arms booted `defaultConsent` pending, a `sendEvent` issued while the second `setConsent` is in flight leaves only after its response, with equal request order; a `suspend(){}` mutant leaks and is flagged. |

Points for the reviewer: the first `setConsent` (general in, awaited) moves the state out of pending so that the suspend of the second is the only thing holding the send (Alloy 2.31.1 `consent.suspend()` is `pending()`); the chamber arm is booted `consentHold: null`, which the worker configures pending. The chamber is not run live (stock-only capture, replay of both arms).

Count: **66 of 304** accepted; 133 open, 105 de-scoped (66 of 199 in scope); release closeout blockers 3 and 4 remain open.
