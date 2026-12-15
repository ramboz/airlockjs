# Migrating from stock `aem-martech` / Alloy to the chamber config file

If your site runs stock `aem-martech` or stock Alloy callbacks today, three things change when you move to Airlock's Alloy chamber ([ADR-0074](../decisions/adr-0074-chamber-config-file.md)):

1. Alloy callbacks (`onBeforeEventSend`, the link filters) live in one file, `airlock/chambers/alloy.config.js`, not in page config.
2. The `shouldProcessEvent` option is gone.
3. Stock `aem-martech` itself cannot run over the Airlock public wrapper any more; you use the Airlock library (`initMartech`) instead.

This page is documentation only. It adds no behaviour. Each claim below names the ADR section, slice or test that backs it. Where something is a design intent that a later slice still has to prove, the page says so.

**Why.** Callbacks written by site authors are a main-thread performance risk, and a function cannot cross the airlock. The chamber (the worker sandbox that runs stock Alloy) loads the file and hands the functions to stock Alloy unchanged ([ADR-0074](../decisions/adr-0074-chamber-config-file.md), "Plain-language summary" and section 1).

**Main tradeoff.** This is no longer a pure import swap: every site with callbacks needs a config file, and the callbacks see no DOM (ADR-0074, "Main tradeoff"; "Becomes harder").

## 1. Add the chamber config file

- Path: `/airlock/chambers/alloy.config.js` on your document origin. It is fixed; no page option can change it (ADR-0074 section 1).
- The file calls `defineChamberConfig(config)` exactly once. `config` is a plain object, or a function `(ctx) => object` where `ctx.environment` is the string you passed as `chamberConfig.environment` on the page, or `undefined` (ADR-0074 section 1; `test/adobe-071-82-page-override.test.js`, AC3 group).
- The file is **always required**. A missing or blocked file rejects `bootAlloy` and `initMartech`'s boot (`initMartech` itself when personalization is on, otherwise `martechLazy` and queued calls) (fail closed, no opt-out key). `defineChamberConfig({})` is enough if you have no callbacks (ADR-0074 failure mode 1, owner Q3).
- Zero calls, repeated calls, a throw or a non-object result is failure mode 2 (ADR-0074 section 1 and section 3).

```js
// /airlock/chambers/alloy.config.js
defineChamberConfig((ctx) => ({
  onBeforeEventSend(content) {
    // runs inside the chamber, under stock Alloy's contract (see section 2)
  },
}));
```

Settings that the page must read or vet itself (`datastreamId`, `orgId`, `edgeDomain`, `defaultConsent`, `placements`, and so on) stay on the page as plain data, optionally through the data-only `chamberConfig` override; the file may repeat some of them only with an equal value. The side of the split for every key is the table in [ADR-0074 section 2](../decisions/adr-0074-chamber-config-file.md); the override's keys and precedence are [slice 071-82](../specs/071-alloy-full-parity-completion/slice-82-page-override-and-function-rule.md) AC1 and AC2.

## 2. Move callbacks from page config to the file

A function among the Alloy configure options supplied by site code is a hard error (ADR-0074 failure mode 4; slice 071-82 AC5 to AC7). The options covered are the keys `bootAlloy` takes, the `webSDKConfig` given to `initMartech`, and the argument of the bridge `alloy('configure', ...)`. Airlock's own host options (`onDiagnostic`, `onDecisions`, ...) may still be functions.

| Where the function was | What happens now |
|---|---|
| `bootAlloy({ ... })` | `bootAlloy` throws before any worker starts. |
| `initMartech(webSDKConfig)` | `initMartech` throws before boot and stays callable. |
| `alloy('configure', { ... })` on the bridge | The returned promise rejects (no synchronous throw); nothing is sent. |

The message is:

```
airlock bootAlloy: <path> is a function; callbacks belong in the chamber config file airlock/chambers/alloy.config.js under <path>
```

