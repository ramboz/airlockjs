# 071-95 live capture run record

Tombstone: the one granted run is spent (`started.marker` written, plus the shared marker outside the worktree; this file makes the runner refuse any further `--run`). Authority: owner record `owner-decision-c40-batch1.md` sha256 `633a5df28fb410c3c3eabf725aca898b3a9112e789950c6ea87c0c44f707d43e` (`q2_boot_pending_row=new_run`: ONE live run, no retries, scoped to SR-12.5) and owner record `owner-decision-07192-run-with-poc-env.md` sha256 `c9b1a4b08bcc650c41b2d377334032aa5315b0644982226c48b90b8d40fbc115` (credentials handling). No credential value appears here.

Probe reviews: v1 sha256 `0317bb4bc36842831a6b259c8359937bb4e0a2028702a9a61bed72a0cd28eda8` FAIL (suspend is a no-op when pending-booted with no consent cookie, so the scenario did not discriminate); v2 sha256 `092fc3febae7f7441bd6a65ffba1df371f3265b32f25408f675133d93e897de2` PASS, run authorized at `ee38e1640b91e2836641fe74433d2a734b552290` (pre-squash commit, not on the branch; the probe blob 9ae05e73 is unchanged at ea00f12e) with no probe edits before the run.

## `.env` copy (a single `cp`, key presence only)

Source `/Users/ramboz/Projects/misc/airlock/.env`, destination `<worktree>/.env` (git-ignored; deleted right after use, deletion confirmed).

| Key presence (count of lines) | Outcome |
|---|---|
| `ALLOY_ORG_ID` 1, `ALLOY_DATASTREAM_ID` 1, `ALLOY_ORG_ID_2` 0 | Preflight ok (`problems: []`), then the one run below. `.env` deleted. |

## Command and timing

`AIRLOCK_ALLOY_BUNDLE=/Users/ramboz/Projects/misc/airlock/.worktrees/curly-telegram/rig/out/b1/alloy-2.31.1.min.js AIRLOCK_OFFLINE=1 node --env-file=.env probes/alloy-live-capture-95.mjs --run`

Start 2026-12-15T15:26:02Z, end 2026-12-15T15:26:08Z, exit code 1 (runner guard violation and the probe's gitleaks FINDINGS; see the notes). One run, no retries or reruns. Alloy internal retries are acknowledged.

## Outcome

Scenario `95-pending-in-flight`: ok, all steps resolved, no timeouts, `matched_setup_findings: []`. 7 requests seen, 4 outbound, 3 Adobe requests in phase 2, 1 failed request. Recorded in order: `alloy.js` GET, `privacy/set-consent` A (general in, awaited), `privacy/set-consent` B (different hash, un-awaited), `interact` issued while B was in flight. Both arms are booted `defaultConsent: "pending"` with a warm identity cookie.

Notes:
- 1 guard violation: the demdex `/ee/or2/v1/interact` attempt, blocked locally by the runner guard (it allows demdex only under `/ee/v1/`), then Alloy's edge fallback (the same pattern as 071-92).
- gitleaks FINDINGS on `staged/` are `eventToken` values inside Adobe's own responses (opaque display tokens, as in 071-92). The derived fixture `test/fixtures/adobe-capture/071-95-pending-in-flight.json` (2 tokens redacted, 4 requests, source sha256 `a18d56af91a8524f9f8cf51a6c8c960833a68df783d8ec033558190dd886a72a`) is gitleaks clean.
- `raw/` and `staged/` stay git-ignored and uncommitted.

## Row mapping (strictly by recorded evidence)

| Row | Status | Evidence or reason |
|---|---|---|
| SR-12.5 | accepted by the offline replay `test/adobe-071-95-pending-boot-replay.test.js` (reviewed; review commit 49197fbd374cb295be8a27799aeaf46ca0e5ce86) | Both arms booted pending; the interact leaves only after the second set-consent response and the request order is equal; a `suspend(){}` bundle mutant leaks the interact and the order check flags it. |
