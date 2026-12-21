# S6f f-3b: hub-ON offline replay baseline (D2), triaged

Status: recorded and classified baseline, not a pass bar. Flag-off stays the bar: 442 passed / 138 failed / 1 skipped, 0 per-test diffs (re-run after the shared rig helpers and the f-3b product changes; evidence committed).

## Numbers

`AIRLOCK_REPLAY_HUB=1 AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/offline-replay-run.mjs` runs the same 55 replay files with every real-Chromium boot going through the hub session. A stand-in prestart `claim` hands the hub worker and the rig chamber to `startHubSession`, then `bootAlloy` adopts them.

| Run | passed | failed | skipped |
|---|---|---|---|
| f-3 first pass | 323 | 248 | 10 |
| after the chamber port tee (H) | 332 | 239 | 10 |
| after G2 (cookie and storage write-backs) and G1 (host commands) | 390 | 190 | 1 |
| after the N4 seal-only consent fix (this run) | **392** | **188** | **1** |
| flag-off bar | 442 | 138 | 1 |

87 tests differ: 52 by status (pass in flag-off, fail here, and one the other way) and 35 fail in both modes with a different first failure. Same status does not mean same failure: `rig/hub-replay-diff.mjs` compares the request-id-normalized first 160 characters of the first failure for failed/failed pairs, so a failure that changes reason is a difference too. The 9 skips of `071-63` are gone: they were a hub-path boot failure (no write-back), fixed by G2.

`rig/hub-replay-triage.json` classifies every one by file, test, flag-off and hub status, and the first 100 characters of the hub failing assertion. `rig/hub-replay-diff.mjs` (and `test/adobe-072-08-hub-triage.test.js`) fail on any difference not named there, on an entry whose assertion changed, and on an entry that no longer differs. There is no blanket skip: an entry covers one test and one assertion. Six `adobe-b2-egress` bug-007 beacon-ordering tests (named exactly under `volatile` in the triage, G14) fail in both modes at the offline guard with a list of non-fixture requests that varies from run to run, so no single assertion can be pinned. The exemption holds only while both modes still fail at the offline guard; any other reason is a difference. The seventh bug-007 test passes in hub mode (improved). Failed/failed entries name the gap their cause belongs to from the first-failure text only; they are not traced test by test.

## Buckets

| Bucket | Count | Meaning |
|---|---|---|
| I1 request order | 2 | intended: queued events and consent answers cross in a different order |
| I2 earlier timing | 0 | none left: the five earlier I2 entries were not timing (see G14) |
| I3 consent respected | 0 | none needed: no test differs because the hub holds something flag-off sent |
| H harness | 1 | the rig cannot observe what flag-off saw |
| G real gap | 83 | a hub path gap, listed below, not fixed here |
| improved | 1 | passes in hub mode, fails flag-off |

H was mostly fixed earlier (the rig tees the hub-linked chamber port, commit 343de1f9). One H test remains: `h1-host-command` "refuses a raw command message" posts straight into the chamber worker's scope, which no longer takes commands behind the hub. A rig fix would route that probe through the hub port; it is left open.

I1 entries are inferred from the request lists, not each proved against a captured trace.

## G gaps (83 tests, 10 gaps)

None changes a seal or a frozen contract. G14 and G5 are consent-adjacent (the chamber's view of pending consent and the denied-path opt-out) and go to C66 before anyone fixes them. "unverified" means the cause was not found in this step. G8 (the extra `consent:Adobe/2.0/undefined` set-consent under a stored `in` cookie) was fixed in f-3b N4 and both SR-27.2 tests pass. G10 was dropped: it had no tests.

| Gap | Tests | What | Where | Touches |
|---|---|---|---|---|
| G3 | 34 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode | no `decisions` message exists in connectors/alloy/hub-handler.js or core/hub-main.js; main only has caps.decisions at adapters/eds/index.js:1476 (deliverBody) | no seal, consent or contract change; needs an additive bridge message |
| G14 | 15 | the chamber's Alloy does not see the pending consent in hub mode: its first request is attempted while consent is pending, the seal holds it, and on a grant it is released ahead of the set-consent; on a denial the opt-out set-consent is never forwarded to Adobe (flag-off forwards it as opt-out-forwarded). The request set, order or count therefore differs, and a flag-off failure that was harness timing shows a different first failure | connectors/alloy/hub-handler.js (chamber consent wiring) and core/egress-pump.js:88-93 edgeForward, which forwards only /privacy/set-consent | no seal or contract change found; consent-adjacent, so C66 decides whether f-4 owns it |
| G11 | 14 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic | adapters/eds/hub-start.js:105 pumpOptions has no diagnose; adapters/eds/hub-session.js:41 userDiagnose is undefined | diagnostics only; no seal change |
| G7 | 5 | the chamber's console log (setDebug, warnings) does not reach the page console | chamber logs go to the hub-side port; nothing forwards them (connectors/alloy/hub-handler.js onMessage) | no |
| G13 | 5 | host commands under each consent state settle differently than flag-off | adapters/eds/host-command.js plus connectors/alloy/hub-handler.js runHostCommand; unverified which state | unverified |
| G6 | 3 | after the ID-domain request fails, the edgeDomain fallback request is not made | core/egress-pump.js failure path (status 0 reply) vs adapters/eds/index.js egress fallback | no |
| G12 | 3 | the interact body differs (decision scopes, schemas, personalization query) | unverified; request is built in the chamber, compare body 2 in the test | unverified |
| G4 | 2 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) | core/egress-pump.js:46 drop(), core responds status 0 | no |
| G5 | 1 | set-consent request not observed in the expected place | unverified; see adapters/eds/hub-start.js:162 consent() | unverified; may touch consent shape, ask C66 first |
| G9 | 1 | the queued second identity request is not sent the same way | unverified | unverified |

