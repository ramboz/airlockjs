---
status: in-progress
frame_review: false
dependencies: [071-92, 071-95, 071-124, 071-125]
last_verified: 2026-12-19
---

## Slice 071-126 — REC-3 and REC-4 live capture staging (offline, zero outbound)

**Plain summary.** Two later owner-gated live recordings need a safe, tested runner first. This slice builds it and runs it only in `--dry-run`: one probe, `probes/alloy-live-capture-126.mjs`, cloned from probe 124, with two scenarios. REC-3 (`rec3`, port 4426) sends the same `sendEvent` twice to look for audience (`activation:pull`) handles. REC-4 (`rec4`, port 4427) registers three `subscribeRulesetItems` subscribers and sends one `sendEvent` to look for a `ruleset-item` proposition. It also checks, offline, that the chamber sends the same personalization query as stock on the existing `s1-base` recording. No live request is made and no row flips.

**Main tradeoff.** The allowlist is tighter than probe 95: only `edge.adobedc.net` under `/ee/` is allowed, and every ID-sync and audience host is cap 0 and stops the run on sight. That means a run that triggers ID sync ends as `no-evidence` rather than leaking one more hop.

**Authority.** Capture plan `c57-capture-plan-ext.md` (sha256 `a5fff207…`), review v4 PASS; sections 3.3 (allowlist), 5 (redaction), 6, 7 (stop rules) and the 071-126 row of section 9.

### Acceptance criteria

1. **One probe, two scenarios.** `probes/alloy-live-capture-126.mjs` has `--preflight` (names only), `--dry-run` and `--run`, each needing `--scenario rec3|rec4`. `rec3`: port 4426, expected 2 requests, cap 6. `rec4`: port 4427, expected 1, cap 4. `--run` never passes preflight in this slice (the staging test only checks that it exits 2 before any request).
2. **Allowlist (plan 3.3).** The only non-loopback destination is `https://edge.adobedc.net/ee/…`. `*.demdex.net` (including `dpm.` and `adobedc.`), `*.everesttech.net`, `www.everestjs.net`, `*.id5-sync.com`, `*.rlcdn.com`, `*.privacymanager.io` and every other host are cap 0 and stop the run. A violation, an unplanned method+endpoint, an unplanned status (only 200 is planned), a prompt or popup, a request failure or the cap stops the run as `no-evidence`.
3. **Deviations from probe 95, each pinned by a test.** (i) No `adobedc.demdex.net` `/ee/v1/` allowance. (ii) Loopback is limited to the scenario port and `GET /` and `GET /alloy.js`; any other loopback path or port is a violation. (iii) No cluster-cookie seed and no cookie or storage seed of any kind.
4. **Planned requests.** `rec3`: `POST /ee/v1/interact`, then `POST /ee/<cluster>/v1/interact` after the first response (page name `airlock-aud-test`, sent twice). `rec4`: one `POST /ee/v1/interact` (page name `airlock-other`, `renderDecisions:false`, default personalization on, surface `web://127.0.0.1:4427/`), after three subscribers (no filter, `surfaces: []`, `schemas: []`) are registered. Both boot with `defaultConsent: "in"` and `thirdPartyCookiesEnabled: false`. The outcome is `no-evidence` when `rec3` sees no `activation:pull` or `rec4` sees no `ruleset-item`.
5. **One run per scenario.** A per-scenario shared marker (outside the worktree) and `rig/out/live-capture-126/<rec>/started.marker` are written before the first navigation; a committed `docs/delivery/live-capture-126/<rec>-run-record.md` is the tombstone. The run record is written on every path. `AIRLOCK_RETRY` and the `AIRLOCK_126_SHARED_DIR` override are refused for `--run`. Preflight also needs the owner's ready record for the scenario, the ID-sync-off record and an AAM-absent record; a missing one blocks before any request.
6. **Redaction.** `makeRedactor` and `leakFindings` are extended for the plan section 5 identifiers: audience ids, alias (the planned `airlock-c57` is kept), AAM segment, destination and region, activity, treatment, proposition, correlation and campaign ids, message content (only `airlock test` is kept), ID5, RampID, SurferID and advertiser ids, and any other UUID. A `ruleset-item` content string is parsed, redacted and re-serialised so it stays parseable and keeps its condition keys and the `airlock-rules-test`, `~type` and `~source` values. Tests use synthetic fake values only.
7. **REC-4 query parity.** On the existing `s1-base` recording, stock and the real chamber send the same event-level `query.personalization` (including the `ruleset-item` schema and surfaces), so REC-4 may run. Recorded in `test/adobe-071-126-rec4-query-parity.test.js` (real Chromium, `AIRLOCK_REAL_CHROMIUM=1`).
8. **Dry runs.** `--dry-run --scenario rec3` and `--scenario rec4` (with `AIRLOCK_OFFLINE=1` and the pinned bundle) each report 0 outbound requests, 0 guard violations, the planned simulated responses (2 and 1), a clean sequence check and gitleaks clean.
9. **Publish guard.** `git diff --cached --name-only | grep -Ei '(^|/)\.servo(/|$)|(^|/)\.env|/raw/'` prints nothing.
10. **No flips.** No acceptance-map row changes; counts stay 113 of 304. No change under `adapters/`, `connectors/`, `core/` or `drivers/`.

### Development note

Tests first (`test/adobe-071-126-live-run-staging.test.js`): RED against a missing probe, GREEN after. Findings for the later offline replay of the live arm: the sink shape class reads top-level `query.personalization`, so both arms key as `personalization:false` (equal across arms); and with `thirdPartyCookiesEnabled:false` the chamber only matches stock when the boot option is passed (otherwise `identity.fetch` is `["ECID","CORE"]` versus `["ECID"]`).

Plan correction: the plan's "sink shape `personalization:true`" (plan line 47) is wrong. Alloy 2.31.1 puts personalization at `events[0].query`, not top-level `query`, so every interact keys as `personalization:false` on both arms. Slice 071-128 must compare the event-level query directly (schemas incl. `ruleset-item`, surfaces, scopes) and boot the chamber with `thirdPartyCookiesEnabled:false`.

Redaction (review v1): the recorder stores `request_body`/`response_body` as JSON strings; the redactor now parses and walks those, and `leakFindings` also checks the unescaped text (plus event tokens). Tests pin the recorder's real shape, the `eventToken` rule, the route-level halt after a cap-0 host, the pinned bundle sha, and the worktree-marker and tombstone preflight.
