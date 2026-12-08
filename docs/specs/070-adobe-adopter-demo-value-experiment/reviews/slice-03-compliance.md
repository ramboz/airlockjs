---
slice: 070-03 — Offline preflight runner (authoring only)
pass: compliance
verdict: pass
reviewer: Independent compliance reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:48:20Z
prompt_source: review.py implementation / candidate 00a6fac2
---

**VERDICT:** pass

**REASONING:** All six blocking gaps from the first pass are resolved in candidate 00a6fac2 (HEAD 904d99f4), and I found no new behaviour that violates an authoring AC. I reviewed through Scout only. I made no edits and ran nothing, so the 79-test result is the coordinator's and I did not re-run it.

1. **Journey (AC1, §12.2): resolved.**
   - The page has a hero image, three blocks, and an `#offer` with reserved height (mjs:529-531).
   - Link `#act` pushes `LINK_EVENT` through `window.__martech.pushEventToDataLayer`, and `journeyStart` sets `window.__martech` (mjs:561, 579).
   - The frozen configs match the B5 test configs (mjs:400-421). The consent → eager → lazy order is kept (mjs:571-578).
   - The fixture's viewport, screen and locale reach `newContext` (mjs:606, 692). Test:607 asserts them.
2. **Library build origin (AC1, §12.5 item 5): resolved.** `BUILD_PLAN` and its digest are frozen. `checkBundle` checks the plan digest, revision, artifact hashes and toolchain (mjs:391-396, 507-515). `main` records the artifacts and toolchain in the evidence (mjs:688). Test:690-700 names each failed check.
3. **Pre-Chrome checks (AC3): resolved.** The git, fixture, env, labels and hosts checks are real code (mjs:432-501). They run in order through `makeProbes` → `runPreChromeChecks` before assembly or launch (mjs:671-680). The integration tests show each one blocking before launch (test:690-700).
4. **Observables (AC5): resolved.** The evidence now records:
   - the rendered `#offer` text, normalised and capped at 200 characters (mjs:625, 634);
   - body visibility (mjs:635);
   - the synthetic markers, offer scope, fixture digest and page contract (mjs:688).

   Request summaries carry no bodies; test:637 checks the evidence has no `/Users/`, `postData` or `body`.
5. **Settle and pending requests (AC2, AC6): resolved.** After the click, `runArm` waits the delay, calls `martechDelayed`, then waits a quiet window (mjs:583-589). It then waits for every pending route handler to finish before judging validity or placement (mjs:600-623). Test:651-658 proves a late off-list request invalidates the sample and stops the run.
6. **The `env` test: resolved in substance.** The env check now reads `inputs.env` (mjs:452-460), and test:695 proves it blocks. The `env: {}` passed in test:387 is still ignored by `main`, but that test only checks that the default call is blocked at containment, which is true.
   - Also resolved: when both arms show no display, the run now holds instead of passing (mjs:304; test:681-688).
   - Retries: product failures stay in the denominator (test:667-673). An invalid sample stops the run, with no replacement sample (test:640-650).

**SPECIFIC ISSUES:** None blocking.

**RECONCILIATION NOTES:**
- **Build lock is the caller's word.** The builder and `buildLock` are injected (mjs:655-669), so a matching lock is the caller's claim, not independent proof of where the library came from. Independent provenance belongs to the execution and containment gate.
- **Page geometry is a placeholder.** `PAGE_CONTRACT` is labelled "authored placeholder, not measured" (mjs:427). It isn't a measured layout and shouldn't be cited as one.
- **The receipt is a scope check, not proof.** The header comment correctly says the receipt is "a scope check on plain assertions" (mjs:8-9). The wording around mjs:341-344 should not be read as independent verification. A raw launch receipt does not turn into actual containment.
- **Requests after the drain aren't counted.** The pending-request wait covers handlers already started. Anything that starts between the final drain and `context.close()` (mjs:623-643) is not counted. That's acceptable at stub level, but it's a real-browser timing check for later.
- **Real-browser behaviour is still unverified.** Specifically:
  - which asset paths the pinned `index.js` and the built library actually request;
  - whether Playwright intercepts the chamber worker's requests;
  - whether the `origin` header shows up in `request.headers()`;
  - whether headless Chrome requests a favicon.
- **Out of scope:** real containment, browser provisioning and authority, the real 5+5 journey, and acceptance credit are separate gates. Nothing here claims them.
