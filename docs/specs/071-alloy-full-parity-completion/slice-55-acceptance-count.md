---
status: done
frame_review: false
dependencies: [071-01, 071-53, 071-54]
last_verified: 2026-12-11
---

## Slice 071-55 — acceptance count: map the 304 required outcomes to reviewed evidence

**Goal:** (Status: done; base `86ea0f577879f8e31e9cb1dd161da30cb49955cc` on `vendor-adobe`.) Owner mandate: "Acceptance-count pass. Map the 304 required behaviors from the 071-01 register to published, reviewed evidence. Produce a real accepted/required count. Live-only rows and media/push/streaming stay required and open, not silently accepted."

**Plain summary.** The register says "0 of 304 accepted" partly because two release closeout blockers are open. They are defined in [adobe-compatibility-closeout.md](../../releases/adobe-compatibility-closeout.md) (lines 181-187): blocker 3 is whether the measured three-arm performance record applies to the exact release head, with approved release bands; blocker 4 is that no built artifact exists, so source/build identity to the release build is unresolved. **This slice does not resolve or redefine them; they stay open.** It counts a narrower, qualified measure: outcomes accepted *on head evidence at `86ea0f57`*. The count is reported as "**N of 304 accepted on head evidence at 86ea0f57; release closeout blockers 3 and 4 remain open**", and that caveat appears everywhere the number appears (register summary and tally header, status scorecard, acceptance map). Every one of the 304 active IDs gets exactly one disposition: accepted (slice, test file, test name, review commit, capture anchor) or open (reason). A test keeps the map, the register and the scorecard from drifting apart, and an independent per-ID review (below) checks that each accepted test really asserts its row.

**Main tradeoff.** A strict rule gives a low, honest count; a loose rule gives a flattering one. We pick strict. The qualified count is not release acceptance and does not lower any bar. The denominator does not change.

### The head-evidence acceptance rule

An active ID is counted **accepted on head evidence** only when all six hold:

1. **Delivered by a reviewed slice.** A done slice (`status: done` in its slice file, row done in `spec.md`) delivers the behavior, and a commit on the head's history carries `Jig-Review: pass ... covers:<slice>`. The map cites that commit.
2. **Runs on the measured head.** The evidence is a named test in a file that exists at head `86ea0f577879f8e31e9cb1dd161da30cb49955cc` and passes there in the SDK-free vitest run. Evidence bound to an earlier source commit (such as `04ef8fda`) counts only through a test that runs on this head.
3. **Recorded-capture anchor and provenance.** The expected value is a recorded real-tag capture of the pinned build, replayed and compared by the test. The pin is Alloy 2.31.1, SHA-256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (152,336 bytes), declared in `docs/releases/adobe-compatibility-closeout.md:68`, `docs/specs/064-adobe-parity-inventory/spec.md:29` and `docs/delivery/gap-register.md:174`; the one hash is allowed, no other. The anchor file must (a) live under `test/fixtures/adobe-capture/`, (b) have a non-empty `capture.alloy_loads` whose every `sha256` equals that hash (an empty `alloy_loads`, such as `s12-owner.json`, fails), (c) not be a synthetic fixture or the `s4-PENDING-RERECORD` placeholder, and (d) be referenced by the cited test (its filename appears in the test file). A source-derived anchor (a quoted alloy-core path:line) is **never sufficient**: per the register's class rules it is `IU`.
4. **One behavior, named.** The named test asserts the specific outcome in the register row. A test covering part of a multi-part row makes the row `partial`, open.
5. **Not excluded.** The row is not live-only, not media/push/conversation/streaming, not owned by a differential item, and not differential-only, synthetic-only or source-derived-only. The "not accepted by analogy" inventory rows (C-04, C-10, C-11, C-12, F-04, A-08, A-09, A-11, H-04, R-02, S-04, S-10, gap-register.md:163-164) map to owner items through the register's 123-row map (`gap-register.md:1488-1524`): C-04 to CMD-04, C-10 to CMD-10, C-11 to CMD-11, C-12 and F-04 to CMD-12, R-02 to WIRE-02, A-08, H-04 and S-04 to PERS-01, A-09 to LIFE-01, A-11 and S-10 to LAUNCH-01. The test parses that map and the outcome tables' owner-item column, and forces open (`unanchored`) every active ID owned by one of those items; a child ID (SR-08.x, SR-09.x) inherits its parent's item. Inventory row IDs such as S-04 and S-10 are inventory rows here, not outcome IDs. IP candidates stay subject to the register's own rules; the per-ID review below is the register's own re-verification of an `IP` candidate on the measured head (gap-register.md:160), and it is distinct from closeout blocker 3.
6. **Independent per-ID review passes.** See the review artifact below.

**What this rule does not do.** It does not resolve closeout blockers 3 or 4, does not run the real SDK, does not use a live grant, and does not treat a compared-clean or differential result as acceptance. If the 304 cannot reach acceptance on replayed recorded captures, the count is honestly small.

### Per-row review artifact

