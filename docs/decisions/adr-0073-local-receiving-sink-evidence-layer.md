---
status: Accepted
dependencies: [ADR-0039, ADR-0061, ADR-0071]
last_verified: 2026-12-13
frame_review: false
---

# ADR-0073: A local receiving sink as an ADR-0039 evidence layer (no outbound traffic)

## Status

Accepted (2026-12-13), design only. It authorizes the owner's item 1 and nothing more. Owner decision (record `owner-decision-go-sink-live-descope.md`, sha256 `2977aac88d098f0b219b8252b65387372ca93a42d292542bf72403aa261d4474`), verbatim: "(1) Local receiving sink with no outbound traffic, as an ADR-0039 evidence layer (~35 rows). NOT authorized: product/contract changes without a separate owner decision." The ~35 is read here as an upper bound to check, not a target (see Section D: the checked ceiling for this ADR's batches is 32, reached only if every candidate passes, and the expected yield is about 13).

Builds on [ADR-0039](./adr-0039-airlock-boundary-acceptance.md) point 5 ("a local receiving sink proves dispatch/serialization") and [ADR-0061](./adr-0061-definition-of-done-vendor-compatibility.md). It changes no rule of 071-55 or 071-56; it adds one way to produce evidence under them. Slice [071-69](../specs/071-alloy-full-parity-completion/slice-69-sink-design-adr.md) is this ADR only; no product or harness code ships with it. The 105 rows held open by R55-5 (SR-38, SR-39, SR-40 and the 102-ID family set, `slice-55-acceptance-count.md:66 (AC5 is at :62)`) are out of scope; they are de-scoped by ADR-0072. Rows classified by 071-68 (`design-limit-classification.md`) keep that classification here.

## Plain-language summary

**What changes.** We add a small local web server that stands in for Adobe Edge during test runs. The pinned stock Alloy and the Airlock chamber both send their requests to it; it writes down exactly what was sent and answers only with a real Adobe response we recorded earlier. Nothing leaves the machine, and every run proves that.

**Why it matters.** Many open rows are about what the SDK puts on the wire for a given option (`data`, `type`, `mergeId`, `context`, `identityMap`). Today those rows are open because no recording shows that request. The sink lets us capture the request from both arms and compare them, without touching Adobe.

**Main tradeoff.** A recorded answer replayed to a different request is evidence about how the client handles that answer, not about what Adobe would say. So the sink moves request-side rows well and response-side rows only a little. It also cannot move rows where Airlock deliberately differs from stock; those need an owner decision. Expected yield is about 13 rows, far below the ~35 upper bound.

## Context

- ADR-0039 point 5 defines three layers: stub tests (harness behaviour), a local receiving sink (dispatch and serialization), approved real Adobe calls (live protocol and response behaviour). The sink layer has never been built. What exists is the 071-56 replay: Chromium requests to an Edge host are intercepted by `page.route`, answered from a recorded fixture, and classified by the guard.
- The existing replay is already offline with 0 outbound: launch args resolve every host but loopback to NOTFOUND (`test/helpers/offline-guard.js:21-29`); a base context route aborts and counts any request no test handler served (`offline-guard.js:193-196`); `continue()` and `fetch()` are recorded as violations (`offline-guard.js:160-165`); a Node guard fails any non-loopback socket (`offline-guard.js:214-228`); `assertClean` fails a test on any violation (`offline-guard.js:70-73`).
- Its weak point is response selection. `replayFixture` picks the answer by position, `recorded[index] || recorded[recorded.length - 1]`, and falls back to `"{}"` with status 200 when nothing is recorded (`rig/adobe-b1-replay.mjs:180,187`). A request different from the recorded one can therefore get a real body that does not belong to it. The 071-66 development note records the practical cost: arms had to use the recorded host so the guard classified the body as fixture-served (`slice-66-h4-replay-batch.md`, Development note).
- Recording is single-arm today: `network.push({ url, method, headers, body })` (`rig/adobe-b1-replay.mjs:178`) and the 071-63/071-65 local recordings run stock only, with `boot:false` and every request counted and aborted (`rig/adobe-local-recording.mjs:1-4`). There is no shared place where stock and chamber requests are written down in one format.
- Recent yields under the 071-56 rule: 071-63 9 of 20, 071-65 1 of 12, 071-66 4 of 9 (`acceptance-map.md`, header and slice rows). 41 rows were tried in the last three batches for 14 accepted (about 34%). Currently 43 of 199 in-scope rows are accepted, 156 open.