`<path>` is the key path of the first function found, for example `onBeforeEventSend` or `clickCollection.filterClickDetails`. The same string is used after `under`. Source: `functionInConfigMessage` in `adapters/eds/chamber-config.js`; the exact text is asserted in `test/adobe-071-82-page-override.test.js` (AC5 to AC7 groups) and `test/adobe-069-03-martech.test.js`.

**To migrate:** delete the function from page config and put it under the same key in the file (`onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties`, `onBeforeLinkClickSend`; ADR-0074 section 4, "Accepted").

What stock Alloy does with the callback is unchanged, because the chamber runs stock Alloy itself: a throwing `onBeforeEventSend` rejects the `sendEvent` command with Alloy's wrapped message, and returning `false` resolves `{}` (ADR-0074 failure mode 3; recorded in `local-recording-071-65.json`, scenarios `hook-throws` and `hook-returns-false`).

Things to know when you move a callback:

- **No DOM.** The file runs in a worker. A link filter gets a plain copy of the click details, not the clicked element (ADR-0074, "Main tradeoff"). The chamber-side filters are delivered by slice 071-84; until it lands, treat link filters as not yet migratable (slice 071-82 "Residuals").
- **Stock error behaviour in the file.** Values in the file are validated by stock Alloy with stock messages, not by `bootAlloy` (ADR-0074 section 6, D4 note; [alloy-configure-non-parity.md](alloy-configure-non-parity.md), E-06.3).
- **Hook parity is not yet claimed.** The parity rows for the file hook (E-15, E-16, SR-21.1 to SR-21.4) are proven in slice 071-83 and are still open (ADR-0074 slice plan, row 071-83). This page does not claim them.

## 3. `shouldProcessEvent` is removed

`shouldProcessEvent` was an `aem-martech` option, not a stock Alloy setting. It is not moved to the file. Passing it is a hard error:

```
airlock initMartech: shouldProcessEvent was removed; it is aem-martech's option, not an Alloy setting. Gate events before calling the library, or return false from onBeforeEventSend in airlock/chambers/alloy.config.js
```

It is thrown before any worker starts, by `initMartech` (in `martechConfig` or in `webSDKConfig`) and by `bootAlloy`. Sources: ADR-0074 section 2 ("`shouldProcessEvent` is dropped") and failure mode 7; `shouldProcessEventError` in `adapters/eds/chamber-config.js`; test `test/adobe-071-82-page-override.test.js`, group "071-82 AC10: shouldProcessEvent removed (mode 7)", which also pins that the predicate is refused, not honoured.

**What replaces it.** Pick one:

1. **Gate before calling the library.** Do not call `sendEvent` / push the event if your old predicate said to skip it. This is the first option named in the error text (ADR-0074 failure mode 7).
2. **Return `false` from `onBeforeEventSend` in the chamber file.** Stock Alloy drops the event and the `sendEvent` command resolves `{}` (ADR-0074 failure mode 3; `local-recording-071-65.json`, scenario `hook-returns-false`). The file hook runs inside stock Alloy under stock Alloy's contract, not the library's (ADR-0074, "Main tradeoff"), so write the predicate against what stock Alloy hands `onBeforeEventSend`, not against the `shouldProcessEvent(payload)` argument.

Under the old library the predicate ran on the main thread in the drain (ADR-0065, section "`shouldProcessEvent(payload)`, `onBeforeEventSend`" row); that is no longer the case (ADR-0065 "Amended by ADR-0074").

## 4. Create `data.__adobe.analytics` first (owner Q6)

**What changed.** The library used to scaffold, and clear after the hook, the empty `data.__adobe.analytics` and `data.__adobe.target` objects around a site hook (ADR-0074 "Main tradeoff", citing `adapters/eds/martech.js:226-245` at the time of writing). The chamber does **not** do this around a file hook, and the library's own hook no longer does it either: it keeps only its data-layer merge (slice 071-82 AC11; ADR-0074 section 4, "Dropped, not blocked"; ADR-0065 "Amended by ADR-0074"). This matches stock Alloy and is the owner's decision Q6=B (ADR-0074, "Owner answers", item 6; record `owner-decision-07180-q6.md`, sha256 `53d2605f352f7d8db3b0d5f4b844b853d278684c4086124c30958ae2c678a8b9`).

