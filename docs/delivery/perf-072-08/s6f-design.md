# S6f design: take martech-core off the interact path (spec 072-08, ADR-0075)

Status: design only, for review before any code. No ADR text, seal-bypass or frozen-contract change is needed (see the last section).

## Plain summary

Today, with the hub on, the first Edge interact waits for martech-core to download, parse, run `initMartech` and `bootAlloy`. S6e removed the other avoidable costs (lazy RUM, hub-start preload), but core still gates interact. S6f moves just enough of the first interact out of core that it goes out after `hello` + consent, and lets core adopt that in-flight request when it arrives. The main tradeoff: a second code path builds the first `propositionFetch`, so equivalence with the old path must be proven by the b5/071 replay.

## Where the cost sits now

- Loader `initMartech` (hub on) runs `hub.then(core.initMartech)`; core's `bootAlloy` builds the chamber `init` (config resolution, chamber-config file, host init, `configSettled`) and only then `martechEager` sends the `propositionFetch`.
- Consent reaches the hub twice: the loader sends the vector at once, then core announces the page's Adobe consent object (`adobeConsent`, which sets `pairNext` in `hub-start.js`), and the chamber applies the object only with the next vector message, so the vector is sent again (about 320 ms serialized).

## 1. Early propositionFetch

`hub-start.js` (the early module, not core) gains `startEarlyInteract(config)`, run after `hello` and the first consent vector:

1. Build the same `propositionFetch` event `martechEager` builds when `config.personalization && config.performanceOptimized` (`renderDecisions:false`, `sendDisplayEvent:false`, `decisionScopes` from config). If those conditions do not hold, or the config uses an option the early path does not cover, no early fetch is sent and the old order applies (fail-closed to today's behavior).
2. Send it through the remote host: `remote.init(...)`, `remote.configSettled()`, `remote.driveEvent(...)`. `init` needs the resolved chamber config. S6f therefore moves config resolution (`resolveChamberConfig`, datastream id, base path) into a small shared DOM-free module that both `hub-start.js` and core import, and keeps the chamber-config file fetch in the same place (it is already a worker-side fetch).
3. Store the in-flight result as `window.__airlockHub.early = { promise, event }` (additive, same marker object).

Egress is unchanged: chamber → hub engine decision → `egress-req` → pump (consent + endpoint ceiling re-check) → fetch. The early fetch adds no new egress path.

### Core adopting the in-flight response

`bootAlloy`, when it adopts a session whose marker carries `early`, does not run its own init. It reuses the already-sent `init` (same config hash, checked) and hands `early.promise` to `applyPropositions`: the first `whenReady(sendEvent(propositionFetch))` resolves from `early.promise` instead of sending a second interact. A second `propositionFetch` with different parameters (for example another `decisionScopes`) is sent normally. If the early config hash differs from core's resolved config, core fails closed the same way as the existing `hub-config-mismatch` and the early response is dropped.

Decisions delivery and render hand-off: the early response is not delivered by the loader. The hub already queues `render` messages (`takeRenders`, S6c-3a) and the chamber's decisions arrive as the `sendEvent` result. Core receives the result with the promise and runs the existing `caps.decisions.deliver` and view-cache feed on its own turn, so nothing is rendered or filled before core loads. S7 (the hub render applier) is what later removes that wait; S6f does not claim the hero.

## 2. One set-consent

The loader (or `hub-start.js`) builds the Adobe consent object itself, using `buildConsentObject` moved into the shared DOM-free module, and sends `adobe-consent` followed by the vector as a pair before the early fetch. Core's later `updateUserConsent` finds the same vector and the same object (the dedupe in `sendVector`); `pairNext` is then only set when the object differs. Expected: one `set-consent` before interact.

## 3. What moves out of bootAlloy, and what stays

Moves to shared DOM-free modules (also imported by core): config resolution, consent-object building, the first-fetch event builder.
Stays in core: the session host adoption, `caps` (cookies, storage, decisions), the renderer, reserved placements, the data layer, `handle` construction and everything that touches the DOM.

## 4. Guarantees kept

- ADR-0017: the boot handle shape, and `push`/`pushCritical` (synchronous, return nothing) are untouched; S6f changes no signature.
- Call-order replay: the loader's `gate` keeps later calls behind `initMartech`; core is imported after the first interact is sent (or on idle), and calls made before it are replayed in call order as today. A test makes a push, a `sendEvent` and an `updateUserConsent` before core arrives and asserts the order the chamber sees.
- OFF stays byte-identical: the early path is reached only under `airlock.hubSession` and the page opt-in.

## 5. Proving equivalence

- The 071-56 offline replay must stay 442/138/1 with 0 per-test status diffs, run with the hub flag ON and OFF.
- b5 (`test/adobe-b5-martech.test.js`) unchanged; new seam tests: early event equals `martechEager`'s event field by field; adopted response resolves `applyPropositions` without a second interact; a config mismatch drops the early response; interact is posted before martech-core is fetched (extends `adobe-072-08-loader-order.test.js`).
- A mutation check for each: removing the adoption sends two interacts; removing the pairing sends two set-consents.

## 6. Expected bytes and ms (estimates, to be measured)

- Interact is no longer behind core's download and run. From the S6d breakdown: about 230 ms (hub-start not preloaded, fixed in S6e), about 320 ms (second set-consent), and core's download/parse before interact (the largest part). Target: interact at or below base on both profiles (mobile about 150 ms and desktop about 50 ms earlier than base).
- Before-interact bytes: core (about 100 KiB gz on main) leaves the pre-interact set; the hub and chamber workers stay. Without the lazy RUM already done in S6e, the earlier estimate was about -24 KiB versus base; S6f is what is needed to approach the -35..-40 KiB target, and it may still fall short.
- Kill criterion 1 (ADR-0075:106) is re-evaluated against the S6f numbers.

## 7. Points needing ADR text, a seal bypass or a frozen-contract change

None found. Open point for review: moving config resolution into a shared module touches `adapters/eds/index.js` exports only additively, and the marker's new `early` field is additive to an internal object (not `bridge-protocol.d.ts`). If review finds the early `init` needs a new bridge message, that is an additive `bridge-protocol.d.ts` change. Anything that would let core skip the pump's consent re-check would be a seal bypass and is out of scope.
