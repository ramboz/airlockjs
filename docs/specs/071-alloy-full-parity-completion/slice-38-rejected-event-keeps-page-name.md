---
status: done
frame_review: false
dependencies: [071-08, 071-36]
last_verified: 2026-12-11
---

## Slice 071-38 — a validation-rejected named event leaves the remembered page name unchanged (R1, 071-36 residual 1)

**Goal:** (Status: done; base `bac24ab4fef97f85514325e932f5833aa60951f0` on `vendor-adobe`.) Source: C19 queue screen after 071-37, item R1, confirmed READY by two Opus reviews: reuse the ADR-0069 `validationRejected` verdict so a rejected named event no longer sets the page name that a later link click reports.

**Plain summary.** Airlock remembers the page name of the last named event and a later link click reports it as `activitymap.page`. Today it remembers the name when the page calls `sendEvent`, before Alloy has validated the call. If Alloy rejects the call, a later click still reports the rejected event's page. Stock saves the page name only after validation passes, so a rejected call never changes it. The fix keeps a short chain of page-name records, one per named call, and marks a call's record rejected when the chamber's existing `validationRejected` verdict says the call was rejected; the click then reads the newest record that was not rejected. **Main tradeoff:** a small main-thread bookkeeping change only; no new message, contract, ADR or egress.

### Stock evidence (carried from the campaign docs and the local alloy checkout at `d1bb94d9`, supporting only; pinned `a175b806`; stock source is not available offline, so none of it is re-verified)

- Validation first: stock checks the options before the event runs (`DataCollector/index.js:22-24` at `d1bb94d9`; slice-36 "Order").
- Save is post-validation: the page name is stored in `onBeforeEvent` (`ActivityCollector/index.js:85-91` -> `createStorePageViewProperties.js:15-18` at `d1bb94d9`; slice-08:30-37). A rejected call never reaches it, so the stored name is unchanged.
- A call that fails after validation (network, consent) has already stored its name; it is not un-stored (slice-36 D5).

### Current behavior (airlock, cites at HEAD `bac24ab4`)

1. `adapters/eds/index.js:2545` `let lastPageName`; `:2563` `enqueue` sets `lastPageName = nm` for a named, non-`web.webinteraction.*` event, at enqueue, before the event is driven.
2. `:2671` `getPageName: () => lastPageName` is handed to `adapters/eds/link-click.js:126`; `:208-209` `linkClick` uses it as `props.pageName` (`pageIDType` 1) or falls back to the page URL (`pageIDType` 0).
3. `:2498` (`runEntryBody`) already restores the grouped click when `driven.summary.validationRejected === true` and `dropped` is a non-empty array (ADR-0069, 071-36).

Failing case: `sendEvent` with a name and a bad option, rejected by Alloy; a later link click reports that name as `activitymap.page`. In stock it reports the last name that validated (or the URL).

### Decisions (settled here; nothing is decided at RED)

