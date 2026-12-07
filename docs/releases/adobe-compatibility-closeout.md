# Adobe closeout record (2026-12-05 pair, 2026-12-07 reconciliation)

> One native-journey pair passed on 2026-12-05. This page records what that
> run shows, what it doesn't, and what still blocks the Adobe release. It is a
> historical record. It makes no parity claim, no release-readiness claim and
> adds no new build or live identity.

Release plan: [Adobe Compatibility & Adoption](adobe-compatibility.md).
Acceptance boundary: [ADR-0039](../decisions/adr-0039-airlock-boundary-acceptance.md).
Completion bar: [ADR-0061](../decisions/adr-0061-definition-of-done-vendor-compatibility.md).

## What changed in the repo

The private controller that produced the passing pair had 19 fixes the
hosted-pair harness on `vendor-adobe` didn't have. They are now here as
cherry-picks with `-x` provenance, one commit per original fix:

- journey mode (`--journey`), bounded consent + query + display
- consented stock baseline with identity-echo validation
- exact owned activity/experience/item/correlation selection from the page-wide
  response, with unrelated propositions and the SDK inputs left untouched
- native activation scope `__view__`; the disabled/proxy baseline stays custom
- literal no-display classification, with state read after the last drain on
  success and failure
- hashed DOM evidence for both arms
- keyed comparison of `meta.state.entries` (see policy below)
- passive display evidence with source-qualified notifier labels, no explicit
  harness display send

Accepted source: commit `04ef8fdac434b178d37481df12cb54eabcce620a`, tree
`4dd5b540e210c43146297ecf78c0e0c3821361b2`. The first accepted commit
(`4e0bc8b4`) was already in `vendor-adobe` and was skipped as empty. After the
other 19 applied, the guard, runner and comparator files hash to the
controller's bytes:

| File | SHA-256 |
|---|---|
| `guard.mjs` | `aafe257c523b5de588ee11fad8000fd2d6d6d288ca3a21b17ab3658af7f88b54` |
| `runner.mjs` | `222807bcd2acc1f3d5da999b914083fe5a5fb8246fa2d7c3f94c4a61a51eab4d` |
| `compare.mjs` | `db6a01d15c3ea40d8418992d9b407ed084136cbee31f172b5a6b65c8b79b5d86` |

Only the hosted-pair probe, its tests and one fixture changed. The 064-16
release-check wiring on `vendor-adobe` is untouched and stays DONE, as do
064-15 and 064-32 and Bug 008.

## The passing pair (historical)

One pair ran 2026-12-05 03:02:50Z to 03:03:00Z. Exit 0, outcome `complete`,
failures empty, settled, live evidence true. Six Adobe POSTs, three per arm
(consent, query, display), all HTTP 200, no retry.

Both arms returned the same owned Target offer: activity `3963431`,
experience `0`, item `3963431-2`, correlation `3963431:0:0`, scope `__view__`,
a `setHtml` dom-action on `#airlock-readiness-slot`. Both arms rendered a
non-empty slot whose hash equals the owned content hash,
`c65f915d72563354d19b043e5a2a9a94046733b25e7f3d9ecf03d04df38f3a6d`. Each arm
sent one display POST that referenced three propositions, exactly one of them
owned, with no errors or warnings and no explicit harness display send.

Whether the slot existed before the run: true on the stock side, unknown on the
Airlock side.

### What it was run against

- Controller: the accepted commit and tree above.
- Guard definition (pure): `22086d41a7991102fa266874c84642194ffbc60b24a5296bb5d519bbef452dcc`.
- Native describe: `e6287e551da4436a150cd2d9f13a49f82c259f253e518246d424a73774f79894`.
- SDK: official, unmodified Alloy 2.31.1, SHA-256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Deployed EDS asset `62fc2aa51ca70ea144d14b3b20f9dda1eea57c62122498adc582b787628fdf15`; native worker `765d67dbec248ca73f822c406cf4a8e0491b449f06d9bbd16108dd0fec3848b8`.
- Build record `61370b963e5a7e97be781dcebf633f242116131429de7c17c73ee358bff583d5`
  is derived. It rebinds historical asset measurements and is not a fresh
  product-build measurement.

These results stay bound to that controller and those deployed assets. They are
not rebound to the integration commits on this branch.

## Limits

- **Display origin is source-qualified.** Stock: `notificationHandler` to
  `collect` to `mergeDecisionsMeta`. Airlock product EDS: `render` to
  `notifyDisplayed` to `displayNotificationXdm`. These are source labels plus
  passive evidence, not an observed runtime stack.
- **The Airlock display marker is host-built, not SDK-stamped.** It can be
  forged, so it is evidence of the path, not a guarantee.
- No claim of byte parity across the SDK, and no claim that Adobe treats server
  array order as irrelevant.
- Airlock `mainDispatch` count 3, `booted`, and fulfilled configure/send/consent
  are scoped summary evidence. `egressConfined` doesn't prove browser-wide
  confinement.
- One owned offer, one page, one fresh profile per arm. It says nothing about
  the other 123-row parity inventory entries.

## Comparison policy

Only `meta.state.entries` is re-keyed for comparison; all other fields keep their
existing comparison rules. Entries are matched by validated governed unique keys:

