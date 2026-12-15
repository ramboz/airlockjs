---
status: done
frame_review: false
dependencies: [071-58, 071-63, 071-65, 071-72, 071-73]
last_verified: 2026-12-15
---

## Slice 071-92 — Live capture staging (the one batched run, staged and then run once)

**Plain summary.** The owner granted one batched live capture run, with no retries. This slice builds and proves the runner; the one run then happened (2026-12-15 04:58Z, see `docs/delivery/live-capture-92/run-record.md`) and changed no row status. A dry run against local synthetic responses shows every scenario is wired and that zero requests leave the machine. The live run was made once with a git-ignored `.env` the owner placed.

**Main tradeoff.** One attempt means a setup or infrastructure hiccup can waste the grant. The runner therefore checks everything it can before the first request, keeps the raw capture even when redaction fails, and refuses a second run.

**Authority.** Owner decision record (kept outside the repo), sha256 `808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662`, item 4: exactly one batched live capture run, no retries. No network call to Adobe is made by this slice.

### Acceptance criteria

1. **Runner and guards.** `probes/alloy-live-capture-92.mjs` drives the five scenarios against loopback port 4392 with the guards in "Guards" (demdex only under `/ee/v1/`, edge only under `/ee/`, the 80-request cap, `AIRLOCK_RETRY` refused, the one-run marker and tombstone). The guards are verified by code reading at `probes/alloy-live-capture-92.mjs:28-29,55-56,100-104,349,411`, not by tests. `test/adobe-071-92-live-capture-staging.test.js` covers row coverage, names-only preflight, single-org mode, redaction and step outcomes (13 of 13 pass).
2. **Zero-outbound dry run.** `--dry-run` against local synthetic responses wires every scenario and sends no request off the machine.
3. **Single-org mode, test first.** With both `_2` keys absent, preflight passes with a notice, `92-second-org` is skipped and SR-25.4 is recorded as `no-evidence: second-org credentials not provided`; with only one `_2` key set, preflight fails. Pinned by tests in the same test file.
4. **Exactly one run.** The runner was run once with `--run` (2026-12-15 04:58:08Z to 04:58:28Z, no retries or reruns). The owner's `.env` was copied once for it and deleted right after, with deletion confirmed; no `.env` value is printed or committed.
5. **Redacted record, no raw and no `.env`.** `docs/delivery/live-capture-92/run-record.md` records the per-scenario outcomes and key presence only; `raw/` was deleted from the working tree and neither `raw/`, `staged/` nor a `.env` is committed. gitleaks on the commits is clean.
6. **Tombstone.** The committed `run-record.*` under `docs/delivery/live-capture-92/` makes the runner refuse any further `--run`.
7. **No row status change.** This run recorded stock Alloy only, so no row is accepted. SR-12.5, SR-12.6, SR-27.2 and E-19.4 are `open: recorded (live stock capture 071-92), replay comparison pending`; SR-25.4, SR-03.3, SR-03.4, SR-41.5 and S-13 are `open: no-evidence`. The acceptance map is unchanged.
8. **Review.** The head carries `Jig-Spec: 071-92`; the coordinator's independent review records `Jig-Review`; the slice flips to `done` at stamp time.

### What each row needs, and the scenario that records it

Source: `docs/delivery/acceptance-map.md` rows and the 071-72 and 071-73 findings. Scenario ids are the staged file names.

