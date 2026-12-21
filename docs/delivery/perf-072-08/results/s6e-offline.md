# S6e offline results (lazy eds-rum.js, hub-start.js preload; hub opt-in vs old path vs base)

Offline harness (Edge stubbed, no live traffic), label `s6e`, 5 cold runs per arm per profile, `--hub`. Every hub run had `window.__airlockHubSession === true` and `window.__airlockHubFallback` unset (10/10, 0 fallbacks).
Measured head: 2c0f4161 plus the working-tree changes now committed in 002674bb (the B1 compat export restored afterwards does not change what loads before interact, so the runs were not repeated).

Base = `rig/out/perf-072/base` (head 83bafbbd), numbers carried from [s6d-offline.md](s6d-offline.md). Old path = same build, flag OFF. Medians. Bytes are gzip bytes on the shared link that finished before the Alloy interact was sent (main + worker scripts = total).

| profile | arm | main JS (KiB) | worker scripts (KiB) | total (KiB) | interact sent (ms) | hero shown (ms) | LCP (ms) |
|---|---|---|---|---|---|---|---|
| mobile | base | 158.8 | 21.5 | 180.3 | 2332 | 2677 | 2692 |
| mobile | old path (flag OFF) | 139.4 | 21.5 | 160.9 | 2160 | 2507 | 2520 |
| mobile | hub (flag ON) | 152.4 | 47.9 | 200.3 | 2641 | 4889 (backstop) | 4908 |
| mobile | direct | 68.0 | 0.0 | 68.0 | 1730 | 2080 | 2460 |
| desktop | base | 158.8 | 21.5 | 180.3 | 641 | 845 | 852 |
| desktop | old path (flag OFF) | 139.4 | 21.5 | 160.9 | 592 | 791 | 796 |
| desktop | hub (flag ON) | 152.4 | 47.9 | 200.3 | 844 | 3410 (backstop) | 3424 |
| desktop | direct | 68.0 | 0.0 | 68.0 | 526 | 726 | 836 |

The base row reuses the newer chamber-worker size, so base may be overstated by up to about 0.5 KiB.

## What changed vs S6d

- `eds-rum.js` (22.3 KiB gz) is no longer fetched by the Alloy-only page: `adapters/eds/index.js` imports it lazily where a `helix-rum` connector boots. **This is not an ADR-0075 step and it also helps the old path** (old path total 183.6 -> 160.9 KiB). `bootHelixRum` is no longer re-exported from `adapters/eds/index.js`; import it from `adapters/eds/eds-rum.js` (tests updated).
- `hub-start.js` is modulepreloaded in the demo page only when opted in (`?hubSession=1`).
- Hub arm vs S6d: total 222.9 -> 200.3 KiB; interact mobile 2843 -> 2641 ms, desktop 897 -> 844 ms.

## Targets

NOT MET:

- Before-interact bytes vs base: hub +20.0 KiB (200.3 vs 180.3); target was -35..-40 KiB. Of the improvement since S6d, all 22.3 KiB is the lazy RUM; the hub-specific part did not move.
- Interact vs base: hub is +309 ms mobile and +203 ms desktop later (target about -150 / -50 ms). The old path is now earlier than base (-172 / -49 ms) only because of the lazy RUM.
- Hero gap: NOT closed. The hub arm shows the control at the backstop because the hub render applier is S7.

MET:

- Eager critical-path gzip 3616 B (target 8192, hard 20480; the demo's opt-in inline script grew about 100 B). The budget still excludes martech-core.js and hub-start.js.

## ADR-0075 kill criterion 1

Still HOLDS at S6e. The extra worker costs more than it saves in the offline run: the hub arm is +20.0 KiB shared-link bytes and 200-300 ms later to interact than base. The gap narrowed (it was +42.6 KiB), but only because of the lazy RUM, which helps the old path equally. The remaining causes are unchanged: martech-core.js (74 KiB gz) still gates interact, and a second serialized set-consent remains. Both are S6f, designed in [../s6f-design.md](../s6f-design.md). Whether to continue is an owner call.
