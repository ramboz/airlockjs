---
status: ready
frame_review: false
dependencies: [071-80]
last_verified: 2026-12-15
---

## Slice 071-88 — Document the D4 intentional non-parity: E-06.1, E-06.3, E-06.4, E-06.9, E-05

**Goal:** Document, for adopters, the five `bootAlloy` early-validation differences that [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) (side-of-split table, D4; slice plan row 071-88) keeps as intentional non-parity. Docs only; no code and no acceptance-map status change.

**Plain summary.** `bootAlloy` checks page options before the worker starts, so some errors read differently from stock Alloy. This slice writes down, per row, what stock does, what Airlock does and why, in [adoption/alloy-configure-non-parity.md](../../adoption/alloy-configure-non-parity.md).

### Acceptance criteria

1. **User-facing page.** `docs/adoption/alloy-configure-non-parity.md` states, for each of E-05, E-06.1, E-06.3, E-06.4 and E-06.9, what stock Alloy does, what Airlock does and why, citing ADR-0074 (D4) and ADR-0011.
2. **E-06.3 at head and after 071-82.** The page records today's behaviour (`bootAlloy` warns `unsupported-callback` and drops the function; `initMartech` runs a page `onBeforeEventSend` on the main thread; the bridge `configure` accepts it) and a separate "Changing in 071-82 (ADR-0074 failure mode 4)" note for the hard error and the chamber-file route; chamber-file values get stock messages.
3. **Row status unchanged.** The five rows stay `open | partial`. Rule applied: the acceptance-map category set for open rows is closed and no rule lets documented non-parity change a row's disposition; the 071-90 precedent kept SR-25.7 `open | partial` as documented non-parity (slice-90 criterion 4), and ADR-0074 states "The five rows' status does not change in this slice". Totals stay 55 of 304 accepted, 144 open, 105 de-scoped (55 of 199 in scope).
4. **Map pointers.** The five map rows gain a pointer to the page; their disposition, category and counts are untouched.
5. **E-06.9 premise.** Since 071-81 chamber-file keys that are neither mirrored nor blocked reach stock `configure`, so stock's multi-problem message can appear for file config. The row stays `open | partial` with no status change; its premise needs re-checking in a later slice (also noted in the map row).
6. **Entry points.** The page is linked from `docs/adoption-readiness.md` and `README.md`. No `bootAlloy` JSDoc pointer: `adapters/eds/index.js` is hashed into the offline-replay evidence (`productSha256`), so even a comment edit stales it and the checker fails.
7. **Not done here.** No Jig-Review trailer and no done flip: the slice is `ready` for independent review, and the stamp flips it to done.
