---
slice: 070-03 — Offline preflight runner (authoring only)
pass: craft
verdict: pass
reviewer: Independent craft reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:51:32Z
prompt_source: review.py pr-review / candidate 7c4a54e4
substrate: shown
applied_skill: pr-review
shown_candidates: [independent-review:high-confidence, servo:agent-loop:high-confidence, servo:autonomy-readiness:high-confidence, servo:quality-gate:high-confidence, access:speculative, adr-workflow:speculative, aem-author-load-rca:speculative, agent-development:speculative, analyze:speculative, arch-review:speculative, attack-surface-analysis:speculative, breakdown-diagnosis:speculative, breakdown-to-next-report:speculative, bug-fix:speculative, build-dashboard:speculative, build-mcp-app:speculative, build-mcp-server:speculative, build-mcpb:speculative, capture:speculative, cardputer-buddy:speculative, challenge:speculative, ci-review:speculative, clarify:speculative, claude-automation-recommender:speculative, claude-md-improver:speculative, claude-security:speculative, climb:speculative, cmr:speculative, code-health:speculative, command-development:speculative, configure:speculative, content-fidelity:speculative, contracts:speculative, cowork-plugin-customizer:speculative, create-cowork-plugin:speculative, create-viz:speculative, custom-connector:speculative, customer-inquiry-intake:speculative, cutline:speculative, daily-production-report:speculative, data-consolidate:speculative, data-context-extractor:speculative, data-visualization:speculative, design-eval:speculative, design-space-explore:speculative, eval-authoring:speculative, example-command:speculative, example-skill:speculative, explain:speculative, explore-data:speculative, faq:speculative, frame:speculative, frontend-design:speculative, get-content-scrape:speculative, hackathon:speculative, handoff:speculative, hook-development:speculative, hosted:speculative, inspection-to-capa:speculative, install-cli:speculative, local-dev:speculative, m5-onboard:speculative, math-olympiad:speculative, maturity:speculative, mcp-integration:speculative, memory-sync:speculative, migrate:speculative, migrate-to-copilot:speculative, morning-plant-pulse:speculative, name:speculative, ncr-writeup:speculative, office-hours:speculative, onboarding:speculative, orient:speculative, patterns:speculative, playground:speculative, plugin-settings:speculative, plugin-structure:speculative, pr-review:speculative, project-artifact:speculative, quote-build:speculative, receipts:speculative, reframe:speculative, release-check:speculative, release-slate:speculative, rfq-to-quote:speculative, root-cause-capa:speculative, routines:speculative, run-preflight:speculative, scaffold-init:speculative, scope-audit:speculative, scout:speculative, scout-autotune:speculative, scout-bench-create:speculative, scout-memory-init:speculative, scout-pr-review:speculative, scout-scrum-master:speculative, security-review:speculative, servo:edd-suitability:speculative, servo:execution-planner:speculative, servo:heartbeat:speculative, servo:oracle-hook:speculative, servo:scaffold-init:speculative, servo:spec-oracle:speculative, session-report:speculative, shape-release:speculative, siege:speculative, skill-creator:speculative, skill-development:speculative, slice-land:speculative, solo:speculative, spec-workflow:speculative, sql-queries:speculative, statistical-analysis:speculative, steward:speculative, supplier-escape-to-alternate-source:speculative, supplier-quote-request:speculative, tdd-loop:speculative, test-pr-in-dev:speculative, threat-model:speculative, trade-study-report:speculative, validate-data:speculative, vision-elicitation:speculative, webpage-replica:speculative, write-query:speculative, writing-hookify-rules:speculative]
---

VERDICT: pass

REASONING: I found no blocker in the staged blobs (`7c4a54e4`) of `rig/adobe-demo-preflight.mjs` and `test/adobe-demo-preflight.test.js`, read against slice 070-03 and `adapters/eds/martech.js`. The runner fails closed everywhere I traced:
- The default run is blocked.
- No browser launches without a minted token and a launcher the caller supplies.
- The eight checks run in order and stop at the first miss.
- Every vendor request goes through a finite, ordered set of fixed synthetic answers (the response matrix) with no default answer. Anything unmatched aborts before an answer is chosen, and a bad harness answer is marked harness-invalid rather than counted as a product failure.
- The 5 stock + 5 library series stops at the first invalid sample and keeps product failures in the count.
- Evidence is sanitized on both the success and failure paths.

The tests are not vacuous:
- The pre-Chrome check stubs record the order they are called in.
- The fake launcher drives real `main` → `runArm` → router paths, including a late off-allowlist request and a navigation fault.
- Assertions are exact: matrix rows per sample, sample order and asset bodies per arm.

