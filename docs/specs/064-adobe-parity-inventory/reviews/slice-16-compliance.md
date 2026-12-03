---
slice: 064-16 — B8: release check wiring
pass: compliance
verdict: needs-changes
reviewer: a4be567a-46c4-4250-85ef-4527a90009dd
reviewed_at: 2026-12-03T19:12:01Z
prompt_source: /Users/ramboz/.copilot/session-state/562ee335-4248-4f66-b8fe-e778e2bd9ab4/files/064-16/prompt-compliance2.md
---

# Independent 064-16 compliance re-review

Source: same retained independent compliance agent
`a4be567a-46c4-4250-85ef-4527a90009dd`, turn1 response.
Candidate: `43fd5f7a38f0e3926cfe34b28ef3de81c58ab441`,
tree `16d343e00af1d497cdb9dd79f26bf55265a6310e`.
The following is the actual returned verdict, not coordinator-authored approval.

VERDICT: needs-changes

REASONING:
Reviewed `43fd5f7a38f0e3926cfe34b28ef3de81c58ab441`. Null/missing rejection and nonblocking DS-02 drift are fixed, but AC1/AC2 still allow metadata equality to stand in for observed behavior. A read-only reproduction returned `pass` using only existing retained fixtures—no live observation.

SPECIFIC ISSUES:
- `rig/adobe-release-check.mjs:79-92` — **High:** Arbitrary pointers, schema-name-only validation and unrestricted live-file selection allow each retained fixture to serve as its own “live” evidence. Comparing `/manifest/vendor` marks A-11, A-13 and DS-12 matched and clears `unchecked`, without checking Launch, Assurance or destination behavior. Require behavior-bearing, row-specific evidence before marking a row checked; missing evidence must remain incomplete. The positive tests at `test/adobe-release-check.test.js:20-32` reproduce this weakness by comparing only the constant vendor label.

RECONCILIATION NOTES:
The file-reference adapter is a real improvement, but capture metadata is not behavioral proof. This finding requires an implementation safeguard and meaningful regression tests—not an actual live run during this slice.

Prompt SHA verified. Existing **UNINDEXED** receipts show 13/18 red and 111 related tests green; no writing tests were rerun. Scout verified this revision’s tracked manifest; derived graph/impact/affected-test evidence remains unknown. Actual release/live acceptance remains outstanding.
