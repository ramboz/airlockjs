---
status: done
frame_review: false
dependencies: [071-82]
last_verified: 2026-12-16
---

## Slice 071-84 — Link filters from the chamber file (ADR-0074)

**Goal:** `filterClickDetails`, `filterClickProperties` and the deprecated `onBeforeLinkClickSend` are defined in `airlock/chambers/alloy.config.js`. The main thread captures the click and sends a plain-data copy; the chamber runs the filter before the event is built. Rows SR-22.1, SR-22.2, SR-22.3, SR-23.1, SR-23.2, SR-23.3, SR-23.4.

**Plain summary.** The page cannot pass filter functions any more (071-82 refuses them). So the chamber announces which filters its file defines (`link-filters`); a click then posts one data-only request (`link-filter`) and waits for the verdict (`link-filter-result`): keep (with the edited data), drop, or failed. The main thread then applies the saved-link and grouping rules and builds the event. Main-thread code never runs adopter code.

**Decision record.** [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) slice plan.

### Acceptance criteria

1. **Plain copy.** The click-details copy has the stock `modern-filter-keeps` keys; `clickedElement` is plain data (`tagName`, `id`, `className`, `href`, `text`, `attributes`), not a DOM node. This is a documented divergence: a filter that calls DOM methods on it fails (and is diagnosed).
2. **SR-22.1.** `filterClickDetails` runs once per click; `false` suppresses the click; a Promise is not awaited.
3. **SR-22.2.** Mutations of the properties are kept on the wire event.
4. **SR-22.3.** `filterClickProperties` is accepted by `configure` and has no effect: stock never calls it (one new local recording, `test/fixtures/adobe-capture/local-recording-071-84.json`, edit and drop scenarios, 0 outbound, calls 0). Airlock matches.
5. **SR-23.1 to SR-23.3.** The legacy hook is the fallback when the modern filter is absent; `false` suppresses; `xdm`/`data` mutations are kept.
6. **SR-23.4.** With grouping on, the legacy hook sends an internal link at once; with both filters set the modern one runs and the legacy one does not (matches the 071-75 recording).
7. **Failures.** A throwing filter sends nothing and is diagnosed (`click-filter-threw`, `chamber-config-callback-threw`); non-data results are `click-filter-invalid-result`.
8. **Divergences, written down.** (a) `clickedElement` is plain data. (b) The filter runs after a chamber round trip, so a click that unloads the page at once can be lost; clicks wait for the chamber's `link-filters` announcement from the moment the chamber is initialised, including a click in the same task as the boot call (30 s bound, then no filter) and a silent chamber drops the click after 5 s. (c) A throwing filter also reports `chamber-config-callback-threw`.
9. **Rows.** SR-22.1, SR-22.2, SR-22.3, SR-23.1, SR-23.2, SR-23.3 and SR-23.4 are `accepted` in the acceptance map (review commit pending) on matching recorded stock evidence. SR-22.1 and SR-23.1 are accepted with divergence (a) set aside: ADR-0074 (lines 31, 175, 201) accepts the plain-data `clickedElement`, and against the recordings the chamber round trip changes no request count, no hook call count and no wire event.
10. **Evidence.** The guarded offline run is regenerated as the last non-docs commit, failure set equal to the base by test id ([run record](../../delivery/offline-replay-evidence/run-record-071-84.md)); review: [acceptance-review-071-84.md](../../delivery/acceptance-review-071-84.md) (reviewed; review commit `ae85c1e7a7a27b0d6ccbcd19dbb1570a0064b687`).

### Owner grant

One new local stock recording, for SR-22.3 only, 0 outbound requests, no credentials: `/Users/ramboz/.copilot/session-state/96fe1bfb-d0f9-42f5-9699-126e459c263d/files/owner-decision-c41-batch2.md`, sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`. The 071-75 recording is the base's (071-83), reused unchanged.

### Development note

Tests: `test/adobe-071-84-link-filters.test.js` (real Chromium, filters served as the chamber file through the replay rig's `chamberConfigFile`). Product: `connectors/alloy/click-filter.js`, `adapters/eds/chamber-link-filter.js`, the chamber worker, `adapters/eds/link-click.js`.
