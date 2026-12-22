# S6f f-3b: hub-ON offline replay baseline (D2), triaged

Status: recorded and classified baseline, not a pass bar. Flag-off stays the bar: 442 passed / 138 failed / 1 skipped, 0 per-test diffs (re-run after the shared rig helpers and the f-3b product changes; evidence committed).

## Numbers

`AIRLOCK_REPLAY_HUB=1 AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/offline-replay-run.mjs` runs the same 55 replay files with every real-Chromium boot going through the hub session. A stand-in prestart `claim` hands the hub worker and the rig chamber to `startHubSession`, then `bootAlloy` adopts them.

| Run | passed | failed | skipped |
|---|---|---|---|
| f-3 first pass | 323 | 248 | 10 |
| after the chamber port tee (H) | 332 | 239 | 10 |
| after G2 (cookie and storage write-backs) and G1 (host commands) | 390 | 190 | 1 |
| after the N4 seal-only consent fix | 392 | 188 | 1 |
| after the f-4a G14 fix, pump teardown and re-boot guard | 403 | **177** | **1** |
| after f-4b stages 1-3 and review fixes (this run; the replay does not take the early path, so no new diff class) | **403** | **177** | **1** |
| flag-off bar | 442 | 138 | 1 |

72 tests differ (the f-4a count; it varies by one or two per run because 2 volatile tests change reason between runs). Same status does not mean same failure: `rig/hub-replay-diff.mjs` compares the request-id-normalized first 160 characters of the first failure for failed/failed pairs, so a failure that changes reason is a difference too. The 9 skips of `071-63` are gone: they were a hub-path boot failure (no write-back), fixed by G2.

`rig/hub-replay-triage.json` classifies every one by file, test, flag-off and hub status, and the first 100 characters of the hub failing assertion. `rig/hub-replay-diff.mjs` (and `test/adobe-072-08-hub-triage.test.js`) fail on any difference not named there, on an entry whose assertion changed, and on an entry that no longer differs. There is no blanket skip: an entry covers one test and one assertion. Seven `adobe-b2-egress` bug-007 beacon-ordering tests (named exactly under `volatile` in the triage) fail in both modes at the offline guard with a list of non-fixture requests that varies from run to run, so no single assertion can be pinned. The exemption holds only while both modes still fail at the offline guard; any other reason is a difference. Failed/failed entries name the gap their cause belongs to from the first-failure text only; they are not traced test by test.

## Buckets

| Bucket | Count | Meaning |
|---|---|---|
| I1 request order | 0 | none left: the two queued-event cases (071-73 / 071-90 E-17.1) now match flag-off after the G14 fix |
| I2 earlier timing | 0 | none left: the five earlier I2 entries were not timing (they were G14, now closed) |
| I3 consent respected | 0 | none needed: no test differs because the hub holds something flag-off sent |
| H harness | 1 | the rig cannot observe what flag-off saw |
| G real gap | 70 | a hub path gap, listed below, not fixed here |

H was mostly fixed earlier (the rig tees the hub-linked chamber port, commit 343de1f9). One H test remains: `h1-host-command` "refuses a raw command message" posts straight into the chamber worker's scope, which no longer takes commands behind the hub. A rig fix would route that probe through the hub port; it is left open.

I1 entries are inferred from the request lists, not each proved against a captured trace.

## G gaps (70 tests, 10 gaps with tests; 11 listed including G18)

