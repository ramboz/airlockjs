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

### Outcome

AC2 holds on both arms. AC3 holds on stock only: the chamber's storage grant (`connectors/alloy/connector.js` `alloyStorageGrant`) names only `consentHashes.Adobe.2.0`, so the seal drops the Adobe 1.0 write-back (`storage-scope` diagnostic) and the chamber ends with one hash key. The replay test pins this as a gap, not acceptance. **S-04.4 stays open (112 of 304).** Closing it needs a product change in the chamber's storage grant, which is outside this slice (no Tier A).
5. **Run.** `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 npx vitest run test/adobe-071-125-two-consent-standards-replay.test.js --config vitest.offline.config.js`. No live traffic.
