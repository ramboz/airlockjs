---
status: ready
frame_review: false
dependencies: [071-92, 071-95]
last_verified: 2026-12-17
---

## Slice 071-124 — S-04.4 live capture staging (REC-2: two consent standards in one session)

**Plain summary.** Row S-04.4 ("a consent hash is written for each `standard.version` key") has only the Adobe 2.0 key recorded. This slice prepares one live recording of stock Alloy 2.31.1 booted consent pending: `setConsent` Adobe 2.0, then Adobe 1.0. Phase 1 builds and dry-proves the probe (`probes/alloy-live-capture-124.mjs`, cloned from 95) with tests first. Phase 2 is the single `--run`, only after the coordinator's explicit `RUN GO`. No row flips here; the derive, replay and acceptance are slice 071-125.

**Main tradeoff.** Two separate `setConsent` calls (2 expected requests, cap 6) instead of one mixed array: a mixed array cannot be proven accepted by the live datastream offline, and a rejection would burn the one run.

**Authority.** Capture plan `c57-capture-plan.md` (sha256 `85b0622e1d34dc1a97194c5974908bb3773fad037cebaf2af65b4bec5b0cc74f`), review v3 PASS; owner decisions C56 (live recording) and `owner-decision-c57-capture-env-config.md` (org and datastream values loaded only by `node --env-file=<main checkout .env> probes/alloy-live-capture-124.mjs --run`; the file is never opened, read, copied or printed).

### Acceptance criteria

1. **One-run probe.** `probes/alloy-live-capture-124.mjs` has `--preflight` (names only), `--dry-run` (zero outbound, synthetic local responses, never evidence) and `--run`. One scenario `124-two-consent-standards`, row S-04.4 only. Loopback port 4424. The run is spent once the shared marker (coordinator session folder, written by `--run` only) or `rig/out/live-capture-124/started.marker` exists or a `run-record.*` is committed under `docs/delivery/live-capture-124/`.
2. **Hosts.** Live allowlist: `edge.adobedc.net` under `/ee/` only, https. No demdex (`thirdPartyCookiesEnabled: false`); any demdex attempt is a guard violation.
3. **Hard cap 6** (`MAX_REQUESTS`), expected 2, no retries (`AIRLOCK_RETRY` refused).
4. **Stop on violation.** A guard violation, an unplanned method+endpoint (whatever its status), a planned pair with an unplanned status, a credential/login prompt or the cap stops the run: further Adobe requests are aborted and the outcome is `no-evidence`. A stopped run is still spent: markers are written before the first navigation and `run-record.json` is still written; the committed `run-record.md` is the tombstone.
5. **Scenario.** Fresh context. `configure` with `defaultConsent: "pending"`, `thirdPartyCookiesEnabled: false`; `setConsent` Adobe 2.0 `{ collect: { val: "y" } }`; `setConsent` Adobe 1.0 `{ general: "in" }`. After each call the probe reads the consent-hash localStorage key NAMES (never values, never in the run log). A 4xx on step 2 ends the scenario as `no-evidence`.
6. **Sequence check.** From the probe's own timing, the run counts only when the Edge host saw exactly two `POST .../privacy/set-consent`, in order, and nothing else (review v3 #4).
7. **Redaction.** Same `makeRedactor`/`leakFindings` and gitleaks-on-`staged/` discipline as 92/95. Raw only under git-ignored `rig/out/live-capture-124/raw/`. The run log and report carry consent-hash key names only; the redacted staged fixture carries the names and the (non-identifying) hash values in `storage_after.local_storage` through the same redactor walk (review v3 #3 option a).
8. **Credentials.** Env names only (`ALLOY_ORG_ID`, `ALLOY_DATASTREAM_ID`); values never printed.
9. **Dry-run checklist.** `--dry-run` with `AIRLOCK_OFFLINE=1` and the pinned bundle: 0 outbound, 0 violations, gitleaks clean, exactly two set-consent in order; and the set-consent origin+pathname check, proven purely on an existing recording whose first response sets a cluster (the sink `matchKey` follows the cluster path). The real-Chromium chamber arm is checked in 071-125, not here. `--run` refuses the `AIRLOCK_124_SHARED_MARKER` override (dry-run may use it).
10. **No flips.** No acceptance-map row changes; counts stay 112 of 304.

### Development note

Tests first (`test/adobe-071-124-live-run-staging.test.js`): RED against a missing probe, GREEN after. No change under `adapters/`, `connectors/`, `core/` or `drivers/`.

### Run outcome

The one live run is done: 2 outbound `POST edge.adobedc.net` set-consent requests (Adobe 2.0, then Adobe 1.0), both 200, 0 violations. The redacted staged capture is kept (uncommitted) for 071-125; no row flips. See [`docs/delivery/live-capture-124/run-record.md`](../../delivery/live-capture-124/run-record.md).
