---
status: in-progress
frame_review: false
dependencies: [071-70, 071-109]
last_verified: 2026-12-17
---

## Slice 071-123 — ID-sync failure does not reject `sendEvent` (E-36.2)

**Goal:** Show on both arms (stock Alloy 2.31.1 and the real chamber, real Chromium, ADR-0073 sink) that when the Edge asks the page to sync an ID through an image hop and that hop fails, `sendEvent` still resolves. Row E-36.2 only.

**Plain summary.** After an Edge answer, Alloy loads small ID-sync images (`cm.everesttech.net/cm/dd`, `dpm.demdex.net/ibs`). If one fails, Alloy must carry on and `sendEvent` must still succeed. Our recordings hold those hops but the sink can never answer them (a 302 with no body, a binary gif), so until now they were refused and the run failed. This slice lets one test ask the sink to **abort** the recorded hops (only `cm/dd` is requested in the recording: its redirect to `ibs` is never issued once `cm/dd` fails, so the run fails exactly that one hop per arm). **The failure is built by the test. The recordings do not contain it: live, both hops succeeded.** It is not recorded behaviour.

**Decision record.** Owner decision OD-14 (`owner-decision-c55-batch5-approval.md`, sha256 `e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef`), granted against the coordinator's recommendation, for E-36.2 only: the sink may answer an unservable ID-sync image hop as a failure. Test sink only: no product code and no Tier A change. A scoped exception to [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (b), recorded in [lightweight-decisions.md](../../decisions/lightweight-decisions.md); the ADR text is not edited.

### Acceptance criteria

1. **Opt-in, off by default.** `createSink({ fixture, idSyncFailure: true })` is the only way to turn it on. Without it, the recorded ID-sync GETs are still refused (`no-recorded-match`) and recorded as a violation.
2. **Narrow.** With the opt-in on, only a GET to `cm.everesttech.net/cm/dd` or `dpm.demdex.net/ibs` that the fixture itself recorded (same origin and path) is aborted. Any other unmatched request (another path, another method, another host, an Edge request with no recorded body) is still refused and fails the run, ADR-0073 (b) unchanged.
3. **Labelled.** An aborted hop is kept in the ledger as `outcome: "constructed-failure"` (never `recorded-failure`), the ledger gains a `constructedFailures` count only when the opt-in is on, and the receipt cross-check still passes.
4. **E-36.2 on both arms.** On the recorded `s9-05` run (identity exchange `cm/dd`, then `ibs`), both arms see the same constructed failure of the ID-sync hop, `sendEvent` resolves on both, and no request is refused.
5. **Disclosure.** The gap register, acceptance map, acceptance review and spec say plainly that the failure is test-constructed, not recorded behaviour.
6. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; 0 outbound; the failure set equals the base by id; the new file is in the replay list. The map, status, gap register, spec, README and CHANGELOG count 112 of 304.
7. **Fresh review.** The head carries `Jig-Spec: 071-123`; the coordinator records `Jig-Review`. The reviewer checks that the ADR-0073 (b) rule (any unanswered request fails the test) holds everywhere else.

### Development note

Tests first (`test/adobe-071-123-id-sync-failure.test.js`): RED against the unchanged sink, GREEN after the opt-in. No change under `adapters/`, `connectors/`, `core/` or `drivers/`, so no Adobe-path record regeneration.
