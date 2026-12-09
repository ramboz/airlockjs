---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: reconciliation
verdict: pass
reviewer: independent fresh combined reviewer (Sol; 071-12 and 071-13)
reviewed_at: 2026-12-09T19:45:26Z
prompt_source: review.py reconciliation docs/specs/071-alloy-full-parity-completion/spec.md 071-13 (scope bounded by coordinator to 430c4f7c..6033f982); docs closeout recheck at 6033f982 (failed bfa708f6 and 4f0bd608 kept below)
---

## Current: docs closeout recheck at 6033f982 (pass, 2026-12-09)

One fresh independent reviewer, one envelope covering both 071-12 and 071-13. Recorded verbatim from coordinator artifact `c2-c3-docs-closeout-sol-6033f982.md` (sha256 `fee82e432db94aeeb7274d2374e05179d9f338ac2636308ba519fe0538f9aa2e`). This was the single recheck allowed by the owner-authorized docs closeout (summary sha256 `a47a2ab3`); the earlier failed records below stay as history.

VERDICT: pass

REASONING:
Both 071-12 and 071-13 pass this documentation reconciliation review at `6033f982`. The docs distinguish empty producer emissions from C4 subscriber filters, describe nested-item sharing as intentional stock-retained behavior, and match the frozen implementation and scoped validation evidence. They preserve 304 required / 0 accepted, C4/C5 and all evidence, contract, live and release holds without claiming full-suite or stock acceptance. Failed reviews remain recorded, exceptions do not reset attempts, and REVIEWED/recheck-PENDING correctly reflects the pre-verdict state.

RECONCILIATION NOTES:
- Earlier findings: all RESOLVED. Both sweeps name the canonical delivery register; dated SR-09.1/.4 source notes remain; snapshot iteration and nested sharing are removed from open-difference lists; the status header, 071-11 pointer and test-wiring wording are corrected.
- The `bfa708f6` findings are RESOLVED: `status.md:70` keeps C4 held; manifest/options/frontier agree on sharing; `gap-register.md:717` has one status text; 071-13 discloses the heading-date corrections. Historical envelopes remain intact.
- Owner trial skip remains limited to 071-13; no 071-12 human verdict is inferred. No additional undocumented deviation or scope expansion found.
- Own reads were UNINDEXED because Scout tools were unavailable here. Parent-reported freshness through `6033f982` is separate evidence; derived graph, impact and affected-test analyses remain UNKNOWN. Source/test custody relies on the supplied coordinator evidence. No tests or implementation re-review performed.


## History: recheck at bfa708f6 (needs-changes, 2026-12-09), preserved verbatim

VERDICT: needs-changes  (one envelope, covering both 071-12 and 071-13)

REASONING:
The High finding from the 4f0bd608 reconciliation is fixed. Both sweeps now name `docs/delivery/gap-register.md`, record the earlier `slice-01-gap-register.md` reference as wrong, and add dated, unpublished, no-acceptance source-fact notes to SR-09.1 (:717) and SR-09.4 (:720). The other earlier findings are also fixed or properly annotated: the frontier open list (:487), the status header (:5) and the 071-11 pointer, "(test wiring)", and a prospective note on 071-12 AC8 (:37) that leaves the original text unchanged. The holds are intact: 304 required and 0 accepted, C4 explicit `[]` against the b4 control, C5 public shape, and the closure batches. No parity, demo or stock-comparison claim is made, failed attempts are kept as history, and no owner answer for 071-12 is invented. However, the correction commit adds one false statement about the C4 hold and still leaves one place calling nested-item sharing a held difference. Two smaller wording and editing defects remain.

SPECIFIC ISSUES:
- docs/delivery/status.md:70 — (High) The new text says "Replay, explicit-empty semantics, zero-survivor callback … the first three are now implemented in 071-12/13". In these docs, explicit-empty semantics means C4, the explicit `[]` filter rule (manifest :102: "Explicit `[]` conflicts with the gated b4 test and needs a contract decision first"). C4 is still held and was not implemented. 071-13 implemented empty producer emissions, which is a different thing. The sentence contradicts the C4 hold. Fix: say replay and zero-survivor (plus empty producer emissions) are implemented, and keep explicit-empty `[]` and C5 open.
- docs/delivery/campaign-manifest.md:102 — (Medium) The same line that says nested sharing is stock-retained ends with "Other SR-09 differences (`Promise<{unsubscribe}>`, `collectEvent`, shared item objects) stay held on contract decisions." This keeps nested-item sharing as a held difference, against the required correction and against remaining-frontier.md:487. Remove "shared item objects" from that list.
- docs/specs/071-alloy-full-parity-completion/function-value-contract-options.md:47 — (Medium) The text says "Remaining stock differences: the item objects … are shared by reference … This sharing is intentional and stock-retained, not an open difference." It still labels the sharing a remaining stock difference and then says it isn't one. Rephrase, for example: "Retained, intentional: item objects are shared by reference, as in stock."
- docs/delivery/gap-register.md:717 — (Medium) The SR-09.1 Status cell repeats its text: "…the helper argument remains a difference; shape, unverified against stock; the helper argument remains a difference; shape". This is an editing error in the canonical register row. Restore the single original status text.