`docs/delivery/acceptance-review-071-55.md`, one line per accepted ID, written by an independent reviewer (the coordinator runs it; the writer prepares the map and this format only):

`| ID | Verdict | Capture anchor and pin hash checked | Row text checked against test body |`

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
3. **AC3 (R55-3).** Every accepted row cites a test file that exists in the vitest include set and a test name that appears in that file as a non-skipped `it`/`test` title (no `.skip`, `.todo` or `.only`-excluded, not inside a skipped `describe`).
4. **AC4 (R55-4).** Every cited slice is `done` in its slice file and its `spec.md` row, and every accepted row's review commit exists with `Jig-Review: pass` covering that slice (a local-only check: it runs when the git objects are present and reports the skip by name in a shallow checkout; CI clones shallowly at `ci.yml:29,75`, so CI skips it. `ci.yml` is not changed, an infra hold).
5. **AC5 (R55-5).** SR-38, SR-39, SR-40 and every media/push/conversation/streaming ID are open with their category. The forced-open family set is the **literal 102-ID list below**, pinned in the test (not derived from the map). Phase B checks (a) every listed ID is an active ID, (b) the set size is 102, (c) the set equals the set derived from the register's owner-item column (every active ID whose owner is MED-01, PUSH-01, CONV-01 or STRM-01, children inheriting from their retired or split parent), plus the mixed rows and S-12.1..3 below, and (d) a keyword scan of every active ID's register row for `streamingMedia|pushNotifications|BrandConcierge|conversation|onStreamResponse|stickyConversationSession|streamTimeout|vapid|push|media|stream` hits only listed IDs or IDs on a reviewed false-positive list. The scan is a superset check, a safety net behind (c); Phase B writes the false-positive list into the test from the scan output and records it in the map header (known hit kinds: `datastreamId`, `unsubscribe`, beacons, `push` or `stream` as ordinary words, for example E-05, E-06.1, E-06.2, SR-25.3, SR-25.7, S-12.4).

   **Family rule.** An active ID is in the set when its owner item in the register is MED-01, PUSH-01, CONV-01 or STRM-01, including child IDs of a retired or split parent (SR-17.x, SR-24.1 and SR-24.2 from the retired MED-01 parent SR-24 (`getPlayerDetails`), SR-34.1..3, E-31.1/.2, E-28.x, E-27.x, SR-32.x, SR-33.x). SR-20 is active (owner STRM-01) and in the set; SR-34 and E-31 are retired parents (replaced by their children) and are not active, so not in the set. Mixed configuration rows that validate family sub-objects (E-06.5, E-06.7, E-06.8, E-06.10) are forced open as well, and so are S-12.1, S-12.2 and S-12.3 (the NET-01 rows carrying the R-02/WIRE-02 behavior, which owns no outcome row of its own; R-02 is a differential item): when in doubt, open is the safe side.

   **Set (102):** SR-15, SR-15.1, SR-15.2, SR-16.1, SR-16.2, SR-16.3, SR-16.4, SR-16.5, SR-16.6, SR-16.7, SR-16.8, SR-16.9, SR-16.10, SR-16.11, SR-16.12, SR-16.13, SR-16.14, SR-16.15, SR-16.16, SR-16.17, SR-16.18, SR-16.19, SR-16.20, SR-16.21, SR-16.22, SR-16.23, SR-16.24, SR-16.25, SR-16.26, SR-17.1, SR-17.2, SR-17.3, SR-17.4, SR-17.5, SR-17.6, SR-17.7, SR-17.8, SR-17.9, SR-17.10, SR-17.11, SR-17.12, SR-17.13, SR-17.14, SR-17.15, SR-17.16, SR-17.17, SR-17.18, SR-17.19, SR-17.20, SR-17.21, SR-17.22, SR-17.23, SR-17.24, SR-17.25, SR-17.26, SR-17.27, SR-17.28, SR-18, SR-19.1, SR-19.2, SR-19.3, SR-20, SR-32.1, SR-32.2, SR-32.3, SR-32.4, SR-33.1, SR-33.2, SR-33.3, SR-34.1, SR-34.2, SR-34.3, E-22, E-25, E-26, E-27.1, E-27.2, E-27.3, E-27.4, E-27.5, E-28.1, E-28.2, E-28.3, E-28.4, E-28.5, E-29, E-30, E-31.1, E-31.2, E-32, E-06.5, E-06.7, E-06.8, E-06.10, S-10, S-20, S-21, SR-24.1, SR-24.2, S-12.1, S-12.2, S-12.3.
