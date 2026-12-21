# S6f f-3b: hub-ON offline replay baseline (D2), triaged

Status: recorded and classified baseline, not a pass bar. Flag-off stays the bar: 442 passed / 138 failed / 1 skipped, 0 per-test diffs (re-run after the shared rig helpers changed; see the last section).

## Numbers

`AIRLOCK_REPLAY_HUB=1 AIRLOCK_ALLOY_BUNDLE=<pinned bundle> node rig/offline-replay-run.mjs` runs the same 55 replay files with every real-Chromium boot going through the hub session. A stand-in prestart `claim` hands the hub worker and the rig chamber to `startHubSession`, then `bootAlloy` adopts them.

| Run | passed | failed | skipped |
|---|---|---|---|
| f-3 first pass | 323 | 248 | 10 |
| after the chamber port tee (H) | 332 | 239 | 10 |
| after G2 (cookie and storage write-backs) and G1 (host commands) | **390** | **190** | **1** |
| flag-off bar | 442 | 138 | 1 |

54 tests differ from flag-off by status: 53 pass there and fail here, and 1 fails there and passes here. The 138 flag-off failures (they need live or private input) are the same ones. The 9 skips of `071-63` are gone: they were a hub-path boot failure (no write-back), fixed by G2.

`rig/hub-replay-triage.json` classifies every one of the 54 by file, test, flag-off and hub status, and the first 100 characters of the failing assertion. `rig/hub-replay-diff.mjs` (and `test/adobe-072-08-hub-triage.test.js`) fail on any difference not named there, on an entry whose assertion changed, and on an entry that no longer differs. There is no blanket skip: an entry covers one test and one assertion.

## Buckets

| Bucket | Count | Meaning |
|---|---|---|
| I1 request order | 2 | intended: queued events and consent answers cross in a different order |
| I2 earlier timing | 5 | intended: the ADR-0070 verdict request starts without waiting for core, so a request is on the network while consent is still pending |
| I3 consent respected | 0 | none needed: no test differs because the hub holds something flag-off sent |
| H harness | 1 | the rig cannot observe what flag-off saw |
| G real gap | 45 | a hub path gap, listed below, not fixed here |
| improved | 1 | passes in hub mode, fails flag-off |

H was mostly fixed earlier (the rig now tees the hub-linked chamber port, commit 343de1f9): 111 diffs fell to 54 with that and G2/G1. One H test remains: `h1-host-command` "refuses a raw command message" posts straight into the chamber worker's scope, which no longer takes commands behind the hub. A rig fix would route that probe through the hub port; it is left open.

I1 and I2 entries are inferred from the request lists and the ADR-0070 probe rebuild in `core/egress-pump.js:88-93`, not each proved against a captured trace. `071-62` E-19.1 was traced: the single request on the network before consent is a demdex interact rebuilt from main's registration (the probe). The other I1/I2 entries share that shape.

## G gaps (45 tests, 11 gaps)

None changes a seal or a frozen contract. Three touch consent behavior and go to C66 before anyone fixes them (G5, G8, G10); "unverified" means the cause was not found in this step.

| Gap | Tests | What | Where | Touches |
|---|---|---|---|---|
| G3 | 11 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode | no `decisions` message exists in connectors/alloy/hub-handler.js or core/hub-main.js; main only has caps.decisions at adapters/eds/index.js:1476 (deliverBody) | no seal, consent or contract change; needs an additive bridge message |
| G4 | 2 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) | core/egress-pump.js:46 drop(), core responds status 0 | no |
| G5 | 1 | set-consent request not observed in the expected place | unverified; see adapters/eds/hub-start.js:162 consent() | unverified; may touch consent shape, ask C66 first |
| G6 | 3 | after the ID-domain request fails, the edgeDomain fallback request is not made | core/egress-pump.js failure path (status 0 reply) vs adapters/eds/index.js egress fallback | no |
| G7 | 5 | the chamber's console log (setDebug, warnings) does not reach the page console | chamber logs go to the hub-side port; nothing forwards them (connectors/alloy/hub-handler.js onMessage) | no |
| G8 | 2 | the early set-consent has no recorded match: the consent object differs from flag-off's | adapters/eds/hub-start.js:162-173 early object build | touches the consent object; ask C66 first |
| G9 | 1 | the queued second identity request is not sent the same way | unverified | unverified |
| G10 | 0 | setConsent fails with "Network request failed ... dropped" | core/egress-pump.js drop on set-consent | touches consent; ask C66 first |
| G11 | 13 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic | adapters/eds/hub-start.js:105 pumpOptions has no diagnose; adapters/eds/hub-session.js:41 userDiagnose is undefined | diagnostics only; no seal change |
| G12 | 3 | the interact body differs (decision scopes, schemas, personalization query) | unverified; request is built in the chamber, compare body 2 in the test | unverified |
| G13 | 4 | host commands under each consent state settle differently than flag-off | adapters/eds/host-command.js plus connectors/alloy/hub-handler.js runHostCommand; unverified which state | unverified |

