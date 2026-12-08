---
slice: 070-03 — Offline preflight runner (authoring only)
pass: compliance
verdict: needs-changes
reviewer: Independent compliance reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:38:15Z
prompt_source: review.py implementation / candidate 8dd8894f
---

**VERDICT: needs-changes**

**REASONING**

I used Scout on the exact worktree. The index was verified current at 592da11f, and the two staged files were read through Scout from the working tree. I did not separately confirm their bytes match 8dd8894f. I did not run anything.

Five of the seven criteria hold, at least in part:

- **AC2 (strict replay) mostly holds.** The ordered matrix, the exact header set, the origin check, scope handling, the one-offer limit per sample, abort-by-default and record-before-answer are all in place (mjs:75-134, 176-229). Tests cover each matrix row (test:49-222).
- **AC4 (SDK-free) holds.** There's no browser, network or SDK import, and a source scan test enforces it (test:401-409). Both fake launchers throw if called.
- **AC6 (zero retries) holds for sequencing.** Loads run 5 stock then 5 library, with no retry, a stop at the first invalid sample, and an agreement check within each arm (mjs:285-304).
- **AC7 (claim limit) holds.** The slice states the limits (slice:11-13, 29-36) and the runner header disclaims acceptance (mjs:10).
- **Launch gate holds.** No raw launch path exists. The token is explicitly described as "a scope check on plain receipts, NOT a security boundary" (mjs:352-353), and launches only go through an injected launcher. A plain assertion is never treated as actual containment.

The gaps are in AC1, AC3 and AC5, plus one timing gap that affects AC2 and AC6.

**SPECIFIC ISSUES**

1. **AC1: the journey changes frozen values (run card §12.2).**
   - The page has no hero image and no reserved height on `#offer` (mjs:369).
   - The click targets a button with no handler (mjs:369, 438). §12.2 requires a page-owned link whose handler calls `pushEventToDataLayer('web.webinteraction.linkClicks', …)`, so no link event is ever emitted.
   - The arm config is not "the test's webSDKConfig and martechConfig". For example, it uses `dataLayer: false` and `trackPageView: true`, and leaves out `autoCollectPropositionInteractions` and `personalizationTimeout` (mjs:409-410, compared with test/adobe-b5-martech.test.js:27-32).
   - No viewport or locale comes from the s10-base fixture (mjs:428).

2. **AC1 and §12.5 item 5: the library's origin is not proven.**
   - `build.library` and `buildLock` both come from the caller and are only checked against each other (mjs:474-477, 390-392). Nothing ties the served `/martech/index.js` to `adapters/eds/martech.js` or to committed source.
   - The bundle hash is never written to the evidence record (mjs:501).

3. **AC3: most §12.5 checks are names, not code.**
   - Checks 2, 4, 6, 7 and 8 (clean tree, fixture digest, proxy variables and download paths, synthetic labels, expected host set) exist only as caller-injected probe slots (mjs:255-269). No implementation ships with the runner.
   - The §12.6 cases for "proxy set", "tree dirty", "fixture digest differs" and "lacks synthetic label" pass only because the test's stub returns `{ok:false}` (test:248-271). That proves the stop-on-first-miss order, not the checks themselves.
   - The consent value and request id carry no synthetic label (mjs:117, 75).

4. **AC5: the rendered `#offer` text is not recorded.** The runner stores a three-way bucket (`expected`, `default` or `other`) instead of the text (mjs:441, 447). Text in the `other` case is lost. §12.2 also requires synthetic labels on identity, consent and request ids in the record, and they are absent (mjs:319-329).

5. **AC2 and AC6: the sample is judged before late requests arrive.**
   - Validity and placement are read right after `page.click` returns, with no wait for in-flight requests to finish (mjs:437-449). The context is then closed (mjs:454).
   - Requests fired after that moment (the click's event, a late display or collect send, or an off-allowlist host) can miss the verdict. A sample can then be marked valid, or its placement `none`, while traffic it should have checked never was.
   - No test covers this.

6. **Test quality (low): one assertion can't fail.** test:377-378 passes an `env` field that `main` never reads (mjs:465), so the "viaEnv blocked" assertion is always true.

**RECONCILIATION NOTES**

- If both arms show placement `none`, the run counts as `equal` and passes (mjs:300). That contradicts §12.3 predicate 1 (one display report). Record it as a deviation or make it a hold.
- The header comment's "independently reported process-tree control" (mjs:6-8) is stronger than the plain-object check behind it. Align it with the disclaimer at mjs:352.
- These are unverified until a granted run:
  - the asset paths the real pinned `index.js` and the built library actually request;
  - whether Playwright context routing catches requests from the chamber worker;
  - whether `request.headers()` exposes `origin` on the edge POSTs and beacons;
  - whether headless Chromium makes background requests such as `/favicon.ico`.

  The stub integration test (test:424-464) replays its own hard-coded request list, so it cannot prove any of these.
- Browser provisioning and authority, the real journey, the bands and vendor confirmation all remain separate gates. Nothing here is acceptance.