**What to do.** In a file hook, create the object before you write to it:

```js
onBeforeEventSend(content) {
  content.data = content.data || {};
  content.data.__adobe = content.data.__adobe || {};
  content.data.__adobe.analytics = content.data.__adobe.analytics || {};
  content.data.__adobe.analytics.eVar1 = "x";
}
```

A hook that writes `data.__adobe.analytics.<field>` without creating the object is expected to throw a `TypeError`, which rejects `sendEvent` as stock Alloy does. That expectation, and the passing "create it first" case, are the planned Q6 test of slice 071-83 (ADR-0074 slice plan, row 071-83); it is not recorded yet, so treat the `TypeError` as the ADR's stated expectation, not a proven result.

What is proven today (test `test/adobe-071-82-page-override.test.js`, group AC11): the library creates no data object and no `__adobe` scaffold, leaves a caller's `data.__adobe` untouched, and passes empty shapes (`data: {}`, `__adobe: { analytics: {}, target: {} }`) through neither cleared nor deleted.

## 5. Stock `aem-martech` over the public wrapper is refused

Stock `aem-martech` always passes an `onBeforeEventSend` function in its `configure` call. The public bridge (`createAlloyCommandBridge`, reachable as `window.AirlockEds.createAlloyCommandBridge`) now rejects any function in `configure` (failure mode 4), so the stock library no longer boots over the public wrapper. It is refused with the message in section 2, naming the path and the chamber config file, and nothing is sent. Sources: ADR-0074 failure mode 4; slice 071-82 "Residuals"; test `test/adobe-b5-martech.test.js`, `it("071-82 (ADR-0074 mode 4): stock aem-martech over the public wrapper is refused ...")` in the "spec 064-21" real-Chromium suite (it runs only where real Chromium is available).

The public bridge also ignores an `onBeforeEventSend` key in its options, so you cannot install a main-thread hook through it as a workaround (ADR-0074 failure mode 4; test `test/adobe-071-82-page-override.test.js`, "the library bridge runs its hook; the public bridge ignores the option and installs no hook"). The library's own internal hook runs through a module-internal bridge that `window.AirlockEds` does not expose (slice 071-82 AC8).

**To migrate off it:**

1. Stop loading stock `aem-martech` over the Airlock wrapper. Use the Airlock library, `initMartech`, which keeps its own data-layer hook on the main thread through the internal bridge (slice 071-82 AC8 and AC9).
2. Move any site `onBeforeEventSend` or link filter into `airlock/chambers/alloy.config.js` (section 2).
3. Remove `shouldProcessEvent` (section 3).
4. Re-check your page options: a mirrored key set differently on the page and in `chamberConfig` fails boot with `chamber-config-conflict`, and a missing datastream id fails with `airlock bootAlloy: a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page` (slice 071-82 AC2 and AC4; ADR-0074 failure mode 8).

## Migration checklist

- [ ] `airlock/chambers/alloy.config.js` exists on the document origin and calls `defineChamberConfig` once.
- [ ] No function in `bootAlloy` options, `initMartech` `webSDKConfig` or bridge `configure`.
- [ ] No `shouldProcessEvent`; its logic is either before the library call or a `return false` in the file hook.
- [ ] File hooks create `data.__adobe.analytics` before writing to it.
- [ ] Stock `aem-martech` is replaced by `initMartech` on the Airlock path.
- [ ] A datastream id is on the page (top-level option or `chamberConfig`).

## Related

- [ADR-0074](../decisions/adr-0074-chamber-config-file.md), the decision and failure modes.
- [Slice 071-82](../specs/071-alloy-full-parity-completion/slice-82-page-override-and-function-rule.md), the page side.
- [alloy-configure-non-parity.md](alloy-configure-non-parity.md), where `bootAlloy` option errors differ from stock Alloy.
