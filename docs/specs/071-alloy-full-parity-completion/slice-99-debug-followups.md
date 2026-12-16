---
status: in-progress
frame_review: false
dependencies: [071-85]
last_verified: 2026-12-16
---

## Slice 071-99 — Debug follow-ups: the authoring-mode warning and setDebug persistence

**Goal:** Try the two rows that 071-85's debug relay made reachable: SR-41.6 (in authoring mode a warning is logged, `query.personalization.enabled:false` is sent and no personalization work runs) and S-06 (`setDebug` persists the debug flag to session storage). Stock Alloy 2.31.1 on the main thread and the real chamber are compared in real Chromium through the ADR-0073 sink. A row that differs from stock stays open, pinned by a test.

**Plain summary.** 071-71 matched only the request half of SR-41.6. With debug logging on, stock logs "Rendering is disabled for authoring mode." and starts no prehiding or rendering; this slice compares those on both arms. For S-06, `setDebug` true and false are called on both arms and the page's session-storage debug key is read back. No product code changes (no Tier A), no live run and no new recording.

**Decision record.** [ADR-0073](../../decisions/adr-0073-local-receiving-sink.md) (sink), [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) D1 (debug file setting, `setDebug`). Rows and sink use per `/Users/ramboz/.copilot/session-state/61c4f42c-0968-45dc-9856-be5dbf895382/files/c45-next-batch-plan.md` section 071-99 and the owner's "start_free = yes".

### Acceptance criteria

1. **SR-41.6.** With `adobe_authoring_enabled` in the page URL and debug on in the chamber file, the stock and chamber requests (recorded sink body of 071-71) both send `query.personalization.enabled:false` and agree on the whole body; both page consoles log the authoring warning; neither arm adds a prehiding style or renders a proposition. Without the URL parameter neither logs it.
2. **S-06.** `setDebug` true then false: the page's session-storage debug key after each call equals stock's (instance name normalised), the chamber writing it back through the storage grant.
3. **No divergence forced.** If an arm differs, the row stays open and a test pins the difference; any change to shipped behavior is Tier A and is reported, not made.
4. **Evidence.** The guarded offline run is regenerated as the last non-docs commit, 0 outbound, the 103-failure set equal by id. Counts rise only by rows accepted.
5. **Fresh review.** The coordinator records `Jig-Review` and flips the slice to `done`.
