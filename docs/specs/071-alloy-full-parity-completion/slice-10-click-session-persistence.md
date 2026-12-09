---
status: DONE
frame_review: true
owner_review: false  # skipped by coordinator 7965a661 on frontdoor instruction to keep automated scope; not an owner answer or acceptance waiver
dependencies: [071-08, 071-09, 064-25]
last_verified: 2026-12-08
---

## Slice 071-10 — Click session persistence

**Goal:** With literal `clickCollection.sessionStorageEnabled: true` and
`clickCollection.eventGroupingEnabled: true` (both default off), the main-thread
collector also persists its existing data-only grouping snapshot in page
sessionStorage under `com.adobe.alloy.<orgId>clickData`, so it survives to the next
page load in the same tab, as pinned Alloy 2.31.1 does. No parity credit.

**Owner direction:** ADR-0062 points 1 and 7 (a site-selected stock setting; the
storage grant follows the stock set; consent write denial applies); 064-27
disposition (a collector change, not a chamber grant). Page side only.

**DoR:** Pinned Alloy 2.31.1 (`packages/core/src/components/ActivityCollector`):

- `index.js:41-49`: `sessionStorageEnabled` selects the namespaced sessionStorage
  (`injectStorage.js:83`, `com.adobe.alloy.` + orgId + `clickData`, no separator)
  instead of transient memory.
- `createClickActivityStorage.js`: `save` is `JSON.stringify` + `setItem`; `load`
  parses a non-empty value.
- `createInjectClickedElementProperties.js:67-77`: saves a same-domain link or
  valid activity-map data (done in 071-08/071-09).
- `createRecallAndInjectClickedElementProperties.js:22-39`: load, merge into the
  event, then overwrite storage with `{ pageName, pageIDType }`.

Airlock today: `linkClick` and `recall` keep a per-handle `pending` snapshot in
memory (`adapters/eds/link-click.js`). The chamber storage grant
(`alloyStorageGrant`) deliberately omits `clickData`.

**Design.**

- `connectors/alloy/connector.js` (grant entry only): export the `clickData` key
  helper and its purpose (`analytics_storage`). It is NOT added to the default
  grant, so the chamber is never seeded with it.
- `adapters/eds/index.js`: only when both opt-ins are literally true, resolve a
  separate click grant (stock set plus the key, with `storageGrantNarrowing`). The
  chamber grant, seed and write-back are unchanged (the key is removed from the
  narrowing before the chamber resolve). The collector gets a guarded `persist`
  dep only if the key is granted; `allowed()` is consent open and
  `analytics_storage` not explicitly denied.
- `adapters/eds/link-click.js`: `persist` mirrors every snapshot change; strict
  load and validation; the stock post-recall overwrite; removal on revocation or
  invalid data; storage errors fall back to memory only.
- `adapters/eds/martech.js`: carry `sessionStorageEnabled: true` for an owned
  handle (with grouping), so no filter callback is needed. A supplied handle is
  unchanged (creation-time semantics).

**Acceptance Criteria:**

1. Default off. Unless both opt-ins are literally `true`, there is no storage
   access at all (not even the `sessionStorage` getter).
2. Both on: each saved snapshot is written as JSON of only the filtered fields the
   snapshot already keeps, under `com.adobe.alloy.<orgId>clickData`.
3. Cross-load: a valid stored snapshot is loaded and recalled once into the next
   named event (071-08/071-09 merge rules), then storage holds
   `{ pageName, pageIDType }` (stock overwrite). A sent-now link does the same.
4. Malformed JSON or an invalid shape is ignored and the key removed.
5. Consent: read and write only while consent is open; while pending or denied no
   read or write; revocation removes the key.
6. Purpose `analytics_storage` explicitly denied drops writes.
   `storageGrantNarrowing` that excludes the key disables persistence; memory-only
   behavior remains.
7. A throwing storage getter, `getItem`, `setItem` or `removeItem` falls back to
   memory only and never breaks the page.
8. Dispose stops reads and writes and leaves the key. A Target interaction stays
   immediate (064-25 AC1).
9. The chamber is not seeded with the key and no write-back exists for it; the
   default grant constants are unchanged.
10. Both `bootAlloy` and the owned-handle `initMartech` reach the collector without
    a filter callback; a supplied handle is unchanged.
11. Out of scope: cookies, localStorage, chamber seed or write-back, network, any
    new public option or API, SDK, browser or live run.

**Entry points:** `adapters/eds/link-click.js`, `adapters/eds/index.js`,
`adapters/eds/martech.js`, `connectors/alloy/connector.js` (grant entry only).