- **D1 — carrier: the existing verdict, no new surface.** The adapter's condition is the same as the click restore: `summary.validationRejected === true && Array.isArray(summary.dropped) && summary.dropped.length > 0`. `core/wrapped-sdk-host.js`, `core/connector-host.js`, the worker, the bridge and the seal are untouched.
- **D2 — records, not a snapshot.** Each named enqueue makes a record `{ name, prev, rejected }` where `prev` is the current record at that moment; the current record becomes the new one. `getPageName` returns the name of the newest record on the `prev` chain that is not `rejected` (undefined if none). A rejection marks only its own record `rejected`. This is the generation guard: a later named event is always the newest record, so it wins; a rejection of an older call never replaces a newer value; and when two calls are rejected back to back the earlier one is never resurrected, because the chain walk skips every rejected record.
- **D3 — accepted or unknown outcomes keep the name.** Only the rejected verdict (D1 condition) marks a record. A resolved call, a failure after validation, a `fatal`/throw, a missing `driven` or `summary`, a malformed verdict, a consent-held drop and a never-settling call leave the name set, which is today's behavior and the safe direction (D2 of 071-36).
- **D4 — bounded memory.** When a record is marked rejected it is also unlinked from the chain (the newer record's `prev` skips it), so a run of rejections does not keep the chain alive. When a record's call settles with a non-rejected verdict, its `prev` is cut (`null`): stock has stored that name, so older records can no longer matter. Records of unsettled calls keep the link until they settle.
- **D5 — what does not change, and the remaining window.** The name is still taken at enqueue. Stock decides and stores the name during the `sendEvent` call; airlock's verdict returns only after the request, which can take hundreds of ms. In that window a rejected call's name is visible to a link click, and stock never shows it. This window is the only part left open (residual 1). The click-recall, `lastPageName` for non-named and `web.webinteraction.*` events, the grouped-click restore, and every event payload are unchanged. The name is never sent anywhere new.
- **D6 — parity rule.** The change only undoes a write that stock does not make. It adds no behavior stock lacks.

### Input classes and outcomes

`A` = an earlier validated named event; `B`/`C` = later named events; `L` = a link click after the verdict.

| # | Case | Today | After | Pin |
|---|---|---|---|---|
| 1 | `A` accepted, `B` rejected, then `L` | `L` reports `B`'s name | `L` reports `A`'s name | R38-1 |
| 2 | no earlier name, `B` rejected, then `L` | `L` reports `B`'s name | `L` falls back to the page URL (`pageIDType` 0) | R38-2 |
| 3 | `B` accepted, then `L` | `B`'s name | unchanged | G38-a |
| 4 | `B` then `C` queued back to back, `B` rejected after `C` was enqueued | `C`'s name | `C`'s name (a later event wins) | G38-b |
| 5 | `B` then `C` queued back to back, both rejected | `C`'s name | `A`'s name (the earlier one is not resurrected) | R38-3 |
| 6 | `B` fails after validation (drop text without the verdict, `fatal`, network) | `B`'s name | unchanged | G38-c |
| 7 | malformed verdict (`"true"`, `1`, `{}`, absent, `true` with an empty or non-array `dropped`, no `summary`) | `B`'s name | unchanged | G38-d |
| 8 | non-named and `web.webinteraction.*` events | name untouched | unchanged | G38-e |

### Acceptance criteria (each fails at base by assertion)

- **R38-1.** `bootAlloy` with a recording fake worker, as in `test/adobe-071-36-validation-verdict.test.js`: a named event `A` is answered with `{summary:{validationRejected:false}}`, a named event `B` with `{summary:{dropped:[…], validationRejected:true}}`, then a same-site link click is collected; the click's `activitymap.page` (the `pageName` carried by the link event) is `A`'s name. At base it is `B`'s name.
- **R38-2.** With no earlier name, a rejected `B` then a link click: the click's `pageName` is the page URL and `pageIDType` 0. At base it is `B`'s name with `pageIDType` 1.
- **R38-4.** After an accepted named `A` (as in R38-1), the page's own rejection handler on the rejected `sendEvent` promise (`.catch` or `.then(_, onRejected)`, not a plain `.then`) clicks a same-site link: the click reports `A`'s name. At base it reports `B`'s name. It kills a mark placed after an `await` that follows `onSettled` (e.g. in `runEntry`'s `finally`); any synchronous position up to just after `onSettled` returns is equivalent.
- **R38-3.** Two named events `B` and `C` enqueued before either settles, both answered rejected (`B` first, then `C`) after an accepted `A`: the later click reports `A`'s name. At base it reports `C`'s name.

### Guards (green before and after the fix; each is mutation-killed, and the evidence is stated in the Outcome at Phase B)

- **G38-a** an accepted named event keeps its name (kills a mutant that always restores or marks every record rejected).
- **G38-b** a rejection of `B` after a newer `C` was enqueued does not replace `C`'s name (kills a mutant that restores a snapshot unconditionally, i.e. drops the newest-record guard).
- **G38-c** a failure after validation (a drop whose reason is `An error occurred while executing the sendEvent command…`, a `fatal`, a thrown `driveEvent`) keeps the name (kills a mutant that drops the `validationRejected === true` check).
- **G38-d** each malformed verdict in row 7 keeps the name and never throws (kills mutants that drop the `Array.isArray(dropped)` or `dropped.length > 0` checks or that use truthiness instead of `=== true`). The value that kills the `Array.isArray` mutant is a non-array `dropped` with length > 0, e.g. `dropped: "x"` and `dropped: { length: 1 }`; both must be pinned.
- **G38-e** non-named events and `web.webinteraction.*` events never create a record (kills a mutant that records every event).
- **G38-f** the existing 071-36 and 071-08 tests stay green (grouped-click restore and recall order unchanged).
- **G38-g** crash isolation and egress: `core/wrapped-sdk-host.js`, `core/connector-host.js`, the worker, the bridge and the seal have no diff.

### Files and lines to change (cites at HEAD `bac24ab4`)

