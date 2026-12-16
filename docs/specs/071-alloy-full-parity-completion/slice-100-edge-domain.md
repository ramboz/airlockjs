---
status: done
frame_review: false
dependencies: [071-87]
last_verified: 2026-12-16
---

## Slice 071-100 — a custom edgeDomain is the request host

**Goal:** Close acceptance row SR-25.1 (`edgeDomain` is the request host) with one zero-outbound local stock recording of a request held and never answered, following the 071-87 SR-25.2 method. No runtime change: `edgeDomain` is already forwarded, vetted and added to the egress ceiling.

**Plain summary.** Before this slice no recorded request went to a non-default host, so the row had no evidence. Now stock Alloy 2.31.1 is run in real Chromium with `edgeDomain: "edge.example.test"`; its interact request is held by the recording route and never answered, so nothing leaves the machine and no response is invented. The test compares only the request URL host on stock and on the chamber.

**Decision record.** Owner decision OD-1 = yes (a): one zero-outbound local recording for 071-100 (SR-25.1) only (owner decision OD-1 = yes (a), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a). [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) for the egress ceiling. No Tier A change, no live run.

### Acceptance criteria

1. **Recording.** `rig/adobe-local-recording.mjs` slice `071-100` records stock for a default and a custom `edgeDomain`, and holds one interact request to `edge.example.test` that is never answered, into `test/fixtures/adobe-capture/local-recording-071-100.json` (zero outbound, no `response` field).
2. **SR-25.1, request host only.** With `edgeDomain: "edge.example.test"` (with `thirdPartyCookiesEnabled: false`, as stock otherwise sends its first request to adobedc.demdex.net) every Edge request on stock and on the chamber goes to that host, none to `edge.adobedc.net`, and the two arms ask for the same URL path; the host equals the recorded stock request host. The chamber's `getLibraryInfo` configs carry the value.
3. **Nothing invented.** No capture fixture holds a response for an `edge.example.test` request.
4. **Evidence.** The guarded offline run (`AIRLOCK_OFFLINE=1`) is regenerated as the last non-docs commit, failure set equal to the base by test id, 0 outbound. Acceptance map, status, gap register, spec, README and CHANGELOG count 79 of 304 accepted (120 open in scope). The row cites the review commit `eb8aa69f85ea7f293e71dabd1f2da3de5492dae5`; content reviews v1 FAIL (fixed) 29753fbe…, v2 PASS ff626608…, v3 PASS 115381b2….
5. **Fresh review.** The head carries `Jig-Spec: 071-100`; the coordinator records `Jig-Review` and flips the slice to `done`.
