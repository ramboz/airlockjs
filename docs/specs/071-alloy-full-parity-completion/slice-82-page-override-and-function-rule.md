---
status: ready
frame_review: false
dependencies: [071-81]
last_verified: 2026-12-14
---

## Slice 071-82 — Page `chamberConfig` override, function hard error and hook move

**Goal:** Implement the page side of [ADR-0074](../../decisions/adr-0074-chamber-config-file.md): the page-only data override `chamberConfig` with its precedence rules, the host-side page-versus-page conflict (failure mode 6), the changed datastream-id error (mode 8), the hard error for a site-supplied function among the Alloy configure options (mode 4), the removal of `shouldProcessEvent` (mode 7) and of the `__adobe` scaffold around a site hook, and the move of the library's own hook to a module-internal bridge. No parity row moves.

**Plain summary.** A page can now pass `chamberConfig`, a plain-data object, next to the normal `bootAlloy` options; the page can use either place for a setting, and two different values for the same setting fail boot before any worker starts. A function among the Alloy settings (`onBeforeEventSend`, the link filters) is no longer carried or warned about: `bootAlloy` and `initMartech` throw, and the bridge `alloy('configure', ...)` rejects, each pointing at `airlock/chambers/alloy.config.js`. The library keeps its own hook on the main thread through an internal bridge factory that the public API does not expose. The main tradeoff: every site callback moves into the chamber file; the page tests that used page hooks now pin the error.

**Decision record.** ADR-0074 (Accepted), slice plan row 071-82, failure modes 4, 6 (page-versus-page), 7 and 8, and the ADR-0065 amendment. Wording the ADR leaves open (the page-versus-page text, the `chamberConfig` key error) is under Residuals.

### Acceptance criteria

1. **Override keys.** `bootAlloy({ chamberConfig })` accepts a plain object whose keys are `datastreamId` (aliases `datastream`, `edgeConfigId`), `orgId`, `edgeDomain`, `edgeBasePath`, `defaultConsent`, `edgeConfigOverrides`, `thirdPartyCookiesEnabled`, `clickCollectionEnabled`, `downloadLinkQualifier`, `context`, `clickCollection` (the five data flags), `placements`, `prehidingStyle`, `autoCollectPropositionInteractions` and `environment`. A value given there behaves as the same top-level option. Any other key, a non-object `chamberConfig`, or an unknown `clickCollection` entry rejects with a plain `Error` listing the allowed keys, before any worker starts.
2. **Precedence.** A mirrored key set through one channel is used; the same value through both is accepted; two different values through both throw an `Error` with `code: "chamber-config-conflict"` that names the key and both sources (`bootAlloy option <key>` and `chamberConfig.<key>`), before any worker starts. The datastream aliases count as one key.
3. **Environment.** `chamberConfig.environment` (a string) reaches a function-form chamber file as `ctx.environment`; without it `ctx.environment` is `undefined`.
4. **Datastream id (mode 8).** With no datastream id on either channel `bootAlloy` throws `airlock bootAlloy: a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page`, before any worker starts.
5. **Function hard error in `bootAlloy` (mode 4).** A function among the Alloy keys `bootAlloy` takes (`onBeforeEventSend`, `onBeforeLinkClickSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties`, any other Alloy key, anything inside `chamberConfig`) throws `airlock bootAlloy: <path> is a function; callbacks belong in the chamber config file airlock/chambers/alloy.config.js under <key>` before any worker starts. Host options (`onDiagnostic`, `onDecisions`, the list in ADR-0074 section 2) may still be functions.
6. **Function hard error in `initMartech` (mode 4).** A function in `webSDKConfig` (including `onBeforeEventSend`, `clickCollection.filterClickDetails`, `onBeforeLinkClickSend`) makes `initMartech` throw the same message before any worker starts; `initMartech` stays callable afterwards.
7. **Function hard error in the bridge `configure` (mode 4).** `alloy('configure', { <function> })` through `createAlloyCommandBridge` returns a promise that rejects with the same message (no synchronous throw), and nothing is sent. A data-only `configure` still resolves `{}`.
8. **Library hook move.** `adapters/eds/alloy-bridge.js` exports `createLibraryAlloyBridge(handle, { onBeforeEventSend: hook, ... })`; `adapters/eds/index.js` does not re-export it. The public `createAlloyCommandBridge(handle, { onBeforeEventSend })` ignores the option and installs no hook. `martech.js` installs its hook through the library bridge and no longer calls `configure` with a function.
9. **`initMartech` still boots.** Boot completes and the library's internal hook runs on the main thread (it merges the data-layer state into the event) before the event reaches the chamber.
10. **`shouldProcessEvent` removed (mode 7).** Passing it to `initMartech` (in `martechConfig` or `webSDKConfig`) or to `bootAlloy` throws exactly `airlock initMartech: shouldProcessEvent was removed; it is aem-martech's option, not an Alloy setting. Gate events before calling the library, or return false from onBeforeEventSend in airlock/chambers/alloy.config.js`, before any worker starts. The data layer no longer takes the option.
11. **No scaffold.** The library hook keeps only its data-layer merge: it no longer creates or clears `data.__adobe.analytics`, `.target` or `data`, and it no longer runs a site hook.
12. **Migration.** The existing tests that passed page hooks or filters are rewritten to the error contract or to an equivalent chamber-side proof; none is deleted without a replacement.
13. **No parity claim.** No acceptance-map, gap-register or row status change (the accepted count stays what it is at the base; 105 de-scoped).
14. **Verification.** The new and migrated tests, the existing martech, bridge, `bootAlloy` and chamber tests pass; `eslint` clean on changed JS; `node build.mjs` builds; guarded offline evidence regenerated as the last commit with the failure set equal to the base's; `Jig-Spec: 071-82` trailer; independent review before `done`.

### Residuals

- `edgeBasePath` and configuration-level `edgeConfigOverrides` are accepted in `chamberConfig` (the ADR's key list) but not yet enforced or forwarded: 071-87 owns them. They are diagnosed `unsupported-option` until then. `defaultConsent` is enforced since 071-86 and folds through `chamberConfig` like the other keys.
- The main-thread link-filter code paths in `link-click.js` and `bootAlloy` stay in place but are unreachable from a site, since a filter function is now an error; 071-84 replaces them with the chamber-side filter.
- The ADR gives no text for the page-versus-page conflict or an unknown `chamberConfig` key; the texts in criteria 1 and 2 are this slice's.
- Deferred to 071-83 (chamber-side proof, per AC12): the deleted 069-03 cases "a field the page hook deletes is absent from the sent body" and "a hook returning false drops the event"; the b5 AC4g refill case, now only pinning that the library takes no page hook; and the stock-versus-airlock arms of the 064-21 real-Chromium suite and the path-budget chamber arm, which cannot run over the public wrapper (stock `aem-martech` configures with an `onBeforeEventSend` function, which mode 4 rejects). The 064-21 suite now pins that rejection; `createLibraryAlloyBridge` stays only for tests of the library's own hook.
