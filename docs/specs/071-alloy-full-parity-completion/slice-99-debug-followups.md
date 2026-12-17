---
status: in-progress
frame_review: false
dependencies: [071-85]
last_verified: 2026-12-16
---

## Slice 071-99 — Debug follow-ups: the authoring-mode warning and setDebug persistence

**Goal:** Try the two rows that 071-85's debug relay made reachable: SR-41.6 (in authoring mode a warning is logged, `query.personalization.enabled:false` is sent and no personalization work runs) and S-06 (`setDebug` persists the debug flag to session storage). Stock Alloy 2.31.1 on the main thread and the real chamber are compared in real Chromium through the ADR-0073 sink. A row that differs from stock stays open, pinned by a test.

**Plain summary.** 071-71 matched only the request half of SR-41.6. With debug logging on, stock logs "Rendering is disabled for authoring mode." and renders no proposition; this slice compares those on both arms. For S-06, `setDebug` true and false are called on both arms and the page's session-storage debug key is read back. No product code changes (no Tier A), no live run and no new recording.

**Decision record.** [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (sink), [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) D1 (debug file setting, `setDebug`). Rows and sink use per the batch plan, section 071-99, and the owner's "start_free = yes".

### Acceptance criteria

1. **SR-41.6.** With `adobe_authoring_enabled` in the page URL and debug on in the chamber file, the stock and chamber requests (recorded sink body of 071-71) both send `query.personalization.enabled:false` and agree on the whole body; both page consoles log the authoring warning; neither arm returns or renders a proposition. Without the URL parameter neither logs it.
2. **S-06.** `setDebug` true then false: the page's session-storage debug key after each call equals stock's (instance name normalised), the chamber writing it back through the storage grant.
3. **No divergence forced.** If an arm differs, the row stays open and a test pins the difference; any change to shipped behavior is Tier A and is reported, not made.
4. **Evidence.** The guarded offline run is regenerated as the last non-docs commit, 0 outbound, the 103-failure set equal by id. Counts rise only by rows accepted. Result: run at `b94645968b1eef131b00d0537e42fd2b556d1621`, tree `5a7ee10cf9fbee5260eb0f8d262033728d8bfe7f`, 329 passed / 103 failed / 44 skipped, failure set equal by id, sink 4 received / 4 served / 0 refused; there are no non-docs commits after the run (the 071-56 checker test and its helper, `41b41928`, are an ancestor of the run commit; the only later commits are `61afa18e` (evidence) and `a92caf3e` (docs)); see [run-record-071-99.md](../../delivery/offline-replay-evidence/run-record-071-99.md). Both rows pass with no divergence: 95 of 304 accepted (104 open in scope), review commit `PENDING-REVIEW-COMMIT`.
5. **Fresh review.** The coordinator records `Jig-Review` and flips the slice to `done`.