## Decision Options Considered

### Option A: keep routing in-process and only fix response selection

- **Pros:** No new moving part; reuses `replayFixture`.
- **Cons:** No independent record of what reached "the receiver"; the counter and the request log live in the same code that decides the answer. Weaker as an ADR-0039 evidence layer. Not selected alone, but its matching fix is kept inside Option B.

### Option B: a loopback receiving sink, reached only through the guarded route (chosen)

- **Pros:** A separate receiver with its own request log and counter; one format for stock and chamber; matching and provenance live in one place; every existing guard stays on.
- **Cons:** One more loopback socket (allowed by `offline-guard.js:32,222`); a little more harness to maintain.

### Option C: point Chromium straight at the sink by remapping the Edge host to 127.0.0.1

- **Pros:** The browser really connects to the sink.
- **Cons:** Loosens the `MAP * ~NOTFOUND` proof (`offline-guard.js:28`) by adding a second exception, and the guard would no longer see the request. Rejected.

### Option D: a synthetic-answer sink

- **Cons:** Violates ADR-0039 ("Stub tests prove harness behavior"), and the 071-56 rule (`syntheticFulfils` must be 0, `slice-66-h4-replay-batch.md` AC5). Rejected.

## Recommended Decision

Adopt Option B. The design below is complete enough to build in later slices; nothing here is built by 071-69.

### Shape

A test-side module (proposed `rig/airlock-sink.mjs`, `PROPOSED`) starts a Node `http` server bound to `127.0.0.1` on an ephemeral port. Nothing in the product changes. The browser never talks to it directly. The test's route handler for the Edge host (the same place `rig/adobe-b1-replay.mjs:176-187` handles it today) relays the intercepted request to the sink with Node's `http.request` to 127.0.0.1 (allowed by the Node guard, `offline-guard.js:222`), not with `route.fetch()` (a guard violation, `offline-guard.js:160-165`). The sink logs the request, applies the matching rule, and returns a recorded answer or a refusal. The handler fulfils with the sink's answer through `route.fulfill`, so the guard's classifier still sees every body (`offline-guard.js:130-144`). Stock and chamber arms use the same sink, each with its own run label.

### (a) Recorded or synthetic

A sink-served response counts as **recorded** under ADR-0039 and the 071-56 rule only if all of these hold. Anything else is **synthetic** and cannot accept a row.

