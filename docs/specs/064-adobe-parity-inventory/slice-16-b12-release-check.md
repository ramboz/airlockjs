---
status: IN_PROGRESS
dependencies: [064-15]
last_verified:
claimed_by: adobe-swarm-integration
---

## Slice 064-16 — B8: release check wiring

**Goal:** Wire the release check: fixtures against live behavior and the live-only rows (ADR-0061 point 1).

**DoR:**
- ✅ B7 done.

**Acceptance Criteria:**

1. The release check compares fixtures with live behavior and reports drift (kill criterion 5).
2. Live-only rows are checked once at the release check.

**DoD:**
- Tests, lint and servo gate pass.

**Anti-horizontal-phasing check:** Vertical: one runnable release check end to end.

### Implementation (2026-12-03)

- `rig/adobe-release-check.mjs` (run with `npm run release-check:adobe -- <observations.json>`; the `--release` flag is mandatory) and `test/adobe-release-check.test.js`.
- AC1: an observation is `{id, fixture:{file,pointer}, live:{file,sha256,pointer}}`. The fixture file must be one of the row's retained corpus fixtures; the live file is a hash-pinned `airlock.adobe-capture` document from the owner's live run. Both values are read from those files, must resolve and be non-null (an unknown value is refused, never a match), then are deeply equal or it is drift. No tolerance. Drift exits 2.
- AC2: the live-only rows inside v1.0 (A-11, A-13, DS-12, DS-02 by status or `live-only` label; `gap` rows excluded) take one observation each. A duplicate is refused. A row with no observation is `unchecked`, the verdict is `incomplete` (exit 3), and it is never a match or a pass.
- DS-02 (downstream reporting) is a nonblocking follow-up under ADR-0039 point 6: reported, including a mismatch, never failed.
- The verdict is never a full-inventory result. The drift tolerance and refresh cadence stay open (ADR-0061); no automatic refresh was added.
- The check consumes observations. Making them (including the deployed query, result, safe DOM and one native display journey) is the owner's live run; no live observation is recorded here.

### Revision 2 (2026-12-03)

Fresh compliance review of a80bb220 returned needs-changes (3 High: no fixture/capture adapter, null evidence passing, DS-02 drift blocking). Fixed with a witnessed red (13 failing) then green in this revision. The prior review artifact is preserved in `reviews/`.

### Revision 3 (2026-12-03)

Re-review of 43fd5f7a returned needs-changes (1 High: caller-chosen pointers let a retained fixture serve as its own live evidence, clearing A-11/A-13/DS-12 via `/manifest/vendor`). Fixed with a witnessed red (15 of 20 failing) then green. An observation is now `{id, live:{file, sha256}}`; the compared request and fields come from a code-owned per-row contract (`ROW_EVIDENCE`). The live file must be hash-pinned, outside the retained corpus, not byte-identical to any fixture, the same capture state but a distinct recording, with non-null contract fields. No contract is shipped for A-11, A-13 or DS-12 (no retained fixture holds that behavior), so they cannot be checked and the verdict stays `incomplete` until real row-specific evidence and a contract exist. One C-03 contract (sendEvent status) exercises the drift path. No live captures were produced.
