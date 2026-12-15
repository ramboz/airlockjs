---
status: ready
frame_review: false
dependencies: [071-82]
last_verified: 2026-12-15
---

## Slice 071-89 — Migration guide for the chamber config file

**Goal:** Give adopters moving from stock `aem-martech` / Alloy a migration guide for [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) (slice plan row 071-89), written after 071-82 fixed the page-side error text and keys. Docs only; no code, no test, no acceptance-map change.

**Plain summary.** Callbacks move into `airlock/chambers/alloy.config.js`, `shouldProcessEvent` is removed, file hooks must create `data.__adobe.analytics` before writing to it, and stock `aem-martech` no longer boots over the public wrapper. The guide is [adoption/migrate-to-chamber-config.md](../../adoption/migrate-to-chamber-config.md). Main tradeoff: it does not claim hook or filter parity; that is 071-83 and 071-84.

### Acceptance criteria

1. **Guide.** `docs/adoption/migrate-to-chamber-config.md` covers: the config file and its fail-closed requirement; moving callbacks (failure mode 4, exact message); the `shouldProcessEvent` removal (failure mode 7, exact message, and the two replacements); the Q6 "create `data.__adobe.analytics` first" note; and the rejection of stock `aem-martech` over the public wrapper with the migration steps.
2. **Every claim cited.** Each behaviour claim names its ADR-0074 section or failure mode, slice, source function or test. Behaviour the repository has not yet proven (the Q6 `TypeError`, hook and link-filter parity) is labelled as pending 071-83 or 071-84, not asserted.
3. **Q6 source stated precisely.** Owner decision Q6=B: no `__adobe` scaffolding around the file hook (ADR-0074 "Owner answers" item 6, section 7 amendment, slice plan row 071-83).
4. **Entry points.** The guide is linked from `README.md`, `docs/adoption-readiness.md` and `docs/adoption/alloy-configure-non-parity.md`.
5. **Docs only; no parity row moves.** No change under `adapters`, `core`, `connectors`, `drivers`, `contracts`, `rig` or `test`; E-06.3 stays `open | partial` (the callback-type narrowing is already recorded in the non-parity page); accepted counts unchanged.
6. **Not done here.** No Jig-Review trailer and no done flip; the slice is `ready` for independent review.
