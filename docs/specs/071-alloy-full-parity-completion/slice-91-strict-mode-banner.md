---
status: IN_PROGRESS
frame_review: false
dependencies: [071-80]
last_verified: 2026-12-14
---

## Slice 071-91 — Strict-mode banner for iife chamber workers

**Goal:** Make strict mode a build guarantee for every iife (classic `importScripts`) chamber worker bundle, so a site chamber-config file cannot walk the caller chain (`fn.caller`, `arguments.callee`, function form or Proxy) to the private `importScripts` reference. No acceptance-map row status change.

**Plain summary.** Slice 071-81 adds source-level `"use strict"` directives to the config loader and the Alloy config helpers. That protects only those functions. This slice has the build put `"use strict";` at the top of each iife chamber worker it emits, so the whole worker is strict whatever a future source file does. A test reads each built worker and proves it.

**Decision record.** Owner decision record (sha256 `808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662`), item 5.

### Acceptance criteria

1. **Banner in the build.** The classic (iife) esbuild call in `build.mjs` passes `banner: { js: STRICT_BANNER }` (`"use strict";`, exported), so every entry in `CLASSIC_WORKER_ENTRIES` is emitted with the directive as its first statement.
2. **Test proves it.** `test/dist-build-publish.test.js` builds the dist, and for each classic worker asserts the output starts with the banner, that a sloppy-only construct (`with`) compiles without the banner but throws `SyntaxError` with it, and that the output itself compiles. The test fails when the banner option is removed.
3. **Nothing relies on sloppy mode.** The full vitest run shows no new failure against the base; the failures present on the base (`adobe-compat-report`, `dom-chamber-host-prism` and one `adobe-071-56` case that passes alone) are unchanged and unrelated.
4. **Scope.** Only the shipped dist build (`buildAirlock`) changes. The rig and test-only iife builds (`rig/*`, the frozen `BUILD_PLAN` worker whose digest is locked in `docs/releases`) are not product output and are unchanged. No product source under `core/`, `connectors/` or `adapters/` changes, so the guarded offline evidence is not affected and is not regenerated.
5. **Minimal edits.** `build.mjs`, `test/dist-build-publish.test.js`, this file, and one 071-91 row each in `spec.md` and `docs/specs/README.md`. No acceptance-map, gap-register or row status change.
6. **Fresh review.** The head carries `Jig-Spec: 071-91`; the coordinator's independent review records `Jig-Review`; the slice flips to `done` at stamp time.
