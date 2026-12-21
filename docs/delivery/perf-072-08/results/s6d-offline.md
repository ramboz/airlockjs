# S6d offline results (hub opt-in vs old path vs base)

Offline harness (Edge stubbed, no live traffic), label `s6`, 5 cold runs per arm per profile; `--hub` adds the `?hubSession=1` arm.
Every hub run had `window.__airlockHubSession === true` and `window.__airlockHubFallback` unset (10/10 on the hub path, 0 fallbacks).
Base = `rig/out/perf-072/base` (head 83bafbbd). Old path = same build, flag OFF. Medians; bytes are encoded JS transferred before the Alloy interact was sent.

| profile | arm | interact sent (ms) | main JS before interact (KiB) | main JS total (KiB) | hero shown (ms) | LCP (ms) |
|---|---|---|---|---|---|---|
| mobile | base | 2332 | 159.1 | 158.8 | 2677 | 2692 |
| mobile | old path (flag OFF) | 2343 | 162.3 | 162.1 | 2687 | 2700 |
| mobile | hub (flag ON) | 2843 | 175.6 | 175.1 | 4785 (backstop) | 4796 |
| mobile | direct | 1693 | 68.0 | 71.6 | 2038 | 2412 |
| desktop | base | 641 | 159.1 | 162.1 | 845 | 852 |
| desktop | old path (flag OFF) | 661 | 162.3 | 162.1 | 866 | 876 |
| desktop | hub (flag ON) | 897 | 175.6 | 175.1 | 3385 (backstop) | 3400 |
| desktop | direct | 534 | 68.0 | 71.6 | 738 | 856 |

Eager critical-path gzip: 3511 B (target 8192, hard 20480).

## Reading

- Before-interact bytes vs base: hub +16.5 KiB (target was -35..-40 KiB). Not met.
- Interact is sent later, not earlier: +511 ms mobile, +256 ms desktop vs base (target about -150 / -50 ms). Not met.
- Hero gap is NOT closed. The hub arm never personalizes the hero (hub render is S7), so it shows the control at the backstop; its hero numbers are not comparable.
- Why: the loader still fetches and runs martech-core on the main thread (about 76 KB) and adds hub-start.js (about 13 KB); two consent calls still precede the first interact.