Largest first: G11 (diagnostics never reach `onDiagnostic`: held-at-seal, endpoint ceiling, not-bridged) and G3 (decisions and ruleset items never reach main) are real product gaps for f-4 or a new step; both are additive and neither widens a seal.

## The consentHold:false stand-in

Flag-off's `consentHold:false` means "no consent gate": the page holds nothing back. The hub always gates on its vector and starts pending. When a rig test sets `consentHold:false` and no consent, the stand-in sends one all-granted vector (`analytics_storage`, `personalization`) so egress is not held for a reason the flag-off test never had. It is equivalent to flag-off's ungated path because that path also lets everything leave. It cannot mask a consent leak because it is only sent when the test opted out of the gate and gave no consent; any test that sets a consent or `consentHold:null` boots with the hub's own pending or granted state. `test/adobe-072-08-hub-start.test.js` ("the replay rig's all-granted stand-in is only a vector") shows a denied vector sent after it holds at the pump: every purpose is refused and only the first granted request reaches fetch.

## Rig changes this mode needs (rig only, no product change)

- The hub-linked chamber port is teed so `rig-observed`, `__bridge` and `__responses` see the chamber's messages (`rig/b1-chamber-entry.js` `teePort`, `rig/adobe-b1-replay.mjs`). In hub mode `observed` is also the pump's fetch, so a request held at the seal is not in it (that is G11 for the diagnostics).
- The hub worker bundle is registered as a static product file in the offline guard (by hash).

## Product changes made in f-3b

- G2 (94acd065, 1e1ea6ed): hub-start applies the hub's cookie and storage write-backs with the same grant filters as flag-off; tests show an ungranted or malformed write is dropped.
- G1 (b68c7106): host commands go through the hub. `adapters/eds/hub-command-port.js` turns the entry's command into one `hostCommand` call on the RemoteHost. The hub re-checks the command allowlist and plain-data rules, waits for the config phase, and rejects in-flight commands on dispose or chamber loss. `contracts/bridge-protocol.d.ts` only gained doc on `CmdMessage`. No seal, consent or frozen contract change.

## Per-test table (test to bucket to reason)

