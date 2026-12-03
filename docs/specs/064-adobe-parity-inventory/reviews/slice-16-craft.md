---
slice: 064-16 — B8: release check wiring
pass: craft
verdict: needs-changes
reviewer: fresh-craft-d1a18fbe
reviewed_at: 2026-12-03T19:48:08Z
prompt_source: /Users/ramboz/.copilot/session-state/562ee335-4248-4f66-b8fe-e778e2bd9ab4/files/064-16/prompt-craft2.md
substrate: shown
applied_skill: none
shown_candidates: [independent-review:high-confidence, servo:agent-loop:high-confidence, servo:autonomy-readiness:high-confidence, servo:quality-gate:high-confidence, access:speculative, adr-workflow:speculative, aem-author-load-rca:speculative, agent-development:speculative, analyze:speculative, arch-review:speculative, attack-surface-analysis:speculative, breakdown-diagnosis:speculative, breakdown-to-next-report:speculative, bug-fix:speculative, build-dashboard:speculative, build-mcp-app:speculative, build-mcp-server:speculative, build-mcpb:speculative, capture:speculative, cardputer-buddy:speculative, challenge:speculative, ci-review:speculative, clarify:speculative, claude-automation-recommender:speculative, claude-md-improver:speculative, claude-security:speculative, climb:speculative, cmr:speculative, code-health:speculative, command-development:speculative, configure:speculative, content-fidelity:speculative, contracts:speculative, cowork-plugin-customizer:speculative, create-cowork-plugin:speculative, create-viz:speculative, custom-connector:speculative, customer-inquiry-intake:speculative, cutline:speculative, daily-production-report:speculative, data-consolidate:speculative, data-context-extractor:speculative, data-visualization:speculative, design-eval:speculative, design-space-explore:speculative, eval-authoring:speculative, example-command:speculative, example-skill:speculative, explain:speculative, explore-data:speculative, faq:speculative, frame:speculative, frontend-design:speculative, get-content-scrape:speculative, hackathon:speculative, handoff:speculative, hook-development:speculative, hosted:speculative, inspection-to-capa:speculative, install-cli:speculative, local-dev:speculative, m5-onboard:speculative, math-olympiad:speculative, maturity:speculative, mcp-integration:speculative, memory-sync:speculative, migrate:speculative, migrate-to-copilot:speculative, morning-plant-pulse:speculative, name:speculative, ncr-writeup:speculative, office-hours:speculative, onboarding:speculative, orient:speculative, patterns:speculative, playground:speculative, plugin-settings:speculative, plugin-structure:speculative, pr-review:speculative, project-artifact:speculative, quote-build:speculative, receipts:speculative, reframe:speculative, release-check:speculative, release-slate:speculative, rfq-to-quote:speculative, root-cause-capa:speculative, routines:speculative, run-preflight:speculative, scaffold-init:speculative, scope-audit:speculative, scout:speculative, scout-autotune:speculative, scout-bench-create:speculative, scout-memory-init:speculative, scout-pr-review:speculative, scout-scrum-master:speculative, security-review:speculative, servo:edd-suitability:speculative, servo:execution-planner:speculative, servo:heartbeat:speculative, servo:oracle-hook:speculative, servo:scaffold-init:speculative, servo:spec-oracle:speculative, session-report:speculative, shape-release:speculative, siege:speculative, skill-creator:speculative, skill-development:speculative, slice-land:speculative, solo:speculative, spec-workflow:speculative, sql-queries:speculative, statistical-analysis:speculative, steward:speculative, supplier-escape-to-alternate-source:speculative, supplier-quote-request:speculative, tdd-loop:speculative, test-pr-in-dev:speculative, threat-model:speculative, trade-study-report:speculative, validate-data:speculative, vision-elicitation:speculative, webpage-replica:speculative, write-query:speculative, writing-hookify-rules:speculative]
---

# Fresh independent 064-16 craft review

Source: fresh Sol/default craft agent
`1e2ce8b8-bade-4a8e-a720-e7d05198f8b7`, turn0 response.
The following is the actual returned verdict, not coordinator-authored approval.

VERDICT: needs-changes

REASONING:
The implementation stays within the bounded release-check scope, with meaningful positive and rejection tests. One reporting contradiction remains, confirmed by a read-only reproduction; syntax checks passed, but tests were not run because they write temporary files.

SPECIFIC ISSUES:
- [blocker][impl] rig/adobe-release-check.mjs:147 — Failed comparisons expose `comparison.note: "drift: none among comparable fields"` from `summarize()`, contradicting `drift:true`. Correct or omit that note and test the nested result.
- [strength][impl] test/adobe-release-check.test.js:175 — Payload and response mutations exercise real drift detection.

RECONCILIATION NOTES:
Log the strength; fix the blocker before approval. Verified HEAD `d1a18fbe086bf9ed2bae9414f3bd9d5349af8434`, tree `358f8e5343424e37e1de4447a9907df62c0f9f12`, and prompt SHA. Scout tracked manifest verified; derived views remain unknown. Governing docs were read natively (UNINDEXED). No live-release claim.
