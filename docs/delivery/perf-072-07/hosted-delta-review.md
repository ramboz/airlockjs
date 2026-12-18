# 072-07 hosted delta review receipt: adobe-rnd/airlock-eds-demo

Reviewer: Opus delta review (claude-opus-5.5, code-review agent), one agent across both rounds.
Scope: the hosted-repo commit that adds `/direct.html` (the direct-alloy baseline), on parent `4d174243`.

## Round 1: NO-GO for b18fe6349fd0e178eb64e03cf7a19befecb2b99c (generated from airlockjs@72994da8)

- **Generated output:** a fresh regeneration from airlockjs@72994da8, `diff -r` against `git archive b18fe63`, showed zero differences, including `.airlock-generated`. `scripts/demo-config.js` has the same SHA-256 as on the parent and is unchanged.
- **Leaks:** no `@AdobeOrg`, UUID, `/Users/`, `/var/folders`, corp host or token in the changed files; the only "token"/"internal" matches are inside the minified Alloy, identical to the already-public `scripts/airlock/alloy.min.js`.
- **Licensing:** `plugins/martech/src/index.js` and `acdl.min.js` are byte-identical to upstream `adobe-rnd/aem-martech@1aa3dee`; `plugins/martech/src/alloy.min.js` is identical to `scripts/airlock/alloy.min.js` and the pinned rig bundle; NOTICE.md gives the correct SHA and Apache-2.0.
- **Page safety:** `direct.html` keeps the CSP, nonce scheme, demo notice, canonical link and `noindex` of `index.html`, and uses the shared `demo-config.js`. The `index.html` hints only change fetch timing; its modulepreloads are honoured.
- **Smoke (network cut):** `/direct.html`, `/index.html` and `/index.html?rum=stock` had no page errors and reached `__demo.done`; only `edge.adobedc.net` was attempted and it was blocked.
- **Finding 1 (Medium):** the CSP (`script-src 'nonce-aem' 'strict-dynamic'`) refused the two un-nonced `<link rel="preload" as="script">` hints on `/direct.html` (`loadingFailed blockedReason=csp` plus a console CSP error each), so the baseline lost its README preloads while the airlock arm kept its modulepreloads. Fix: add `nonce="aem"` to both links.

## Round 2: GO for 9373f891868f2784efafc3d6a098e3db0abcf2e4 (generated from airlockjs@e1267cb3)

- **CSP fix confirmed in real Chromium:** no CSP or preload console messages, no page errors; `plugins/martech/src/index.js` and `alloy.min.js` were each fetched once, by the preloads, and reused. `/index.html` also clean.
- **Delta since b18fe63:** only `direct.html` (the nonces and comment) and the source SHA in `.airlock-generated`.
- **Regeneration:** a fresh regeneration from airlockjs@e1267cb3, `diff -r` against `git archive 9373f89`, showed no differences.
- **`scripts/demo-config.js`:** unchanged from 4d174243 (same SHA-256), so it names the same datastream as the live site, not 'EDS Airlock POC'.
- **Leaks:** no `@AdobeOrg`, UUID, `/Users/`, `/var/folders` or "POC" in the added lines. Licensing unchanged from round 1.
- **Findings:** none.

The airlockjs test `test/adobe-072-demo-site.test.js` now fails on any CSP refusal on `/direct.html` (checked red without the nonce, green with it).
