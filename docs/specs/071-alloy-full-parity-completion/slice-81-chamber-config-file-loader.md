---
status: done
frame_review: false
dependencies: [071-80]
last_verified: 2026-12-14
---

## Slice 071-81 — Chamber config file loader

**Goal:** Implement the foundation of [ADR-0074](../../decisions/adr-0074-chamber-config-file.md): the Alloy chamber loads `airlock/chambers/alloy.config.js`, which calls `defineChamberConfig(...)`, in a fixed order that keeps the file out of reach of `importScripts` and the ambient network primitives. Failure modes 1, 2, 3, 5 and 6 are in; the page `chamberConfig` override, the page-versus-page conflict, the datastream-id message, the function hard error and the hook move are 071-82. No parity row moves.

**Plain summary.** The chamber now needs a config file. It loads the stock Alloy bundle, keeps a private copy of `importScripts` inside its boot function, removes `self.importScripts`, applies the network confinement, and only then loads the file through the private copy. A missing or broken file stops boot with a clear error that `bootAlloy` and `initMartech` reject with. The main tradeoff: a site with no file now fails closed (an empty `defineChamberConfig({})` is enough), as the owner chose in Q3.

**Decision record.** ADR-0074 (Accepted): owner decisions Q3 (fail closed, no opt-out key) and boot-wait A (boot awaits the `config` phase). Slice plan row 071-81. This slice is the owner-approved contract change in that ADR; nothing deviates from its text. Wording the ADR leaves open (the mode 5 reason and "where" strings, the mode 6 text for a differing value, the `diagnostic` chamber message, `loaded` now posting after the file) is recorded under Residuals.

### Acceptance criteria

