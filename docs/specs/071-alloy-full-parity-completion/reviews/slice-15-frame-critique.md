---
slice: 071-15 — SR-09 stock `Promise<{unsubscribe}>` return and `collectEvent` (C5)
pass: frame-critique
verdict: needs-changes
reviewer: independent Opus (frame review, coordinator-run)
reviewed_at: 2026-12-09T23:05:09Z
prompt_source: coordinator c5-worklist.md gate 1
---

Source: coordinator worklist (`c5-worklist.md`, 2026-12-09T21:55Z). Independent Opus review of the writer frame `c5-slice-15-frame.md`: NEEDS-CHANGES, approved with these amendments folded into the slice before the RED commit.

- C-A: widen both notification regexes to `SuppressDisplay` (`adapters/eds/index.js` `isNotificationDescriptor` and `connectors/alloy/connector.js` `isPropositionNotification`); the connector change is classification-only. RED adds a connector test and an eds-boot renderless-push test.
- A4 is unreachable through the page API under R1: INVERTED next to A3. A18a stays as the dispose-before-activation guard.
- A13 uses option (a): a replay call re-arms after its own subscribe resolves.
- `minimalXdm: true` drops the collect xdm: retained difference d6.
- Extra K1 tests: not held behind an in-flight `applyResponse`; no viewCache hints; resolves `{ propositions: [], decisions: [] }`; consent hold and ring drop like push.
- Dispose before activation resolves exactly the key `unsubscribe`.
