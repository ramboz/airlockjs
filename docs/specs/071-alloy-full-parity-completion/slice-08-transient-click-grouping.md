---
status: DONE
frame_review: true
dependencies: [071-07, 064-25]
last_verified: 2026-12-08
---

## Slice 071-08 — Transient same-page click grouping

**Goal:** Under the existing explicit `clickCollection.eventGroupingEnabled: true`
opt-in (default off), keep an eligible internal link click's properties in
memory and add them once to the next named event, as stock's transient
(non-session) mode does. Nothing persists, no new option or API appears, and
Target interactions are never delayed.

**Owner direction:** grouping is limited to this already identified optional
same-page transient mode. It is not a persistence or storage grant.

**DoR:** Pinned Alloy 2.31.1 (`a175b806`, `packages/core/src/components`):

- `ActivityCollector/attachClickActivityCollector.js:25–43`: one shared event per
  click, sent only if non-empty. `Personalization/createComponent.js:121–123`
  adds the Target interaction to that same event. 064-25 AC1 requires that single
  immediate click event to carry Target; it does not require grouped analytics
  to be in it. AC2/AC4 (Target fields, full-body equivalence) are unchanged.
- `createInjectClickedElementProperties.js:50–75`: a link is saved (not sent)
  only if it is internal, grouping is on, `!config.onBeforeLinkClickSend ||
  clickCollection.filterClickDetails` (the legacy-only case bypasses grouping
  and sends now), and the link host is the page host (`isDifferentDomains` is
  false). Otherwise the existing composition runs: a valid link merges into the
  click event and saves only `{ pageName, pageIDType }`. Download/exit disallowed
  by `*LinkEnabled: false` are cancelled first and never saved.
- `ActivityCollector/index.js:40–50,93–106`: storage is in-memory transient unless
  `sessionStorageEnabled`; `onBeforeEvent` recalls only for an event with a page
  name, then stores that page's properties.
- `createRecallAndInjectClickedElementProperties.js:19–46`: the saved link merges
  into the event with `eventType` deleted (the named event keeps its type);
  activity-map data merges; only the page name/ID type are re-saved, so the link
  is consumed once.
- `configValidators.js:34–42`: both options default to false.

Airlock today (`adapters/eds/index.js`, `link-click.js`, `martech.js`): with
`eventGroupingEnabled === true` the filters are not run and output is unchanged
(`link-click.js` `grouped`); `enqueue` (`index.js` ~2288) is the single place every
named event passes before the consent-held queue (`waiting`), and records
`lastPageName` only for named, non-`web.webinteraction.*` events. Consent
vectors change only through `applyVector` (~1820) and the handle ends at `dispose`.
`bootOptions` (`martech.js` ~354–383) carries `eventGroupingEnabled` only when a
filter is present, and only for an owned (not supplied) handle.

**Design.** One in-memory `pending` snapshot per boot handle, owned by the
`link-click.js` installation and created only when the opt-in is true. It holds
only the plain-data link properties `{ linkName, linkRegion, linkType, linkUrl,
pageName, pageIDType }` of the latest eligible click (latest wins). It never holds
a DOM node, function, event or `xdm`/`data` object. Saving needs consent open at
click time. The snapshot is consumed inside `enqueue`, so the augmented event
passes the same seam, consent hold and egress gate as any other event; there is
no side queue. No storage API is used and no grant is requested.

**Acceptance Criteria:**

1. Default off. With `eventGroupingEnabled` absent or not `true`, every output,
   warning and listener behavior from 071-07 is unchanged (filters run; no
   snapshot exists). Only the literal `true` opts in.