| File | Test | Bucket | Reason |
|---|---|---|---|
| `adobe-071-109-network-failure` | 071-109 E-11 | G G4 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 SR-09.2 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 SR-09.4 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 SR-09.6 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 SR-09.1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 SR-09.3 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-110-subscribe-ruleset-items` | 071-110 SR-09.5 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-121-identity-cookie-not-found` | 071-121 E-20 | G G9 | the queued second identity request is not sent the same way |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one sess | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one sess | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one sess | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one sess | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one sess | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one sess | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-125-two-consent-standards-replay` | 071-125 S-04.4 two consent standards in one sess | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-071-61-row-replays` | 071-61 E-14 | G G6 | after the ID-domain request fails, the edgeDomain fallback request is not made |
| `adobe-071-61-row-replays` | 071-61 SR-25.5 | G G6 | after the ID-domain request fails, the edgeDomain fallback request is not made |
| `adobe-071-62-row-replays` | 071-62 E-19.1 | I2 | ADR-0070 verdict request leaves while consent is pending; the hub starts it without waiting for core |
| `adobe-071-62-row-replays` | 071-62 SR-03.1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-62-row-replays` | 071-62 SR-03.2 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-62-row-replays` | 071-62 SR-12.2 | G G5 | set-consent request not observed in the expected place |
| `adobe-071-62-row-replays` | 071-62 SR-41.4 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-66-row-replays` | 071-66 SR-03.3 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-66-row-replays` | 071-66 SR-41.1 | G G3 | propositions, onDecisions, subscribeRulesetItems and decisions-as-data never reach main in hub mode |
| `adobe-071-73-sink-response-batch` | 071-73 E-17.1 | I1 | queued event settles once consent is out: the set-consent and interact order differs |
| `adobe-071-73-sink-response-batch` | 071-73 SR-41.7 | G G4 | Alloy error text for a failed DataCollector request differs (the page sees the pump's refusal wording) |
| `adobe-071-85-debug` | 071-85 E-19.2 | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-85-debug` | 071-85 SR-02.1 | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-85-debug` | 071-85 SR-02.2 | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-90-owner-decision-rows` | 071-90 E-17.1 | I1 | same queued-event shape as 071-73: settles with an error because the consent answer and the queued request cross |
| `adobe-071-93-or2-replay` | 071-93 E-19.4 | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-071-93-or2-replay` | 071-94 SR-27.2 | G G8 | the early set-consent has no recorded match: the consent object differs from flag-off's |
| `adobe-071-93-or2-replay` | 071-94 SR-27.2 | G G8 | the early set-consent has no recorded match: the consent object differs from flag-off's |
| `adobe-071-99-debug-followups` | 071-99 SR-41.6 | G G7 | the chamber's console log (setDebug, warnings) does not reach the page console |
| `adobe-b2-egress` | a IFRAME load in the chamber is tagged with its reason, not swallowed | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | a SCRIPT load in the chamber is tagged with its reason, not swallowed | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | ly tagged a beacon off the allowlist is held with a visible diagnostic | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | n the chamber is held at the endpoint ceiling, not tagged and not sent | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | fail, the chamber sees status 0 (a rejected fetch), nothing is silent | G G6 | after the ID-domain request fails, the edgeDomain fallback request is not made |
| `adobe-b2-egress` | explicit pending page consent vector) is held once, with no second try | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-b2-egress` | Blob is being read: the seal still holds the beacon when it is posted | improved | passes in hub mode, fails flag-off (the recorded flag-off failure is its harness timing) |
| `adobe-b3-commands` | ending; on grant the set-consent and both queued events go as recorded | I2 | ADR-0070 verdict request leaves while consent is pending (observed is now the network record) |
| `adobe-b3-commands` | pt-out set-consent n is forwarded, without the identity fetch (068-02) | I2 | ADR-0070 verdict request leaves while consent is pending (observed is now the network record) |
| `adobe-b3-commands` | nd wait while pending sends nothing, then the grant behaves like s6-in | I2 | ADR-0070 verdict request leaves while consent is pending (observed is now the network record) |
| `adobe-b4-personalization` | ed link click and SPA view) s7-base: the three interacts compare clean | G G12 | the interact body differs (decision scopes, schemas, personalization query) |
| `adobe-b4-personalization` | link click and SPA view) s7-repeat: the three interacts compare clean | G G12 | the interact body differs (decision scopes, schemas, personalization query) |
| `adobe-b5-martech` | copes; stock adds __view__, the page surface and the dom-action schema | G G12 | the interact body differs (decision scopes, schemas, personalization query) |
| `adobe-b6-surface` | uest is not on the allowlist, so it is held visibly and Alloy gives up | G G11 | pump diagnostics (held at the seal, endpoint-ceiling held, not-bridged) never reach the page's onDiagnostic |
| `adobe-h1-host-command` | r pending consent stays pending, then resolves once consent is granted | I2 | ADR-0070 verdict request leaves while consent is pending, so the guard sees a synthetic-fulfil no flag-off run makes |
| `adobe-h1-host-command` | settles or stays pending as stock Alloy does (SYNTHETIC differential) | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | settles or stays pending as stock Alloy does (SYNTHETIC differential) | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | settles or stays pending as stock Alloy does (SYNTHETIC differential) | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | settles or stays pending as stock Alloy does (SYNTHETIC differential) | G G13 | host commands under each consent state settle differently than flag-off |
| `adobe-h1-host-command` | message for an unlisted name or evaluateRulesets and never calls Alloy | H | the test posts a raw command straight into the chamber worker; behind the hub that scope no longer takes commands |

## What this does not claim

It does not show the hub path equals flag-off: 45 tests are real gaps. G-entries only name the first failing assertion per test, and "unverified" causes are guesses to check in f-4.
