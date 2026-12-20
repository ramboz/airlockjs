---
status: Accepted
dependencies: [ADR-0004, ADR-0009, ADR-0010, ADR-0014, ADR-0017, ADR-0021, ADR-0065, ADR-0070, ADR-0074]
last_verified: 2026-12-19
frame_review: false
---

# ADR-0075: Thin host shell, trusted hub worker and generic per-SDK handlers

## Status

Accepted (2026-12-19) by owner decision (record `owner-decision-lean-loader.md`, sha256 `45ab0921…49aad4b`, line 23): "Accept ADR-0075 as written", at draft head `88469c4b` (tree `f67a4427`), after Opus review v3 passed. Proposed earlier the same day; the text below is as accepted. The proposed amendments below now take effect and have been applied as short notes in the named ADRs and `docs/architecture.md`. S4 and later may start once this ADR publishes. The seven owner answers below were given on 2026-12-19 ("Accept all recommendations"; record sha256 at that time `cdc7e599…`). Design only; no runtime code. Source design: the slice 072-08 architecture pass (`arch-08-worker-move.md`, sha256 `8d50c406…`). ADR-0060 and ADR-0067 are still Proposed; this ADR cites them and does not depend on them.

## Plain-language summary

**What changes.** Today the trusted part of Airlock (consent checks, endpoint limits, batching, Alloy routing) runs as main-thread JavaScript, about 50 KiB gzip of it for the Adobe path. This ADR splits it in two. A small **host shell** stays on the main thread and does only what needs the DOM, cookies, unload events or the actual network send. A new **trusted hub worker** (vendor-neutral, no network) does the logic, and a small per-SDK **handler** config (one for RUM, one for Alloy) tells it how to route. The Alloy and RUM chambers stay as they are.

**Why it matters.** The owner wants a lean main thread, and the measured mobile hero gap is bytes before the interact call, not main-thread time. Taking the 49.9 KiB martech core off the interact path (prestart, hub plus chamber, consent, interact) is the lever. Moving code to a worker alone would not shrink bytes.

**Main tradeoff.** One more worker (memory and a few ms of startup), a new message protocol to maintain, and about 3.8 KiB gzip of main JS kept on purpose (the seal re-check and cookie scoping), loaded after the reveal. We pay that instead of letting the realm that holds `fetch` trust the hub.

## Context

- The orchestrator (log, projection, consent, broker, egress) is defined as main-thread code (`docs/architecture.md` module boundaries and AD-2); every chamber is untrusted (ADR-0009; ADR-0065's kill criterion treats a chamber's word about egress as untrusted).
- The eager Adobe path pulls the whole library (`adapters/eds/martech.js`, `adapters/eds/index.js` `bootAlloy`, `core/wrapped-sdk-host.js`, `core/airlock.js`) onto the main thread, and `eds.js` is built from all of `adapters/eds/index.js` (61.7 KiB, of which `bootHelixRum` needs 16.2 KiB).
- Slice 072-08's attribution: the mobile gap is the bytes downloaded on the shared link before interact (about 120 KiB for the Airlock arm against 63 KiB for stock). The perf harness runs with `?rum=stock`, so fixing `eds.js` helps default pages but not the measured gap.
- Owner direction (2026-12-19): run as much as possible in the worker; use adapters to route to chambers; keep the existing seals with few breaking changes to the libraries; document any seal bypass, track a follow-up, and warn in the console. A generic, configurable "handler" for RUM and Alloy that reuses central logic.
- Frozen surfaces (ADR-0017) must not change: `push()`/`pushCritical()` stay synchronous and return nothing; the boot handle `{push, pushCritical, setConsent, getState, flushNow, stats, dispose}`; `connector.d.ts`, `capability.d.ts`, `seams.d.ts`.
- Recorded decisions kept: web-vitals runs on the main thread, and RUM is not consent-gated and is confined to ot.aem.live (`lightweight-decisions.md`).

## Options considered

### Option A: a trusted hub worker plus generic per-SDK handlers (chosen)

A vendor-neutral module worker built from `core/`, spawned by the prestart snippet, owns normalisation, routing, consent and ceiling verdicts (as a pre-filter), payload governance, batching, edge-verdict parsing, view cache, delivery tracking and host commands. Chambers connect to it over `MessageChannel` ports (no worker nesting). Egress still goes through a thin main-thread pump. Chosen because chambers are untrusted so the seal cannot live in them, and one shared module avoids the duplicated verdict logic between `core/airlock.js` and `bootAlloy`.

