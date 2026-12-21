# S6d offline results (hub opt-in vs old path vs base)

Offline harness (Edge stubbed, no live traffic), label `s6`, 5 cold runs per arm per profile; `--hub` adds the `?hubSession=1` arm.
Every hub run had `window.__airlockHubSession === true` and `window.__airlockHubFallback` unset (10/10 on the hub path, 0 fallbacks); the harness now fails any run that breaks this.
Base = `rig/out/perf-072/base` (head 83bafbbd). Old path = same build, flag OFF. Medians, from the raw request timelines.

Bytes are gzip bytes on the shared link that finished before the Alloy interact was sent. The harness used to record a dedicated worker's script at its 253 B of headers; worker script bodies are now counted at the size the server sent (hub.worker.js 26.4 KiB, alloy-chamber.worker.js 21.5 KiB). The table recomputes the s6 and base runs that way from the raw timelines.

| profile | arm | main JS (KiB) | worker scripts (KiB) | shared link total (KiB) | interact sent (ms) | hero shown (ms) | LCP (ms) |
|---|---|---|---|---|---|---|---|
| mobile | base | 158.8 | 21.5 | 180.3 | 2332 | 2677 | 2692 |
| mobile | old path (flag OFF) | 162.1 | 21.5 | 183.6 | 2343 | 2687 | 2700 |
| mobile | hub (flag ON) | 175.1 | 47.9 | 222.9 | 2843 | 4785 (backstop) | 4796 |
| mobile | direct | 68.0 | 0.0 | 68.0 | 1693 | 2038 | 2412 |
| desktop | base | 158.8 | 21.5 | 180.3 | 641 | 845 | 852 |
| desktop | old path (flag OFF) | 162.1 | 21.5 | 183.6 | 661 | 866 | 876 |
| desktop | hub (flag ON) | 175.1 | 47.9 | 222.9 | 897 | 3385 (backstop) | 3400 |
| desktop | direct | 68.0 | 0.0 | 68.0 | 534 | 738 | 856 |

The base row reuses the newer alloy-chamber.worker.js size (21.5 KiB) for base's chamber worker, so base may be overstated by up to about 0.5 KiB.

Main JS over the whole load (as the harness reports it): base 158.8 KiB, old path 162.1, hub 175.1, direct 71.6.

## Targets

NOT MET:

- Before-interact shared-link bytes vs base: hub +42.6 KiB (222.9 vs 180.3). Target was -35..-40 KiB. Main-thread JS alone is +16.3 KiB.
- Interact is sent later, not earlier: +511 ms mobile, +256 ms desktop vs base (target about -150 / -50 ms).
- Hero gap NOT closed. The hub arm never personalizes the hero (hub render is S7), so it shows the control at the backstop; its hero numbers are not comparable.

MET:

- Eager critical-path gzip 3511 B (target 8192, hard 20480). Caveat: `rig/critical-path-budget.mjs` excludes martech-core.js and hub-start.js as deferred siblings, although both are on the interact path under the hub flag.

## Why interact is later (mobile hub run)

- A second serialized `set-consent` (about 320 ms): core re-announces consent with the Adobe object and `pairNext` forces a resend (`hub-start.js`). Base sends one.
- `hub-start.js` is not preloaded: its dynamic import starts only at `initMartech` (about 230 ms).
- The reveal slips about 125 ms, likely link contention from the 26 KiB hub.worker.js.
- martech-core.js finishes downloading before hub-start.js starts, but it still gates interact: `initMartech` resolves only after `core.initMartech` (`martech-loader.js:39`).

## Path to target

What main still fetches before interact with the hub ON (gzip KiB): martech-core.js 74.3 (not a shell file; only the render applier/sanitizer, about 6-7, belongs in the shell, and that is S7), eds-rum.js 22.3 (static import of martech-core, unused with `?rum=stock`), hub-start.js 13.0 (shell), hub.worker.js 26.4 and alloy-chamber.worker.js 21.5 (workers, still on the shared link).

1. Take martech-core off the interact path under the hub flag: drop the eager `load()` (`martech-loader.js:26`) and the modulepreload (`index.html:48`) when opted in; import core after the first interact or on idle; interact must go out after `hello` + consent without `core.initMartech` (`martech-loader.js:39`). About -74 KiB.
2. Load `eds-rum.js` lazily instead of the static import at `adapters/eds/index.js:92`. About -22 KiB. This is not an ADR-0075 step and it also helps the old path, so it does not count as hub-specific progress. Without it the hub lands at about -24 KiB vs base, short of -35..-40.
3. Ship the S7 render applier + sanitizer as a small main module (about 6-8 KiB) so the hero fills without core.
4. Send one `set-consent` before interact (about 320 ms mobile).
5. Preload `hub-start.js` when opted in, or start it from the head snippet (about 230 ms).
6. Watch hub.worker.js contention with the reveal (about 125 ms).

Estimate with steps 1-3: hub shared link about 223 - 74 - 22 + 7 = 134 KiB, about -46 KiB vs base (180.3).

## Where ADR-0075's kill criteria stand

- Criterion 1 (the extra worker costs more than it saves in the offline perf run): as measured at S6d it currently HOLDS, because the hub arm is +42.6 KiB shared-link bytes and later to interact, since martech-core is still on the interact path. This is the state before path-to-target step 1, not a final verdict; whether to continue or revert to Option C is an owner call.
- Criterion 2 (a weaker seal check point): not triggered; no bypass call sites.
- Criterion 3 (ports or the second prestart worker under Trusted Types): not triggered; the hub path boots offline (10/10 runs, 0 fallbacks).
- Criterion 4 (offline replay no longer byte-equal): not triggered; replay evidence stays 442/138/1 with 0 diffs.
- Criterion 5 (protocol not additive): not triggered.
