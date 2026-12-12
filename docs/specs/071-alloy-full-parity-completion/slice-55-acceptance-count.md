---
status: ready
frame_review: false
dependencies: [071-01, 071-53, 071-54]
last_verified: 2026-12-11
---

## Slice 071-55 — acceptance count: map the 304 required outcomes to reviewed evidence

**Goal:** (Status: ready; base `86ea0f577879f8e31e9cb1dd161da30cb49955cc` on `vendor-adobe`.) Owner mandate: "Acceptance-count pass. Map the 304 required behaviors from the 071-01 register to published, reviewed evidence. Produce a real accepted/required count. Live-only rows and media/push/streaming stay required and open, not silently accepted."

**Plain summary.** The register says "0 of 304 accepted" because two closeout blockers were never resolved: blocker 3 (applicability on the measured head) and blocker 4 (source/build identity). This slice writes down one acceptance rule that resolves both blockers for a defined class of evidence, then gives every one of the 304 active IDs exactly one disposition: accepted (with the slice, test file, test name and review commit) or open (with a reason). The register header and the status scorecard then carry the real count. A test keeps the map, the register and the scorecard from drifting apart.

**Main tradeoff.** A strict rule gives a low, honest count; a loose rule gives a flattering one. We pick strict: when evidence cannot honestly satisfy both blockers, the ID stays open and says why. The denominator does not change.

### The acceptance rule (resolves blockers 3 and 4)

An active ID is **accepted** only when all five hold:

1. **Delivered by a reviewed slice.** A done slice (`status: done` in its slice file, and its row done in `spec.md`) delivers the behavior, and a commit on the head's history carries `Jig-Review: pass ... covers:<slice>`. The map cites that commit.
2. **Applicable on the measured head (blocker 3).** The evidence is a named test in a file that exists at head `86ea0f577879f8e31e9cb1dd161da30cb49955cc` and passes there in the SDK-free vitest run. Evidence bound to an earlier source commit (such as the `04ef8fda` inventory) counts only through a test that runs on this head; the old binding alone never counts.
3. **Identity (blocker 4).** The expected value the test asserts is anchored to the pinned Alloy 2.31.1 source (the slice cites the alloy-core path and line for the verdict) or to a recorded real-tag capture fixture of that pinned build. The map names the anchor. A test that only asserts what our own code does, with no pinned anchor, is not identity evidence.
4. **One behavior, named.** The named test asserts the specific outcome in the register row (not a neighbor, not a family). When one test covers one part of a multi-part row, the row is `partial` and stays open.
5. **Not excluded.** The row is not live-only, not media/push/conversation/streaming, and not differential-only, synthetic-only or source-derived-only evidence.

**What this rule does not do.** It does not run the real SDK, does not use a live grant, and does not treat a compared-clean or differential result as acceptance. Identity is therefore "pinned source or recorded capture of the pinned build", not "a build we ran". Where a class of evidence cannot meet rules 2 and 3 together, its IDs stay open and the reason is recorded in the map.

### Disposition categories

One per ID. `accepted`, or open with exactly one reason:

- `live-only` — needs a live grant: SR-38, SR-39, SR-40 (items A-13, A-11, DS-12). A-11, A-13 and DS-12 are items, not IDs; these are their outcomes.
- `media` / `push` / `conversation` / `streaming` — the four feature families (MED-01, PUSH-01, CONV-01, STRM-01). Required and open; "incompatible" is a current-build fact, not an exclusion.
- `no-evidence` — no test at the head asserts the behavior.
- `partial` — a test covers part of the row.
- `unanchored` — a test exists but is not anchored to pinned source or a recorded capture (rule 3 fails), or is differential/synthetic/source-derived only.
- `residual` — covered by a recorded residual or an accepted-intentional deviation that the owner did not close.

### Artifact format

`docs/delivery/acceptance-map.md`: a header, the rule (linked here), tally lines, and one markdown table with a row per active ID:

`| ID | Disposition | Category | Slice | Test file | Test name | Review commit | Anchor / reason |`

`Disposition` is `accepted` or `open`. Accepted rows fill Slice, Test file, Test name, Review commit and Anchor. Open rows fill Category and the reason, and leave the evidence columns `-` (a `partial` row may cite the partial test in the reason). The tally lines read `Accepted: N of 304` and `Open: M of 304`.

### Acceptance criteria

1. **AC1 (R55-1).** Every active register ID (the 304: SR 206, E 66, S 32) appears exactly once in the map, and no other ID appears.
2. **AC2 (R55-2).** No retired or folded ID (the 49) appears.
3. **AC3 (R55-3).** Every accepted row cites a test file that exists and a test name that appears in that file as an `it`/`test` title.
4. **AC4 (R55-4).** Every cited slice is `done` in its slice file and its `spec.md` row, and every accepted row's review commit exists with `Jig-Review: pass` covering that slice (checked when the git objects are present).
5. **AC5 (R55-5).** SR-38, SR-39, SR-40 and every media/push/conversation/streaming ID are open with their category. None is accepted.
6. **AC6 (R55-6).** The register header (`Accepted: N of 304`) and the status scorecard Track 2 row (`N of 304`) equal the map's accepted total; the denominator stays 304.
7. **AC7.** Docs updated: the register header and a dated change-log entry (history kept), `status.md` with the real count, `spec.md` and the README board rows, `CHANGELOG`.

### AC → check map

`test/adobe-071-55-acceptance-map.test.js`. All checks are **R** (red at base by assertion, because `docs/delivery/acceptance-map.md` does not exist and the header says 0 with no map): R55-1 (AC1), R55-2 (AC2), R55-3 (AC3), R55-4 (AC4), R55-5 (AC5), R55-6 (AC6). Phase B starts by showing the file failing at base; the forced-open set (SR-38/39/40 and the 94 family IDs) lives in the test, independent of the map.

### Mutations (each alone, reverted; `probes/acceptance-map-mutants.mjs`; every mutant killed)

M1 flip SR-38 to accepted; M1b flip a push ID to accepted; M2 drop an ID; M2b duplicate an ID; M3 add a retired ID; M4 cite a missing test file; M4b cite a test name absent from its file; M5 cite a slice that is not done; M6 accepted row with no review commit; M7 skew the register header count; M8 skew the status count; M9 change the denominator.

### Files to change (Phase B)

New: `test/adobe-071-55-acceptance-map.test.js`, `docs/delivery/acceptance-map.md`, `probes/acceptance-map-mutants.mjs`. Edit: `docs/delivery/gap-register.md` (header, summary, tally, dated change-log entry), `docs/delivery/status.md` (Track 2 count, dated entry), `spec.md`, `docs/specs/README.md`, `CHANGELOG.md`. No runtime code changes.

### Residuals

1. Identity is the pinned source or a recorded capture of the pinned build. A real-SDK differential on this head is not run (no-live statement below), so the count is "accepted on pinned-source and recorded-capture evidence", not "proven by a live build".
2. Rows judged `partial`, `unanchored` or `no-evidence` stay open until a later slice closes them; the map's reasons are the work list.
3. The review-commit check needs git history; in a shallow checkout without the object it skips that one assertion and says so.

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, network, download, push or PR work. Runtime code is not changed.
