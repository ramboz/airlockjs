# EDS Target demo (spec 072, slice 01)

A small AEM Edge Delivery Services site that runs the Airlock martech library with a **reserved hero** and one
**Target XT content block**. Everything is answered from local fixtures: no Adobe, Target, Analytics or OpTel
call leaves your machine, and every ID in the code is a placeholder.

## Run it

From the repository root (needs the pinned Alloy bundle, read in place and SHA-checked):

```sh
AIRLOCK_ALLOY_BUNDLE=/path/to/alloy-2.31.1.min.js node demos/eds-target/build.mjs
bash demos/eds-target/stage.sh        # serves http://localhost:3112
```

`aem up` only works from a git repo root, so `stage.sh` copies the demo into a scratch git repo
(`$TMPDIR/airlock-eds-target-demo`, with a GitHub-shaped `origin`) and runs `npm run up` there. `probes/eds-testbed`
is not touched.

`aem up` serves the pages but nothing answers the vendor hosts, so the personalization calls fail and the page
shows its control content. The automated smoke test (`test/adobe-072-demo-site.test.js`, run with
`AIRLOCK_REAL_CHROMIUM=1`) serves the same site in Chromium and answers the vendor hosts from `fixtures/`.

## What it shows

- `scripts/scripts.js`: `reservePersonalization` (hero box sized before paint) -> `initMartech` with
  `martechConfig.airlock = { bundleUrl, workerUrl, reservedPlacements }` -> `updateUserConsent` ->
  `martechEager`; `martechLazy` in `loadLazy`; `martechDelayed` in `loadDelayed`. No handle, no `AIRLOCK_BOOT`.
- Hero (`demo-hero` scope): an `html-content-item` filled into the reserved box.
- XT block (`demo-xt-offer` scope): `setText`, `setHtml`, `setAttribute`, `setImageSource` dom-actions.
- `fixtures/interact-customcode.json`: negative case; `customCode` must render nothing.
- Placeholders live in `scripts/demo-config.js`. The consent object stands in for a real consent banner.

Not here: live runs (072-05), OpTel variants (072-04), acceptance-map rows (072-03).
