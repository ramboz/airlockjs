---
status: in-progress
frame_review: false
dependencies: [071-81, 071-82]
last_verified: 2026-12-16
---

## Slice 071-85 — Debug (ADR-0074 D1)

**Goal:** `debugEnabled` is set in the chamber config file `airlock/chambers/alloy.config.js`; the chamber's debug log reaches the page console, scrubbed; `setDebug` is the only host command for it. A page `debugEnabled` is refused. Closes acceptance rows SR-02.1, SR-02.2 and E-19.2 through the ADR-0073 sink; E-03 stays open.

**Plain summary.** Stock Alloy logs to the console only when debug is on. In the chamber the worker has no page console, so the worker's console is routed to the main thread, scrubbed (known levels, string arguments only, capped, credentials and long numeric ids redacted) and written to the page console. The page cannot turn debug on (the file does), but a page can switch it at run time with `handle.command("setDebug", { enabled })`, which is a sixth allowlisted host command with its own ADR-0063 entry.

**Decision record.** [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) D1 and slice plan (g); [ADR-0063](../../decisions/adr-0063-host-command-entry.md) (separate `setDebug` entry, its own stock comparison below). Sink use is owner-approved for SR-02.1, SR-02.2 and E-19.2 only, by `/Users/ramboz/.copilot/session-state/96fe1bfb-d0f9-42f5-9699-126e459c263d/files/owner-decision-c41-batch2.md` (sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`). The recordings were already made locally (071-63 `debug-on-off` and `debug-config`; 071-65 `append-identity-pending`), so no new recording was needed; 0 outbound.

### Acceptance criteria

1. **Allowlist.** `ALLOY_HOST_COMMANDS` is the five ADR-0063 commands plus `setDebug`; the refusal message names it. The other five are unchanged.
2. **File-only setting.** A top-level `bootAlloy` `debugEnabled` or `chamberConfig.debugEnabled` is refused with a pointer to the chamber file and `setDebug`. The chamber file value reaches `configure` (SR-02.2).
3. **Scrubbed log.** `adapters/eds/debug-log.js` scrubs and relays worker `debug-log` messages to the page console.
4. **SR-02.2, SR-02.1, E-19.2, sink-served.** The stock bundle and the chamber run in real Chromium against the local sink; `getLibraryInfo`, `setDebug` results and the console lines (instance name normalised) match the local stock recordings; zero sink requests.
5. **E-03 stays open.** Stock lists "List of available commands: configure, setDebug"; the airlock refusal names the allowlist instead.
6. **Evidence.** The guarded offline run is regenerated as the last non-docs commit, failure set equal to the base (103) by test id. Acceptance map, status, gap register, spec, README and CHANGELOG count 69 of 304 accepted (130 open in scope). The rows stay `PENDING-REVIEW-COMMIT` until the coordinator records the review.
7. **Fresh review.** The coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-85-debug.test.js`): allowlist, page refusal and scrub at node level, plus the SR-02.1, SR-02.2 and E-19.2 sink pairs in real Chromium. The sink pairs serve the chamber file through 071-83's `chamberConfigFile` option of `rig/adobe-b1-replay.mjs` (a committed stub, `rig/alloy-debug-on-config.js`, turns the switch on). The worker routes only Alloy's own `[alloy]` logger lines through the scrubbed relay (`connectors/alloy/debug-route.js`); any other worker console output stays native.
