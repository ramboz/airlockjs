---
slice: 070-03 — Offline preflight runner (authoring only)
pass: frame-critique
verdict: pass
reviewer: Independent frame reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:22:03Z
prompt_source: review.py frame-critique / candidate dbc5df1d
---

VERDICT: pass

REASONING: The default-scope finding is resolved. The offer row now admits the owned scope alone, or the owned scope plus `__view__`, each listed once and in either order. Whether `__view__` is present is recorded per arm, the body is not normalized, and no difference between arms is called acceptable (slice AC2 line 23; run card line 204 and the classification rules at line 209). A missing owned scope, a duplicate, an unknown scope or `__view__` alone aborts and never falls through to row 3. Both the admitted and the rejected cases have stub tests (AC3 line 24; §12.6 lines 265–266), and the §6 observation at line 63 can now actually be recorded. The fair-comparison rules (§12.3, lines 159–168) and the §8 prerequisites (lines 83–89) are unchanged, so nothing is loosened and no execution approval is implied.

SPECIFIC ISSUES:
- No load-bearing issue remains for SDK-free authoring.
- One runtime risk stays open, outside the authoring claim. Row 3 admits only bodies with no personalization query at all (line 205). If the real page-view or link-event request carries a personalization query, that request aborts and the run stops with a recorded reason. That is a fail-closed stop covered by the named adequacy assumption (line 226), not a false product result. It can only be shown under the separate §8 browser grant.
- Scout coverage: I read the changed files through Scout, with the working tree verified at index commit `f8cf9b3`. The pinned stock Alloy is not indexed, so its exact request bodies remain unknown, not confirmed either way.