None changes a seal or a frozen contract. G14 (the chamber's view of pending consent and the denied-path opt-out) is closed in f-4a (below); G13 and G5 matched flag-off after it. G16 is consent-adjacent and fails closed (the second refusal stays held), but it is a consent-signal gap that must close before the hub default; so must G17. "unverified" means the cause was not found in this step. G8 (the extra `consent:Adobe/2.0/undefined` set-consent under a stored `in` cookie) was fixed in f-3b N4 and both SR-27.2 tests pass. G10 was dropped: it had no tests.

| Gap | Tests | What | Where | Touches |
|---|---|---|---|---|
| G3 | 34 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode | no `decisions` message exists in connectors/alloy/hub-handler.js or core/hub-main.js; main only has caps.decisions at adapters/eds/index.js:1476 (deliverBody) | no seal, consent or contract change; needs an additive bridge message |
| G11 | 14 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic | adapters/eds/hub-start.js:105 pumpOptions has no diagnose; adapters/eds/hub-session.js:41 userDiagnose is undefined | diagnostics only; no seal change |
| G7 | 5 | the chamber's console log (setDebug, warnings) does not reach the page console | chamber logs go to the hub-side port; nothing forwards them (connectors/alloy/hub-handler.js onMessage) | no |
| G6 | 3 | after the ID-domain request fails, the edgeDomain fallback request is not made | core/egress-pump.js failure path (status 0 reply) vs adapters/eds/index.js egress fallback | no |
| G12 | 3 | the interact body differs (decision scopes, schemas, personalization query) | unverified; request is built in the chamber, compare body 2 in the test | unverified |
| G4 | 2 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) | core/egress-pump.js:46 drop(), core responds status 0 | no |
| G15 | 3 | three tests (b5-martech AC10 x2 and the b2-egress CORS test) whose test body passes in both modes; the request-count difference between the modes is untraced (unverified) | not traced; first-failure text only | no seal, consent or contract change is implied |
| G17 | 4 | four adobe-b5-martech tests (069-03 AC1 boot path, AC4a; 069-05 AC3, AC2) pass their body with the flag off and fail with the hub on: hub regressions. AC1 is on the consent path (setConsent times out under the hub) | not traced in f-4a: the real-Chromium trace was deferred (the offline guard runs in afterEach, test/helpers/offline-guard.js:9, so the hub body failure is visible); start at adapters/eds/hub-start.js and connectors/alloy/hub-handler.js initFromHello | consent-adjacent; no seal weakening or frozen contract implied; **must close before the hub default** |
| G18 | 0 | two live boots can adopt the same hub session (pre-existing; f-4a's disposing refusal covers only the dispose window) | adapters/eds/index.js bootAlloy adoption of `window.__airlockHub` | no seal or contract change |
| G16 | 1 | two same-tick Adobe consent updates: only the first reaches the wire, the second refusal is held (stock sends both). Suspected: main's opt-out registration is single-slot and the pump rebuilds against the latest one when the hub's requests arrive | core/egress-pump.js expectOptOut (replace-not-append) and adapters/eds/session-host.js expectOptOutConsent | with the flag off this test passes; the hub drops a user refusal. Fails closed (the request stays held) but is a consent-signal gap that **must close before the hub default**; no seal weakening; not a frozen contract |
| G9 | 1 | the queued second identity request is not sent the same way | unverified | unverified |

## G14 fix (f-4a): port of 068-02, no new exemption class

Two parts. (1) Boot: main's init now carries a `consent: {}` marker when a vector is wired, and the hub replaces it with its own vector, so the chamber's Alloy boots with pending consent as in flag-off and attempts no first request. On a grant the set-consent goes before the released request. (2) Denial: the hub host's `optOutForward` builds the `/privacy/set-consent` opt-out, and the pump now forwards it under `exempt:"optout"`. This is a port of the 068-02 opt-out exemption (ADR-0064, `core/wrapped-sdk-host.js`), with no new exemption class: the pump calls the same `optOutForward` (moved to `core/edge-consent.js`, not duplicated) with main-registered `expectOptOut` values, companions and declared path; only after an explicit refusal (`analytics_storage` resolves to `denied` from main's own vector, never `pending`); the hub's `exempt` is only a claim, main rebuilds the body and a failed rebuild stays held; `opt-out-forwarded` is reported once per request. Tests: a denial forwards exactly the flag-off body; pending does not forward; a forged claim (extra field or other path) stays held; a stale gen stays held; the endpoint ceiling still applies. Each fails without the change.

Also in f-4a: the main pump closes at hub release (no queued egress after release, listener removed, in-flight fetches aborted); and a boot that starts while the hub session is disposing is refused with a clear error (the dying session keeps its worker and chamber, prestart is one-shot so no fresh hub can exist, and a boot of its own would be a second chamber).

Largest first: G3 (decisions and ruleset items never reach main) and G11 (diagnostics never reach `onDiagnostic`) are real product gaps for f-4 or a new step; both are additive and neither widens a seal.

## The consentHold:false stand-in