RECONCILIATION NOTES:
- Earlier findings, current status: (1) wrong gap-register file in both sweeps: RESOLVED (slice-12 sweep, slice-13 sweep, gap-register.md:717/:720), though :717 has the duplicated status cell noted above. (2) "snapshot-vs-live iteration" left in the frontier open list: RESOLVED (remaining-frontier.md:487). (3) nested sharing described as an open difference: PARTIALLY RESOLVED. The frontier :487, the slice-13 sweep and the slice-12 AC8 annotation are fixed. options:47 still uses the "Remaining stock differences" label, and manifest:102 still lists it as held. (4) status header: RESOLVED. (5) 071-11 row pointer: RESOLVED, but it introduces the C4 misstatement at status.md:70. (6) first-person wording: RESOLVED.
- 071-13's "Bounded repair epoch" and "Wiring answers" heading dates were changed from 2026-12-10 to 2026-12-09. This is a plausible fix for a date in the future, but the change is not recorded. Note it in the deviation log so it does not read as a silent rewrite of history.
- The closed 071-11 record (:48, :58 still say "retained aliasing gap") was correctly left alone. The prospective supersession is recorded in the 071-12 and 071-13 sweeps.
- I did not re-check the acceptance criteria or source quality. Product and test bytes were not examined beyond doc claims. As instructed, I ignored the helper prompts' main...HEAD file list (it includes the unrelated vendor branch).
- No Scout index was available, so this review is direct reads only (UNINDEXED). Graph, impact and affected-test analyses are UNKNOWN, not clean.


## History: reconciliation at 4f0bd608 (needs-changes), preserved verbatim

VERDICT (combined, covers 071-12 and 071-13): needs-changes

REASONING:
Most of the docs-only change matches the cleared source. It marks the slices REVIEWED at `6541248c` and says they are not yet reconciled, done or published. It keeps 304 required and 0 accepted. The C4 `[]` control conflict, the C5 public API shape and the other closure-batch holds are unchanged. The closed 071-11 record is not rewritten. It records one owner exception (`f99812cf…`) and a separate 071-13 trial skip (`b12a1c68…`). Both are described as faithful summaries, not native event exports or a counter reset. The original rule (three consecutive non-improving attempts on one issue) is kept apart from the earlier, stricter stop, which is shown as history. The counts (4 intended red failures, 50 passing, 54 SR-09, 214 combined) match the custody artifact. The renderer mock seam, the finite-versus-endless chain limit and the 071-12 owner answer are disclosed honestly; the 071-12 owner answer is left unrecorded, not made up. One sweep claim is wrong, though, and two live SR-09 difference statements are now stale or contradict the slice.

SPECIFIC ISSUES:
- docs/specs/071-alloy-full-parity-completion/slice-12-sr09-zero-survivor-callback.md:98 and slice-13-sr09-empty-emission-replay.md:156 — (High) The gap-register "No-op: no SR-09 row" points at the wrong file. `slice-01-gap-register.md` does have no SR-09 rows. But the campaign register cited elsewhere (manifest owned paths "gap register"; frontier C4 row "gap-register SR-09.3") is `docs/delivery/gap-register.md`, and it holds SR-09.1 to SR-09.6 (:717-722). 071-11 updated that file (slice-11:55). SR-09.4 still reads "replay on page subscribe unverified | unresolved", which is stale after 071-13. SR-09.1 does not mention the zero-survivor call or the empty marker. Fix: add a dated source-fact update (no acceptance) to SR-09.1 and SR-09.4, or give a correct no-op reason against that file.
- docs/delivery/remaining-frontier.md:487 — (Medium) "SR-09 differences left open" still lists "snapshot-vs-live iteration". 071-13 now does snapshot fan-out, and :489 and :495 say so. Drop it from the open list or restate it narrowly.
- docs/specs/071-alloy-full-parity-completion/function-value-contract-options.md:47 (and remaining-frontier.md:487 "shared nested item objects") — (Medium) These still call shared nested item objects a "remaining stock difference … a retained aliasing gap". 071-13 says the opposite (:34 "nested items stay shared, as in stock"; :162 and :230 "intentional and stock-retained"). Make the two framings agree (stock-retained sharing, not an open stock difference), or say why it stays a gap.
- docs/delivery/status.md:7 (nonblocking) — The "Last update: … SR-09 stop-frontier checkpoint" header was not refreshed.
- docs/delivery/status.md:70 (nonblocking) — The live 071-11 row still lists "Replay … zero-survivor callback … stay open" with no pointer to the closure row at :73.
- slice-12…:84 (nonblocking style) — "my test wiring" is first-person wording in the deviation log.

RECONCILIATION NOTES:
- Fix the gap-register disposition in both sweeps. The SR-09 rows live in `docs/delivery/gap-register.md`, not `slice-01-gap-register.md`. Update SR-09.4 (replay) and SR-09.1 (zero-survivor and empty marker) as dated source facts with no acceptance credit, or give a reasoned no-op against the correct file.
- Make the open SR-09 difference list in the frontier (:487) and the options note (:47) agree with the slice: snapshot fan-out is done, and nested-item sharing is stock-retained.
- Everything else is faithful: the history is kept, no parity, demo or stock-proof claims are made, there is no scope creep, and the source and test diff `654..4f0b` is empty. I read the docs patch, the gap register and the custody artifact without an index (UNINDEXED); graph, impact and affected-test analyses are unknown, not negative. I did not re-check the acceptance criteria or source quality, as instructed.
