# 071-92 live capture run record

Tombstone: the one granted run is spent (`started.marker` written; this file makes the runner refuse any further `--run`). Authority: owner record sha256 `808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662` (one batched run, no retries) and owner record `c9b1a4b08bcc650c41b2d377334032aa5315b0644982226c48b90b8d40fbc115` (run with the recorded POC variables). No credential value appears here; key presence only.

## `.env` copies (both a single `cp`, key presence only)

Source `/Users/ramboz/Projects/misc/airlock/.env`, destination `<worktree>/.env` (git-ignored; deleted right after use, deletion confirmed).

| Copy | Key presence (count of lines) | Outcome |
|---|---|---|
| 1 (2026-12-14, before the single-org change) | `ALLOY_ORG_ID` 1, `ALLOY_DATASTREAM_ID` 1, `ALLOY_ORG_ID_2` 0, `ALLOY_DATASTREAM_ID_2` 0 | No preflight, no run: the probe then required the `_2` pair. `.env` deleted. |
| 2 (2026-12-15T04:58:04Z, after b7b4fcdd single-org mode) | same: 1, 1, 0, 0 | Preflight ok (`second_org: absent`, single-org notice), then the one run below. `.env` deleted. |

## Command and timing

`AIRLOCK_ALLOY_BUNDLE=/Users/ramboz/Projects/misc/airlock/.worktrees/curly-telegram/rig/out/b1/alloy-2.31.1.min.js AIRLOCK_OFFLINE=1 node --env-file=.env probes/alloy-live-capture-92.mjs --run`

Start 2026-12-15T04:58:08Z, end 2026-12-15T04:58:28Z, exit code 1 (from BOTH the demdex guard violations and the probe's gitleaks FINDINGS; see the notes). One run, no retries or reruns. Outbound requests 9, simulated 0, runner guard violations 2, runner gitleaks on `staged/`: `FINDINGS`.

## Outcome per scenario

| Scenario | Outcome | Steps | Adobe requests and notes |
|---|---|---|---|
| `92-or2-consent` | ok | all steps resolved, no timeouts | 4 or2 requests to `edge.adobedc.net`: interact, `privacy/set-consent`, interact (in flight), interact (stored in). The first interact tried demdex `/ee/or2/v1/interact`, which the runner guard blocked locally, so Alloy fell back to edge (owner-acknowledged internal behaviour). Edge `OR2;9`. |
| `92-second-org` | skipped | none | `no-evidence: second-org credentials not provided` |
| `92-response-handles` | ok | all steps resolved | 3 interacts, edge `OR2;9`. Handles: identity, location hint, state, `personalization:decisions` (only `default-content-item`). No `activation:pull`, no `ruleset-item`. |
| `92-edge-varying` | ok | all steps resolved | interact `VA6;7` and beacon collect (204) `VA6;7`. demdex `/ee/va6/v1/interact` blocked locally by the guard, then edge fallback. |
| `92-identity-failure` | ok | `appendIdentityToUrl` resolved with the input URL unchanged; `getIdentity` rejected after reload | 4 `identity/acquire` attempts (2 per page load, demdex and edge), all aborted locally by design. |

Notes:
- The 2 guard violations are the two demdex `/ee/<cluster>/v1/interact` attempts; the guard allows demdex only under `/ee/v1/`. They were blocked before leaving the machine. Together with the gitleaks FINDINGS below they set the exit code to 1.
- The gitleaks findings are 24 `generic-api-key` hits, all on an `eventToken` field inside Adobe's own `personalization:decisions` responses (an opaque display token, not a credential of ours); they also set the exit code to 1. The staged files are git-ignored and not committed here. The runner's own leak check (org, datastream, ECID, JWT, identity cookie) passed, since a failure would have aborted the scenario.
- `raw/` (unredacted) was deleted from the working tree and is not committed. `staged/*.json` stays git-ignored for a later promotion slice.
- The AJO code-based campaign on `web://127.0.0.1:4392/` and the AAM/RTCDP destination were not confirmed; they are not gates, and the affected rows are no-evidence.

## Row mapping (strictly by recorded evidence)

This run recorded stock Alloy only, so it changes no row status. Per `docs/delivery/acceptance-map.md`, acceptance needs an offline stock-vs-Airlock fixture replay that binds the row id plus a per-id review commit; neither exists for these rows. The acceptance map's status columns are unchanged (still 55/304 accepted per the coordinator's count, 144 open, 105 de-scoped).

| Row | Status | Evidence or reason |
|---|---|---|
| SR-12.5 | open: recorded (live stock capture 071-92), replay comparison pending | Warm profile, `defaultConsent: "in"`: `setConsent` started un-awaited and `sendEvent` issued while set-consent was in flight; `/ee/or2/v1/privacy/set-consent` (200, `OR2;9`) and the following `/ee/or2/v1/interact` recorded, both steps resolved (`setConsent:in` 2982 ms, `sendEvent:in-flight` 3054 ms). |
| SR-12.6 | open: recorded (live stock capture 071-92), replay comparison pending | The same or2 consent exchange, plus the reload that reads the stored consent cookie (phase `stored-in-beats-default-out`). |
| SR-27.2 | open: recorded (live stock capture 071-92), replay comparison pending | After a stored `in`, reload with `defaultConsent: "out"`: `sendEvent:stored-in` resolved and an `/ee/or2/v1/interact` was sent on the or2 path. |
| E-19.4 | open: recorded (live stock capture 071-92), replay comparison pending | Failed `identity/acquire` recorded (aborted attempts on both hosts), `appendIdentityToUrl` resolved with the unchanged URL, and after a fresh page load `getIdentity` rejected. |
| SR-25.4 | open: no-evidence | Second-org credentials not provided; `92-second-org` skipped. |
| SR-03.3 | open: no-evidence | Responses carry identity, location hint, state and `personalization:decisions`, but no `activation:pull`, so the merge-order criterion is unmet (no AAM/RTCDP destination). |
| SR-03.4 | open: no-evidence | No `activation:pull` handle in any response. |
| S-13 | open: no-evidence | The single `va6` cluster seed sent both the interact and the beacon to `/ee/va6/`, and both returned `VA6;7`, so the scenario could not vary the edge value as designed; a merge cannot be told from an overwrite. |
| SR-41.5 | open: no-evidence | The only decision item schema returned is `default-content-item`; no `ruleset-item` (no AJO campaign for the surface). |