Flag-off's `consentHold:false` means "no consent gate": the page holds nothing back. The hub always gates on its vector and starts pending. When a rig test sets `consentHold:false` and no consent, the stand-in sends one all-granted vector (`analytics_storage`, `personalization`) so egress is not held for a reason the flag-off test never had. It is equivalent to flag-off's ungated path because that path also lets everything leave. It cannot mask a consent leak because it is only sent when the test opted out of the gate and gave no consent; any test that sets a consent or `consentHold:null` boots with the hub's own pending or granted state. `test/adobe-072-08-hub-start.test.js` ("the replay rig's all-granted stand-in is only a vector") shows a denied vector sent after it holds at the pump: every purpose is refused and only the first granted request reaches fetch.

## Rig changes this mode needs (rig only, no product change)

- The hub-linked chamber port is teed so `rig-observed`, `__bridge` and `__responses` see the chamber's messages (`rig/b1-chamber-entry.js` `teePort`, `rig/adobe-b1-replay.mjs`). `__observed` therefore records what the chamber attempted, including requests the seal then holds; it is not the pump's fetch record. A test whose flag-off assertion counts requests that left sees the held ones too.
- The hub worker bundle is registered as a static product file in the offline guard (by hash).

## Product changes made in f-3b

- G2 (94acd065, 1e1ea6ed): hub-start applies the hub's cookie and storage write-backs with the same grant filters as flag-off; tests show an ungranted or malformed write is dropped.
- G1 (b68c7106): host commands go through the hub (`adapters/eds/hub-command-port.js`). The hub re-checks the command allowlist and plain-data rules, waits for the config phase, and rejects in-flight commands on dispose. `contracts/bridge-protocol.d.ts` only gained doc on `CmdMessage`.
- N4: a stored `in` cookie moves the seal with a seal-only consent update (additive `ConsentMessage.sealOnly`); the chamber gets no `setConsent`, as stock sends none. The hub gives the same grant to the pump as before, so no seal or consent widening.
- N4 follow-up (review v2): the loader-side duplicate check no longer drops a plain choice that repeats a seal-only grant (Alloy has not seen it), and a seal-only mark is only accepted on an all-granted vector, on the sender and in the hub handler.
- N5: after a chamber fatal the hub refuses new host commands at once and rejects in-flight ones, instead of a 30 s hang.

## Per-test table (test to bucket to reason)