- cluster and consent entries are compared strictly
- identity syntax is checked, and per-profile identity is marked incomparable
- raw ordering is retained
- malformed, duplicate, foreign or missing keys, and changed governed values,
  still fail

Identity and other incomparable fields (for example `requestId`, the
`x-adobe-edge` header) are recorded as UNKNOWN, never as equal. Masked fields
(wall-clock time, content-length, request id) are listed in the retained
comparison. The pair had no different or malformed comparable values. The
policy is part of the guard definition hash above.

## Failed and consumed histories

Four live POST histories exist and each stays separately consumed: the original
3 POSTs, renewed1 with 5, renewed2 with 6, renewed3 with 6 (the passing pair).
Earlier attempts weren't rewritten after the pass. There is no remaining live
budget. A new run needs a new owner grant.

## Offline checks on the harness

Historical runs from the private controller: RED 22 fail / 158 pass / 8 skip,
then GREEN 181 pass / 8 skip. Those describe the controller, not this branch.
The 8 skips are environment-gated and were not executed here. Each gated suite
launches headless Chromium through Playwright when its inputs exist:

- native-render (2 tests) and real-sdk (3 tests) need the vendored Alloy file in
  the repo and a sibling build directory (`AIRLOCK_D20_BUILD`) containing `eds.js`.
- production-driver (2 tests) needs a sibling POC checkout (`AIRLOCK_D20_POC`)
  with a vendored `eds.js`.
- The guard custody test (1 test) needs `AIRLOCK_REAL_CHROMIUM=1`.

None of that ran on this branch, so browser, real-SDK and production-driver
behavior isn't covered by the 181 passes.
The qualified review (addenda 91 and 92) found stale
policy identity and an incorrect "SDK-stamped" wording; 92 closed both.

## Privacy deviation

The operator's final extraction printed one fresh-profile identity cookie value
and a URL into the operator's own private tool output. Nothing was forwarded to
the coordinator or any report, and no such value is in this repo. The raw
request, response and result bodies stay in private custody (owner-only modes)
and are referenced here only by hash:

| Artifact | SHA-256 |
|---|---|
| final receipt | `5ef7b6371ba9ad696df97280e3b92082ce60d065f258e6ef38692871e3ba1fe0` |
| attribution addendum | `880eab4856f8dbd44366f88c6f46a06788d8c7ca92b5413f21d958d22235b658` |
| result | `2297aaa0c50b40358541ec73638137f61b30e6deedcab4cba7bc1a57bfe09eb9` |
| raw stock | `148ca8837aefb2905059e3010e10c4a0c8f0bdb03b89a2fd441d64589ff85b13` |
| raw airlock | `5695f6f5220a31c3e293921289c4fb47b72a67741e78108c77831667263c5ff7` |
| comparison | `9835779b2aea3ec3920ddec353adf0512c5be5c72ba035f1c5055d8b70e519be` |

## Cleanup, as observed on 2026-12-05

This is what was seen that day, not a fresh read:

- The POC was rolled back to commit `8df13bab301bcea4fcab05ea44f5eeb8e5ea63d4`
  (tree `83effb7b5a758a257007c61caa1843a312c2af0c`), a clean custom-disabled
  baseline, served disabled at 03:03:20Z.
- The Target activity was deactivated, with two independent Inactive readbacks
  at 03:03:41Z and 03:03:51Z.
- The MCP client was disconnected and the known client processes were gone. The
  owner's main Chrome, its tab and the marker were untouched. There was no
  blanket inventory of SDK browser processes.

## What still blocks the Adobe release

The advisory release-check is a heuristic. It reads all 191 board rows and
flags unrelated Meta and core no-go wording, so its raw "stop and re-shape"
text isn't a finding. Against ADR-0061 and the current 064 evidence, the real
gaps are:

1. **Incomplete 123-row parity.** 064-15 reports 51 compared-clean, 12
   differential, 20 recorded, 5 source-derived, 2 synthetic, 10 incompatible,
   7 gap, 1 live-only and 15 not claimed. It also lists seven datastream gaps
   and no S9-07/S9-08.
2. **Live-only rows need live evidence.** 064-16 is DONE, but that is tooling,
   not release acceptance. The shipped observation interface wants
   provenance-bound live captures and fact attestations for A-11, A-13 and
   DS-12. DS-02 is nonblocking. The 2026-12-05 pair is not retrofitted into
   those rows and adds no new head or build evidence.
3. **Measured-head applicability.** The B7/B8 slices and the measured
   three-arm performance record stay closed. Whether that measurement applies to
   the exact release head, and the approved release bands, are open evidence
   questions. They are not a request to redo the measurement.
4. **Source and build identity.** This branch's integration commits carry no
   built artifact. Tying the passing pair's source and assets to the release
   build is unresolved.

Not blockers, and not changed here:

- 051-09 keeps its rescope to B1/B2 plus the older positive evidence. This pair
  doesn't move it to DONE.
- 069-04 is low priority, READY, and doesn't block 069-03. It isn't assigned.
- No servo release signal exists for this release, so none was evaluated.
- Downstream Adobe reporting stays a [nonblocking follow-up](adobe-reporting-follow-up.md).
