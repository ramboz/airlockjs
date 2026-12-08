---
slice: 070-03 — Offline preflight runner (authoring only)
pass: frame-critique
verdict: needs-changes
reviewer: Independent frame reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:19:03Z
prompt_source: review.py frame-critique / candidate 96853706
---

VERDICT: needs-changes

REASONING: The headers problem and the false-product-result problem are resolved. Every matched response, rows 1 to 5, now carries one fixed header set with an exact allowed origin, credentials `true` and no wildcards (run card §12.4c, lines 211–218). Each row's header policy has its own test (line 261), and a missing or malformed harness response is harness-invalid, never a product negative (line 222, §12.6 line 265, slice AC2 line 23). Freezing the request-header allowlist from source or fixture during authoring (line 216) is a finite input that can be met and tested. The classifier is also bounded: every body that matches no row aborts, and nothing falls through to row 3 (line 209, tests at lines 262–264). One problem remains in the classifier's own contract: row 2's test for the offer request contradicts the card's own evidence row and the repo's own notes on Alloy.

SPECIFIC ISSUES:
- **Row 2 requires an exact scope set.** It answers only when `decisionScopes` "equal exactly the frozen scope" (run card line 204). Any other offer body, including one with an extra scope, aborts and is "never row 3" (line 209).
- **The card expects that extra scope itself.** §6 line 63 asks both arms to record whether `__view__` (Alloy's default page-wide scope) appears in the `propositionFetch` body next to the owned scope.
- **The repo says stock Alloy adds it.** `adapters/eds/index.js:1456` says Alloy keeps its `__view__` default unless scopes are supplied. `test/alloy-connector.test.js:335` calls the automatic `__view__` "the live-Alloy caveat", and only the library connector turns it off (`defaultPersonalizationEnabled: false`, line 345). Nothing in the slice or card shows the stock path doing the same.
- **The authoring contract contradicts itself.** A frozen row 2 that aborts on `__view__` can never produce the §6 "yes" observation. That §6 item is untestable as written.
- **The likely cost:** the stock arm's first offer request aborts at load 1. That is a recorded stop under §7, not a false product result. But a run with zero retries is lost to a classifier input that the repo's own evidence predicts.
- **The retained smoke does not settle it.** It matched `propositionFetch` as a plain substring (line 48), so it cannot tell the two body shapes apart.
- **Suggested fix:** freeze row 2 as "`decisionScopes` contains the frozen scope, and holds only that scope plus an optional `__view__`". Record `__view__` per §6, and add one stub test for each shape.
- **Scout coverage:** I read the files through Scout, with the working tree verified at index commit `cdac011`. The pinned stock Alloy is not indexed, so its exact request body is unknown, not confirmed either way.
