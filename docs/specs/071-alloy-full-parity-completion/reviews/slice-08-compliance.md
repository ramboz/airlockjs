---
slice: 071-08 — Transient same-page click grouping
pass: compliance
verdict: pass
reviewer: code-review (d499b63e, fail) + jig:reviewer (a86cb42f)
reviewed_at: 2026-12-09T02:12:39Z
prompt_source: review.py implementation 071-08
---

VERDICT: pass
REASONING: An independent code-review of d499b63e failed one High defect: a page_title-only named event received `params.xdm={web:{webInteraction}}` and lost the connector's default pageViews eventType and webPageDetails. a86cb42f seeds the same base as connectors/alloy/connector.js toXdm (link-click.js:252-258), and eds-boot-alloy.test.js:1615-1626 pins eventType, webPageDetails and the recalled webInteraction. The jig:reviewer re-review of a86cb42f found AC1-AC10 met. Grouping turns on only for the literal true (link-click.js:130), and the modern filter runs before the save decision. A valid link that is sent now clears the snapshot (:238), and a Target interaction is sent alone when its link is saved (:168). Recall happens only on a named, non-webinteraction event in the governed enqueue (index.js:2290-2293), and only while consent is open at click time (:233). The snapshot is cleared on a non-granted vector (index.js:1822) and on dispose (:2562, :267), and each handle keeps its own. initMartech owned handles forward eventGroupingEnabled without a filter, and prebooted handles keep their creation-time options (martech.js:354-383; adobe-069-03-martech.test.js:988-993). The coordinator reran 8 SDK-free suites at a86cb42f (232 passed, 120 browser-gated skips) with scoped ESLint clean.
RECONCILIATION NOTES: Record the minimalXdm deviation. Note that the copied toXdm must change when the connector's builder changes.