6. **AC6 (R55-6).** The register tally header (`Accepted on head evidence: N of 304`) and the status scorecard Track 2 row (`N of 304`), the Track 2 percent cell, and the `spec.md` and README rows for 071-55 equal or carry the map's accepted total; the denominator stays 304; the qualified caveat ("release closeout blockers 3 and 4 remain open") is present in the register summary and tally header, `status.md` (count and percent cell), the `spec.md` row and the map.
7. **AC7 (R55-7).** Row-shape and provenance checks: every accepted row has a non-empty anchor that satisfies rule 3 (a)-(d) (path under `test/fixtures/adobe-capture/`, every `capture.alloy_loads[].sha256` equals the pin and the list is non-empty, not synthetic or `PENDING`, cited by the test) and category `-`; no accepted ID is owned by a differential item (the derived set in rule 5, children inherit); every open row's category is in the closed set.
   *Note (2026-12-16, 071-112, owner decision OD-3 = (b), sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a; the line above stays as written):* an accepted ID owned by a differential item is no longer barred outright. It counts only when its evidence meets all four 071-56 replay conditions: the pinned stock bundle (bound in the evidence file), a recorded or held real-tag request (the rule 3 anchor), zero outbound, and no synthetic response (a passed executed evidence entry with zero non-fixture requests and zero synthetic fulfils). The checker (R55-7) enforces it. See [lightweight-decisions](../../decisions/lightweight-decisions.md).
8. **AC8 (R55-8).** Every accepted ID has a `PASS` line (and no `FAIL`) in `docs/delivery/acceptance-review-071-55.md`; the map header cites that file. The coordinator supplies the review content; the writer ships the format and the test.
   *Note (2026-12-12, C31 decision, owner may veto; the line above stays as written):* the rule is now "no unsuperseded `FAIL`, and a `PASS`": a `FAIL` in review file F is superseded only by a strictly later review file (later date, or same date and higher slice number) whose `PASS` line for the same ID names F's exact stem. A non-draft `PASS` is required once the row's map cell holds a SHA; while the cell is exactly `PENDING-REVIEW-COMMIT`, a DRAFT named-supersession `PASS` counts. See [lightweight-decisions](../../decisions/lightweight-decisions.md).
9. **AC9.** Docs updated: the register header and a dated change-log entry (history kept), `status.md` with the qualified count and a dated entry, `spec.md`, the README board, `CHANGELOG`.

### AC → check map

`test/adobe-071-55-acceptance-map.test.js`. All checks are **R** (red at base by assertion): the test first asserts `existsSync` of the map and the review file (so the base failure is an assertion failure, not ENOENT), then R55-1 .. R55-8 map to AC1 .. AC8 (R55-7 is AC7, R55-8 is AC8). The derived active set is computed from the register; the family set is the literal list pinned in AC5, with its sub-assertions kept inside R55-5. A helper asserts `existsSync` before every `it` reads a file, so base failures are assertion failures. The derived active set and the family set live in the test, computed from the register, not copied from the map.

### Mutations (each alone, reverted; `probes/acceptance-map-mutants.mjs`; every mutant killed)

M1 flip SR-38 to accepted; M1b flip a push ID to accepted; M2 drop an ID; M2b duplicate an ID; M3 add a retired ID; M4 cite a missing test file; M4b cite a test name absent from its file; M5 cite a slice that is not done; M6 accepted row with no review commit; M7 skew the register header count; M8 skew the status count; M9 change the denominator; M1 and M1b populate every evidence column of the flipped row, so only the forced-open check can kill them; M10 accepted row with an empty anchor; M11 accepted row owned by a differential item (accept SR-07, a CMD-10 outcome; and a child case, SR-08.2 inheriting CMD-11 and SR-09.1 inheriting CMD-12); M12 delete the register definition row of an ID that has a single row, so the derived active set changes; M15 accepted row anchored to a synthetic fixture or `s4-PENDING-RERECORD`; M16 anchor whose `alloy_loads` hash is not the pin or whose `alloy_loads` is empty (`s12-owner.json`); M17 anchor not referenced by the cited test; M13 accepted ID missing its PASS line; M14 remove the qualified caveat.

### Files to change (Phase B)

New: `test/adobe-071-55-acceptance-map.test.js`, `docs/delivery/acceptance-map.md`, `docs/delivery/acceptance-review-071-55.md` (format only until the independent review lands), `probes/acceptance-map-mutants.mjs`. Edit: `docs/delivery/gap-register.md` (header, summary, tally, dated change-log entry), `docs/delivery/status.md` (Track 2 count, dated entry), `spec.md`, `docs/specs/README.md`, `CHANGELOG.md`. No runtime code changes.

### Residuals

1. Closeout blockers 3 and 4 (measured-head applicability of the three-arm record; no built artifact, so no source/build identity to the release build) stay open. The count is a qualified measure on head evidence, not release acceptance.
2. Rows judged `partial`, `unanchored` or `no-evidence` stay open until a later slice closes them; the map's reasons are the work list. Because only replayed recorded captures anchor an accepted row, the accepted count may be small.
3. The review-commit check needs git history; in a shallow checkout without the object it skips that one assertion and says so.

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, network, download, push or PR work. Runtime code is not changed.

## Outcome

0 of 304 accepted on head evidence at 86ea0f57; release closeout blockers 3 and 4 remain open. Every real-chamber capture replay is Chromium-gated, so no row meets the acceptance rule. Map: `docs/delivery/acceptance-map.md`; check: `test/adobe-071-55-acceptance-map.test.js`; mutants: `probes/acceptance-map-mutants.mjs`. The CHANGELOG entry is checked locally by review, not by the test.
