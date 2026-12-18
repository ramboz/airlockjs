---
status: ready
frame_review: false
dependencies: []
last_verified: 2026-12-18
---

## Slice 071-131 — Advertising planned gap, S-02 and E-36.1 denial notes, spec 073 stub

**Goal:** Record three owner decisions of 2026-12-17 as notes, with no row flips and no product change. Docs and one grep-pin test only.

**Plain summary.** The Advertising component loads vendor scripts and an iframe from the page, which the chamber cannot do, and no recording serves their answers. The owner chose to call this a planned gap (not a non-parity decision): the eight rows stay open and a follow-up spec (073) will deal with it. Two other requests were denied and are noted on their rows.

**Decision record.** `owner-decision-c57-ext-ods.md` (sha256 `1c783f6a…`): OD-C57-6 `planned_gap`, OD-C57-5 `no`, OD-C57-3 `no`. SR-31.3 is added to the planned gap by coordinator analysis; the owner listed seven rows.

### Acceptance criteria

1. SR-31.1, SR-31.2, SR-31.3, E-33, S-18, S-19.1, S-19.2 and S-22 stay `open` with their category, and their reason cites `OD-C57-6` and spec 073. SR-31.3's reason says it is coordinator analysis.
2. S-02 stays `open` and cites `OD-C57-5` and ADR-0007; E-36.1 stays `open` and cites `OD-C57-3`.
3. The gap register, the status note, `lightweight-decisions.md`, the 071 spec (reservation note for 126–132) and the CHANGELOG carry the notes.
4. `docs/specs/073-alloy-advertising-identity-bridge/spec.md` exists as a `DRAFT` stub with the 8 rows, the vendor surfaces and open questions, and no slices; the README has a 073 row.
5. No count changes (112 of 304); `status.md` line 5 carries the recomputed counts.

### Development note

Test first (`test/adobe-071-131-planned-gap.test.js`): RED on the base docs, GREEN after the edits. No file under `adapters/`, `connectors/`, `core/`, `drivers/`, `contracts/` or `rig/` changes, so no evidence rerun and no Adobe-path record. No row flips, so no acceptance review document.