1. **Body is a recorded body.** The (URL, body) pair is in the guard's fixture allowlist, built from `response_body` entries of `test/fixtures/adobe-capture/**/*.json` (`offline-guard.js:88-109`, `isFixtureBody` at `:112`), so `classify` returns `fixture` (`offline-guard.js:139`) and `syntheticFulfils` stays 0 (`test/helpers/offline-evidence.js:83`).
2. **Source recording is valid.** The fixture has a `captured_at` and every `capture.alloy_loads[].sha256` equals the pinned bundle sha `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (the R55-7 anchor rule, `test/helpers/acceptance-map-check.js:249`), and it is not synthetic or `PENDING`.
3. **Matched by the written rule** in Section B, never by position and never by fallback.
4. **Served unmodified.** Status, body bytes and the kept headers (CORS and `x-adobe-edge`, `Retry-After`) are the recorded ones (`rig/adobe-b1-replay.mjs:186-187`). A delay is allowed because it does not change the body (071-66 AC2). No templating, merging, trimming, re-encoding, id substitution or stitching of two recordings.
5. **Provenance is logged** per served response (Section B).
6. **The row's clause fits what a replay can show.** The sink proves dispatch and serialization (ADR-0039 point 5) and the client's handling of a real answer. It does not prove what Adobe would answer to a request that differs from the recorded one. A row whose defining clause asserts a property of the Edge's answer to new request content stays open as `live-only`.

A recorded body stored lossily does not count as a real Edge body for a client-handling clause. The `ibs` GIF is stored as text with U+FFFD replacements (`response_body_bytes` 42, `image/gif`), so byte-equal replay cannot reproduce it, and the client may fire `onerror` instead of `onload`. Rows that depend on such a body are excluded unless a byte-preserving re-capture is made (owner item 3).

A recorded error answer (the 400 in `s8-non200`, the blocked requests in `s8-blocked`) counts the same way. A failure that was never recorded (a status, a `warnings` array in a valid body) is not served; the row stays open.

### (b) Provenance of every served body

For each response the sink writes one ledger record:

| Field | Content |
|---|---|
| `fixture` | repo-relative path, for example `test/fixtures/adobe-capture/s6-in.json` |
| `fixtureSha256` | sha256 of the fixture file as committed |
| `requestSeq` | `seq` of the recorded request inside that fixture |
| `bodySha256` | sha256 of the served bytes, equal to the recorded `response_body` |
| `capturedAt` | `manifest.captured_at` of the fixture |
| `bundleSha256` | the pinned `alloy_loads[].sha256` |
| `matchKey` | the key that matched (below) |
| `arm` | `stock` or `chamber` |

**Matching rule (replaces `recorded[index] || last`).** The test names the fixture explicitly (as `replayFixture(browser, "s6-in", …)` does today, `rig/adobe-b1-replay.mjs:120`). Within it the sink serves the next unserved recorded request whose key equals the live request's key. The key is: HTTP method; endpoint kind (`interact`, `collect`, `privacy/set-consent` or `identity/acquire`, from the pathname and host); the recorded host (the guard pairs URL and body, so the live host must equal it, `offline-guard.js:109`); and a shape class: for `interact` and `collect`, the ordered list of `events[].xdm.eventType` values plus whether `query.personalization` is present (Tier A rows therefore need a recorded request of the same shape class, not just the same endpoint kind; see the estimate); for `set-consent`, `consent[].standard`, `consent[].version` and `consent[].value.general`. `identity/acquire` (recorded in `s5-fresh.json` seq 2) is keyed by method, host and pathname only. There is no id-sync endpoint kind. The recorded id-sync chain (`s9-05.json` seq 3-4 and `s9-06`, `s9-09`, `s9-10`, `s9-11`) starts with a GET to `cm.everesttech.net/cm/dd`, recorded as a 302 with `response_body` null: the guard allowlist holds only string bodies (`offline-guard.js:92`), and a 302 needs a `Location` header that the recording does not keep. Serving it would be synthetic or need a guard change, which is out of scope, so that request is a `no-recorded-match`. The `dpm.demdex.net/ibs` hop is reachable only by following that `Location`, so it is never requested and is unreachable here; its `dpuuid` is part of the pathname (`/ibs:dpid=411&dpuuid=…`), which the guard already pairs exactly (`urlKey`, `offline-guard.js:47`). The new `identity/acquire` kind follows the same provenance, byte-equal and no-synthetic rules as the other kinds. It is an endpoint kind in the matching rule only, not new product behaviour. The query string never enters the key, in line with `urlKey` (`offline-guard.js:47`), which keeps only origin and pathname. In particular `requestId` is a fresh UUID on every request and is never matched. `configId` is not matched either, but the arms boot with the fixture's recorded `configId` so the request is the one the recorded answer belongs to; the ledger records the live `configId` next to the recorded one, and a difference is written to the record, not hidden. Header or body values that the 071-56 rule already treats as run-specific (ids, timestamps) do not enter the key.

**No match.** The sink does not answer from a nearest recording and does not return `{}`. It aborts the request (`blockedbyclient`), writes a `no-recorded-match` record with the live key, and the test fails with that record. The row stays open with category `no-recorded-body` (a new reason string in the existing `partial` or `live-only` classes; the closed category set in the map is not changed by this ADR), and the ledger entry names the missing key as the capture to request in the next live run (owner item 3). Example: S-04.4 needs a second consent standard; `s6-in` records one, so a request for another standard has no match and the row stays open.

### (c) Offline-guard proof, recorded per run

Every sink run is a run of the existing offline config (`vitest.offline.config.js`, `rig/offline-replay-run.mjs:42-46`) with `AIRLOCK_OFFLINE=1`, so all of these hold and are recorded:

1. **Resolver deny-all.** The launch args `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1` are in force; the args used are read back (`launchArgsUsed`, `offline-guard.js:74`) and written to the run record. The allowlist is therefore loopback only, and the sink is the only loopback listener.
2. **Counter asserted 0.** Requests no handler served, `continue`, `fetch`, WebSocket and non-loopback Node sockets are counted per test (`offline-guard.js:49-54,193-198,214-228`). The per-test ledger (`offline-guard.js:39-44,77-83`) joins to the vitest report and the evidence entry carries `nonFixtureRequests` and `syntheticFulfils` (`offline-evidence.js:83`). Both must be 0 for every accepted row (071-66 AC5).
3. **Sink receipt cross-check (new).** The sink ledger records the bound address (must be `127.0.0.1`), the number of requests received, and for each the `Host` it would have gone to. The run asserts: received equals the Edge-host requests the route handler relayed (no request reached the sink by another path); every request's intended host is in the recorded host set; the bound address never changed. The sink file is committed next to the run record as `docs/delivery/offline-replay-evidence/sink-ledger-<slice>.json`, with its sha256 in the run record.
4. **Per run record.** `run-record-071-NN.md` (the existing format, for example `docs/delivery/offline-replay-evidence/run-record-071-66.md`) gains: launch args, the sink ledger sha256, totals `outbound = 0`, `unmatched = 0` or each `no-recorded-match` listed, and the pinned bundle sha. `rig/offline-replay-run.mjs` already refuses a dirty tracked tree (`:35-36`) and writes the head and tree (`:55-56`); the new test file is added to `REPLAY_FILES` (`:12-32`), as 071-66 did.

A run with outbound greater than 0 produces no accepted rows. There is no manual override.

### (d) Rows it can and cannot move

Source: `docs/delivery/acceptance-map.md` (156 open in the 199-row scope after ADR-0072 de-scoped the 105 R55-5 rows from 261). Of those 156: 64 `differential`, 59 `no-evidence`, 25 `partial`, 6 `no-replay-assertion`, 2 `synthetic`. Every one of the 156 is placed below (differential, nothing-can-answer or non-parity, Tier A, B, C, or the 071-68 retry bucket); the S-04.1 and SR-03.4 rows are in Tier B.

**Excluded outright.**

- **64 differential rows.** The 071-55 rule keeps differential-owned rows out of acceptance (`slice-55-acceptance-count.md`, AC7). A same-sink stock-versus-chamber comparison is still a comparison. Counting it would change that rule, so it needs an owner decision; not counted.
- **Rows for which nothing recorded can answer** (stay open, not counted): E-13 (no recorded valid body with a `warnings` or `errors` array; the only recorded 400 is `s8-non200`), E-33, E-34, S-18, S-19.1, S-19.2, S-22, SR-31.1, SR-31.2, SR-31.3 (Advertising needs external scripts and responses never recorded), E-04.5 and E-03 (intentional non-parity under 071-68, `design-limit-classification.md:37`: the allowlist is the capability boundary), E-06.2, E-42 (not command-reachable), S-05, S-07 (no sink-visible evidence), E-36.1, E-36.2, S-02 (id-sync and destinations: the recorded `cm/dd` hop is a 302 with a null body, so the chain cannot be served and the lossy `ibs` hop is never reached), E-20, E-21, E-39 (need an identity answer without the cookie, a legacy opt-in decline, or a corrupt ECID cookie; none is recorded).

**Candidates, by what they depend on.** "Request-side" means the clause is what the SDK serializes; "response-side" means it is what the client does with a recorded answer. Counts are for the batch plan; the reason is the dependency.

| Tier | Rows | Depends on | Reason |
|---|---|---|---|
| A: request-side, chamber already forwards (13) | SR-04.2, SR-04.3, SR-04.4, SR-12.3, SR-25.1, SR-30.5, SR-30.6, SR-30.7, SR-30.8, SR-41.6, S-04.3, S-04.5, SR-12.5 | Request capture on both arms | Each clause is a field or absence in a serialized request (`data`, `type`, `mergeId`, consent `identityMap`, request host, opt-in and narrowed `context`, `query.enabled:false`, no request when hashes match, a send during an in-flight `setConsent`). Today no recording shows the stock request for the option (map reason "no test cites this ID", or SR-30.7 "no fixture narrows `context`"). The answer needed is a recorded body of the right endpoint kind and shape class (event types and personalization presence), which is the main estimate risk for SR-04.2 and SR-41.6; SR-25.1 needs `s1-edge-domain` as the recorded host. Each still needs a check, at batch start, that the chamber forwards the option; if it does not, the row moves to "needs owner decision". |
| B: response-side or needs a specific recorded body (19) | SR-03.4, S-04.1, SR-10.1, SR-11.2, SR-12.6, SR-25.4, SR-27.2, S-04.4, S-12.4, SR-41.5, SR-41.7, SR-25.7, SR-03.3, S-13, E-12, E-17.1, E-17.2, E-19.4, S-14 | A recorded body that matches, plus handling by the client | Each needs the client to act on a real answer: namespaces with `null` (SR-10.1), URL separator and fragment (SR-11.2), cookie re-read (SR-12.6), orgId-derived cookie names (SR-25.4), stored-out consent (SR-27.2: stock still attempted an identity request, served by the recorded `identity/acquire` answer), several consent standards (S-04.4: one recorded), a delayed 204 (S-12.4), per-call context (SR-41.5, SR-41.7), merge order (SR-03.3, S-13), a recorded non-200 (E-12 uses `s8-non200`), consent out (E-17.x uses `s6-out`), retry timer (S-14). Many have only one or no recorded body; an unmatched request stays open. |
| C: needs owner decision, not counted (26) | SR-02.1, SR-02.2, SR-22.3, SR-35.1, SR-35.2, SR-35.3, SR-12.4, SR-25.2, SR-28.1, SR-28.2, SR-37, S-06, E-11, E-01, E-02, E-05, E-06.1, E-06.3, E-06.4, E-06.6, E-06.9, E-07, E-18, E-19.2, E-19.3, SR-41.3 | A product or contract change | The sink would show stock's request, and show the chamber differs: `setDebug` is not a host command and `debugEnabled` is not forwarded (SR-02.1/2, E-19.2, S-06); a function value cannot cross the bridge (SR-22.3, and E-11, whose `onRequestFailure` callbacks cannot cross); configuration-level `edgeConfigOverrides`, `edgeBasePath`, `defaultConsent:"out"` and `idMigrationEnabled` are not forwarded or settable (SR-35.1/2/3, SR-12.4 by its SR-35.2 precedence, SR-25.2, E-18, E-19.3, SR-28.1/2); `bootAlloy` pre-validates or has no configured-first state (E-01 to E-07, E-06.x); Assurance token needs a session id (SR-37); the `applyResponse` half of SR-41.3 is owner ruling B (`owner-decision-sr413-B.md`). Making any of them accepted needs a change to the bridge, `bootAlloy` or the chamber, which this ADR does not authorize. |
| Retry, not a design limit (12; 071-68) | E-15, E-16, SR-21.1 to SR-21.4, SR-22.1, SR-22.2, SR-23.1 to SR-23.4 | Owned by the 071-68 retry slice | Published 071-68 classifies these as "retry, not a design limit" (`design-limit-classification.md:23-28,:40`): the stock-shaped bridge already runs `onBeforeEventSend` on the main thread (`adapters/eds/alloy-bridge.js:294,358-365`) and the link filters run on the main thread (`adapters/eds/link-click.js:131-132`). Most of them are visible on the request side (mutations read back or kept in SR-21.1, SR-21.3, SR-22.2 and SR-23.3, an empty xdm removed in SR-21.2, request suppressed in E-16, SR-22.1 and SR-23.2, like SR-12.5), so the sink's request capture could serve them. They are left out of this ADR's batches because they are assigned to the 071-68 bridge and main-thread retry slice, which may reuse the sink's request capture; counting them here as well would count them twice. SR-23.4 is a retry candidate, unverified. No owner decision is needed for them. |

Tier B rows whose recorded body does not exist, and Tier A rows whose option is not forwarded, drop out at batch start; they are not silently moved into a count.

**Calibrated estimate.** Pool without an owner decision is Tier A plus B = 32 of the 156 non-R55-5 open rows (13 + 19; the rest: 64 differential, 22 nothing-can-answer or non-parity, 26 Tier C, 12 retry rows owned by 071-68). That is the ceiling for this ADR's batches and it sits below the owner's ~35. The ~35 can still be reached through the 12 retry rows of 071-68, which need no owner decision (32 + 12 = 44). Expected yield:

- Tier A: 13 rows at about 60%, versus 34% over all 41 recent tries (request-side rows with accepted siblings, SR-04.1 and SR-04.5 in 071-62/071-64; the main risk is an option the chamber does not forward) = about 8.
- Tier B: 19 rows at about 25%, below that 34% (the 071-66 pattern: SR-41.3, S-13, SR-03.3 and S-12.4 stayed open for want of a body or a clause; 071-65 yielded 1 of 12) = about 5.
- **Expected about 13, plausible range 8 to 20, ceiling 32.** That is about 6.5 points of the 199 in-scope rows (range about 4 to 10) and would take the count from 43 to about 56 of 199. The three recent batches averaged about 34% (14 of 41) over all tried rows; this estimate is higher for Tier A on purpose, because those rows are request-side and the sink is built for them, and lower for Tier B.

The ~35 figure is not a forecast: 32 is the ceiling for this ADR's batches, and reaching it needs every candidate to pass, which no recent batch came close to. Going past 32 does not need an owner decision if it comes through the 12 retry rows (071-68, which may reuse the sink's request capture). Counting differential rows (rule change) or Tier C rows (contract change) does need separate owner decisions and is not counted here.

### (e) Batch plan (about 10 rows each, each with a per-batch check)

Common to every batch: one guarded run of `rig/offline-replay-run.mjs` on a committed clean tree (`:35-36`), the pinned bundle, the new test file in `REPLAY_FILES`, a run record, a sink ledger, an independent per-ID Opus review, and the evidence entry `passed` with `nonFixtureRequests` 0 and `syntheticFulfils` 0 for every accepted row (071-66 AC4 to AC9 pattern). A row is accepted only if its test exercises the row's whole defining clause on both arms; otherwise it stays open.

| Batch (proposed slice) | Rows tried | Per-batch check |
|---|---|---|
| 071-70 sink harness, no rows | none; builds the sink, the matching rule, the ledger and run-record fields, and proves the guard still fails an unmatched request | unit tests for matching, no-match refusal, bound address and counter; mutants (serve a nearest body, bind 0.0.0.0, skip a relay) all fail; `bash oracle.sh` 1.0000 |
| 071-71 request batch 1 (10) | SR-04.2, SR-04.3, SR-04.4, SR-12.3, SR-25.1, SR-30.5, SR-30.6, SR-30.8, SR-41.6, S-04.3 | for each row the stock request and the chamber request are both in the sink ledger and compared on the clause; forwarding checked first |
| 071-72 request batch 2 (10) | SR-30.7, S-04.5, SR-12.5, SR-10.1, SR-11.2, SR-12.6, SR-25.4, SR-27.2, S-04.4, S-12.4 | each served body has a ledger record; a row with `no-recorded-match` stays open with the missing key named |
| 071-73 response batch (10) | SR-41.5, SR-41.7, SR-25.7, SR-03.3, SR-03.4, S-13, E-12, E-17.1, E-17.2, E-19.4 | recorded bodies only; the client handling is asserted, no claim about what Adobe returns |
| 071-74 remainder (2) | S-04.1, S-14 | same, plus a closeout recount of the acceptance map |

These numbers are proposals, not created slices. Each batch states its row list again in its own slice and reports honest counts; the per-batch row counts are tries, not promised acceptances.

### (f) No product contract changes

The sink, its matching and its ledger live in `rig/` and `test/helpers/` only. The bridge, the seal and consent gate, the chamber globals, callback forwarding, `bootAlloy` options and the Alloy connector are not touched, and no new boot option, message field or host command is added. Production code does not import the sink. The sink also adds no ambient capability to a chamber: it is reached only through the test's own route handler, outside the worker.

**Needs owner decision (not counted).** Every Tier C row above. Making any of them pass would require a change to the bridge (`setDebug` as a host command), `bootAlloy` (forwarding `debugEnabled`, `edgeBasePath`, configuration-level `edgeConfigOverrides`, `defaultConsent`, `idMigrationEnabled`, removing its own pre-validation), function-value forwarding (SR-22.3 and E-11 only; the 12 hook and filter rows of 071-68 need none), or the 071-55 acceptance rule (differential rows). They are listed as framing for owner item 2 and for the owner; none is decided here.

## Consequences

**Becomes easier.** One shared format for stock and chamber requests, a single matching and provenance rule, and a per-run proof of 0 outbound that is stronger than the current positional replay. A future live capture (owner item 3) can be asked for exactly the missing keys.

**Becomes harder.** One more harness piece to keep honest. Matching is strict, so some rows will fail early with `no-recorded-match` instead of passing on a wrong body; that is the point.

**Does not change.** The acceptance rule, the pinned bundle, the closed category set, the count (43 of 199 in scope) and the release closeout blockers 3 and 4. No row moves until a batch slice passes review.

## Assumptions

- The chamber forwards the Tier A options today. Not verified here; each batch checks first.
- The recorded `s*` fixtures include a body of the right endpoint kind for the Tier A requests (interact 56, set-consent 5, collect 4 across all fixtures, plus one identity/acquire entry). Counted from `test/fixtures/adobe-capture/*.json`.
- Stock Alloy, with every host but loopback unresolvable, makes no request the guard cannot see. Observed in the 071-63 and 071-65 recordings, which fail unless the outbound count is 0 (`rig/adobe-local-recording.mjs:1-4`).

## Kill criteria

Stop and return to the owner if: the first request batch accepts fewer than 3 of 10 rows; a Tier A row needs a product change in more than 3 of its first 10; a run shows outbound above 0 that cannot be traced to a harness bug; or a reviewer finds a served body that is not byte-equal to a recorded body.

**Tier A product-change tally.** 3 (SR-04.4, SR-30.6, S-04.3) -> 4 with E-17.1 and E-17.2 in [071-90](../specs/071-alloy-full-parity-completion/slice-90-owner-decision-rows.md): the chamber's send result after consent out becomes `{}` as on stock. The owner approved this 4th change, over the limit of 3, for this row only (decision sha256 808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662, item 2). The kill criterion above is unchanged; any further Tier A product change stops and returns to the owner.

**5th Tier A product change (071-94).** SR-27.2: the seam honours a stored Alloy `general=in` consent cookie of the configured org next to its identity cookie (a stored `out`, missing, malformed, other-org or identity-less cookie still waits). The owner approved this 5th change, over the limit of 3, for this row only, like E-17 (`owner-decision-c40-batch1.md`, sha256 `633a5df28fb410c3c3eabf725aca898b3a9112e789950c6ea87c0c44f707d43e`, `q1_stored_yes_cookie=match`); trade-off recorded in the [ADR-0007 amendment](adr-0007-consent-purpose-model.md). Further Tier A rows still need an owner decision.

## Open questions

None blocks the design. The exact shape-class key may need one more field per endpoint when a batch finds two recorded requests that collide; the batch slice records it.

**Tier A exception for S-04.3 (071-103).** The chamber's in-worker storage now lists its stored keys, so stock's namespace clear removes a stale consent hash and the consent is sent again. Granted for this row only by the batch-3 owner decision, OD-2 (sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a, the whole batch-3 file, OD-1 to OD-5): "OD-2 = per slice, all three approved: 071-101 (SR-04.4, SR-12.4), 071-102 (SR-30.6) and 071-103 (S-04.3). These are Tier A exceptions 6 to 9, each limited to its own rows." It leaves the ADR-0007 consent hold and the 071-94 seam as they are. Further Tier A rows still need an owner decision.