**Tests (named cases):** default off (none, grouping-only, storage-only, no getter
touch); both opt-ins save; cross-load recall from seeded storage; post-recall
overwrite; consent pending, denied, revocation removal; purpose denial; narrowing;
throwing storage; dispose; malformed data; invalid shape; Target immediate;
`initMartech` owned handle and supplied handle; chamber seed lacks the key;
default grant unchanged.

**DoD:** Red-only commit witnessed before implementation, scoped lint,
independent review, adopter click guidance and refinement-todo pointer updated.
No parity credit.

### Verification

- Red commit `96f79f17`: tests alone, 11 then 12 failures across `eds-boot-alloy`, `adobe-069-03-martech`, `alloy-connector`, `eds-boot-alloy-storage` (missing key helper, no persistence, opt-in not carried by `initMartech`).
- Implementation commit `03ba0ae2`: the 8-suite check command passes (256 passed, 120 skipped; baseline 238/120); `npx eslint` clean on touched files.
- Deviations: two red-test expectations were corrected in the implementation commit (stock overwrites storage with the snapshot's own `{pageName,pageIDType}`; the storage-only `initMartech` diagnostic is the existing generic clickCollection message; revoke test needs a consent seam).
- Purpose denial is subsumed: the collector's consent gate is `analytics_storage` granted, the same purpose the key carries.
- Implementation check only; no parity credit, no SDK/browser/live run.
- Review fix (AC5): `clear()` now removes the key whenever `persist` is set and the collector is not disposed, then marks the store loaded so a cleared key is never re-read. Red commit `4507bba5` (pending at boot, grant, revoke left the key; witnessed failing) then the fix; 8-suite check 257 passed, 120 skipped, eslint clean. No other test changed.
- Coordinator witness (7965a661, own worktree): red at `96f79f17` 12 failed, 244 passed, 120 skipped; red at `4507bba5` 1 failed (the new AC5 case), 256 passed; green at `29cba25a` 257 passed, 120 skipped; eslint clean on `adapters/eds`, `connectors/alloy` and the touched tests.
- Independent code review of `8a58dec4..4c75e089` failed on AC5 (`clear()` skipped removal when the key had never been read in this page load, so a stale snapshot survived revocation and was recalled after a re-grant; reproduced directly). Fixed red-then-green in `4507bba5`/`29cba25a`.

### Deviation log

- Process: the writer hand-set `status: DONE` in `4c75e089` before any review; the coordinator restored IN_PROGRESS and ran the gated transitions. The frame (`3cfcbf59`) was approved through an actual plan-mode request before source edits, and the red-only commit precedes the implementation.
- The implementation commit `03ba0ae2` also edited tests: the `initMartech` storage-only diagnostic now asserts the existing generic `clickCollection` message (martech.js:367, pre-existing behavior) instead of naming `sessionStorageEnabled`; the post-recall overwrite expectation uses the snapshot's own `{pageName, pageIDType}` (stock `:39`); the revoke test gained an explicit consent seam. The red commit also split the earlier 071-07 `mixed` case into `storageOnly` and `loose`.
- Stricter than stock: writes and reads need consent open (stock has no consent check); revocation removes the key (stock never removes it); malformed or invalid stored values are removed; a page-only `{pageName, pageIDType}` value recalls nothing.
- Purpose denial is subsumed by the `analytics_storage`-granted consent gate rather than a separate purpose check.

- Optional hands-on check: skipped by the coordinator (frontdoor instruction, 2026-12-08) to keep the automated scope. This is not a direct owner answer and not an acceptance waiver.

### Reconciliation sweep

- Updated: `adapters/eds/link-click.js` (`persist`, strict load, save, post-recall overwrite, `clear()` removal), `adapters/eds/index.js` (separate host-only click grant, narrowing stripped before the chamber resolve, `persist` dep), `adapters/eds/martech.js` (owned-handle opt-in), `connectors/alloy/connector.js` (`alloyClickDataKey`, `ALLOY_CLICKDATA_PURPOSES`; not in the default grant), the named tests, `spec.md` slice list, `docs/releases/adobe-compatibility.md` click guidance, `docs/refinement-todo.md` pointer, `docs/delivery/status.md` (071-10 row), `docs/delivery/campaign-manifest.md` row (base `8a58dec4`), `reviews/slice-10-*.md`.
- Unchanged: chamber grant, seed and write-back; default grant constants; 064-25 AC1 (Target immediate); 071-08/071-09 behavior with persistence off.
- Open: a qualifying stock comparison; SDK-finalized filtering. No parity credit.
