---
slice: 070-03 — Offline preflight runner (authoring only)
pass: reconciliation
verdict: needs-changes
reviewer: Independent reconciliation reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:53:51Z
prompt_source: review.py reconciliation / candidate 7c4a54e4
---

VERDICT: needs-changes

REASONING: The deviation log is honest and the claims I checked are true. The only blocking problem is one stale board line. I checked these claims:
- **Same files that craft reviewed.** The staged runner and test files are byte-for-byte the ones in `7c4a54e4`. Compliance reviewed `00a6fac2`, which differs only by an unused two-line `hashOf` helper that `7c4a54e4` removes.
- **Nothing else changed.** From the slice's frame (`dbc5df1d`) to `7c4a54e4`, only the runner and its test file changed. `rig/adobe-b1-replay.mjs`, `package.json`, the adapters and the runtime were untouched. So the sweep's "No-op" line holds, including the replay helper keeping its defaults.
- **Running the file directly stays blocked.** It calls `main({})`, which stops at the containment check.
- **The 9 demo and 304 parity counts are unchanged.** Status still shows 0 of 9 and 0 of 304.
- **Review leftovers are carried forward, worded generally.** The log carries the caller-supplied digest, Git state and build lock, the pin override and product failures staying in the record. Several craft nits sit only under broad phrases: Origin read through `headers()` versus `allHeaders()`, the preflight request being answered automatically, the origin not being normalized, and redaction missing `/var/folders`. They fall under "origin and preflight headers" and "safe evidence handling". Compliance's points (placeholder geometry, requests after the final drain, asset paths, worker routing, favicon) map to "#offer timing and geometry", "final observation boundary", "real asset paths", "worker routing" and "background requests".
- **No authority claim and late checks kept.** Nothing claims acceptance, product proof, real-browser execution, campaign completion or new permission. Status and the manifest keep formal execution behind verified containment, the locked toolchain and separate admission. The deferred list keeps the real-runtime checks.

SPECIFIC ISSUES:
1. **[blocking, docs] `docs/specs/README.md:243` still shows 070-03 as `IN_PROGRESS (airlock-delivery-continuation)`.** The slice frontmatter now says `REVIEWED`, and the sweep says the generated board "carries lifecycle state". Regenerate the board, or confirm with `workflow.py check-board`, before publishing.
2. **[minor] `docs/delivery/status.md` marks the runner milestone `done (authoring only)` while the slice is only `REVIEWED`, not `DONE`.** Either wait to mark it done until reconciliation passes, or reword it as "reviewed (authoring only)" so status doesn't get ahead of the board.
3. **[minor] The manifest line "Reviewed on runner patch `7c4a54e4`" is slightly imprecise.** Compliance reviewed `00a6fac2`. The difference is only the removal of an unused helper, but saying "compliance on `00a6fac2`, craft on `7c4a54e4` (only change: removed unused `hashOf`)" would be exact.

RECONCILIATION NOTES:
- **Optional extra deferred items.** You could add the craft nits explicitly: `allHeaders()` for Origin, normalizing the approved origin once, `/var/folders` and `/private` redaction, and the "one-use-style" token comment. Their current coverage under general phrases is acceptable.
- **Stale assumption.** The slice's third assumption, about adding a strict mode to the replay helper, is effectively settled by the first deviation entry (the strict logic was copied into the runner instead). You could mark it resolved.
- **Evidence limits.** I didn't use Scout. Git object checks were enough for these facts, so Scout impact and affected-test results are unknown, not negative. The 79 passing tests and lint come from the coordinator; I didn't re-run them. I wrote no files, ran no tests, opened no browser, loaded no SDK, used no network and changed no Git state.
