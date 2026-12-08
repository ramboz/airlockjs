---
status: DRAFT
frame_review: true
kind: spike
dependencies: [071-01]
last_verified:
---

## Slice 071-03 — T-CFG config forwarding characterization

**Plain-language summary:** The register lists three Alloy config blocks (`streamingMedia`, `pushNotifications`, `conversation`) as not shown to reach Alloy's `configure`. This slice is a runnable *characterization*, not a proof: it drives the real host init message through the real worker boot to an injected `configure`, using config keys we already forward as the control path, and records what happens to the three blocks and where the first divergence occurs. It can pass while T-CFG stays UNPROVEN. A full positive proof, and any forwarding fix, need later readiness and contract work and are not part of this slice's DONE.

**Goal:** A hermetic test reports, per target block, whether it was present at each hop, and names the first hop where it is absent, without changing source.

**Question:** Can the existing harness identify the first point where the three settings stop without loading Alloy?

**Time-box:** One hour to implement and run the characterization once the local runner is available.

**Findings:** Static inspection points to the host's fixed init configuration list. Runtime verification is not yet run.

**Outcome:** Pending. Record the observed first drop or the specific prerequisite that prevented measurement.

**DoR:**
- [x] 071-01 is done and T-CFG has one primary placement.
- [ ] Frame review passes and the worker has the locked, locally installed test runner.

**Base:** public `5e87a267`. Line numbers are at that base.

**Scope boundaries:**
- T-CFG is a shared proof precondition in the register's configuration batch ([gap register](../../delivery/gap-register.md)), not an accepted outcome. This slice does not change its status.
- E-05 and E-07 are untouched; their stock proof is pending.
- No source, contract, ADR, lifecycle or acceptance change. Enabling the three blocks is not required for DONE.

## Static hop map (read at base)

| Hop | Where | Behavior for the three blocks |
|-----|-------|-------------------------------|
| 1. Entry to `bootAlloy` | `adapters/eds/index.js:2915,2966` | `...rest` passes every non-`type` key. |
| 2. `bootAlloy` to init `config` | `adapters/eds/index.js:1735,2048` | `config` is built from a fixed list: `datastreamId`, `orgId`, `context`, `edgeDomain`, `thirdPartyCookiesEnabled`, `clickCollectionEnabled`, `minimalXdm`, `decisionScopes`. The three blocks are not in it. **Expected first divergence.** |
| 3. Init message | `adapters/eds/index.js:2132`, `core/wrapped-sdk-host.js:829-831` | Posts `{ type: "init", cookie, config, bundleUrl, consent, … }`. |
| 4. Chamber boot | `connectors/alloy/alloy-chamber.worker.js:514,556-560` | Spreads `...config` into the connector input. |
| 5. Connector to `configure` | `connectors/alloy/connector.js:247-268,351-355` | Extra keys land in `configureExtras` and are spread into `configure`. |

Two endpoint stubs cannot show a drop between them. This characterization joins the hops: the init message captured at hop 3 is the one fed to the real worker at hop 4.

## Acceptance Criteria

1. **Real joined path.** A test boots the Alloy entry through `bootAlloy` with a recording worker, takes the `init` message it actually posted, and delivers that same object to the real `alloy-chamber.worker.js` under a fake `self`. The injected `self.alloy` records the `configure` call. No payload is re-typed between hops.
2. **Control path.** The entry also sets existing forwarded keys (`thirdPartyCookiesEnabled`, `clickCollectionEnabled`, `context`). The test asserts each reaches `configure` with its entry value. This shows the harness can see forwarding.
3. **Target-block outcomes.** The entry sets all three blocks with distinct values. For each block the test records presence at hop 1 (entry), hop 3 (init `config`) and hop 5 (`configure` argument), and the first hop where it is absent. Per hop 2, absent at hop 3 is the expected recorded outcome. The assertion pins the observed outcome (for example "first divergence: init config"), so a later source change that starts forwarding turns the characterization red and forces it to be updated. No assertion claims T-CFG is proven.
4. **One routing negative control.** Run once, shown red, then reverted: edit the test's feed so hop 4 receives the init `config` with one control key removed. Criterion 2 must fail for that key. This shows a drop in the middle is detected by the joined path, which two endpoint stubs would miss. No other mutation or invalid-config case is required.
5. **No source change, no stock.** The diff contains only test files. No block is added to any forwarding list.

## Harness requirements (fake self)

Borrow the fake-self import pattern from `test/alloy-adobe-consent.test.js` (the "064-30 AC7" block: set `globalThis.self`, `vi.resetModules()`, import the worker, send via `self.onmessage`, delete `self` after). The existing block never sends `init`, so these needs are new:
- **Inert `importScripts`.** `loadStockBundle` (`alloy-chamber.worker.js:120-133`) calls `self.importScripts(scriptUrl)` unconditionally. The fake provides `importScripts: vi.fn()` that returns nothing and loads nothing; the test asserts it was called exactly once and that no stock bundle is evaluated. Branches checked: `self.trustedTypes` is read behind a guard, so leaving it undefined takes the raw-URL path with no policy. After load the worker sets `self.importScripts = undefined` (`:527`), so the test must read the call count from the retained mock, not from `self`.
- **Injected `alloy`.** `self.alloy` is a `vi.fn()` resolving `{}`; the worker passes it to the connector at `:556-560`.
- **Failing fetch.** Both the host global and the fake `self` start with throwing fetch stubs. Assert zero calls to both and no `intercepted-fetch` message. The worker wraps and replaces `self.fetch` (`:348-367`), and egress confinement runs before `configure` (`:534`).
- **Other `self` members (UNKNOWN until first run).** Whether `install` (`:462`) and `applyEgressConfinement(self)` need more fake members (for example `location`, `navigator`, `postMessage`) was not traced. Add only what boot needs, as inert stubs, and list them in the test header. If boot cannot complete without loading the stock bundle or a real network call, stop (see below).

## Command and conditions

```
AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js -t 'T-CFG config forwarding characterization'
```

`npm test` is `vitest run`, installed locally; use it or the local `node_modules/.bin/vitest`. Do not use `npx` (it can fetch) or any `test:oracle`/`release-check` script.

- **Start:** clean checkout at the base, dependencies already installed, `AIRLOCK_REAL_CHROMIUM` unset.
- **Reach:** fake Worker, fake `self`, inert `importScripts`, failing `fetch`. No stock Alloy, bundle downloader, browser or network.
- **Pass:** criteria 1–3 hold, criterion 4 was shown red then reverted, and criterion 5 holds. A pass means the drop is characterized, not that T-CFG is proven.
- **Stop (blocked):** worker boot needs the stock bundle, a real `importScripts`, a real fetch or a browser. Report the exact member or branch.
- **Stop (changed):** the characterization shows the blocks present at hop 3. Report it; the pinned outcome in criterion 3 is then the finding.

## Not in this slice

- A positive proof that the three blocks reach `configure` unchanged, and any forwarding fix. They need readiness and an owner contract for enabling the blocks.
- Stock behavior of the blocks.
- E-05 and E-07.

## Assumptions

- The existing fake Worker plus inert fake-self boot can run the joined path without stock Alloy or real I/O. Stop with the missing prerequisite if this does not hold.

## DoD

- [ ] Criteria 1–5 hold with the command above.
- [ ] The routing negative control was shown red, then reverted.
- [ ] The result is recorded as a characterization with T-CFG still UNPROVEN.
