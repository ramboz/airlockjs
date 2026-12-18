---
status: done
dependencies: [072-05]
last_verified: 2026-12-18
---

## Slice 072-06 — Publicly hosted demo

**Goal:** Anyone can open the demo on `aem.page` and see both hero arms and the XT offer decided live by Target.

**Why.** The owner asked "does this mean we have a workable demo I can showcase around?" and chose "Also host it publicly (aem.page) so others can open it" over a local live mode or run-2 screenshots only. Owner approved hosting in principle.

**Choices (coordinator, 2026-12-18).**

1. **Separate repo.** The site lives in a new GitHub repo, `adobe-rnd/airlock-eds-demo` (public; moved there from `ramboz/` because the `ramboz` org cannot get a Config Service site; the adobe-rnd AEM Code Sync installation covers it). This repo keeps placeholders only; its placeholder tests are unchanged.
2. **Real IDs only in the hosted repo's `scripts/demo-config.js`.** The org ID and datastream ID are browser-visible client identifiers on any Web SDK site, so they are not secrets. They still never enter this repo, logs or chat. The property token, report suite and sandbox name are not used by the page and are never written to the hosted repo.
3. **Generated, not hand-edited.** `demos/eds-target/generate-hosted.mjs <dir>` builds the demo, reads the owner's env file, and writes the site to a directory outside this repo. It refuses a target inside this repo or a non-empty directory it did not generate, and fails if any non-page identifier leaks or the IDs appear outside `demo-config.js`. The built Airlock files and the SHA-pinned Alloy 2.31.1 bundle are committed in the hosted repo. Alloy is Apache-2.0 (licence header kept in the file; `NOTICE.md` in the hosted repo).
4. **Content source: the code bus.** EDS loads any `*.html` path from the code repo (verified: `/index.html` on a public boilerplate site answers `failed to load /index.html from code-bus` when absent, and `/head.html` and `/404.html` answer 200). The demo's `index.html` is already a complete document, so it is served as is at `/index.html`. A Config Service site config (code `adobe-rnd/airlock-eds-demo`, content from a new empty Drive folder) sets the content source, so the repo carries no `fstab.yaml`. No Drive content is authored. Trade-off: the bare `/` has no content, so the URL is `/index.html`; to confirm after the site config exists that `/index.html` still comes from the code bus.

**Temporary, internal sharing: the site comes down after the showcase** (owner decision "go-temporary", 2026-12-18). The link goes to internal colleagues only.

**Hosting plan (gate before the first push).** Reviews: [review 1 (FAIL)](../../delivery/hosted-072-06/plan-review-1.md), [review 2 (PASS)](../../delivery/hosted-072-06/plan-review-2.md).

- **URL.** `https://main--airlock-eds-demo--adobe-rnd.aem.page/index.html`. The code bus also serves the same files on `.aem.live`, so the host cannot be restricted to `.aem.page`; only the `.aem.page` URL is shared. No link from product pages. Variants: `?audience=vip` (XT match), `?rum=stock` (stock OpTel).
- **What each page load sends.** To the test datastream through the Edge: one `set-consent` (consent is fixed to accepted, standing in for a banner), one `interact` for scopes `demo-hero` and `demo-xt-offer`, then one `collect` with the page view and the display notifications. A link click adds one more `collect` (seen in run 2). Nothing else leaves the page. `?rum=stock` loads the RUM enhancer from `ot.aem.live`. No form or account data is collected. Alloy sets first-party identifier cookies (ECID and related; third-party cookies are off in the config), which count as personal data in some regions. Consent is fixed to accepted, so the page carries a notice at the top that names the cookies and the Adobe test datastream. A click-to-start consent gate is not built; the owner accepted a test-sandbox demo, and a stricter gate is a follow-up if the audience includes EU visitors.
- **OpTel.** Normal EDS sampling, 1 page in 100. The Airlock variant sends only `top`, `error` and `cwv` to `ot.aem.live`.
- **Egress allowlist.** The library's connector ceilings are the only egress: `edge.adobedc.net` (and the Edge routing host `adobedc.demdex.net`) for Alloy, `ot.aem.live` for OpTel. The Airlock seal holds everything else; nothing is added for this demo. The page's CSP does not restrict `connect-src`, so it is not part of this claim.
- **Abuse and volume exposure.** Anyone with the URL can drive traffic, including bots. Cost lands on a dev sandbox datastream and a dev report suite, not production. Every load is one Edge interact plus one collect. Effects: dev Analytics and Target counts inflate, and Target's visitor counts for the two activities drift. Mitigations: `noindex`, no public links, the URL is shared only by hand, dev sandbox. Watch the datastream's request count in the first days. No rate limiter is available on `aem.page`; if traffic is abusive, take it down rather than throttle.
- **Take-down.** The datastream ID is public in the page, so anyone can call the Edge without the page; only step 2 stops that. (1) Deactivate Target activities "airlock-072 hero A/B" and "airlock-072 offer XT": the page shows control content after the prehide timeout (up to 3 s) and still sends the Edge calls. (2) Disable the datastream `airlock-072-demo`: the Edge rejects every call, the page still shows control content. **For abuse, do step 2 first.** (3) Stop serving: push a commit that deletes the site files and confirm `/index.html` answers 404, then delete the adobe-rnd site config, remove the repo from the adobe-rnd Code Sync installation and delete the repo (deleting alone may leave files on the code bus); the empty Drive folder can be deleted too. The activities stay live until the owner chooses to stop them.
- **Rollback of a bad push.** Revert the commit in the hosted repo; Code Sync republishes within about a minute.

**Acceptance Criteria:**

1. `generate-hosted.mjs` writes a site outside this repo with the org ID and datastream ID only in `scripts/demo-config.js`, no property token, report suite or sandbox value anywhere, and refuses an unsafe target.
2. Before the first push, the hosting plan above is reviewed by an independent reviewer and routed to the vendor-adobe single writer and coordinator for a GO.
3. After going live, one smoke check of the public URL covers both hero arms across reloads, `?audience=vip` and a non-VIP load. The record is redacted as run 2 was.
4. This repo contains no real ID. The 072-01 placeholder tests still pass.
5. The record states the claim is the same as run 2's: Target decisioning, display notifications and Analytics hit emission. No reporting or parity claim.

**Check command:** `AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> npx vitest run test/adobe-072-06-hosted-generator.test.js test/adobe-072-demo-site.test.js`, plus the smoke record.

**Outcome.** Live at `https://main--airlock-eds-demo--adobe-rnd.aem.page/index.html` (temporary). Smoke record: [smoke-record.md](../../delivery/hosted-072-06/smoke-record.md). ACs 1-5 met.