| Row | Why it is open | Scenario | Expected recorded artifact |
|---|---|---|---|
| SR-12.5 | The consent hold cannot be told from the identity-cookie hold on a fresh profile; isolating it needs an identity cookie, which moves traffic to the or2 path. | `92-or2-consent`, phase `consent-in-flight` | A warm-identity profile (cluster cookie `or2`, identity cookie present) configured with `defaultConsent: "in"`; `setConsent` is started without awaiting and a `sendEvent` is issued while set-consent is in flight, then both are awaited: `/ee/or2/v1/privacy/set-consent` and `/ee/or2/v1/interact` with step times. No `pending` default and no pending-queue flush (that confound sank 071-66). |
| SR-12.6 | The queue-empty cookie re-read has no servable replay: no or2 consent exchange is recorded. | `92-or2-consent`, phases `consent-in-flight` and `stored-in-beats-default-out` | The same or2 consent exchange, plus the reload that reads the stored consent cookie. |
| SR-27.2 | The direction "stored in beats default out" needs an or2 consent exchange. | `92-or2-consent`, phase `stored-in-beats-default-out` | After a stored `in`, a reload with `defaultConsent: "out"` and a `sendEvent`: the interact request is sent (or not) on the or2 path. |
| SR-25.4 | Cookie names derive from `orgId` (`@` becomes `_`); only one org is recorded. | `92-second-org` | A fresh and a returning profile under the second org: `state:store` keys and `storage_after` cookies named `kndctr_<org B>_…`. |
| SR-03.3 | No recorded response carries several component handles in one response. | `92-response-handles` | Several component contributions in one response, `activation:pull` together with `personalization:decisions` (plus the always-present identity, location hint and state handles), so merge order is observable. |
| SR-03.4 | No recording carries an `activation:pull` handle. | `92-response-handles` | An interact response with `activation:pull`, and the page-visible `destinations` result. |
| S-13 | Every recorded `x-adobe-edge` is `OR2;9`; a merge cannot be told from an overwrite. | `92-edge-varying` | A beacon (`documentUnloading`) and an interact on a profile seeded with cluster `va6`, with differing `x-adobe-edge` values. |
| SR-41.5 | No response carries a context-keyed ruleset. | `92-response-handles` | A `personalization:decisions` handle with a `ruleset-item`, after a call with `personalization.decisionContext`, on the fixed page surface `web://127.0.0.1:4392/` (see prerequisites). |
| E-19.4 | No `identity/acquire` failure is recorded. | `92-identity-failure` | A recorded failed `identity/acquire` (the runner aborts that one request locally, so the failure is recorded without an Adobe response), then `appendIdentityToUrl` (called first; it resolves with `{url}` unchanged) and, after a fresh page load, `getIdentity` (rejects). The pinned 2.31.1 bundle never settles `appendIdentityToUrl` when it follows a failed `getIdentity`, so the order is deliberate; any `StepTimeout` fails the scenario in the dry run and in the run record. |

Some rows depend on what the datastream returns (`activation:pull`, a `ruleset-item`, differing edge values). The run record lists the handle types and `x-adobe-edge` values actually observed per scenario, so the coordinator can see which rows the run covered. A row the datastream could not produce stays open; nothing here changes a row status.

### Prerequisites the owner must confirm before the run

- **SR-41.5 surface.** The capture page is served on the fixed port `4392`, so its surface is `web://127.0.0.1:4392/`. A code-based AJO campaign for exactly that surface, with a context-keyed rule on `decisionContext.airlock092 = "ruleset-probe"`, must exist and be live on the datastream's org.
- **SR-03.4 / SR-03.3 destination.** The datastream must have an AAM or RTCDP destination enabled that can emit `activation:pull`; without it the run cannot record that handle and the rows stay open.
- **Local tooling.** `node_modules` is a symlink to the shared install (`ln -s $AIRLOCK_NM node_modules`), Playwright Chromium is installed (`npx playwright install chromium`), and `gitleaks` is on the PATH. Preflight checks all three before the marker is written.
- **Port 4392 free** on loopback.

### The command (owner, after placing the `.env`)

The `.env` is the git-ignored file at the worktree root (`<worktree>/.env`), loaded only by Node's `--env-file=.env` flag. The runner never opens or prints it. From a clean, committed worktree:

```
AIRLOCK_ALLOY_BUNDLE=/Users/ramboz/Projects/misc/airlock/.worktrees/curly-telegram/rig/out/b1/alloy-2.31.1.min.js AIRLOCK_OFFLINE=1 node --env-file=.env probes/alloy-live-capture-92.mjs --run
```

Env var **names** required in `.env` (the runner checks presence only and prints names, never values):

- `ALLOY_ORG_ID`, `ALLOY_DATASTREAM_ID`: the primary org and datastream.
- `ALLOY_ORG_ID_2`, `ALLOY_DATASTREAM_ID_2`: a second org and a datastream under it (SR-25.4). Optional as a pair: with both absent the runner is in single-org mode (preflight passes with a notice, `92-second-org` is skipped and its run-record entry carries `no-evidence: second-org credentials not provided` for SR-25.4); with only one of the two set, preflight fails.
- Optional, scrubbed from output when set: `AIRLOCK_WITHHELD_ANALYTICS_SUITE`, `AIRLOCK_WITHHELD_TARGET_PROPERTY`, `AIRLOCK_WITHHELD_TARGET_ENVIRONMENT`.

`node probes/alloy-live-capture-92.mjs --preflight` checks only the names, with no network.

### What the run writes (all under git-ignored `rig/out/live-capture-92/`)

- `started.marker`: created immediately before the first navigation (after env, bundle, tooling and tree checks); its presence makes any later `--run` refuse.
- `raw/<scenario>.json`: the unredacted capture, kept so a failed redaction does not lose the single run. Never commit it.
- `staged/<scenario>.json`: redacted recordings in the existing `airlock.adobe-capture` fixture format, five files. The coordinator reviews them, then copies them into `test/fixtures/adobe-capture/` in a later slice.
- `run-record.json`: per scenario the rows, request count, hosts, handle types, `x-adobe-edge` values, failed requests, step outcomes and timeouts, a `request_analysis` (below); plus the outbound count, guard violations and the gitleaks result. No values.

