# S4 fixture: cold-notification capture APPROVED and SCHEDULED (071-37)

**Status: approved and scheduled as a release-check item, not an open blocker. No live run has been done or started.** Owner decision (the owner decision record `owner-decision-s4-live.md`, kept outside the repo (coordinator session state), dated 2026-12-10, sha256 57055493f785359a3e9cd52c308617c9ec2cac042671991fb0a70739afbab9df): record ONE new page-called cold display-notification scenario at the next release live check, bundled with the 071-36 real-SDK rejection-text check as one live batch.

- The recorded 064-20 S4 files (`s4-*.json`) are not edited. Each holds three requests: GET `alloy.min.js`, a page-view POST with a `query`, and a `decisioning.propositionDisplay` POST whose `query` is null. They stay valid for the warm, host-internal display.
- A page-called display notification on a cold cache has no recording. Since 071-37 (owner decision R-D(b), option fix) it sends stock's default personalization query. That request shape is derived offline, not recorded.
- Re-recording S4 as-is reproduces the same three requests and cannot capture the cold request. Capturing it needs a NEW page-called cold-notification scenario.
- The owner go is given (see above); the run happens only at the next release live check.
- 071-49 (owner decision 1, hold H1): the cold page-called notification's query response now also reaches the page as returned propositions, so the new scenario should capture and compare the page-visible `sendEvent` result as well. Still not run live.
