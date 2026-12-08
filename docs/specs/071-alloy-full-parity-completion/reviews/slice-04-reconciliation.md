---
slice: 071-04 — Device orientation fallback
pass: reconciliation
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-08T21:07:10Z
prompt_source: review.py reconciliation, 071-04
---

VERDICT: pass

REASONING:
I checked the deviation log and verification table against the collector code at core/stock-context.js:67-96 and the orientation tests at test/stock-context.test.js:236-326, and they match. The collector passes a recognized property through unchanged, then tries the portrait and landscape queries. It reads matchMedia and `matches` once each, and when the fallback is malformed or throws it warns without the input or exception value and drops only orientation. Each piece of stock-proof wording says "implemented but unverified" and "no parity credit". These are the gap-register note (gap-register.md:1468), status.md:47 marked "(implementation only)", the overall and Track 2 rows that stay at 0% of 304, and the slice's last Verification row ("Not run"). The parent rows did not change: WIRE-01 (gap-register.md:1427) still cites only its earlier R-row evidence, and SR-30.2 (:1018) is still `unexecuted`. The changes stay small and in scope: one manifest row, one register paragraph, two status rows and a short sweep.

SPECIFIC ISSUES:
- docs/specs/README.md:246 — The spec board still shows 071-04 as `IN_PROGRESS`, but the slice front matter says `status: REVIEWED`. The sweep row says the board was "updated | Regenerated from records", which does not match the current board. The DoD box for board regeneration is honestly left unchecked, so this does not block. The board should be regenerated when the slice moves to the next status, or the sweep should be reworded to say "pending".
- docs/specs/071-alloy-full-parity-completion/slice-04-device-orientation-fallback.md (Verification, row 3) — I could not confirm the "76 tests across three files" count, because I was not allowed to run anything. I did not check it and found no sign that it is wrong.

RECONCILIATION NOTES:
- These are already in the deviation log and accurate: unrecognized property values no longer turn into a fabricated landscape value; recognized values keep their suffix, and normalization stays downstream. The redacted local warning covers fallback failures only, and throwing getters on the original property behave as before. The once-per-access read correction is backed by a separately recorded red mutation run.
- The two projection consumers and their tests were not edited. The owned paths are limited to core/stock-context.js and test/stock-context.test.js, matching the manifest row.
- The parity count and parent row dispositions are unchanged. No stock comparison was run, and no parity credit is claimed.
- Limits of this review: it was done from source only. Scout was not used, and the tests were not executed.