| File | Test | Bucket | Reason |
|---|---|---|---|
| `adobe-064-34-consent-refusal-chromium` | 064-34 the refusal on the wire equals the registered object  | G G16 | flag-off fails at the offline guard; hub now fails at the wire assertion: one of the two same-tick refusals is held |
| `adobe-069-01-handle-results-chromium` | 069-01 the handle vs pinned stock Alloy 2.31.1 (real Chromiu | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-069-01-handle-results-chromium` | 069-01 the handle vs pinned stock Alloy 2.31.1 (real Chromiu | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-069-01-handle-results-chromium` | 069-01 the handle vs pinned stock Alloy 2.31.1 (real Chromiu | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-069-01-handle-results-chromium` | 069-01 the handle vs pinned stock Alloy 2.31.1 (real Chromiu | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-071-109-network-failure` | 071-109 network failure (real Chromium, sink-served) 071-109 | G G4 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 subscribeRulesetItems (real Chromium, sink-served s1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 subscribeRulesetItems (real Chromium, sink-served s1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 subscribeRulesetItems (real Chromium, sink-served s1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 subscribeRulesetItems (real Chromium, sink-served s1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 subscribeRulesetItems (real Chromium, sink-served s1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 subscribeRulesetItems (real Chromium, sink-served s1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-121-identity-cookie-not-found` | 071-121 identity cookie not found lets queued events through | G G9 | the queued second identity request is not sent the same way |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one session (real Ch | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one session (real Ch | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one session (real Ch | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one session (real Ch | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one session (real Ch | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one session (real Ch | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one session (real Ch | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-61-row-replays` | 071-61 recorded-capture replays (real Chromium) SR-25: routi | G G6 | after the ID-domain request fails, the edgeDomain fallback request is not made |
| `adobe-071-61-row-replays` | 071-61 recorded-capture replays (real Chromium) E-14: demdex | G G6 | after the ID-domain request fails, the edgeDomain fallback request is not made |
| `adobe-071-62-row-replays` | 071-62 recorded-capture replays (real Chromium) SR-03: the s | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-62-row-replays` | 071-62 recorded-capture replays (real Chromium) SR-03: the s | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-62-row-replays` | 071-62 recorded-capture replays (real Chromium) SR-41.4: ren | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-66-row-replays` | 071-66 recorded-capture replays (real Chromium) SR-41: rende | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-66-row-replays` | 071-66 recorded-capture replays (real Chromium) SR-03.3: mer | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-73-sink-response-batch` | 071-73 sink response batch (real Chromium, sink-served) rows | G G4 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) |
| `adobe-071-85-debug` | 071-85 debug (real Chromium, sink-served) 071-85 SR-02.2 deb | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-85-debug` | 071-85 debug (real Chromium, sink-served) 071-85 SR-02.1 set | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-85-debug` | 071-85 debug (real Chromium, sink-served) 071-85 E-19.2 with | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-93-or2-replay` | 071-93 or2 consent and identity-failure replay (real Chromiu | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-99-debug-followups` | 071-99 debug follow-ups (real Chromium, sink-served) 071-99  | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC3: edge domain kind c | G G15 | fails in both modes with a different first failure that survived the G14 fix, so G14 was not its cause; not traced further |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) a seal hold does not tr | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC6: S8 error shapes cr | G G6 | after the ID-domain request fails, the edgeDomain fallback request is not made |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC4: an unknown handle  | G G11 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) AC3 S7 t | G G12 | the interact body differs (decision scopes, schemas, personalization query) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) AC3 S7 t | G G12 | the interact body differs (decision scopes, schemas, personalization query) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-23 S | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-23 S | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-23 S | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-23 S | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) AC1 rend | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) AC2 clic | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) AC2 clic | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) AC2 clic | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-28 a | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-29 t | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-32 f | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-32 f | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-32 f | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) 064-32 ( | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b4-personalization` | 064-20 personalization and host DOM (real Chromium) M3 and r | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-03: the Airlock martech library in the S10 differen | G G17 | passes its body with the flag off and fails with the hub on (hub regression); not traced, the real-Chromium trace was deferred |
| `adobe-b5-martech` | spec 069-03: the Airlock martech library in the S10 differen | G G17 | passes its body with the flag off and fails with the hub on (hub regression); not traced, the real-Chromium trace was deferred |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G17 | passes its body with the flag off and fails with the hub on (hub regression); not traced, the real-Chromium trace was deferred |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G17 | passes its body with the flag off and fails with the hub on (hub regression); not traced, the real-Chromium trace was deferred |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G12 | the interact body differs (decision scopes, schemas, personalization query) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G15 | the test body passes in both modes; the request-count difference is untraced (unverified) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G15 | the test body passes in both modes; the request-count difference is untraced (unverified) |
| `adobe-b6-surface` | 064-22 out-of-default-surface dispositions (real Chromium) A | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b6-surface` | 064-22 out-of-default-surface dispositions (real Chromium) A | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | H | the test posts a raw command straight into the chamber worker; behind the hub that scope no longer takes commands |
| `adobe-storage-grant` | 064-27 the stock storage grant (real Chromium, pinned Alloy  | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | volatile | fails in both modes at the offline guard (synthetic-fulfil non-fixture requests); which requests the guard lists varies run to run |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | volatile | fails in both modes at the offline guard (synthetic-fulfil non-fixture requests); which requests the guard lists varies run to run |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | volatile | fails in both modes at the offline guard (synthetic-fulfil non-fixture requests); which requests the guard lists varies run to run |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | volatile | fails in both modes at the offline guard (synthetic-fulfil non-fixture requests); which requests the guard lists varies run to run |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | volatile | fails in both modes at the offline guard (synthetic-fulfil non-fixture requests); which requests the guard lists varies run to run |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | volatile | fails in both modes at the offline guard (synthetic-fulfil non-fixture requests); which requests the guard lists varies run to run |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | volatile | fails in both modes at the offline guard (synthetic-fulfil non-fixture requests); which requests the guard lists varies run to run |

## What this does not claim

It does not show the hub path equals flag-off: 70 tests are real gaps. G entries only name the first failing assertion per test, and "unverified" causes are guesses to check in f-4.

Note: `close()` on the hub session aborts an in-flight refusal at release; an opt-out still in the air when the page releases the session is cancelled, not completed.
