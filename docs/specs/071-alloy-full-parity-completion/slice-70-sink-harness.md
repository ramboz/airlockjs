---
status: done
frame_review: false
dependencies: [071-69]
last_verified: 2026-12-13
---

## Slice 071-70 — Sink harness, no rows: the local receiving sink, its matching rule and ledger

**Goal:** Build the local receiving sink designed in [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) as test-side harness code, with its matching rule, ledger and run-record fields, and prove the 071-56 offline guard still fails an unmatched request. No product code changes and no acceptance-map row moves.

**Plain summary.** A small web server bound to 127.0.0.1 stands in for Adobe Edge during guarded test runs. The test's route handler relays each intercepted Edge request to it; the sink answers only with a recorded body, byte for byte, picked by a written rule (method, endpoint kind, host and path, and the request's shape), and refuses anything else instead of guessing. It keeps a ledger of what it received and what it served or refused. Main tradeoff: matching is strict, so an unmatched request fails the test rather than getting a nearby body. The code lives in `test/helpers/airlock-sink.js` (ADR-0073 proposed `rig/`; `rig/` is a product directory in the evidence bindings, `test/helpers/offline-evidence.js` `PRODUCT_DIRS`, so a harness file there would stale the committed evidence).

### Acceptance criteria

1. **Loopback only, zero outbound.** The sink binds `127.0.0.1` on an ephemeral port and makes no outbound request; the browser reaches it only through the test's route handler, which relays with Node `http.request` to loopback (never `route.fetch()`).
2. **Matching rule.** The key is method + endpoint kind + host + origin+pathname + shape class (ordered `events[].xdm.eventType` and presence of `query.personalization` for `interact` and `collect`; consent standard, version and `general` for `set-consent`; none for `identity/acquire`). The URL query is excluded, so `requestId` and `configId` are never matched. The next unserved matching recorded body is served in recording order, per arm.
3. **No match refuses.** A request with no recorded match is aborted with a `no-recorded-match` ledger record carrying the live key. Never a nearest body, never a synthetic `{}`, never a replay of the last body.
4. **Recorded bodies only, byte-equal.** Served status, body bytes and kept headers are the recorded ones. Lossy-stored binary bodies (such as the `ibs` GIF) and bodiless recordings (such as the `cm/dd` 302) are excluded and listed. A recording not on the pinned bundle sha or without `captured_at` is refused at start.
5. **Sink ledger.** The ledger holds the bound address, the received count, the relayed count, and per request the intended host, outcome (served, refused, recorded failure), fixture path, fixture sha256, request seq, body sha256, captured date, bundle sha256, match key, arm and the live and recorded `configId`.
6. **Receipt cross-check and run-record fields.** `receipt()` fails when the bound address is not `127.0.0.1` or changed, when received differs from relayed, or when an intended host is outside the recorded host set. A helper writes `sink-ledger-<slice>.json` with its sha256 and returns the run-record fields (launch args, ledger sha256, bound address, received, outbound, unmatched, bundle sha).
7. **Offline guard still fails an unmatched request.** Under `vitest.offline.config.js` with real Chromium: a sink-served recorded body is classified `fixture` with no violation; an unmatched Edge request is refused by the sink and not sent anywhere; a request no handler serves and a synthetic fallback answer both still fail the run through the existing guard.
8. **Per-batch check (unit tests and mutants).** Unit tests cover matching, no-match refusal, bound address and counter. Three mutants each fail the tests: serving a nearest body, binding `0.0.0.0`, and skipping a relay.
9. **Harness only.** No change under `src/`, `adapters/`, `core/`, `connectors/`, `drivers/`, the bridge, the seal, chamber globals or callback forwarding; no row of `docs/delivery/acceptance-map.md` moves; the new test file is not yet in `REPLAY_FILES` (no guarded evidence run in this slice).
10. **Verification.** `bash oracle.sh` composite 1.0000, `npx eslint` clean on the changed files, `test/adobe-071-55-acceptance-map.test.js` and `test/adobe-071-56-acceptance-checker.test.js` pass, `jig lint` reports no new finding versus base.
11. **Fresh review.** The head carries `Jig-Spec: 071-70` and, after a fresh independent review, `Jig-Review: pass tree:<tree> <reviewer> covers:071-70`; the slice flips to `done` only at stamp time.

### Review record

Review date: 2026-12-14. Fresh independent Opus review of the slice commits through `5fb9bb64f06512f689118568af675dc057a4e61f` (v1 sha256 11c9ab90, v2 58e1ef64, v3 d6338891): PASS (v3; findings of v1 and v2 resolved). The slice is harness only: it adds the local receiving sink, its matching rule, ledger and run-record fields, and the proof that the offline guard still fails an unmatched request. It changes no row status and no product code; no acceptance-map row is claimed.
