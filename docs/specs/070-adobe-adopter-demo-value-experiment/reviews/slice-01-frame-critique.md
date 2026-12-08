---
slice: 070-01 — Three-arm adopter journey
pass: frame-critique
verdict: pass
reviewer: scout-explore (Claude Opus 5.5)
reviewed_at: 2026-12-08T16:52:52Z
prompt_source: review.py frame-critique 070-01; targeted re-review at a7597e0; draft frame only
---

VERDICT: pass

REASONING:
The amended freeze fixes the earlier finding. It now uses the library's real display behaviour: `applyPropositions` renders the offer without sending a notification, and `martechEager`'s page-view step reports the display. It drops the `render → notifyDisplayed → displayNotificationXdm` chain as belonging to another entry (`day-1-freeze.md:57-58`). Wire checks are still strict, and stock applicability is held behind a hash-verified copy of the pinned file and a recorded run. The one difference it allows (how the display is packaged on the wire) is backed by evidence the owner accepted, so the frame survives the same attack.

SPECIFIC ISSUES:
- **Real entry's display behaviour: fixed.** Section 4 step 3 matches the code:
  - The eager fetch uses `renderDecisions: false` and `sendDisplayEvent: false` (`adapters/eds/martech.js:297-302`).
  - The handle's `applyPropositions` sends "NO notification of its own" (`adapters/eds/index.js:2432-2447`).
  - The page view carries the propositions (`adapters/eds/martech.js:493-503`).
  - The Display check in section 5 (`day-1-freeze.md:91`) and the checklist item in section 6 (`day-1-freeze.md:110`) follow the same model, and a harness-sent display never counts.
- **Wire checks kept.** Section 4 still requires, per arm:
  - exactly one display with the same proposition id, scope and `{display: 1}`;
  - native order, with the display after the render;
  - routing, consent, revocation, failure and link-event checks.

  Request kinds, counts and order are recorded for both arms. Only the display packaging is listed as expected; any other difference is a finding (`day-1-freeze.md:66-71`).
- **The allowed difference is grounded.** AC4 asks for equal vendor semantics, not equal request counts (`slice-01-three-arm-journey.md:48`). The 069-05 AC8 test asserts this exact split:
  - stock ends with `pageViews` followed by a separate `propositionDisplay`;
  - the library sends only `pageViews`, carrying `_experience.decisioning`;
  - both send exactly one display (`test/adobe-b5-martech.test.js:579-595`).

  The owner accepted it on 2026-11-23 (`docs/specs/069-airlock-martech-library/slice-05-library-display-flows.md:43`).
  - Small citation fix: the freeze points to the "status line" of spec 069 (`day-1-freeze.md:64`), but the sign-off is in slice-05 line 43, and the spec 069 header I read shows `status: IN_PROGRESS` (`docs/specs/069-airlock-martech-library/spec.md:2`). This is a documentation gap, not a wrong frame.
- **Stock applicability held correctly.** The freeze calls the AC8 assertions a test expectation, not evidence measured for this source (`day-1-freeze.md:73`). It says the pinned `aem-martech` file is missing from this checkout and no run output exists (`day-1-freeze.md:231`). It lists "the hash-verified pinned stock source and a recorded run of it" as blocking any measurement (`day-1-freeze.md:227`).
  - This is the main remaining risk, and it is disclosed and gated, not assumed. If the pinned stock file does not behave the way AC8 asserts, the recorded run would show that before any comparison.

I read the amended text through Scout. My own keyword searches still reported freshness as "unverified"; I'm relying on your `ensure_fresh` result for a7597e0. This verdict is about the frame only. It does not certify execution or readiness: no runs, no band approval and no permission grants.
