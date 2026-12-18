---
status: DRAFT
dependencies: [072-02]
last_verified:
---

## Slice 072-01 — Demo site on the martech library path

**Goal:** A runnable EDS demo site, built from a copy of `probes/eds-testbed` (aem-boilerplate), uses `initMartech`/`martechEager`/`martechLazy` with `martechConfig.airlock`, a reserved hero, and one XT content block, served from local recorded fixtures.

**DoR:**
- ✅ 069-03 and 069-05 DONE (library exists).
- ⬜ 072-02 DONE (hero reserve pass-through). Until then the site may stub the hero.

**Acceptance Criteria:**

1. **Runnable layout.** The demo lives under a documented directory laid out so `aem up` works from its root (git-repo-root requirement in the testbed README). The README states the exact local start command. The testbed itself is not modified.
2. **Product entry.** The site calls `initMartech(webSDKConfig, martechConfig)` with `martechConfig.airlock = { bundleUrl, workerUrl, reservedPlacements }` (the last key is added by 072-02; the hero handle comes from `reservePersonalization`), no handle, no `AIRLOCK_BOOT` and no pre-booted chamber; `martechEager` and `martechLazy` run in the standard EDS phases.
3. **Hero and XT block.** The hero reserves its slot before paint in `loadEager` via `reservePersonalization`; one content block is the XT target. Both are filled only from fixtures.
4. **Fixtures, not live.** All vendor hosts are answered from local recorded or synthetic fixtures (the 070-03 preflight route helper may be reused, not modified). Fixture Target modifications use only `setHtml`, `setText`, `setAttribute`, `setImageSource`. A `customCode` fixture exists only as a negative case that must render nothing.
5. **No secrets or real IDs.** Config uses placeholder org and datastream values; a test fails if a value matches a real ID shape or a known secret pattern.
6. **Smoke check.** A hermetic test loads the site against fixtures in real Chromium and asserts: hero and block render the fixture offers, one page-view hit, one display, no unexpected egress.

**Check command:** `npm test -- test/adobe-072-demo-site.test.js` (new file; adjust to the repo's runner) and `bash oracle.sh`.

**Not in this slice:** live run, OpTel variants (072-04), acceptance-map rows (072-03).
