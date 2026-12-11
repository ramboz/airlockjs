---
status: SCREEN
last_verified: 2026-12-10
base: 323cc83a3bb01b6b54ab412ea5327160cc6c9614
---

# Queue screen after 071-32 (for 071-34): no real divergence remains; the connector `:461` test-gap pin is the pick

Result: starting from `queue-screen-071-33.md`, no new stock divergence is reachable offline. 071-32 and 071-33 are DONE. The R-A neighbours that 071-32's held-display store touches are closed below with public-API reachability evidence (file:line). The one remaining bounded item is a missing pin of already-correct code (`viewCacheCold` → `defaultPersonalizationEnabled:true`), framed as 071-34 (`slice-34-view-cache-cold-default-query-pin.md`). Stock source is not available offline; stock claims are carried from slice docs (pinned alloy a175b806). No DONE slice doc (071-11 to 071-33) is edited. 304 required / 0 accepted unchanged, no acceptance credit.

## HOLD list (do not pick)

R-G bridge clone posture (`alloy-bridge.js:75,:120`); R-D(b) cold display query (egress/recorded fixture); R-E grouped click consumed at enqueue; configured-boot default render beyond 071-28; R-A result shape (boolean flag on the result) and 071-27 `renderAttempted` false vs stock true (owner-kept). 071-32 landed (DONE); R-A was reopened for the held-display scope only.

## R-A neighbours after 071-32 (closures with reachability)

| Item | Public path and evidence | Outcome |
|---|---|---|
| `aem-martech` `applyPropositions` sends `sendDisplayEvent:false` | Public `applyPropositions` → `adapters/eds/martech.js:297-301` sends `renderDecisions:false`. A direct call renders only on `renderDecisions === true` (`adapters/eds/index.js:2374`), and the store is filled only from `displayed` (`:2153,:2395,:2412`), which a non-rendering call never produces. | Closed: reachable, but nothing is held, so no divergence. |
| Automatic capture (page view, click) with the flags | `holdDisplay`/`attachHeld` require `origin === "direct"` (`adapters/eds/index.js:2382-2383`); capture events are non-direct. | Closed by design (071-32 scope: direct calls only). |
| Held store across view change / unload | Store is main-thread only, kept across views, dies with the page (slice-32 "Intended behavior"); stock lifetime unverified offline. | Closed as residual (already in slice-32 Residuals; no way to verify without stock source). |
| After-send failure consumes held propositions | `index.js:2502-2503` restores only when `!self.requested`; slice-32 Residuals records stock "clears on use" as unverified. | Closed as residual; no offline evidence of a divergence. |
| Pure-notification direct call with `includeRenderedPropositions:true` | `adapters/eds/index.js:2367` (`eventContext` returns null for a renderless notification) means `ctx.attachHeld` is never true at `:2489`, so nothing is attached; a notification carries no decisions of its own. Whether stock attaches on a notification is not stated in any slice doc. | Closed: unverifiable offline, not a demonstrated divergence. |
| Bridge `sendEvent` flags reaching the store | Held with R-G (`alloy-bridge.js:75,:120`). | HOLD. |

## Carried closures

All rows of `queue-screen-071-33.md` stay closed or held as written there, except: the "`viewCacheCold` to `defaultPersonalizationEnabled:true`" and "071-25 leftovers (connector `:451` pin)" rows are now picked up as 071-34 (the connector line is `:461` in the current tree).

## Reachability of the pick

`viewCacheCold` is set only by the host: `adapters/eds/index.js:2431-2433` (`cacheColdFor`, `:2442`), for a plain event called after a failed first query. The public path is `sendEvent` → host → worker connector (`connectors/alloy/connector.js:461`). The observable that crosses the airlock is the options object handed to Alloy; existing tests check only the `viewCacheCold` mark on the posted message (`test/adobe-071-25-failed-query-cache-warmth.test.js:160-269`), and the connector-level tests (helpers `fetchEvent`/`send` at `test/alloy-connector.test.js:458`; the explicit-true case at `:518`) cover only an explicit `defaultPersonalizationEnabled:true`. Nothing pins the connector forcing `true` for a cold mark.
