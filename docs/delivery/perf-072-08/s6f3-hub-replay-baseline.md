# S6f f-3: hub-ON offline replay baseline (D2)

Status: recorded baseline, not a pass bar. Flag-off stays the bar: 442 passed / 138 failed / 1 skipped, 0 per-test diffs (`docs/delivery/offline-replay-evidence/`).

## What this is

`AIRLOCK_REPLAY_HUB=1 AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/offline-replay-run.mjs` runs the same 55 replay files with every real-Chromium boot going through the hub session: a stand-in prestart `claim` hands the hub worker (built from `core/hub.worker.js`) and the rig chamber to `startHubSession`, then `bootAlloy` adopts them. The recorded scenarios and edge answers are untouched. Evidence lands in `docs/delivery/offline-replay-evidence-hub/` (same format, own directory; flag-off evidence is never overwritten).

Result: **323 passed / 248 failed / 10 skipped** (581 tests). Against flag-off: 110 tests that passed now fail, 9 that passed are now skipped, none went the other way. The hub tests are the only ones that change; 138 flag-off failures are the same ones (they need live or private input).

## Rig changes the mode needs (rig only, no product change)

- The hub-ON page has no `consentHold:false` equivalent: the hub always gates on its vector. When a test sets `consentHold:false` and no `consent`, the stand-in sends an all-granted vector so egress is not held for a reason the flag-off test did not have.
- The rig chamber's own `rig-observed` tee does not reach the page (the chamber's port is the hub's). In hub mode `observed` is the pump's fetch, the network record. Tests that read `observed` now see requests that left the seal; a request held at the seal is no longer visible there.
- The hub worker bundle is registered as a static product file in the offline guard (by hash, like the adapter and chamber).

## Intended difference classes (N1)

1. Request order. `interact` can reach the network before `set-consent` because the loader's consent no longer waits for core. Examples: `b3-commands`, `071-62` ("interact", "set-consent" order).
2. Earlier timing. Requests start earlier than in the flag-off run.
3. Consent respected. Nothing egresses that the vector does not grant; a denied vector holds at the seal in both modes.

## Failure clusters (first failure per file, not individually triaged)

These are grouped from each file's first failure message. Triage is unfinished; f-4 must either fix a hub gap or classify the test before the kill-criterion verdict.

| Cluster | Files | Likely cause |
|---|---|---|
| Rig commands and chamber hooks that read the chamber's replies directly (`rig:calls`, `rig-spy`, getIdentity commands, `__responses`) | `b2-egress`, `h1-host-command`, `071-119`, `071-120`, `071-122`, `071-85`, `071-97` | Harness observation point (the chamber's messages go to the hub). Likely not a product difference. |
| Request order and set-consent shape | `b3-commands`, `071-62`, `071-93`, `071-125`, `b5-martech` | Intended class 1, plus the `setConsent` error in `071-125` that needs a look. |
| Cookies and identity state not visible on the page afterwards (AMCV, kndctr, cluster, org cookie names) | `071-61`, `071-64`, `071-98`, `071-115`, `071-121`, `071-113` | Possible real hub gap (cookie jar write-back) or harness. Needs triage first in f-4. |
| Empty or short request lists | `071-66`, `071-72`, `071-74`, `071-99`, `071-114`, `b4`, `b6` | Mixed: observation point and held-at-seal visibility. |
| Skipped | `071-63` (9) | A skip precondition the hub boot does not meet. |
| Alloy errors surfaced differently | `071-109`, `071-73`, `071-90`, `071-110`, `071-86`, `071-87`, `071-100`, `071-105` | Not yet looked at. |

## What this does not claim

It does not show the hub path equals flag-off. 110 tests still differ and the clusters above are guesses from first-failure text. The baseline exists so f-4 can show these numbers go down without any flag-off change, and so a regression in the hub path is visible as a per-test diff.
