# S4 fixture: PENDING LIVE RE-RECORD (071-37)

**Status: pending. No live re-record has been done or started.**

- The recorded 064-20 S4 files (`s4-*.json`) are not edited. Each holds three requests: GET `alloy.min.js`, a page-view POST with a `query`, and a `decisioning.propositionDisplay` POST whose `query` is null. They stay valid for the warm, host-internal display.
- A page-called display notification on a cold cache has no recording. Since 071-37 (owner decision R-D(b), option fix) it sends stock's default personalization query. That request shape is derived offline, not recorded.
- Re-recording S4 as-is reproduces the same three requests and cannot capture the cold request. Capturing it needs a NEW page-called cold-notification scenario.
- The live run needs an explicit owner go. Report it as its own blocker when ready.
