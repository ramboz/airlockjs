---
status: DONE
frame_review: true
dependencies: [071-08, 064-25]
last_verified: 2026-12-08
---

## Slice 071-09 — Activity-map-only click grouping

**Goal:** Under the existing `clickCollection.eventGroupingEnabled: true` opt-in
(default off), also keep a click whose properties are valid activity-map data but
not a valid link, and add only that data once to the next named event, as stock's
transient mode does. Nothing persists, no new option or API appears, and Target
interactions are never delayed.

**Owner direction:** same limits as [071-08](slice-08-transient-click-grouping.md):
in-memory, same-page, no storage grant.

**DoR:** Pinned Alloy 2.31.1 (`a175b806`, `packages/core/src/components/ActivityCollector`):

- `createInjectClickedElementProperties.js:50–77`: with grouping on, a valid
  internal link is saved (case 1, done in 071-08); a valid link sent now saves only
  `{ pageName, pageIDType }`, in effect clearing the saved link (case 2, done);
  a disallowed link type changes nothing (case 3, done). **Case 4 (new, lines
  76–77):** if the filtered properties are not a valid link but are valid
  activity-map data, they are saved. Nothing is sent for that click because the
  event stays empty. The legacy bypass on line 64 applies to the link branch only,
  so case 4 is saved even when only `onBeforeLinkClickSend` is set.
- `createClickedElementProperties.js:142–148`: activity-map data is valid when
  `pageName`, `linkName` and `linkRegion` are non-empty and `pageIDType` is defined.
- `createRecallAndInjectClickedElementProperties.js:21–34`: recall merges the xdm
  only if the saved properties are a valid link, and the activity-map data only if
  they are valid activity-map data; then it saves only the page fields, so the
  snapshot is used once.

Airlock today (`adapters/eds/link-click.js`): `findClickable` and the URL fallback
match stock, so a submit button or `onclick` element is already a link with
`url = location.href`. Map-only data appears only when a filter strips the link
fields: the modern `filterClickDetails` blanks `linkUrl` or `linkType` and keeps
page, name and region; the legacy `onBeforeLinkClickSend` leaves only `data` with
no xdm. `linkClick` returns null for `!valid(effective)`, and recall always merges
both web interaction and activity map.

**Design.** The 071-08 `pending` snapshot (one per boot handle, plain data only)
gains a second shape `{ pageName, pageIDType, linkName, linkRegion }` for
map-only clicks. Link fields are absent, so recall can tell the two apart with the
same `valid` / `mapValid` tests stock uses. No new state, storage or grant.

**Acceptance Criteria:**

1. Default off. With `eventGroupingEnabled` absent or not `true`, a click that is
   not a valid link still sends and saves nothing (today's output).
2. Grouped, when the effective (filtered) properties are not a valid link but are
   `mapValid`, and consent is open at click time, save the four-field snapshot
   and send nothing for the link. The legacy-only filter does not bypass this
   save. The saved data replaces any earlier snapshot (latest wins).
3. A Target interaction on such a click is still sent immediately, as a
   Target-only event, as today (064-25 AC1 unchanged).
4. Recall (the single `enqueue` seam, same named-event test as 071-08) merges
   `web.webInteraction`, and seeds the default pageViews xdm, only when the
   snapshot is a valid link, and merges the activity-map `data` only when it is
   `mapValid`. A data-only recall does not create or seed `params.xdm`; the
   connector builds its default. Event fields still win; `eventType` and page
   fields are never replaced; the snapshot is consumed once.
5. A later valid link that is sent now clears the snapshot (071-08 AC3). An
   invalid, non-map click leaves it untouched.
6. Consent closed at click time saves nothing. `applyVector` revocation and
   `dispose` clear it; handles stay isolated; a recall after consent closes is
   held or dropped by the seam under its own consent state (071-08 AC7).
7. No persistence or grant: no `sessionStorage`/`localStorage`, no `clickData`
   grant, no cookie, no new public option or API, no new DOM capability.

**Entry points:** `linkClick` and `recall` in `adapters/eds/link-click.js` only.

## Assumptions

Case 4 is reached only through filters (see DoR); Airlock collects no other
non-link activity-map data. The pinned source, not a run, defines the behavior.

**Limitation (existing 067-08 contract, not changed by grouping):** with the
opt-in `minimalXdm: true`, the connector replaces every event's xdm with the
two-field pageView, for grouped and ungrouped link clicks alike. So
`web.webInteraction` is not sent and only the activity-map `data` reaches Alloy.

**DoD:** Witness red before green, scoped lint, independent review, adopter click
guidance updated. No parity credit.

### Verification

| Revision | Result |
|---|---|
| uncommitted tests (red) | 3 failed, 3 guard cases passed in the 071-09 block, witnessed before any code. A parallel tool call committed the first implementation with the tests in 76c48184, so no red-only commit exists |
| green (this slice's code commit) | 8 SDK-free suites: 238 passed, 120 browser-gated skips; scoped eslint clean |
| coordinator red reproduction: `e05ed202` code + `7f6f6f69` tests | `test/eds-boot-alloy.test.js`: 3 failed (modern-filter map-only save/recall, legacy data-only save, Target immediate on a map-only click), 93 passed |
| coordinator green rerun at `ae679f35` | 8 SDK-free suites: 238 passed, 120 browser-gated skips; scoped eslint clean on `link-click.js` and the test file |
| independent code review of `e05ed202..7f6f6f69` | PASS; no high-confidence bugs; no undocumented stock divergence (source read only) |

**Process deviation (preserved, not repaired):** the writer coded before the coordinator approved the frame at `9fcf07d1`, and `76c48184`, labelled red tests, also contains the first implementation. Therefore no red-only commit exists. The coordinator then reviewed the frame against pinned stock (`createInjectClickedElementProperties.js:76-77`, `createRecallAndInjectClickedElementProperties.js:23-34`) and found it consistent. The red result above was reproduced independently, against the pre-change code.

### Deviation log

- Process: frame approval was skipped, and `76c48184` mixes the red tests with the
  first implementation (see Verification). The frame critique is retroactive.
- Stock saves case 4 even with grouping off (`:76`), but recall is gated on grouping,
  so not saving here has no observable effect.
- Like 071-08, the save requires consent to be open, and the snapshot is per handle
  rather than module-level. Map validity also rejects non-primitive values and a
  `null` `pageIDType`, as in 071-08 (stricter than stock).
- With consent closed, a map-only click leaves an earlier snapshot in place (stock
  would overwrite it); revocation already clears it through `applyVector`.

### Reconciliation sweep

- Updated: `adapters/eds/link-click.js` (map-only save and per-part recall),
  `test/eds-boot-alloy.test.js` (071-09 block), `docs/releases/adobe-compatibility.md`
  (map-only grouping and the `minimalXdm` limitation), `spec.md` slice list,
  `docs/delivery/status.md` (071-09 row; the 071-08 row now points here),
  `docs/delivery/campaign-manifest.md` (`activity-map-grouping` row, at base `e05ed202`), this slice doc,
  `reviews/slice-09-{frame-critique,compliance,craft,reconciliation}.md`.
- Unchanged: connector, `index.js` recall seam and clearing, `martech.js` forwarding,
  064-25 contract.
- Open: session persistence (`sessionStorageEnabled`, `clickData`), qualifying stock
  comparison, optional tests for map-only dispose and event-wins on existing `data`
  (shared 071-08 paths). No parity credit.
