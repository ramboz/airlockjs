# Slice 064-15: review history (review rounds 1 to 3)

Plain history of the review passes on the compatibility report. The passing verdicts are in `slice-15-compliance.md` and `slice-15-craft.md`. This file keeps the failures, so they are not lost when those files are overwritten.

| Review round | Pass | Reviewer | Head reviewed | Verdict as returned |
|---|---|---|---|---|
| 1 | compliance | Opus `jig:reviewer` aaeb296c | 44952af5 | needs-changes |
| 2 | compliance | Opus jig reviewer | f2f0d892 | needs-changes |
| 3 | compliance | Opus `jig:reviewer` (task `toolu_01KLKS51reoHmvoJrwwCcWFE`) | 993fbf00 | pass |
| 3 | craft | Opus 5.5 native Scout reviewer `d2ee738f` | 993fbf00 | PASS |

Review rounds 1 and 2 each led to one repair round. Review round 3 is the final pass and is not a fourth repair. Only the compliance passes are listed for rounds 1 and 2.

## What the failed rounds found, and what changed

- Review round 1 (on the first report): the checker read too little of the budget output, did not check measured values against the governing thresholds, mapped rows to fixtures by name only, and the Adobe-path measurement from spec 057 section 4 was missing. Repair 1 added the three-arm rig and a stricter checker.
- Review round 2 (at f2f0d892): synthetic B5 assertions were promoted to compared-clean (A-11, R-02, S-10); a missing INP entry was read as zero; journeys and edge calls were not proven; observers started after boot and no host render was exercised; the source binding was weak. Repair 2 moved the three rows to differential, recorded INP as censored below 16 ms, added complete-journey and edge-count checks, installed observers before boot, added a SYNTHETIC offer render and bound the record to git object ids of the measured source.

## Red evidence

- Round-1 `red.out` is a module import error with 0 tests run. It is failed setup, not behavior proof.
- The behavior red is the repair-2 run on the unchanged f2f0d892 checker: 5 new tests failed by assertion and 17 passed. They passed after the fix (24 of 24).

## Evidence limits

- Source reads in the original build, repair 1 and parts of repair 2 were native rather than Scout. That evidence is UNINDEXED.
- The round-3 compliance reviewer had no shell and no Scout, and read a 6506-line packet delivered in full. It did not see `test/adobe-b6-surface.test.js` or `test/adobe-b4-*.test.js`, which back only source-derived and differential rows.
- The round-3 craft PASS was returned at 2026-12-01T01:42:34Z, before its reviewer read the Adobe-path record lines 121-279 and report lines 61-199. It read them at about 01:49Z in the same pass, and the verdict did not change. The coordinator's native audit puts the deliveries at 01:49:24.933Z, 01:49:24.940Z and 01:49:28.054Z. Earlier coverage is not claimed retroactively.
- The servo gate once returned `composite=0.5` and then passed twice on the same tree. The cause was not found.

## Reconciliation review, first task (needs-changes)

A fresh reconciliation review (native general-purpose Opus 5.5 task `call_d39837e51f0c4073a699457967b9341c`, 2026-12-01T02:20:20.022Z to 02:23:09.166Z, chosen by the review.py helper; not a jig task) returned needs-changes at b299980d. It found the substance true and the records inexact. The findings were: the two "as returned" sections were edited text (one with an invented severity), `reviewed_at` was the recording time, residuals had no owner or trigger, five runnable paths and the front doors had no sweep disposition, the DoD was wrongly called updated, one wording adoption was not logged, and the memory line was stale. This history keeps that failure. The corrections are in the slice Deviation log and sweep.

## Reconciliation review, correction verification (pass)

The first task was native and could not be resumed, so a fresh narrow native task checked only the eight corrections on 2bd32b22: general-purpose Opus 5.5, `call_5b6023065fa94a33a486bafe07ebf2a5`, 2026-12-01T02:40:49.921Z to 02:43:08.750Z. Verdict pass, all eight findings cleared, one non-blocking wording nit (Trigger A is event-based; fixed in the slice wording afterwards). It is not a fourth code round and not a jig task. Verbatim text: `slice-15-reconciliation.md`.
