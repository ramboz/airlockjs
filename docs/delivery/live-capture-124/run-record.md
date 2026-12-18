# 071-124 live capture run record

Tombstone: the one granted run is spent (`started.marker` written, plus the shared marker outside the worktree; this file makes the runner refuse any further `--run`). Authority: coordinator `RUN GO` for head `dc75390f6665d5fa554033d5b75a1e4905236138` after pre-run review PASS (`review-07124-prerun-v1.md`, sha256 prefix `cc24107b`), under capture plan `c57-capture-plan.md` sha256 prefix `85b0622e`. No credential value appears here.

## Command and timing

`AIRLOCK_ALLOY_BUNDLE=/Users/ramboz/Projects/misc/airlock/.worktrees/curly-telegram/rig/out/b1/alloy-2.31.1.min.js AIRLOCK_OFFLINE=1 node --env-file=/Users/ramboz/Projects/misc/airlock/.env probes/alloy-live-capture-124.mjs --run`

Start 2026-12-18T00:29:18Z, end 2026-12-18T00:29:21Z, exit code 0. One run, no retries or reruns.

## Outcome

Scenario `124-two-consent-standards` (row S-04.4, stock arm, `defaultConsent: pending`, `thirdPartyCookiesEnabled: false`): ok, no stop, 0 guard violations, 0 sequence findings, no step timeouts or mismatches. 3 requests seen: the loopback `alloy.js` GET and 2 outbound Adobe requests, both `POST edge.adobedc.net` `privacy/set-consent`: Adobe 2.0 first on `/ee/v1/`, then Adobe 1.0 on the cluster path `/ee/or2/v1/`. Both returned 200 with `x-adobe-edge: OR2;9`. Each response carries handle types `identity:result`, `locationHint:result`, `consent:preferences`, `state:store`; no top-level `warnings` and no top-level `errors`. 0 failed requests; no demdex request.

Consent-hash storage key names (names only): after Adobe 2.0 one key (`Adobe.2.0`); after Adobe 1.0 two keys (`Adobe.1.0`, `Adobe.2.0`).

## Redaction and guards

Probe leak check clean, gitleaks clean on `staged/`, extra grep list clean (no `eyJ`, no non-redacted identity cookie value, no non-harness org id; the 38-digit runs are placeholder values; the two non-placeholder UUIDs are Adobe-generated `requestId` values, as already present in committed 95 fixtures). `raw/` deleted and confirmed. `staged/` and the markers stay git-ignored and uncommitted.

## Row mapping

No acceptance-map row flips in 071-124; the derived fixture and any flip belong to 071-125.
