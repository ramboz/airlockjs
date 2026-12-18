---
status: ready
frame_review: false
dependencies: [071-124, 071-72]
last_verified: 2026-12-17
---

## Slice 071-125 — S-04.4 fixture derivation and replay of both arms

**Plain summary.** Slice 071-124 captured the one live run (stock, consent pending, `setConsent` Adobe 2.0 then Adobe 1.0). This slice turns the staged capture into one redacted fixture and replays it offline through the local sink on stock Alloy 2.31.1 and on the real chamber. Row S-04.4 ("a consent hash is written for each `standard.version` key") flips only if both arms write both hash keys after a successful `setConsent`.

**Main tradeoff.** The evidence is two separate `setConsent` calls (two requests), not one mixed array, as chosen in the capture plan.

### Acceptance criteria

1. **Derive probe.** `probes/derive-071-124-fixtures.mjs` is offline, reads one staged file and writes `test/fixtures/adobe-capture/071-124-two-consent-standards.json`: org label mapped to the harness org id, event tokens (if any) placeholdered, the two consent-hash values kept. No request is made. Redaction is proven with the probe leak check and `gitleaks`.
2. **Replay, both arms.** Stock Alloy 2.31.1 (booted `defaultConsent: "pending"`) and the real chamber (`consentHold: null`) each issue `setConsent` Adobe 2.0 then Adobe 1.0 against one sink serving only the derived fixture. Per arm: the first call goes to `/ee/v1/privacy/set-consent`; the second follows the cluster path `/ee/or2/v1/privacy/set-consent` after the served `state:store` (the deferred chamber cluster-path check); `no-recorded-match` is 0.
3. **Hash keys.** Per arm, after success the `standard.version` hash keys in localStorage are `{Adobe.2.0}` after the first call, then `{Adobe.1.0, Adobe.2.0}`, with the recorded hash values.
4. **Row.** S-04.4 flips to accepted only if both arms pass AC2 and AC3; otherwise it stays open and the slice reports `stuck`.
5. **Run.** `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 npx vitest run test/adobe-071-125-two-consent-standards-replay.test.js --config vitest.offline.config.js`. No live traffic.

### Outcome

First pass: AC2 held on both arms, AC3 on stock only. The chamber's storage grant (`connectors/alloy/connector.js` `alloyStorageGrant`) named only `consentHashes.Adobe.2.0`, so the seal dropped the Adobe 1.0 write-back (`storage-scope` diagnostic); the first commits pinned that gap and S-04.4 stayed open.

The owner granted OD-C57-7 (Tier A, decision file `owner-decision-c57-ext-ods.md`, sha256 `1c783f6a32eea5008924846ee2b1e958a6d6aef4a5a8ee623a1975c4332a9851`) for exactly one change: add the stock key `com.adobe.alloy.<org>.consentHashes.Adobe.1.0` to `alloyStorageGrant`, beside Adobe.2.0. No other standard (TCF) is granted. With it both arms write `{Adobe.2.0}` then `{Adobe.1.0, Adobe.2.0}` with the recorded hashes and the chamber drops nothing. **S-04.4 flips to accepted (113 of 304)**, review commit PENDING-REVIEW-COMMIT. The review then found that persisting the hash stalls a returning visitor's identical Adobe 1.0-only `setConsent` (ADR-0070 point 7). The owner granted OD-C57-8 (Tier A, within 071-125 only, decision file `owner-decision-c57-od8.md`, sha256 `3307f38aefc2a215559cc97f9d4e4137ad25c076634415419aef12db5545a92c`): at boot the EDS adapter seeds its in-memory hash copy from the saved consent-hash keys (only with stock's identity and consent cookies present). A returning-visitor replay test pins that the repeat sends no request and events stay released; ADR-0070 carries a dated amendment. Review v2 then found the seed trusts chamber-writable storage; the owner granted OD-C57-9 (Tier A, option b, within 071-125 only, decision file `owner-decision-c57-od9.md`, sha256 `e71f9faab0702ac7bd61cdee24ae4e539e4f9a4bfe9cf68b2d92827e1e48d59b`): an Adobe 1.0 `general: "out"` always reaches the seal even when a planted matching hash is stored (pinned by a planted-hash replay test; repeated grants may still skip the request). Review v3 (B3) found the refusal-only denylist still failed open on mixed calls, so the seed is an allowlist: a stored hash skips a call only when every entry is an explicit grant (Adobe 1.0 `general: "in"`, Adobe 2.0 with every `val` "y"); any other entry (refusal, pending, other standard) adopts nothing for that call and the whole call goes to the seal (pinned by the mixed-call and pending replay tests). A refusal that is not sent leaves the seal pending with events held, which is fail-safe, not denied. Accepted divergence: the seed's cookie gate matches the identity and consent cookies with a simple `;`-split regex, which does not replicate stock's full cookie parsing; a malformed cookie can only make the seed apply less often or skip a repeat that the allowlist already limits to explicit grants. The seed also requires stock's `general` consent entry. Guarded evidence run: [run-record-071-125.md](../../delivery/offline-replay-evidence/run-record-071-125.md).
