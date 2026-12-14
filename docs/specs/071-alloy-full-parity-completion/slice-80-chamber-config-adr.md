---
status: done
frame_review: false
dependencies: [071-68, 071-69]
last_verified: 2026-12-14
---

## Slice 071-80 — Chamber config file ADR (docs only)

**Goal:** Write [ADR-0074](../../decisions/adr-0074-chamber-config-file.md), the design of the per-chamber config file `airlock/chambers/<name>.config.js`, and the implementation slice plan 071-81 to 071-89. No code under `src/`, `adapters/`, `connectors/` or `rig/`, and no acceptance-map row status change.

**Plain summary.** The owner decided that site-written Alloy callbacks move into one file the chamber loads, and that the page's Alloy settings stay plain data. This slice records the details the decision left open (which page keys may override, what each failure says, which Alloy options the file accepts, CSP and Trusted Types), places the approved D1 to D4 settings on the right side of the split, and plans the code slices, including where the 12 retry rows and SR-22.3 land.

**Decision record.** Owner decision `owner-decision-chamber-config.md` (sha256 `d761f830602f4e0d5a87f1ddefd543d05beacd42e6d6ff2fbacbdd6a63d7eefe`), superseding the never-implemented D5 rule, with D1 c, D2 out, D3 yes, D4 no kept. The parent coordinator directed: "First an ADR slice that settles the file's open items ... then implementation slices. SR-22.3 (filterClickProperties) now lands in the chamber file."

### Acceptance criteria

1. **ADR exists in the repo format.** `docs/decisions/adr-0074-chamber-config-file.md` has Status (Accepted), a plain-language summary, Context, Decision Options Considered, Recommended Decision, Consequences and an index line in `docs/decisions/README.md`.
2. **Page data-only override (a).** The ADR states the one page-versus-file rule (page = data the host must read or vet before the chamber exists; file = everything Alloy consumes), derives each key's side from it, and lists the allowed override keys, precedence over the chamber file, and validation.
3. **Failure modes (b).** The ADR gives the exact errors for a missing file, a file that throws at load, a callback that throws at run time, and a site-supplied function in the page's Alloy configure options, and a passed `shouldProcessEvent` (host options are outside the function rule); a missing or blocked file fails boot.
4. **v1 options (c).** The ADR lists the accepted options and the blocked or data-out ones with a reason each (including `subscribeRulesetItems`, `getPlayerDetails` and the media tracker).
5. **CSP and Trusted Types (d).** The ADR states the allowance for the config path and the per-environment file guidance.
6. **Side-of-split table (e).** The ADR places each D1 to D3 setting on the page or chamber side, keeping the approved behaviour, and states that D4 still holds and what narrows.
7. **Amendments (f).** ADR-0065 carries an "Amended by ADR-0074" note without a rewritten decision; the ADR states how ADR-0063 and ADR-0071 relate; `design-limit-classification.md` points its D5 line and the 12 retry rows to ADR-0074.
8. **Slice plan (g).** The ADR plans slices 071-81 onward, each with its rows and the stock evidence it needs under ADR-0039, places SR-22.3, the 12 folded retry rows, D1, D2, D3 and D4, and names the slices that reuse the stock evidence saved on the `071-75-retry-slice` branch (071-83, 071-84) without merging it.
9. **Owner answers.** The ADR records the owner answers to Q1 to Q6 (`owner-decision-07180-q1-q5.md`, sha256 `200671262336c961a23bc9fc2a4154b036e4a5a408cdc7298dd3e2fe1370e6e7`; `owner-decision-07180-q6.md`, sha256 `53d2605f352f7d8db3b0d5f4b844b853d278684c4086124c30958ae2c678a8b9`); no OPEN marker remains, and the ADR-0065 amendment records the `shouldProcessEvent` and `__adobe` removals.
10. **Real citations.** Every load-bearing claim about current code carries a `file:line` that exists on this head.
11. **Minimal edits.** Only docs change: the ADR, this slice file, the ADR index line, the ADR-0065 note, `design-limit-classification.md`, and one 071-80 row each in `spec.md` and `docs/specs/README.md`. No acceptance-map, gap-register or row status change.
12. **Verification.** `jig lint` reports no new error in files this slice touches (the pre-existing `spec.md` `LINT_STATUS` error and others elsewhere are unchanged); `bash oracle.sh` composite 1.0000; the 071-55 and 071-56 checker tests pass; `git diff --name-only` against `ecdb1f28` lists docs only.
13. **Fresh review.** The head carries `Jig-Spec: 071-80`; the coordinator's independent Opus review records `Jig-Review`; the slice flips to `done` at stamp time. Reviews v6 to v8 failed and were addressed; v9 to v13 passed (v13 on the pre-rebase range ending 0499d3dc); the rebase onto 25680fe8 and this stamp were reviewed at head 39b49c7e308354942ab15b7f45a01ae1c49edc12; the ADR is Accepted and 071-80 is done at the stamp (Q1 to Q6 are answered).
