---
status: draft
frame_review: false
dependencies: [071-01, 071-53, 071-54]
last_verified: 2026-12-11
---

## Slice 071-55 — acceptance count: map the 304 required outcomes to reviewed evidence

**Goal:** (Status: draft, awaiting frame review; base `86ea0f577879f8e31e9cb1dd161da30cb49955cc` on `vendor-adobe`.) Owner mandate: "Acceptance-count pass. Map the 304 required behaviors from the 071-01 register to published, reviewed evidence. Produce a real accepted/required count. Live-only rows and media/push/streaming stay required and open, not silently accepted."

**Plain summary.** The register says "0 of 304 accepted" partly because two release closeout blockers are open. They are defined in [adobe-compatibility-closeout.md](../../releases/adobe-compatibility-closeout.md) (lines 181-187): blocker 3 is whether the measured three-arm performance record applies to the exact release head, with approved release bands; blocker 4 is that no built artifact exists, so source/build identity to the release build is unresolved. **This slice does not resolve or redefine them; they stay open.** It counts a narrower, qualified measure: outcomes accepted *on head evidence at `86ea0f57`*. The count is reported as "**N of 304 accepted on head evidence at 86ea0f57; release closeout blockers 3 and 4 remain open**", and that caveat appears everywhere the number appears (register summary and tally header, status scorecard, acceptance map). Every one of the 304 active IDs gets exactly one disposition: accepted (slice, test file, test name, review commit, capture anchor) or open (reason). A test keeps the map, the register and the scorecard from drifting apart, and an independent per-ID review (below) checks that each accepted test really asserts its row.

**Main tradeoff.** A strict rule gives a low, honest count; a loose rule gives a flattering one. We pick strict. The qualified count is not release acceptance and does not lower any bar. The denominator does not change.

### The head-evidence acceptance rule

An active ID is counted **accepted on head evidence** only when all six hold:

1. **Delivered by a reviewed slice.** A done slice (`status: done` in its slice file, row done in `spec.md`) delivers the behavior, and a commit on the head's history carries `Jig-Review: pass ... covers:<slice>`. The map cites that commit.
2. **Runs on the measured head.** The evidence is a named test in a file that exists at head `86ea0f577879f8e31e9cb1dd161da30cb49955cc` and passes there in the SDK-free vitest run. Evidence bound to an earlier source commit (such as `04ef8fda`) counts only through a test that runs on this head.
3. **Recorded-capture anchor.** The expected value is a recorded real-tag capture of the pinned Alloy 2.31.1 build (a committed fixture the test replays and compares against). A source-derived anchor (a quoted alloy-core path:line, a reading of the pinned source) is **never sufficient**: per the register's class rules it is `IU`, not accepted.
4. **One behavior, named.** The named test asserts the specific outcome in the register row. A test covering part of a multi-part row makes the row `partial`, open.
5. **Not excluded.** The row is not live-only, not media/push/conversation/streaming, not a "not accepted by analogy" differential item (C-04, C-10, C-11, C-12, F-04, A-08, A-09, A-11, H-04, R-02, S-04, S-10, gap-register.md:163-164), and not differential-only, synthetic-only or source-derived-only. IP candidates stay subject to the register's own rules.
6. **Independent per-ID review passes.** See the review artifact below.

**What this rule does not do.** It does not resolve closeout blockers 3 or 4, does not run the real SDK, does not use a live grant, and does not treat a compared-clean or differential result as acceptance. If the 304 cannot reach acceptance on replayed recorded captures, the count is honestly small.

### Per-row review artifact

`docs/delivery/acceptance-review-071-55.md`, one line per accepted ID, written by an independent reviewer (the coordinator runs it; the writer prepares the map and this format only):

`| ID | Verdict | Row text checked against test body and capture anchor |`

`Verdict` is `PASS` or `FAIL`. The review reads the register row text, then the named test body, then the capture anchor, and passes only if the test asserts that exact outcome against the capture. The map cites this file in its header. An accepted row without a `PASS` line is a test failure. Until the review lands, the map's accepted count is "proposed" and the register and status do not carry it.

### Disposition categories

One per ID. `accepted`, or open with exactly one reason:

- `live-only` — needs a live grant: SR-38, SR-39, SR-40 (items A-13, A-11, DS-12). A-11, A-13 and DS-12 are items, not IDs; these are their outcomes.
- `media` / `push` / `conversation` / `streaming` — the four feature families (MED-01, PUSH-01, CONV-01, STRM-01). Required and open; "incompatible" is a current-build fact, not an exclusion.
- `no-evidence` — no test at the head asserts the behavior.
- `partial` — a test covers part of the row.
- `unanchored` — a test exists but has no replayed recorded real-tag capture anchor (rule 3 fails), or is differential, synthetic or source-derived only, or is a "not accepted by analogy" item.
- `residual` — covered by a recorded residual or an accepted-intentional deviation that the owner did not close.

### Artifact format

`docs/delivery/acceptance-map.md`: a header, the rule (linked here), tally lines, and one markdown table with a row per active ID:

`| ID | Disposition | Category | Slice | Test file | Test name | Review commit | Anchor / reason |`

`Disposition` is `accepted` or `open`. Accepted rows fill Slice, Test file, Test name, Review commit and Anchor (the capture fixture path), and have Category `-`. Open rows fill Category from the closed set below and the reason, and leave the evidence columns `-` (a `partial` row may cite the partial test in the reason). The header names the review artifact and carries the qualified caveat. The tally lines read `Accepted on head evidence: N of 304` and `Open: M of 304`.

### Acceptance criteria

1. **AC1 (R55-1).** The test derives the active set from the register itself: it parses the first column of every E, S and SR definition table in `docs/delivery/gap-register.md` and subtracts the retirement list (same rule as the register's tally), then asserts 353 defined, 49 retired, 304 active (SR 206, E 66, S 32). Every active ID appears exactly once in the map and no other ID appears.
2. **AC2 (R55-2).** No retired or folded ID (the 49) appears in the map.
3. **AC3 (R55-3).** Every accepted row cites a test file that exists and a test name that appears in that file as an `it`/`test` title.
4. **AC4 (R55-4).** Every cited slice is `done` in its slice file and its `spec.md` row, and every accepted row's review commit exists with `Jig-Review: pass` covering that slice (asserted when the git objects are present; a shallow checkout reports the skip by name).
5. **AC5 (R55-5).** SR-38, SR-39, SR-40 and every media/push/conversation/streaming ID are open with their category. The family set is derived in the test from the register: the parent items MED-01, PUSH-01, CONV-01 and STRM-01 and their child lineage (SR-17.x, E-28.x and the other children of those items, including SR-20 and SR-34 as folded into E-31/E-32), and the test asserts the derived set's size (94 at base, from the Phase A extraction; the test pins the number it derives) before checking the map.
6. **AC6 (R55-6).** The register tally header (`Accepted on head evidence: N of 304`) and the status scorecard Track 2 row (`N of 304`) equal the map's accepted total; the denominator stays 304; the qualified caveat ("release closeout blockers 3 and 4 remain open") is present in all three places.
7. **AC7 (R55-7).** Row-shape checks: every accepted row has a non-empty capture anchor and category `-`; no accepted row's owner item is a "not accepted by analogy" differential item (C-04, C-10, C-11, C-12, F-04, A-08, A-09, A-11, H-04, R-02, S-04, S-10) or CMD-04/PERS-01 (rows whose evidence is differential or synthetic only); every open row's category is in the closed set.
8. **AC8 (R55-8).** Every accepted ID has a `PASS` line (and no `FAIL`) in `docs/delivery/acceptance-review-071-55.md`; the map header cites that file. The coordinator supplies the review content; the writer ships the format and the test.
9. **AC9.** Docs updated: the register header and a dated change-log entry (history kept), `status.md` with the qualified count and a dated entry, `spec.md`, the README board, `CHANGELOG`.

### AC → check map

`test/adobe-071-55-acceptance-map.test.js`. All checks are **R** (red at base by assertion): the test first asserts `existsSync` of the map and the review file (so the base failure is an assertion failure, not ENOENT), then R55-1 .. R55-8 map to AC1 .. AC8. The derived active set and the family set live in the test, computed from the register, not copied from the map.

### Mutations (each alone, reverted; `probes/acceptance-map-mutants.mjs`; every mutant killed)

M1 flip SR-38 to accepted; M1b flip a push ID to accepted; M2 drop an ID; M2b duplicate an ID; M3 add a retired ID; M4 cite a missing test file; M4b cite a test name absent from its file; M5 cite a slice that is not done; M6 accepted row with no review commit; M7 skew the register header count; M8 skew the status count; M9 change the denominator; M10 accepted row with an empty anchor; M11 accepted row owned by CMD-04 or PERS-01; M12 edit the register (delete an active ID's definition row), so the derived active set changes; M13 accepted ID missing its PASS line; M14 remove the qualified caveat.

### Files to change (Phase B)

New: `test/adobe-071-55-acceptance-map.test.js`, `docs/delivery/acceptance-map.md`, `docs/delivery/acceptance-review-071-55.md` (format only until the independent review lands), `probes/acceptance-map-mutants.mjs`. Edit: `docs/delivery/gap-register.md` (header, summary, tally, dated change-log entry), `docs/delivery/status.md` (Track 2 count, dated entry), `spec.md`, `docs/specs/README.md`, `CHANGELOG.md`. No runtime code changes.

### Residuals

1. Closeout blockers 3 and 4 (measured-head applicability of the three-arm record; no built artifact, so no source/build identity to the release build) stay open. The count is a qualified measure on head evidence, not release acceptance.
2. Rows judged `partial`, `unanchored` or `no-evidence` stay open until a later slice closes them; the map's reasons are the work list. Because only replayed recorded captures anchor an accepted row, the accepted count may be small.
3. The review-commit check needs git history; in a shallow checkout without the object it skips that one assertion and says so.

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, network, download, push or PR work. Runtime code is not changed.