2. With the opt-in, an eligible click saves the snapshot instead of sending a
   link event. Eligible means: a valid link (existing validity checks), type
   enabled by `*LinkEnabled`, link collection not disabled, `linkType` is
   `other` (internal) and the resolved URL host equals `win.location.hostname`.
   Stock runs the filter before the save decision (`createInjectClickedElementProperties.js:36–41`;
   `createGetClickedElementProperties.js:56–62`), so grouped mode runs the
   modern `filterClickDetails` with the full 071-07 semantics (field mapping;
   literal `false` drops the link, saves nothing and keeps the Target interaction;
   an invalid result reports `click-filter-invalid-result`, keeps Target; a callback
   throw stops the whole event with `click-filter-threw`). Eligibility and the
   saved snapshot use the FILTERED properties. `onBeforeLinkClickSend` runs
   only when no modern filter exists; in grouped mode that legacy-only case is
   stock's bypass: the click is never saved and is sent now through the 071-07
   composition.
3. A valid link that is sent now because it is not groupable (exit, download,
   other host, legacy-only bypass) CLEARS the snapshot: stock re-saves only
   `{ pageName, pageIDType }` over it (`createInjectClickedElementProperties.js:69–75`).
   A disallowed-type cancellation, an invalid link, a filter-`false` link or a
   Target-only click leaves the snapshot untouched. A later eligible click
   replaces it.
4. A Target interaction on a click is never delayed or altered. A click whose
   link is saved but that has a Target interaction sends the Target-only event
   immediately (`interactNotificationXdm` alone, as for a non-link); one
   without sends nothing. The saved link never rides in that immediate event.
5. When `enqueue` receives a named event (the existing `lastPageName` name test,
   which excludes `web.webinteraction.*` events) and a snapshot exists and
   consent is open, merge once, without touching its `eventType`: the web
   interaction (`name`, `region`, `type`, `URL`, `linkClicks: {value: 1}`) into
   `xdm.web.webInteraction` and the activity-map object (`page`, `link`, `region`,
   `pageIDType`) into `data` at the same path the ungrouped event uses. Fields the
   event already sets win; `eventType` and page fields are never replaced. Then clear
   the snapshot (consumed once). An event with no name never consumes it.
   Page-supplied fields win because stock's `createEvent.js` finalize merges the
   user's XDM last. Exactly one queued event results (no extra event).
6. The snapshot's page fields are those in effect at click time (as 071-07
   computes them: the remembered page name with `pageIDType` 1, else
   `location.href` with 0; `createGetClickedElementProperties.js:47–54`). Later
   events do not change them, and recall does not alter `lastPageName`.
7. Consent and lifecycle, all through the existing fake worker, no browser,
   network or SDK:
   - denied or pending at click time: nothing is saved and the click follows the
     existing composition (held or refused by the seam, as today);
   - consent revoked or not-granted vector applied (`applyVector`) clears any
     snapshot; a later grant does not revive it;
   - `dispose` clears it and later named events are not augmented;
   - a snapshot never alters what the seam holds: an augmented event is held or
     dropped with its own consent state, and no extra event is created;
   - two handles keep separate snapshots (no shared module state), as do two
     installs on one document.
8. No persistence or grant: no `sessionStorage`/`localStorage` access, no
   `clickData` or other storage grant, no cookie, and no value outside the
   data-only fields above is kept or sent. `sessionStorageEnabled` is not
   supported and not carried; a page that sets it keeps today's behavior and
   its existing diagnostic. No new public API or option.
9. The real `initMartech` owned-handle path carries `eventGroupingEnabled: true`
   to `bootAlloy` even with no filter; a supplied (prebooted) handle stays
   boot-configured and is diagnosed as today. Any other `clickCollection` key
   still gets the existing diagnostic.
10. Remove the grouped-mode `unsupported-callback` warning for
    `filterClickDetails` and `onBeforeLinkClickSend`; both run as AC2 says. The
    071-07 AC3 grouped guard is replaced by this slice. `filterClickProperties`
    keeps its boot warning.

