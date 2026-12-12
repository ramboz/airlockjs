---
status: ready
frame_review: false
dependencies: [071-55]
last_verified: 2026-12-11
---

## Slice 071-56 — offline replay acceptance: count executed offline headless-Chromium replays

**Goal:** (In progress; frontmatter uses `ready` because jig lint allows only draft/ready/done.) Move rows of `docs/delivery/acceptance-map.md` out of `unanchored` only where an *executed, passed*, fully offline headless-Chromium replay of the recorded fixtures (`test/fixtures/adobe-capture/`) asserts that row's behavior. Then publish the recomputed real accepted/required count.

**Plain summary.** Slice 071-55 left 84 rows `unanchored` because their evidence is a recorded-fixture replay gated behind `AIRLOCK_REAL_CHROMIUM=1`. The owner now allows those replays to run locally and count, as long as the run makes no vendor or network calls and enforces that itself. This slice changes the rule, adds the enforcement, runs the replays, records the executed results, and accepts only rows a passed replay really asserts. Differential-only rows, rows with no replay assertion, and the no-evidence, media, push, conversation, live-only and streaming rows stay open. The main tradeoff: the count rises only as far as real assertions reach, so most of the 84 will probably stay open.

**Decision record.** `owner-decision-offline-chromium.md`, sha256 `0f2de15b9f4822c3627ecdbd90f993ad97b39de5a59294e3d83b185f9350888f` (relayed 2026-12-11): "Local, offline headless-Chromium replays of the recorded fixtures may run and count as acceptance evidence, with no vendor or network calls ... Rows still lacking evidence stay open."

### Acceptance criteria

1. **Rule change (cites the decision).** The 071-55 acceptance rule is amended: an executed offline headless-Chromium replay of recorded fixtures counts as acceptance evidence, *only* under criteria 2-4. The map and this slice cite the decision record by name and sha256. The rule does not otherwise loosen: differential or compared-clean results alone never count, and nothing is accepted silently.
2. **Network enforcement.** Every offline replay run installs a Playwright `context.route("**/*")` guard that serves fixture or local-origin requests and aborts any other request, records it, and fails the test. A run-level assertion requires zero non-fixture requests across the run. A RED test, committed before the guard, proves a non-fixture request fails the run. Downloads and vendor or network traffic are forbidden.
3. **Exact run and evidence capture.** The offline run command is `AIRLOCK_REAL_CHROMIUM=1 npx vitest run <gated replay files> --reporter=json --outputFile=<evidence path>`, headless, with the playwright-cached Chromium. The JSON reporter output (per-test status; skipped tests are not executed) is saved in the repo under a named evidence path together with the head SHA, the command and the guard's recorded request count. The checker reads that file.
4. **Per-row acceptance rule.** A row becomes `accepted` only if (a) a test recorded as executed and passed in the evidence file asserts that row's behavior, (b) the map records its test file, test name and assertion anchor, and (c) an independent per-ID review entry (PASS) exists in `acceptance-review-071-56.md`. The checker fails an accepted row whose test is skipped, absent or failed in the evidence file, or whose test is still lexically gated without a recorded executed result.
5. **Recomputed count.** The checker recomputes accepted/required from the map. The count is published in the map header, the spec, the README/status board, the gap-register qualifiers and the CHANGELOG, with the unchanged qualifier that release closeout blockers 3 and 4 remain open.
6. **Everything else stays open with a reason.** Differential-only rows, rows with no replay assertion, and the no-evidence, media, push, conversation, live-only and streaming categories stay open, each with a reason in the map. Reclassified rows carry a reason for the new category.
7. **Checker hardening.** `gatedAt` in `test/helpers/acceptance-map-check.js` no longer misses a gated test whose title also appears earlier outside the gated block (the 071-55 MINOR residual); it checks every occurrence of the title.