### Retries Alloy makes on its own (owner acknowledgement)

The runner adds no retries, but stock Alloy has its own: it retries 429/502/503/504 honouring `Retry-After`, and it can fall back from `adobedc.demdex.net` to `edge.adobedc.net`. Each of these counts as a real outbound request. The run record's `request_analysis` per scenario counts every Adobe request by host, flags any repeated request (same method, path and body), lists retry-class statuses with their `Retry-After`, and flags a demdex-to-edge fallback; `owner_must_acknowledge` lists scenarios where any of these happened. The owner must acknowledge them against the one-run grant. The `92-identity-failure` scenario repeats `identity/acquire` by design (it reloads the page and the runner aborts each attempt locally).

### After the run (coordinator)

1. Commit a redacted run record (071-58 precedent: `evidence-58/item-N-run-record.md`) with the rows and what was observed; once it is committed under `docs/delivery/live-capture-92/run-record.*`, the runner's tombstone check refuses any further `--run` even if the git-ignored marker is gone.
2. Promote `staged/*.json` into `test/fixtures/adobe-capture/` in a later slice.
3. Delete `rig/out/live-capture-92/raw/` (unredacted).

### Guards

- **One run.** `wx` marker plus the preflight refusal, and a tombstone: a committed `docs/delivery/live-capture-92/run-record.*` also blocks; there is no retry loop, `AIRLOCK_RETRY` blocks the run, a step times out and is recorded, never repeated, and a scenario that errors is not rerun.
- **Preflight, no network.** Blocks on missing env names, a missing or non-pinned bundle (sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`), a dirty tree, a non-ignored output dir, a missing `playwright` import, Chromium executable or `gitleaks` binary, an equal second org, or an existing marker.
- **Egress.** Loopback plus `edge.adobedc.net/ee/*` and `adobedc.demdex.net/ee/v1/*` only, over https. Node `fetch`, `http` and `https` are wrapped before anything loads; the page uses a catch-all route and a `--host-resolver-rules` block on every other host; a 80-request cap applies.

### Redaction checks

Run inside the runner before each staged file is written; they print only pass or fail:

1. Org ids (`@` and `_` forms), datastream ids and optional withheld ids replaced by labels (`REDACTEDORGA`, `REDACTEDORGB`, `00000000-0000-4000-8000-0000000000a1`/`a2`).
2. 38-digit ECIDs mapped to stable fake digits; identity cookie values replaced (including `state:store`, `storage_*` and `cookie` headers); JWTs and non-loopback IPs replaced.
3. `finishFixture` runs the manifest check and the fixture credential scan (064-04).
4. A leak check over the serialized text: no secret value, no org shape, no ECID shape, no JWT, no identity cookie value.
5. `gitleaks dir` over `staged/`, reported as clean or findings.

### Dry run (zero outbound)

```
AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node probes/alloy-live-capture-92.mjs --dry-run
```

Runs the same scenarios and redaction against synthetic local Edge responses (labelled, never evidence), writes to `rig/out/live-capture-92-dry/`, and fails unless the outbound count is 0, there are no guard violations and responses were simulated. It uses placeholder org and datastream ids and needs no `.env`. Test: `test/adobe-071-92-live-capture-staging.test.js` (row coverage, names-only preflight, redaction).

### Not in this slice

No product code, no row status change, no fixture committed. The one live request run is recorded in `docs/delivery/live-capture-92/run-record.md`.

### Review record

Review commit `b67e3e923863e1507371de007268d3ef419c3607` (`Jig-Review: pass tree:e32ce5e56b55d8a4b2eef606f2bc29142d7f50cc`). Fresh Opus review sha256 values: single-org change `2876f25de81bb8a6994a7d15f61b64b9beab5632411a8340f7f30310989566bc`; run record v1 `2c27a1a1e5cd0eb4dcb9723fcd5c8154d320047d8c547478009e11f010ea2f86`, v2 `f0f0186c7fa557ce80484a49cff3d39b171d6b7ff9d0eec32bdf2d8fbb35d8ee`, v3 `e28eba5c8537bb7566d3b1049458b9a183d1ce1a6a4aeb54e2b331c0895b89e3`, v4 `bf7bfb54bfcefa757d874ab9d2fd15ac16efe181a6187d97a3318945405d7334`, v5 (PASS) `be2e722d4c4a9670385e4d6cb86b648bcc9fec995c12e923aa4aad430c765f9e`. Totals unchanged: 55 accepted, 144 open, 105 de-scoped.