**Entry points:** `installLinkClickCollection` (`link-click.js`, gets a
`recall`-style hook from `index.js`), the `enqueue` in `bootAlloy`
(`index.js`), `applyVector`/`dispose` for clearing, and `bootOptions`
(`martech.js`).

## Assumptions

Same-domain is judged by the Airlock `linkType` of `other` plus host equality; a
subdomain or port-only difference follows stock `isDifferentDomains` (host
equality on `hostname`). The pinned source, not a contained run, defines the
behavior; no stock comparison is claimed and 064-25 is not amended. Page
refresh or navigation drops the snapshot, as stock's transient memory does.

**DoD:** Witness red before green, lint touched code, a focused independent
review, update the adopter click guidance, and record the remaining open gaps
(session persistence, qualifying stock evidence). No parity credit.

### Verification

| Revision | Result |
|---|---|
| 663c6f52 (red) | 11 failed, 160 passed, 88 browser-gated skips |
| 3ea79d20 (green) | 171 passed, 88 browser-gated skips; scoped eslint clean |
| d499b63e (independent review) | Failed: a `page_title`-only named event lost its default pageViews `eventType` and page details on recall |
| a86cb42f (final code, coordinator rerun) | 8 SDK-free suites (the 4 above plus `eds-boot-alloy-storage`, `eds-boot-alloy-storage-default`, `adobe-b5-martech`, `alloy-connector`): 232 passed, 120 browser-gated skips; scoped eslint clean |

Command (rows through `3ea79d20`): `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js test/adobe-b3-commands.test.js test/adobe-b4-personalization.test.js test/adobe-069-03-martech.test.js`; the `a86cb42f` rerun adds `test/eds-boot-alloy-storage.test.js test/eds-boot-alloy-storage-default.test.js test/adobe-b5-martech.test.js test/alloy-connector.test.js`.
Review fix: a named event without `params.xdm` now keeps the connector's default
`web.webpagedetails.pageViews` xdm (name, URL) when the link is recalled; covered by
a dedicated test. No SDK, browser or live call was run.

### Deviation log

- Stock also saves valid activity-map data from non-link elements and recalls it
  data-only (`createInjectClickedElementProperties.js:76–77`). Airlock collects no
  non-link activity-map data today; that stays out of scope.
- Airlock keeps one snapshot per handle; stock keeps a module-level singleton.
  This is stricter isolation, not parity.
- A link is saved only when consent is open at click time. With consent pending or
  denied the click follows the existing composition (sent, held by the seam).
  Revoking `analytics_storage` clears the snapshot. A recall consumes the snapshot even
  if consent has closed by then; the augmented event is held or dropped by the seam
  under its own consent state, and the link is never revived.
- The recall mirrors the connector's default-xdm builder (`toXdm`) rather than
  importing it, to leave the connector untouched; the test pins the same output.
  If the connector's default-xdm builder changes, `link-click.js` must change with it.
- With the opt-in `minimalXdm`, the connector ignores any `params.xdm`, so a recalled
  link's `web.webInteraction` is dropped and only its activity-map `data` reaches
  Alloy; the snapshot is still consumed. Ungrouped link clicks already lose their xdm
  the same way in that mode.
- Same host is judged by `hostname` equality.
- The grouped-mode warning and the 071-07 AC3 grouped guard are replaced: both
  filters now run in grouped mode.

### Reconciliation sweep

- Updated: adopter click guidance (`docs/releases/adobe-compatibility.md`), the
  071-08 row in `docs/delivery/status.md`, the slice list in `spec.md`, and the
  recorded `reviews/slice-08-{compliance,craft,reconciliation}.md`.
- Unchanged: 071-07 stays a historical DONE record; its grouped guard is superseded
  here (AC10, deviation log). Frozen 064 inventory, gap register and connector
  are untouched.
- Open: session persistence (`sessionStorageEnabled`, a `clickData` storage
  decision), non-link activity-map grouping and a qualifying stock comparison.
  No parity credit.
