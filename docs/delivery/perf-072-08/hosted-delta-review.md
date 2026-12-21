# 072-08 hosted delta review receipt: adobe-rnd/airlock-eds-demo

Reviewer: Opus delta review (claude-opus-5.5), two rounds. Hosted commit (local, **not pushed**): `519a05d98a0a555e1858ee528293e28fe44f0c54`, parent `9373f891868f2784efafc3d6a098e3db0abcf2e4`, generated from airlockjs@`8cce203d` with `generate-hosted.mjs <dir> --tree min`.

## Round 1: GO for 79a86089395f19e511177f474506b25f54dea0eb (generated from airlockjs@32f67aec)

- **Regeneration:** a fresh `--tree min` regeneration is byte-identical to `git archive 79a8608` (`diff -r`, `.airlock-generated` included).
- **`scripts/demo-config.js`:** unchanged, SHA-256 `3dfe33ba94ef951d04e20444e77505759a307a7e27ab009dfa0e95718b749a16` on 4d17424, 9373f89 and 79a8608; its org and datastream IDs equal those in `~/.airlock/demo-072.env` (airlock-072-demo), no 'POC'. (A first generator draft minified this file; that was caught before review and fixed: the minified tree keeps the plain config.)
- **Leaks:** none in the delta (no `@AdobeOrg`/UUID outside demo-config.js, no local paths, corp hosts, tokens, 'POC').
- **Pages:** both keep CSP, `nonce-aem`, demo notice, canonical and `noindex`. The inline prestart snippet carries `nonce="aem"`, its Trusted Types policy mints only the worker URL. At the hosted source commits (32f67aec, 8cce203d, e57e56ad) it is byte-identical to `adapters/eds/prestart.snippet.js`; it drifted only because the canonical snippet later gained the (opt-in) hub-worker start.
- **Real Chromium (network cut except localhost):** `/index.html?rum=stock`, `/index.html` and `/direct.html` reach `__demo.done`, no page errors, no CSP or Trusted Types refusals, including the two new preloads; exactly one worker is created and adopted. (`martechFailed` only because Edge was blocked on purpose.)
- **Harness delta (airlockjs 32f67aec):** `--warm` refused in live, `--report` staged behind the leak scan, partial-output leak scan on crash/SIGINT, 072-08 spent markers. No bypass found.
- **Findings (Low):** minified `scripts/aem.js` lost its comment header (L1); NOTICE said `index.js` "is" aem-martech without saying it is minified (L2); harness leftovers (L3): a crash after the measurement loop (in `buildReport`) skips the partial scan; the SIGINT handler does not close the proxy; a throwing `--report` leaves its staging directory. All local to a run that writes only to git-ignored `rig/out/`.

## Round 2: GO for 519a05d98a0a555e1858ee528293e28fe44f0c54 (generated from airlockjs@8cce203d)

- **Delta since 79a8608:** only `.airlock-generated` (source SHA) and `NOTICE.md`. NOTICE now says the scripts are served minified, that minification strips comments, and where the unminified sources are; this fixes L1 and L2. The reviewer's note that "their licence headers" slightly overstates (only `scripts/aem.js` has one) is accepted as not blocking.
- **Regeneration:** a fresh `--tree min` run from airlockjs@8cce203d is byte-identical to `git archive 519a05d`.
- **`scripts/demo-config.js`:** SHA-256 still `3dfe33ba94ef951d04e20444e77505759a307a7e27ab009dfa0e95718b749a16`.
- **L3 is carried forward** as known residual harness risk (outputs stay in git-ignored `rig/out/`; the live run is scanned by the normal path and by the post-run check).

## Round 3 (final head)

After the guarded offline rerun and Adobe-path regeneration (airlockjs `e57e56ad`), the hosted commit was regenerated with `--tree min` and amended: **`eeb5e3e81fedf6bc25bdb6022624654c88edfc18`**, parent `9373f891868f2784efafc3d6a098e3db0abcf2e4`, local and unpushed. It differs from the round-2 commit `519a05d9` only in `.airlock-generated` (source line now `ramboz/airlockjs@e57e56ad…`). Fresh Opus review of the final tree: **GO**. Regeneration is byte-identical (`diff -rq`), `scripts/demo-config.js` sha256 is still `3dfe33ba94ef951d04e20444e77505759a307a7e27ab009dfa0e95718b749a16`, no leaks and no POC references. The hosted bytes depend on the airlockjs commit named in the marker; later airlockjs commits (receipt, plan, run-record note) are docs only.