### Option B: handlers inside each chamber

Each chamber would run its own routing and seal logic. Rejected: chambers are untrusted (ADR-0009, ADR-0065), so a seal inside them is the chamber grading its own work; it also duplicates the logic per SDK.

### Option C: status quo (all trusted logic on the main thread)

Rejected for this goal: it keeps about 50 KiB of library code on the interact path and cannot close the hero gap. Remains the fallback if a kill criterion fires.

### Option D: worker-side dispatch (the hub sends)

Rejected, as ADR-0004 rejected worker dispatch (155 of 300 beacons lost at teardown), and the realm holding `fetch` would stop re-checking consent and ceiling. Ruled out as SB-4 below.

## Decision

We will add a trusted, vendor-neutral hub worker and move the trusted logic into it, driven by per-SDK handler configs (RUM, Alloy). The main thread keeps a thin host shell (reserve and prehide, loader queue, capture listeners, consent forwarder, cookie and storage I/O with the cookie scope filter, stock-context collection, the synchronous `getState` projection, the render applier and sanitizer, and the egress pump). The pump is the only code that sends, and it re-runs the consent verdict and endpoint ceiling on its own current state before every send and at unload. The hub has no network: its `fetch`, XHR and `sendBeacon` are locked and counted like the Alloy chamber's. The messages between main, hub and chambers are written down in `contracts/bridge-protocol.d.ts`, experimental and not part of the ADR-0017 frozen surface. Chambers keep their existing messages and cannot tell the hub from today's `bootAlloy`.

Handler config (experimental, a `handlers` block in the instrumentation config): `id`, `accepts`, `sample`, `purposes` (`[]` means not consent-gated; RUM declares `measurement`, granted by default, and an explicit deny blocks it, as today since 067-11), `ceiling`, `chamber`, `map`, `unload`, `batch`, `render`. Routing an SDK through the seals later is a change to `purposes` and `ceiling` only.

### Seal table (no bypasses)

Every seal keeps its check point or moves to one at least as strict. A registry test keeps this true as code lands.

| Seal | Checked today | Checked after the move | Status |
|---|---|---|---|
| Consent verdict on egress | Same realm as the send (`core/airlock.js`); Alloy consent vector and edge verdict in `bootAlloy` (ADR-0070) | Hub pre-filters; the main pump re-runs `egressVerdict` on its own current vector before every send and at unload | Kept (two checks, not one) |
| Endpoint ceiling | `core/airlock.js` | Hub pre-filters; the main pump re-runs `checkEndpointCeiling` per send | Kept |
| Consent hold ring ("held at the seal") | `MAX_HELD_BEACONS = 200`, `core/airlock.js` | Moves to the hub with the same cap; release still goes through the pump's re-check | Kept |
| Unload fast path consent check (ADR-0004) | Main, synchronous | Main, synchronous, over the `unload-cache` bodies, same re-check | Kept |
| Cookie scope (whole-jar read leak fix) | Main, `adapters/eds/index.js` | Stays main; only scoped cookies reach the hub and chamber | Kept |
| Payload and stock-context denylist (ingress to the chamber) | Main, in `bootAlloy` | Hub, right before the chamber port; the raw stock context never reaches the chamber unfiltered | Kept |
| Render HTML sanitizer | Main, `core/sanitize-html.js` | Stays main in the render applier | Kept |
| Chamber confinement (no DOM, `importScripts` revoked, fetch intercepted) | Alloy chamber worker | Unchanged | Kept |
| No network egress from workers (counted guard) | Alloy chamber only | Alloy chamber and the hub | Stricter |

Placement rule: a seal guarding data **leaving the page** runs in the realm that sends; a seal guarding data **entering an untrusted chamber** runs in the trusted realm just before the chamber (now the hub). RUM's lack of consent gating is a recorded decision, not a bypass this work adds.

### Seal-bypass mechanism (lands in S0)