G14 is the cause the earlier "I2" entries pointed at. In hub mode the chamber's Alloy attempts its first request while consent is pending, and the pump holds it at the seal, so nothing leaves while pending; on a grant the held request is released ahead of the set-consent, and on a denial the hub never forwards the opt-out set-consent to Adobe (`edgeForward` in `core/egress-pump.js:88-93` forwards only `/privacy/set-consent`; flag-off records `opt-out-forwarded`). It is a known gap, not an intended difference.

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
| `adobe-064-34-consent-refusal-chromium` | 064-34 the refusal on the wire equals the registered object  | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-064-34-consent-refusal-chromium` | 064-34 the refusal on the wire equals the registered object  | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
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
| `adobe-071-62-row-replays` | 071-62 recorded-capture replays (real Chromium) SR-12: setCo | G G5 | set-consent request not observed in the expected place |
| `adobe-071-62-row-replays` | 071-62 recorded-capture replays (real Chromium) E-19.1: a se | G G14 | the chamber's Alloy does not see the pending consent in hub mode: its first request is attempted while consent is pending, the seal holds it, and on a grant it is released ahead of the set-consent; on |
| `adobe-071-66-row-replays` | 071-66 recorded-capture replays (real Chromium) SR-41: rende | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-66-row-replays` | 071-66 recorded-capture replays (real Chromium) SR-03.3: mer | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-73-sink-response-batch` | 071-73 sink response batch (real Chromium, sink-served) rows | G G4 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) |
| `adobe-071-73-sink-response-batch` | 071-73 sink response batch (real Chromium, sink-served) 071- | I1  | queued event settles once consent is out: the set-consent and interact order differs |
| `adobe-071-85-debug` | 071-85 debug (real Chromium, sink-served) 071-85 SR-02.2 deb | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-85-debug` | 071-85 debug (real Chromium, sink-served) 071-85 SR-02.1 set | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-85-debug` | 071-85 debug (real Chromium, sink-served) 071-85 E-19.2 with | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-90-owner-decision-rows` | 071-90 owner-decision rows (real Chromium, sink-served) E-17 | I1  | same queued-event shape as 071-73: settles with an error because the consent answer and the queued request cross |
| `adobe-071-93-or2-replay` | 071-93 or2 consent and identity-failure replay (real Chromiu | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-99-debug-followups` | 071-99 debug follow-ups (real Chromium, sink-served) 071-99  | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC3: edge domain kind c | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) a seal hold does not tr | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC6: S8 error shapes cr | G G6 | after the ID-domain request fails, the edgeDomain fallback request is not made |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC2: beacons, pixels an | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) bug 007: the bridge pos | improved  | passes in hub mode, fails flag-off (the recorded flag-off failure is its harness timing) |
| `adobe-b2-egress` | 064-18 egress bridge (real Chromium) AC4: an unknown handle  | G G11 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b3-commands` | 064-19 command coverage (real Chromium) AC4 S6: the consent  | G G14 | the chamber's Alloy does not see the pending consent in hub mode: its first request is attempted while consent is pending, the seal holds it, and on a grant it is released ahead of the set-consent; on |
| `adobe-b3-commands` | 064-19 command coverage (real Chromium) AC4 S6: the consent  | G G14 | the chamber's Alloy does not see the pending consent in hub mode: its first request is attempted while consent is pending, the seal holds it, and on a grant it is released ahead of the set-consent; on |
| `adobe-b3-commands` | 064-19 command coverage (real Chromium) AC4 S6: the consent  | G G14 | the chamber's Alloy does not see the pending consent in hub mode: its first request is attempted while consent is pending, the seal holds it, and on a grant it is released ahead of the set-consent; on |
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
| `adobe-b5-martech` | spec 069-03: the Airlock martech library in the S10 differen | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-03: the Airlock martech library in the S10 differen | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G12 | the interact body differs (decision scopes, schemas, personalization query) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b5-martech` | spec 069-05: the Airlock martech library display flows again | G G14 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-b6-surface` | 064-22 out-of-default-surface dispositions (real Chromium) A | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b6-surface` | 064-22 out-of-default-surface dispositions (real Chromium) A | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | G G13 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | G G14 | the chamber's Alloy does not see the pending consent in hub mode: its first request is attempted while consent is pending, the seal holds it, and on a grant it is released ahead of the set-consent; on |
| `adobe-h1-host-command` | 064-26 the five commands through the real chamber (real Chro | H  | the test posts a raw command straight into the chamber worker; behind the hub that scope no longer takes commands |
| `adobe-storage-grant` | 064-27 the stock storage grant (real Chromium, pinned Alloy  | G G3 | fails in both modes with a different first failure; the cause is the named gap (first-failure text only, not traced further) |

## What this does not claim

It does not show the hub path equals flag-off: 83 tests are real gaps. G entries only name the first failing assertion per test, and "unverified" causes are guesses to check in f-4.
