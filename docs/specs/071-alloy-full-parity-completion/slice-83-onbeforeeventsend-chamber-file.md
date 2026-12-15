---
status: done
frame_review: false
dependencies: [071-81, 071-82]
last_verified: 2026-12-17
---

## Slice 071-83 — `onBeforeEventSend` in the chamber config file

**Goal:** Prove, row by row, that an `onBeforeEventSend` declared in `airlock/chambers/alloy.config.js` runs inside the chamber, in the stock Alloy pipeline, with stock's observable behaviour: E-15, E-16 and SR-21.1 to SR-21.4. Take the 071-82 residuals that need a chamber-side hook.

**Plain summary.** The hook a site used to pass in page code now lives in the chamber file. This slice replays it through the real chamber in real Chromium and compares the wire event and the result with what stock Alloy did on the same input (recorded locally, no live traffic). No product change was needed: 071-81 (loader) and 071-82 (hook move) already made the file hook behave as stock, so the new tests passed on their first run. The one visible difference is the value `sendEvent` resolves with after a `false` return (see Residuals).

**Decision record.** ADR-0074 (Accepted), slice plan row 071-83. No Tier A behaviour beyond the ADR changes.

### Acceptance criteria

1. **Recorded stock.** `rig/adobe-local-recording.mjs` gains the 071-83 scenarios (a hook deleting `implementationDetails`, the Q6 `data.__adobe.analytics` pair) and the saved 071-75 recorder, restored from the local branch `071-75-retry-slice` (commit 2529eb02, harness 5ba06bb6: `local-recording-071-75.json` copied verbatim, recorder unchanged); `local-recording-071-83.json` is recorded with 0 outbound requests (its provenance names harness commit 38201588, the pre-rebase commit that is 3fd549be now; the recorder is identical). The 071-75 and 071-65 fixtures are reused.
2. **E-15.** A hook that throws makes `sendEvent` reject with stock's error text, the hook ran once, and nothing is sent.
3. **E-16.** A hook that returns `false` makes `sendEvent` resolve (not reject), the hook ran once, and nothing is sent.
4. **SR-21.1 and SR-21.3.** A hook's mutation of `xdm` or `data`, and a reassignment of both, reach the wire exactly as the recorded stock event; a collected field the hook deletes is absent.
5. **SR-21.2.** A hook that empties `xdm` sends no `xdm`; the collected context is not added back.
6. **SR-21.4.** A return of `true`, `undefined` or `0` does not cancel the event; only the literal `false` does.
7. **Q6.** A hook that writes `data.__adobe.analytics` without creating `data.__adobe` rejects `sendEvent` as stock does; one that creates it sends it. Both run through the real chamber with `bootAlloy` and again through `initMartech` and the library's public `sendEvent` (the b5 harness, in `test/adobe-b5-martech.test.js`, which skips without `rig/out/b5`).
8. **Residuals taken.** The b5 AC4g refill case runs a chamber-file hook against stock's page hook and compares the wires. The deleted 069-03 cases "a field the hook deletes is absent from the sent body" and "a hook returning false drops the event" are covered by criteria 2 to 4 in the real chamber.
9. **Rows.** E-15, E-16 and SR-21.1 to SR-21.4 were `accepted` with review commit `108d7584ac16341f8ca669a55f5932fa3433bf17` after the independent review passed (65 of 304).
10. **Verification.** The new test passes in the guarded offline run (0 non-fixture requests, 0 synthetic fulfils); offline evidence regenerated as the last non-docs commit with the failure set equal by id to 2eb81b7d's; `bash oracle.sh` prints `composite=1.0000`.

### Residuals

- **E-16 result shape.** Stock resolves `{}` after a `false` return; the public handle resolves `{ propositions: [], decisions: [], destinations: [] }`, its usual shape, empty. The row (the command resolves, nothing is sent) holds; the shape is pinned and listed in the review draft for the reviewer.
- **Path-budget chamber arm and the 064-21 stock-versus-airlock arms.** Not made measurable here. Stock `aem-martech` configures Alloy with its own `onBeforeEventSend` function, which mode 4 still rejects over the public wrapper, so `rig/adobe-path-budget.mjs` still ends `an arm has no samples` and the two AC2 lines stay in `.servo/known-failures.txt`. Making them measurable needs the arm to run over the Airlock martech library path or a changed stock arm: an owner decision, not made here.
- **069-03 (d) and (g).** Re-proved in the real chamber by the new test (criteria 2 and 4), not as new 069-03 unit cases.