`core/seal-bypass.js` exports `sealBypass({ code, seal, location, saferPath, followUp })`, which warns once per page per code through the diagnostics seam as `{ level: "warn", code: "seal-bypass", bypass: code, ... }`. A "Seal bypasses (SB-n)" table in `docs/refinement-todo.md` holds each row's code, seal, location, known gap, follow-up with trigger, and approving decision. `test/seal-bypass-registry.test.js` fails on a call site without a row or a row without a call site, and asserts 0 call sites today. Warning template: `airlock: seal bypass "<code>" is active: <what is weaker>. This path is deprecated; use <safer path>. Tracked as <SB-n>.`

### Rejected shortcuts (not adopted; entries are ready if ever taken)

- **SB-1: the pump trusts the hub's verdict** (`core/egress-pump.js`). Would save about 2.7 KiB gzip. Gap: a consent revoke between the hub's decision and the send is not enforced, and the realm holding `fetch` stops checking where it sends. Follow-up: restore the re-check before v1.0.0 or at the first consent-ordering defect. Warning code `pump-trusts-hub`.
- **SB-2: the raw cookie jar crosses to the hub** (replacing `scopeSeedCookies` in the `hello` builder). Would save about 1.1 KiB. Gap: cookies Airlock was never granted leave the realm that reads them. Follow-up: move scoping back to main at the next slice touching `hello`. Warning code `raw-cookie-jar`.
- **SB-3: interact released before consent reaches the hub** (hub Alloy handler). Would shave a consent hop, but `hello` already carries the consent vector, so there is nothing to save. Gap: a non-consenting visitor could trigger one Edge request. Follow-up: gate the interact on a consent vector in the hub, before any live run and before v1.0.0. Warning code `interact-before-consent`.
- **SB-4: the hub sends directly** (worker-side dispatch). Gap: requests in flight at teardown are lost and checks run only in the worker. Follow-up: route egress back through the pump; needs an ADR-0004 supersede to ship. Warning code `hub-direct-egress`.

## Consequences

**Easier:** the interact chain stops waiting on martech-core (before-interact bytes down an estimated 35 to 40 KiB); eager main JS targets 8 KiB gzip (hard limit 20 KiB); one shared seal module for hub and pump; moving an SDK behind the seals later is config.

**Harder:** one more worker (memory, a few ms startup); a new protocol to version and test; every step, including S3 (its contract file sits under `contracts/`), changes `PRODUCT_DIRS` and so forces offline-evidence regeneration and re-pointing acceptance-map rows that cite `bootAlloy` internals; a versioned prestart snippet ships to customers who paste it; `stats()` may be a few ms stale.

**Kept on main by choice:** about 3.8 KiB gzip (seal re-check and cookie scoping), all after the reveal, none of it counted against the 8 KiB awaited budget.

**Overclaiming guard:** moving code into a worker does not shrink shared-link bytes. Only the removal of martech-core from the interact path (S6) may be reported as the hero fix.

**Risks to verify offline (S4):** consent ordering with a stale vector (mitigated by `hello` snapshot, synchronous `consent`, pump re-check); event loss before the hub is ready (the loader queues on main; flush into the unload path if the page hides first); worker teardown losses (the hub is never the last hop at unload); `MessageChannel` port transfer between two page-created dedicated workers, `keepalive` limits, and the Trusted Types policy for a second prestart worker; sampling parity for RUM (weight 100, 1%).

## Assumptions

- Chambers talk to the hub over `MessageChannel` ports created by the page (no nested workers). Unverified offline; S4 proves it.
- `egressVerdict` and `checkEndpointCeiling` can be imported by both hub and pump from one module with no second copy.
- The frozen boot handle can keep `getState` synchronous by keeping the projection on main.

## Kill criteria

Revert to Option C (status quo) or re-decide if any holds:

- The extra worker costs more than it saves: spawning the hub adds a measured startup or memory cost that cancels the before-interact byte saving in the offline perf run (S6), or the hub and Alloy handler together exceed the bytes they replace.
- The hub cannot be built without a seal check point weaker than today's (the registry test would need a bypass row).
- `MessageChannel` ports between the hub and chambers, or the second prestart worker under Trusted Types, do not work in the offline rig.
- Offline replay stops producing byte-equal edge requests after the Alloy handler moves (071-56 evidence).
- The protocol cannot be kept additive to the frozen contracts (a non-additive change would need an ADR-0017 supersede).

## Owner answers (2026-12-19, "Accept all recommendations")

