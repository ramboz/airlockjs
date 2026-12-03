---
status: RECONCILED
dependencies: [064-15]
last_verified: 2026-12-03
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
- AC1: an observation is `{id, live:{file,sha256}, attestation?}` (the original pointer format was superseded in Revisions 3 and 4). The live file is a hash-pinned `airlock.adobe-capture` document from the owner's live run; C-03 is compared whole-wire against its retained fixture, fact rows need an attestation (see Revision 4). No tolerance. Drift exits 2.
- AC2: the live-only rows inside v1.0 (A-11, A-13, DS-12, DS-02 by status or `live-only` label; `gap` rows excluded) take one observation each. A duplicate is refused. A row with no observation is `unchecked`, the verdict is `incomplete` (exit 3), and it is never a match or a pass.
- DS-02 (downstream reporting) is a nonblocking follow-up under ADR-0039 point 6: reported, including a mismatch, never failed.
- The verdict is never a full-inventory result. The drift tolerance and refresh cadence stay open (ADR-0061); no automatic refresh was added.
- The check consumes observations. Making them (including the deployed query, result, safe DOM and one native display journey) is the owner's live run; no live observation is recorded here.

### Revision 2 (2026-12-03)

Fresh compliance review of a80bb220 returned needs-changes (3 High: no fixture/capture adapter, null evidence passing, DS-02 drift blocking). Fixed with a witnessed red (13 failing) then green in this revision. The prior review artifact is preserved in `reviews/`.

### Revision 3 (2026-12-03)

Re-review of 43fd5f7a returned needs-changes (1 High: caller-chosen pointers let a retained fixture serve as its own live evidence, clearing A-11/A-13/DS-12 via `/manifest/vendor`). Fixed with a witnessed red (15 of 20 failing) then green. An observation is now `{id, live:{file, sha256}}`; the compared request and fields come from a code-owned per-row contract (`ROW_EVIDENCE`). The live file must be hash-pinned, outside the retained corpus, not byte-identical to any fixture, the same capture state but a distinct recording, with non-null contract fields. No contract is shipped for A-11, A-13 or DS-12 (no retained fixture holds that behavior), so they cannot be checked and the verdict stays `incomplete` until real row-specific evidence and a contract exist. One C-03 contract (sendEvent status) exercises the drift path. No live captures were produced.

### Revision 4 (2026-12-03)

Third compliance review (d6102e1d) returned needs-changes: A-11/A-13/DS-12 had no shipped checker, and the C-03 method/status contract matched when payload or response changed. Changes: C-03 now reuses the governed whole-wire `compareToBaseline` (fixture s3-base, POST `/ee/v1/interact`; any method/status/url/header/body difference is drift; no new masks or tolerance). A-11, A-13, DS-12 and DS-02 are shipped fixtureless fact rows: each needs a supporting live capture (proxy only, labelled as such) AND a provenance-bound owner attestation `{source, fact, value, attested_by, attested_at, artifact_sha256}` whose hash equals the live capture. Missing attestation stays unchecked; `value:false` is drift (DS-02 follow-up drift). Test-injected contracts were removed; tests use the shipped paths. Hash, null, distinct-recording and fixture-copy protections are kept. No live captures exist; the journey cannot cover these rows by proxy.

### Revision 5 (2026-12-03)

Round-4 compliance (800c98b2) found reporting defects: the comparator's incomparable results were discarded and the evidence basis was not disclosed. The result and CLI now carry an `evidence` entry per matched row: `machine-compared` (comparison summary, `no drift among comparable fields`, unknown incomparable field count, paths/counts only) or `owner-attested` (attester, time, capture hash, labelled proxy-only support).

### Revision 6 (2026-12-03)

Round-5 compliance (f40cbb83): the machine-compared evidence statement said "no drift" even when the comparison drifted. It now says "DRIFT detected" with the comparison summary on a failing comparison; unknown-field and provenance reporting are unchanged. Regressions cover the returned shape and the CLI.

### Revision 7 (2026-12-03)

Craft review (d1a18fbe) found the nested `comparison.note` from `summarize()` still said "drift: none" on a drifting comparison. The evidence now carries a drift-aware note (`DRIFT detected ...` vs `drift: none among comparable fields ...`); counts, unknown fields and the absence of raw values are unchanged, and governed masks/identity policy are untouched. Regressions assert the serialized result and CLI never embed "drift: none" for a failing comparison.

### Deviation log (after reconciliation)

Original ACs are unchanged above. Deviations from the first implementation:
- The observation format moved from `{fixture:{file,pointer}, live:{file,sha256,pointer}}` to `{id, live:{file,sha256}, attestation?}` (Revisions 2-4) because caller-chosen pointers let a fixture serve as its own live evidence.
- C-03 is compared whole-wire with the governed `compareToBaseline` rather than by value equality; A-11, A-13, DS-12 and DS-02 are fixtureless fact rows that need a hash-bound owner attestation plus a supporting capture (proxy only). Matches report their evidence basis (machine-compared or owner-attested), unknown incomparable field counts and a drift-aware note (Revisions 5-7).
- Revisions 2-4 were functional corrections: accepted evidence (hash-pinned live file outside the corpus, no fixture-as-live, null and truncated bodies refused), shipped row checkers for A-11/A-13/DS-12/DS-02, the attestation requirement, and the whole-wire comparison for C-03. Revisions 5-7 only fixed reporting of those results (evidence basis, unknown counts, drift-aware statement and note). Across all revisions no tolerance, cadence, automatic refresh or full-inventory claim was added.
- Not done: no live capture or owner attestation exists, so every fact row is unchecked (verdict `incomplete`) until the owner's live run supplies them. The deployed native journey is separate work in progress and is not claimed here.

### Reconciliation sweep

Slice boundary: the 8 files changed since the base d20e4a2d (`git diff --name-only d20e4a2d..HEAD`). Inherited branch history before d20e4a2d is out of scope.
- `rig/adobe-release-check.mjs` (implementation): updated, the deliverable; no-op for further drift surfaces.
- `test/adobe-release-check.test.js` (30 tests): updated, covers the ACs and the review-round regressions.
- `docs/specs/064-adobe-parity-inventory/reviews/slice-16-compliance.md` and `slice-16-craft.md`: updated, hold the final c6ee6c08 PASS verdicts; earlier needs-changes verdicts are kept in git history.
- `docs/specs/064-adobe-parity-inventory/reviews/slice-16-reconciliation.md`: updated, holds the recorded reconciliation verdict (currently the needs-changes verdict; superseded in place by the follow-up verdict).
- `docs/specs/README.md`: updated, regenerated by `status-board`; `check-board` clean.
- `package.json`: updated, `release-check:adobe` script (`--release` mandatory).
- Deliberate exclusions: `compare.mjs`, `rig/adobe-compat-rows.mjs` and the `s3-base` fixture are unmodified (reused, not changed); no adapters, vendor code, live captures or attestations.
- Slice record (this file): updated (stale observation format corrected, revisions and this log added).
- `docs/architecture.md`, `docs/conventions.md`: no-op (no module boundary, public contract or rule changed; the rig script is internal).
- ADRs (0039, 0061): no-op (drift tolerance and cadence stay the open ADR-0061 policy; no new decision made).
- `CHANGELOG.md`, `docs/inbox.md`, `docs/decisions/lightweight-decisions.md`: no-op (no release claim; nothing triaged or decided).
- Leanness: no over-build found; the code-owned fact table and a single comparator reuse are the minimum for the ACs.
- Memory and status board: board regenerated; memory-sync deferred to after RECONCILED (no new domain terms).
