---
slice: 071-04 — Device orientation fallback
pass: craft
verdict: pass
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-08T21:05:46Z
prompt_source: review.py pr-review, 071-04, baseline
substrate: shown
applied_skill: none
shown_candidates: [independent-review:high-confidence, servo:agent-loop:high-confidence, servo:autonomy-readiness:high-confidence, servo:quality-gate:high-confidence, access:speculative, adr-workflow:speculative, aem-author-load-rca:speculative, agent-development:speculative, analyze:speculative, arch-review:speculative, attack-surface-analysis:speculative, breakdown-diagnosis:speculative, breakdown-to-next-report:speculative, bug-fix:speculative, build-dashboard:speculative, build-mcp-app:speculative, build-mcp-server:speculative, build-mcpb:speculative, capture:speculative, cardputer-buddy:speculative, challenge:speculative, ci-review:speculative, clarify:speculative, claude-automation-recommender:speculative, claude-md-improver:speculative, claude-security:speculative, climb:speculative, cmr:speculative, code-health:speculative, command-development:speculative, configure:speculative, content-fidelity:speculative, contracts:speculative, cowork-plugin-customizer:speculative, create-cowork-plugin:speculative, create-viz:speculative, custom-connector:speculative, customer-inquiry-intake:speculative, cutline:speculative, daily-production-report:speculative, data-consolidate:speculative, data-context-extractor:speculative, data-visualization:speculative, design-eval:speculative, design-space-explore:speculative, eval-authoring:speculative, example-command:speculative, example-skill:speculative, explain:speculative, explore-data:speculative, faq:speculative, frame:speculative, frontend-design:speculative, get-content-scrape:speculative, hackathon:speculative, handoff:speculative, hook-development:speculative, hosted:speculative, inspection-to-capa:speculative, install-cli:speculative, local-dev:speculative, m5-onboard:speculative, math-olympiad:speculative, maturity:speculative, mcp-integration:speculative, memory-sync:speculative, migrate:speculative, migrate-to-copilot:speculative, morning-plant-pulse:speculative, name:speculative, ncr-writeup:speculative, office-hours:speculative, onboarding:speculative, orient:speculative, patterns:speculative, playground:speculative, plugin-settings:speculative, plugin-structure:speculative, pr-review:speculative, project-artifact:speculative, quote-build:speculative, receipts:speculative, reframe:speculative, release-check:speculative, release-slate:speculative, rfq-to-quote:speculative, root-cause-capa:speculative, routines:speculative, run-preflight:speculative, scaffold-init:speculative, scope-audit:speculative, scout:speculative, scout-autotune:speculative, scout-bench-create:speculative, scout-memory-init:speculative, scout-pr-review:speculative, scout-scrum-master:speculative, security-review:speculative, servo:edd-suitability:speculative, servo:execution-planner:speculative, servo:heartbeat:speculative, servo:oracle-hook:speculative, servo:scaffold-init:speculative, servo:spec-oracle:speculative, session-report:speculative, shape-release:speculative, siege:speculative, skill-creator:speculative, skill-development:speculative, slice-land:speculative, solo:speculative, spec-workflow:speculative, sql-queries:speculative, statistical-analysis:speculative, steward:speculative, supplier-escape-to-alternate-source:speculative, supplier-quote-request:speculative, tdd-loop:speculative, test-pr-in-dev:speculative, threat-model:speculative, trade-study-report:speculative, validate-data:speculative, vision-elicitation:speculative, webpage-replica:speculative, write-query:speculative, writing-hookify-rules:speculative]
---

VERDICT: pass

REASONING:
The orientation change in `core/stock-context.js:67-88` is small and readable, and it matches the 071-04 rules. A recognized type passes through unchanged. Only the first hyphen segment counts, so `portraitX` is rejected. Otherwise the code tries the portrait query, then the landscape query, calling `matchMedia` with `win` as its `this`. It never fills orientation in from screen width and height. A throwing or malformed fallback drops only this field, and the warning is fixed text with no input or error value in it. The tests in `test/stock-context.test.js:236-321` use fake page inputs and cover:
- an unusable orientation property
- a missing or non-callable `matchMedia`
- a malformed result, and throwing calls, results and getters, with a check that the warning hides the secret
- reading `matches` once per query
- the call order and the window binding
- turning the device group off, and the field denylist
- the projection through the existing chamber shim and the EDS event-hook helper, with no edits to either

I found no blockers. Everything below is a nit. I only read the source; I ran nothing, and Scout was not used, so these findings are UNINDEXED.

SPECIFIC ISSUES:
- core/stock-context.js:70,72 — [nit][impl] The comment says "Any trouble drops only this field," but `screen.orientation` / `.type` is read before the `try`. If that getter throws, the error escapes the whole collector and no device field is kept. This is probably how the code already behaved, and the acceptance criteria only cover a throwing *fallback*. Still, either narrow the comment or move the property read inside the guard.
- core/stock-context.js:84 — [nit][impl] `console.warn` is a global that is not taken from `win`, which goes against the module header's claim that "every global is read from the injected `win`" (lines 34-35). Either note the exception in the header or reword the header.
- core/stock-context.js:84 — [nit][impl] Collection runs at boot and again on throttled change events, so a page with a permanently broken `matchMedia` will log this warning on every collection. Consider warning only once.
- test/stock-context.test.js:281-289 — [nit][impl] No test checks that the benign paths log nothing: a missing or non-callable API, or no query matching. The intended behaviour is a silent omission, and a test would stop a future change from adding noise there.
- test/stock-context.test.js:291-312 — [nit][impl] The spy is restored by `warn.mockRestore()` inside the loop. If an assertion fails partway through, the spy is never restored and can leak into later tests. A `try/finally` or `afterEach` would fix that.

RECONCILIATION NOTES:
- Nothing in the implementation departs from the slice's acceptance criteria.
- The orientation property is read outside the exception guard. If that is how it already worked, the deviation log should say the "drops only this field" isolation covers the fallback only.
- As the slice requires, this stays implemented but unverified against stock Alloy: there was no recorded comparison and no browser run, so it gets no parity credit.