Recorded in `owner-decision-lean-loader.md` (sha256 `cdc7e599…`).

1. **Trusted hub worker class: yes.** A new vendor-neutral, no-network worker class next to the untrusted chambers.
2. **Bridge protocol: yes, as an experimental, unfrozen contract.** `contracts/bridge-protocol.d.ts`.
3. **`stats()` / `flushNow()`: yes.** `stats()` returns the hub's last pushed snapshot (synchronous, may be a few ms stale); `flushNow()` posts to the hub and resolves on the pump's ack. Carriers (in `bridge-protocol.d.ts`): `stats` (hub to main) pushes the snapshot that `stats()` reads, and `flush` (main to hub) is the request, answered by `flush-ack` (pump to hub to main) when the pump has sent or dropped the flushed requests.
4. **Prestart snippet: yes, versioned.** `claim` gains a hub URL; `airlock-prestart` Trusted Types policy allows it.
5. **Sequencing: yes.** S0 to S2 land now (no ADR needed); S4 and later are held until this ADR is accepted.
6. **RUM's ungated path: no SB entry and no warning.** It is a recorded decision, not a shortcut.
7. **Seal cost: accept about 3.8 KiB gzip of post-reveal main JS** to keep the seal re-check and cookie scoping on main; SB-1 and SB-2 are rejected.

## Proposed amendments (effective on acceptance)

The draft left these files unedited. On acceptance (2026-12-19), each got a short note pointing here and the architecture doc was updated; the notes restate only the rows below.

| Document | Proposed amendment |
|---|---|
| ADR-0004 egress dispatch | Seal verdict and batching move into the hub; main stays the dispatcher (thin pump), keeps the synchronous unload path, and re-runs consent and ceiling per send. Option C stays; worker dispatch stays rejected (SB-4). |
| ADR-0009 isolation (Option B) | Adds a trusted worker class beside untrusted chambers; ports, no nesting. |
| ADR-0010 round-trip egress | `egress.dispatch` is decided in the hub and executed by the main pump; method name and request/response shapes unchanged. |
| ADR-0021 core egress batching | The coalescing broker moves to the hub; flush-on-hidden must still reach the pump synchronously. |
| ADR-0065 airlock martech library | Option A stays for the projection and synchronous `getState`; data-layer mapping and Alloy routing move to the hub (a partial step toward the Option B it kept open). |
| ADR-0070 TCF edge verdict | Relocation only: edge-verdict parsing and opt-out generations move from `bootAlloy` to the hub; ordering invariants unchanged. |
| ADR-0014 worker-DOM mirror | Note: the mirror and cookie/storage shims stay in the Alloy chamber; the cookie seed is read on main and forwarded through the hub. |
| `docs/architecture.md` | Module-boundaries table, AD-1 (egress seam becomes the main pump) and AD-2 (orchestrator splits into shell and hub). |

Not amended: ADR-0017 (frozen surfaces unchanged, provided every change is additive), ADR-0038 and ADR-0039 (goal and acceptance boundary; their evidence bindings are regenerated per step), ADR-0074 (stays a chamber concern), and the recorded decisions on web-vitals on main and ungated RUM.

## Plan reference (slice 072-08)

Each step is test-first; every step, including S3, changes `PRODUCT_DIRS` and regenerates offline evidence.

| Step | Change |
|---|---|
| S0 | Seal-bypass helper, registry and test; zero call sites. Lands now. |
| S1 | Dedicated RUM entry plus sampling stub (`eds.js` 61.7 to about 16.2 KiB on selected pages). Lands now. |
| S2 | Per-connector unload-mapper injection (additive to `connector.d.ts`). Lands now. |
| S3 | This ADR plus `contracts/bridge-protocol.d.ts`. Owner gate. |
| S4 | Hub skeleton: `hello`/`evt`/`consent`/`result`; network locked and counted. Held until acceptance. |
| S5 | RUM handler in the hub; main egress pump with the seal re-check. |
| S6 | Alloy handler in the hub; prestart spawns the hub. Closes the hero gap offline. |
| S7 | Render applier as a parallel, non-awaited module. |
| S8 | Lazy post-interact handlers (link-click, data-layer mapping, bridge commands). |
| S9 | Offline perf re-measure and full evidence regeneration. |
