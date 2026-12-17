# 071-111 acceptance review

> Reviewed by a fresh Opus reviewer: PASS (review record commit `1eb9e303dcd80d8b55c0ca882b6af85fafb49543`, review sha256 `8842089f`). Nothing here is accepted.

Slice 071-111 claims no rows. E-35 ("a click-collection failure is logged, not rejected") stays open.

| Row | Result | Evidence |
|---|---|---|
| E-35 | open, differential; pinned | `test/adobe-071-111-click-failure-logged.test.js` against `test/fixtures/adobe-capture/local-recording-071-111.json` (held request, 0 outbound, no response served; OD-3 = (b) / OD-4 = (a)) |

- Agreed on both arms: the filter runs once, no click request is made, no command is rejected.
- Diverges: stock does not log the failure. It reaches the page as an unhandled promise rejection ("An error occurred while executing the onClick lifecycle hook. Caused by: filter boom"), with `debugEnabled` on or off and for both `filterClickDetails` and `onBeforeLinkClickSend`. The chamber reports `click-filter-threw` and `chamber-config-callback-threw` diagnostics and nothing reaches the page.
- No product change (Tier A). Open question: surface the failure as an unhandled page rejection, or accept the diagnostic as the channel.
- Count unchanged: 99 of 304 accepted, 100 open, 105 de-scoped; 99 of 199 in scope.
- Run record: [run-record-071-111.md](offline-replay-evidence/run-record-071-111.md) (372 passed, 103 failed, 44 skipped; failure set identical to base by id; 0 outbound).
