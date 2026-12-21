# EDS Target demo (spec 072, slice 01)

A small AEM Edge Delivery Services site that runs the Airlock martech library with a **reserved hero** and one
**Target XT content block**. The automated smoke tests answer every vendor host from local fixtures, so
nothing leaves the machine there. The manual `aem up` run below is **not** hermetic (see "Run it"). Every ID in the
code is a placeholder.

## Run it

From the repository root (needs the pinned Alloy bundle, read in place and SHA-checked):

```sh
AIRLOCK_ALLOY_BUNDLE=/path/to/alloy-2.31.1.min.js node demos/eds-target/build.mjs
bash demos/eds-target/stage.sh        # serves http://localhost:3112
```

`aem up` only works from a git repo root, so `stage.sh` copies the demo into a scratch git repo
(`$TMPDIR/airlock-eds-target-demo`, with a GitHub-shaped `origin`) and runs `npm run up` there. `probes/eds-testbed`
is not touched.

`aem up` serves the pages but nothing intercepts the vendor hosts. **What leaves your machine in that run:** the
page's browser really POSTs to `edge.adobedc.net` (personalization and consent, carrying placeholder IDs) and, in
the sampled OpTel case, to `ot.aem.live`. The placeholder datastream is rejected, so the personalization calls fail
and the page shows its control content. If you need no outbound traffic, block those hosts or use the smoke test. The automated smoke test (`test/adobe-072-demo-site.test.js`, run with
`AIRLOCK_REAL_CHROMIUM=1`) serves the same site in Chromium and answers the vendor hosts from `fixtures/`.

Add `?hubSession=1` to opt in to the hub session (hub worker built; no render applier until S7, so the hero is not filled).

The opt-in has two parts: the config key `martechConfig.airlock.hubSession: true`, and `window.__airlockHubOptIn = true` set in an inline script *before* the prestart snippet (the snippet starts the hub worker only then; the demo's `index.html` sets it from `?hubSession=1`). If the config is on but the flag is missing, the old path runs and `window.__airlockHubFallback` names the reason.

## What it shows

- `scripts/scripts.js`: `reservePersonalization` (hero box sized before paint) -> `initMartech` with
  `martechConfig.airlock = { bundleUrl, workerUrl, reservedPlacements }` -> `updateUserConsent` ->
  `martechEager` (all through the lean loader `martech.js`, which fetches the full library as `martech-core.js`; these calls
  queue behind it and are not awaited before the reveal, spec 072-08); `martechLazy` in `loadLazy` (after they settle); `martechDelayed` in `loadDelayed`. No handle, no `AIRLOCK_BOOT`.
- Hero (`demo-hero` scope): an `html-content-item` filled into the reserved box.
- XT block (`demo-xt-offer` scope): reserved like the hero (`main .offer`), because real form-based Target delivers
  the offer as an `html-content-item` under the named scope and the library renders html only on a reserved scope
  (`fixtures/interact-offers-recorded-shape.json`). Without a matching decision the control offer is revealed by the
  prehide backstop (3 s).
- Page-scope (`__view__`) dom-actions on the offer block: `setText`, `setHtml`, `setAttribute`, `setImageSource`
  (`fixtures/interact-offers.json`).
- `fixtures/interact-customcode.json`: negative case; `customCode` must render nothing.
- Placeholders live in `scripts/demo-config.js`. The consent object stands in for a real consent banner.

## OpTel variant (slice 04)

Operational Telemetry (OpTel, Helix RUM) runs one of two ways, picked by the page URL:

| URL | Variant | Who sends the checkpoints |
|---|---|---|
| `/` (default) | `airlock` | `bootHelixRum` from `scripts/airlock/eds.js`; stock `sampleRUM` egress is neutralized (`window.__airlockOwnsRum`, set in `head.html`), so nothing is sent twice |
| `/?rum=stock` | `stock` | the boilerplate's `sampleRUM`, plus the RUM enhancer loaded in `loadDelayed` |

Both use normal EDS sampling (1 page in 100), so most page loads send nothing. The airlock variant sends only
`top`, `error` and `cwv`, only to `ot.aem.live`, with the sampling minted on the main thread; an explicit
`measurement` consent deny (`window.__demo.rum.setConsent({ measurement: 'denied' })`) holds them at the seal.
It adds no allowlist of its own: the RUM connector's ceiling is the only OpTel egress.

**Known loss in the airlock variant.** It drops the enhancer's interaction and lifecycle checkpoints (`click`,
`viewblock`, `enter`, `navigate`, `formsubmit`, experiment checkpoints and so on; spec 030 bounds). A site that
needs them uses `?rum=stock`. The live `ot.aem.live` wire shape stays unchecked until the owner grants a live run.

Not here: acceptance-map rows (072-03). The one live run is planned in
[slice 072-05's live-run plan](../../docs/specs/072-eds-target-demo/slice-05-live-run-plan.md).

## Hosted copy (slice 072-06)

A public copy runs on `aem.page` from a separate repo (`adobe-rnd/airlock-eds-demo`). It is generated, never hand-edited:

```sh
AIRLOCK_ALLOY_BUNDLE=/path/to/alloy-2.31.1.min.js node demos/eds-target/generate-hosted.mjs <dir-outside-this-repo>
```

The script reads the org and datastream IDs from `~/.airlock/demo-072.env` (override with `--env-file`) and writes them only
into the generated `scripts/demo-config.js`. This repo keeps placeholders. The pages are static files served by the EDS code
bus at `/index.html`. See [slice 072-06](../../docs/specs/072-eds-target-demo/slice-06-hosted-demo.md) for the hosting plan and take-down steps.