The library arm uses exactly `martechConfig.airlock = {bundleUrl, workerUrl}`, and those keys match what `adapters/eds/martech.js:341-402` accepts. The page-journey calls (`initMartech`, `updateUserConsent`, `martechEager`/`Lazy`/`Delayed`, `pushEventToDataLayer`) all match the library's exports at lines 598-610. Everything below is a nit or a risk for a future real run, not a defect in this authoring slice.

Scout was used for indexed discovery. Its freshness was "unverified", so I read the staged source directly. I did not ask Scout for impact or affected-test analysis, so that is unknown, not negative. Per the brief, no tests, scripts or Git writes were run.

SPECIFIC ISSUES:
- `rig/adobe-demo-preflight.mjs:653,685` [nit][impl] — `deps.expectedPins` can be overridden with no limit, and the evidence reports it as `pins` without saying whether it equals the frozen `PINS`. A real run could accept pins that are not the frozen ones while the record looks normal. Suggest adding a `pinsFrozen` boolean to the evidence, or refusing an override outside tests.
- `rig/adobe-demo-preflight.mjs:439-441,686` [nit][impl] — `checkFixture` trusts a digest the caller reports and never hashes the fixture bytes. Unlike the pins, the evidence then records `FIXTURE_SHA256` as if it had been checked. Same for `checkGit` at :432, which trusts the caller's porcelain output. The header comment admits this for containment only; extend that disclosure, or hash the bytes as `loadPins` does.
- `rig/adobe-demo-preflight.mjs:694-697` [nit][impl] — a completed series exits 0 even when some samples are product failures, and `series.productFailures` is left out of the evidence. Readers must count the per-sample flags themselves. Add the count to the evidence so an exit code of 0 can't be read as success.
- `rig/adobe-demo-preflight.mjs:342` [nit][impl] — the doc comment says "one-use-style", but the token in the WeakSet can be reused. The comment should match the behaviour.
- `rig/adobe-demo-preflight.mjs:487-495,653,689` [nit][impl] — `checkHosts` validates the normalized `o.origin`, but the router, matrix and CORS headers use the raw `approvedOrigin`. A trailing slash passes the check and then aborts every page request. That fails closed, so it is only a nit; normalize the origin once in `main`.
- `rig/adobe-demo-preflight.mjs:312` [nit][impl] — `PRIVATE_PATH` only redacts `/Users` and `/home`. macOS temporary paths such as `/var/folders/...` and `/private/...` in harness error messages pass through.
- `rig/adobe-demo-preflight.mjs:90,610` [nit][impl] — future real-run risk. Origin is read from Playwright's `request.headers()`. Earlier rigs used `allHeaders()` (`adobe-b1-replay.mjs:176`) or a `|| "*"` fallback (`adobe-b5-martech.test.js:155`). If Origin is missing there, every vendor request becomes harness-invalid. That fails closed but would block the run. Prefer `await req.allHeaders()`.
- `rig/adobe-demo-preflight.mjs:97-105` [nit][spec] — future real-run risk. As far as I know, Chromium request interception in Playwright answers CORS preflights itself. If so, row 5 is never reached and OPTIONS requests are not recorded. The POSTs are simple `text/plain` requests, so this probably has no effect, but the run card should not rely on row 5 being observed.
- `test/adobe-demo-preflight.test.js:387,397` [nit][impl] — unused stub inputs (`env: {}` passed to `main`, and the page's `waitForFunction`). Dead noise.
- `test/adobe-demo-preflight.test.js:598-638,651-658` [strength][impl] — the main-level integration with the fake launcher checks real orchestration, and the late-egress case is deterministic (the 5 ms timer always fires before the 15 ms one).
- `rig/adobe-demo-preflight.mjs:120-129` [strength][spec] — a wrong-scope or duplicate offer query aborts and never falls through to row 3, and `__view__` is recorded per sample, as AC2 requires.

RECONCILIATION NOTES: No blocker, so no changes are required for 070-03 authoring. Optional follow-ups for 070-03, or before the first run under a browser grant:
1. Add `productFailures` and a `pinsFrozen` flag to the evidence.
2. Disclose, or hash, the fixture digest and git state the caller reports.
3. Normalize `approvedOrigin` once.
4. Switch to `allHeaders()` for the Origin check.

Keep the preflight-auto-answer risk and the "is the matrix adequate for the real journey" question as assumptions about the real run. They are not 070-03 failures. Peer contract unavailable; this was an independent craft pass only, with no compliance re-litigation.