1. `adapters/eds/index.js`: replace `lastPageName` (`:2545`) with the record chain of D2; `enqueue` (`:2563`) creates the record for a named event and stores it on the entry (`:2576`, beside `clickToken`); `runEntry`/`runEntryBody` (`:2458-2466`) thread it; the verdict block (`:2498`) marks and unlinks the record on the D1 condition and cuts `prev` otherwise (D4). Constraints: the mark/cut must not depend on `clickToken` (unlike the click restore at `:2498`, which only runs when a click was taken), and it must run before `onSettled` (`:2516`), which settles the page's `sendEvent` promise after `await settleDeliveries(ctx); await finishEvent(ctx)` (`:2508`), not at `resolve(driven)` (`:2499`); any position before `onSettled` is equivalent; `getPageName` (`:2671`) walks the chain.
2. Tests: `test/adobe-071-38-rejected-event-page-name.test.js` (RED first).
3. Docs: this slice and the spec row; `CHANGELOG.md`; a lightweight-decisions entry (071-37 did for a comparable change with no ADR); `docs/decisions/adr-0069-chamber-validation-verdict.md:62` and `slice-36-grouped-click-consumed-after-validation.md:104` (residual 1), in two steps: "to be fixed by 071-38 (in progress)" during the frame, "fixed by 071-38" at DONE (done) (only the window between enqueue and verdict remains).
4. Separate commit `docs(064-20): mark S4 cold-notification capture approved and scheduled`: `test/fixtures/adobe-capture/s4-PENDING-RERECORD.md` (the owner decision record `owner-decision-s4-live.md`, kept outside the repo (coordinator session state), dated 2026-12-10, sha256 57055493f785359a3e9cd52c308617c9ec2cac042671991fb0a70739afbab9df: approved and deferred as one new page-called cold display-notification scenario at the next release live check, bundled with the 071-36 real-SDK rejection-text check). No live run now.

### Residuals (out of scope, said out loud)

1. D5: a click between the enqueue and the verdict still sees a rejected call's name; stock never shows it. Closing it needs recall at run time (071-36 residual 2) and is not part of R1.
2. The real-SDK rejection text is unverified offline (live hold); if it differs from ADR-0069's pattern the verdict stays `false` and the name stays set, which is today's behavior.
3. 071-36 residuals 2 and 3 (back-to-back click recall, hook drop) are untouched.

### Holds

No live, browser, real-SDK, download, push or PR work. Fakes and fixtures only.


## Outcome

Implemented as framed (`adapters/eds/index.js`: a doubly linked record chain; the mark/cut runs right after `driveEvent` resolves, before `onSettled`, and does not depend on `clickToken`). Tests: `test/adobe-071-38-rejected-event-page-name.test.js` (RED at base: R38-1 to R38-4 failed by assertion, 13 guard cases green; all 17 green after the fix; `test/adobe-071-36-validation-verdict.test.js` still green).

Mutation evidence (each applied alone to `adapters/eds/index.js`, then reverted; all killed): truthy instead of `=== true` (G38-d); no `Array.isArray(dropped)` (G38-d, via `dropped:"x"` and `{length:1}`); no `dropped.length > 0` (G38-d); verdict flag ignored (G38-c, G38-d); never reject (R38-1 to R38-4); inverted reject/accept (G38-a to G38-e, R38-1); head reset unconditionally (G38-b); no relink of the newer record (R38-3); a record for every event (G38-e, made sound by an accepted `web.webinteraction` event named `L`); mark depending on `clickToken` (R38-1 to R38-4); mark deferred past `onSettled` with a `setTimeout` (R38-4).

Accepted baseline failures (out of scope): `adobe-compat-report` x2 and `dom-chamber-host-prism` (missing `prismjs`).

Fold after the final review (N1): a call with no verdict (a `driveEvent` throw or `fatal`, nothing sent, or a drop by the consent hold ring) keeps its name as before, but its record is now cut from the older chain (`acceptPageName` in `runEntryBody`'s `finally` and at the hold-ring drop), so unanswered calls cannot grow the chain. This is memory-only and not observable through the public API, so there is no behavior test and no mutation can be killed by one; the existing G38-c fatal case still pins that the name is kept.

Note on the S4 commit: `8b7f20d0` (`docs(064-20): S4 capture is approved and scheduled, not a blocker`) also edited this slice (R38-4 wording at the kill claim and Files item 3), not only the S4 wording. No history rewrite.
