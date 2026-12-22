# f-4c: kill criterion 1 (ADR-0075:102-110), offline, 5 runs per arm

Same tree, same run (`perf-072.mjs --mode offline --runs 5 --profiles mobile,desktop --hub --label f4c`).
1-minute load during the run: 5.2 at start, 6.4 at end (target was below 4; the wait loop reached 3.95 and the run began at 5.2). Spreads were tight (see min-max), so load did not blur the result.
The hub arm ran `earlyBoot`: no hub-arm mismatch, `__airlockEarlyAdopted` set, no `__airlockEarlyFallback`. 0 excluded runs; 100% hero fill in every arm.

Cells are median (min-max) over 5 runs, ms unless noted. "flag-off" is the existing airlock arm (script-inserted preload as today).

| profile | metric | flag-off | hub | hub − flag-off |
|---|---|---|---|---|
| mobile | LCP | 2456 (2452-2456) | 2892 (2888-2896) | +436 |
| mobile | personalized hero | 2443 (2441-2444) | 2881 (2876-2882) | +438 |
| mobile | FCP | 2240 (2236-2240) | 2400 (2400-2408) | +160 |
| mobile | TBT | 0 | 0 | 0 |
| mobile | interact sent | 2099 (2092-2105) | 2533 (2524-2538) | +434 |
| mobile | consent → interact request | 365 (364-366) | 332 (332-333) | −33 |
| mobile | main CPU | 168 (167-171) | 182 (175-195) | +14 |
| mobile | worker CPU | 19 (19-21) | 24 (24-24) | +5 |
| mobile | JS before interact | 163.9 KiB | 218.6 KiB | +54.7 KiB |
| desktop | LCP | 816 (816-820) | 896 (892-904) | +80 |
| desktop | personalized hero | 811 (811-814) | 888 (886-899) | +77 |
| desktop | FCP | 536 (532-540) | 540 (536-540) | +4 |
| desktop | TBT | 0 | 0 | 0 |
| desktop | interact sent | 610 (605-627) | 687 (682-694) | +77 |
| desktop | consent → interact request | 211 (210-211) | 203 (202-206) | −8 |
| desktop | main CPU | 42 (41-43) | 45 (43-66) | +3 |
| desktop | worker CPU | 21 (20-21) | 24 (24-38) | +3 |
| desktop | JS before interact | 163.9 KiB | 218.6 KiB | +54.7 KiB |

Direct (no airlock) for reference: mobile hero 2043, desktop 738; interact sent 1695 / 538.

## Reading

- What the extra worker costs: about 55 KiB more JS before the interact request (the hub, 52 KiB of worker JS vs 22 KiB, plus 26 KiB more main-thread JS), and a later interact: +434 ms mobile, +77 ms desktop. Hero follows the interact: +438 / +77 ms. CPU adds only 3-14 ms main and 3-5 ms worker.
- What it saves: consent to interact request is 33 ms (mobile) and 8 ms (desktop) shorter. That is far smaller than the added download time before the request can go.
- Net offline: kill criterion 1 is MET as measured (the hub adds ~54.7 KiB and replaces 0 bytes; +434/+77 ms cost vs −33/−8 ms saving), but inconclusive for the design. The owner decides.
- Run conditions: the plain tree at gzip 6, not the minified tree. The scenario has no stored consent, so A' never fired at head time; the saving above is only the in-page consent path.
- Main JS awaited before reveal stays 4429 B gzip (target 8192). The head context chunk size is not measured by this run.

`consentToInteractMs` is a new per-run field in `perf-072.mjs` (interact request start minus the `:init` mark, where the demo supplies consent). It is additive; existing fields and evidence formats are unchanged.

## Fixable causes (review-f4c-v1.md F1-F7)

- F1: martech-core still ships the main-thread host stack that the hub duplicates (~13-15 KB gzip, more if split further).
- F2: shared modules are copied into early-boot, hub-start and core (~8-10 KB gzip).
- F3: the run used the plain tree; `--tree min` cuts the hub delta from ~54.7 to ~36.8 KB gzip.
- F4: personalization-render loads in hub-start before interact with no applier until S7 (~4 KB gzip).
- F5: no returning-visitor arm, the only scenario where A' can save hundreds of ms; it must be measured.
- F6: chained fetches and no core preload in hub mode (~150-300 ms mobile).
- F7: load 5.2-6.4 during the run; remeasure lower.