1. **Fixed load order.** Boot loads the stock bundle, captures a private `importScripts` reference local to the boot function, revokes `self.importScripts`, applies `applyEgressConfinement`, posts `phase{name:'config'}`, loads the file through the private reference, then runs Alloy `configure` with the merged config. Test: the loaded URLs are the bundle then `/airlock/chambers/alloy.config.js`, the file saw `self.importScripts === undefined`, the phases read `install, config, loaded, configured`, and `configure` carries the file's options.
2. **Confined file: XMLHttpRequest.** A file that captures `XMLHttpRequest` at its top level gets the throwing stub.
3. **Confined file: importScripts.** A file that reads `self.importScripts` at its top level gets `undefined`.
4. **Private reference unreachable.** A file that scans `self` and `globalThis` for the captured reference finds nothing, and calling `self.importScripts(...)` throws.
5. **Dynamic `import()` residual.** Recorded in Node, not in the chamber (it does not test the chamber): a dynamic `import()` resolves because it is not a global the confinement can withhold. The residual is named in the test and under Residuals; no "no network" claim is made.
6. **`defineChamberConfig` scope.** The global exists only while the file runs.
7. **Mode 1 (fail closed).** A file that cannot load (`NetworkError`) posts `fatal{phase:'config'}` with `detail {name:'NetworkError', message}`; boot does not configure or send. The host rejects with `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js is required but could not be loaded (<message>); create it (defineChamberConfig({}) is enough)`. There is no opt-out key.
8. **Mode 2.** A file that throws, never calls `defineChamberConfig`, calls it twice, or gives a non-object posts the fatal; the host rejects with `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js failed to load: <message>`.
9. **Mode 3 (transparent wrapper).** A file callback that throws posts one `chamber-config-callback-threw` diagnostic naming the key path and rethrows the original error object; arguments, `this` and the return value pass through unchanged. The host relays the diagnostic as a not-bridged warning.
10. **Mode 5.** A blocked key posts `fatal{phase:'config'}` with `detail.code` `chamber-config-key` and the ADR message `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js key <key> is not accepted: <reason>; <where it goes>`.
11. **Mode 6 (file versus page).** A mirrored key the page does not carry, or carries with another value, posts `detail.code` `chamber-config-conflict` naming the key and both sources (the not-on-the-page text is the ADR's exact string). The same value on both sides is accepted: `bootAlloy` forwards every mirrored page value it accepts (including `clickCollection` data flags, `downloadLinkQualifier`, and the edgeDomain exactly as set), tested through the real boot message.
12. **Host mapping.** `detail.code` is mapped first (modes 5 and 6 reject with their own messages, unchanged); then `detail.name` `NetworkError` rejects as mode 1; any other error rejects as mode 2 (a code wins over a `NetworkError` name).
13. **Boot awaits `config`.** A chamber-file error (modes 1, 2, 5, 6) rejects `bootAlloy` and `initMartech`'s `ensureBooted` (queued calls fail with the same message); `bootAlloy` does not resolve until the chamber has finished loading the file. A worker that fails to start (`error` or `messageerror`: 404, CSP, parse error) rejects boot with `airlock bootAlloy: the alloy chamber worker failed to start (<message>)` and code `chamber-worker-start`, whatever the error name; this is not one of the config-file failure modes; there is no timeout; `initMartech`, queued calls and `martechLazy` settle and the body is revealed.
14. **`initMartech`'s own configure hook unaffected.** Boot completes, the internal hook stays on the main thread, and an event passes it to the chamber.
15. **Trusted Types in real Chromium.** The cached `airlock-alloy` policy serves both loads: `rig/alloy-csp.mjs` runs the built worker under `require-trusted-types-for 'script'` and `trusted-types default airlock-alloy` (no `allow-duplicates`), reaches `install, config, loaded, configured`, and sees no Trusted Types violation. An uncached policy fails this check (verified once by mutation).
16. **No parity claim.** No acceptance-map, gap-register or row status change; no 071-82 behaviour.
17. **Verification.** `bash oracle.sh` composite 1.0000; the new tests and the existing alloy chamber, `bootAlloy` and martech tests pass; `eslint` clean on changed JS; `node build.mjs` builds; `Jig-Spec: 071-81` trailer; independent review before `done`.
18. **Fresh review.** Independent fresh review, recorded on the guarded-run commit `69f0aa8628a835702eea08a81977e34a0c5c2ac3` (tree `27b28db1bdc0f08e6a27b264def216336f2cca17`) as the Jig-Review trailer: v1 FAIL (`a6ce9f8b4aa4596bf2dd7581fed47779a8f2c111407bce1483c759f0b73a12b8`), v2 FAIL (`c30fd73a5d68aa44b38f09788adda286fb135319bcc269380d864b63a39dc291`), v3 PASS (`a215c5e4657cf318036b432a892298d6a44c7260c7fcb26d7a71a71521ca3344`), v3 delta PASS (`78675da28a3bd8955fdc5b22d155097fc936ff789f8d914b7e11e84fa71162e5`), delta2 FAIL (`de183a966c77964a92696cb1992190ee7722e4ee19cd253a61af080cd80a86a9`), delta3 PASS (`906aa634b3210d2566d56d87322e9de2d1a42e6d5c8c8f2de212aee5fffba6be`). 0 rows are accepted, so there is no acceptance-review document.

### Residuals

- Dynamic `import()` from the file's top level is not withheld (`core/egress-confinement.js:47-52`); only the seal, a worker `connect-src` CSP and consent bound it.
- `loaded` now posts after the file loads, so it means "bundle and file ready".
- The chamber reports a throwing callback through a new `{type:'diagnostic', kind, key}` message, because no chamber-to-host diagnostic channel existed.
- A file value for a mirrored key `bootAlloy` has no page option for (`edgeBasePath`, `defaultConsent`, config-level `edgeConfigOverrides`) stays "not on the page" until the later slices add the page override: `defaultConsent` in 071-86, `edgeBasePath` and config-level `edgeConfigOverrides` in 071-87 (ADR-0074 slice plan).
- Part C (real Chromium) is skipped, not passed, when Chromium is not installed.
