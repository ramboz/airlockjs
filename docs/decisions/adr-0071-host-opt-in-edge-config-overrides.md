---
status: Accepted
dependencies: [ADR-0006, ADR-0011, ADR-0062, ADR-0065]
last_verified: 2026-12-12
frame_review: false
---

# ADR-0071: Per-event `edgeConfigOverrides` cross the airlock only under a host opt-in

## Status

Accepted (2026-12-12). The owner chose Option B below. The decision was recorded outside this repository (sha256 17d753fa24bf23b260c1cf3263a3e47a2e6abce4b95dab0c13dc863078e6a0c3 of the relayed text); verbatim: "Forward per-event edgeConfigOverrides only when the host config pin opts in, either fully or through a key allowlist. The default stays drop, with a diagnostic. … Never let page code set the opt-in itself; it is host-config only." Accepted after the fresh independent Opus review v3 passed (SR-04.5 bug fix 011, published at `1f5aea5e`). It partially supersedes the drop rule recorded in three places, and changes only that rule:
- ADR-0065 line 97 (`sendAnalyticsEvent`: "Non-empty `edgeConfigOverrides` are not carried (config-pin rule, ADR-0062)"): now carried when the host opts in; the default is unchanged.
- ADR-0062 (stock-default parity, the config-pin rule it applies): per-event overrides become an explicit host opt-in exception; its other pins stand.
- The 071-42 queue-screen ruling (`queue-screen-071-42.md`: per-event overrides are host-owned, warned, not carried), restated in the `lightweight-decisions.md` entry "`edgeConfigOverrides` host-owned, not reopened" (071-51): the object-value ruling stands as the default; the opt-in is new.
ADR-0011 (config integrity) is unchanged and is cited only as the host-owned-config principle.

## Plain-language summary

A page can pass `edgeConfigOverrides` to `alloy("sendEvent", …)` and stock Alloy sends them to Adobe as `meta.configOverrides` (for example "turn Analytics off for this event"). Airlock drops them today (SR-04.5). This ADR lets the **host's boot config** switch carrying on, for all override keys or for a named list. Without the opt-in nothing changes: dropped, with an `unsupported-option` diagnostic. The tradeoff is stock parity for hosts that choose it, against the page being able to change per-service datastream behaviour only inside the keys the host allowed.

## Context

Overrides change what the datastream does for one request (enable or disable a service, swap a report suite). ADR-0011 keeps tenant routing and config under host control, so an untrusted page must not steer them freely. The recorded capture (`test/fixtures/adobe-capture/s9-00`) shows stock carrying `meta.configOverrides` verbatim, so a host that wants stock behaviour needs a way to ask for it.

## Options

- **A: carry always.** Stock parity, but any page script steers the datastream per event. Rejected.
- **B: carry only under a host opt-in (chosen).** Default stays drop; the host decides, optionally per top-level key.
- **C: keep dropping and declare the gap.** Safe, but no path to parity for hosts that want it. Rejected by the owner.

## Decision

1. New **boot option** `allowEdgeConfigOverrides` on `bootAlloy`: `true` (carry all keys as given) or an array of strings (carry only those top-level override keys, such as `"com_adobe_target"`). Anything else fails the boot with a plain Error. It is read only from the host's `bootAlloy` options; no `sendEvent`, `configure`, bridge or push option can set it (an unknown `allowEdgeConfigOverrides` page option is just an unknown option, rejected or ignored as before).
2. **Enforcement on the main thread**, in the handle's `sendEvent` path (`sendOne`), so a page calling the handle directly meets the same rule as one calling the bridge. Keys not allowed are dropped and diagnosed (`unsupported-option`, `option: "edgeConfigOverrides"`, with `keys`). An empty result carries nothing. Values are JSON-cloned.
3. **New message field.** The `sendEvent` descriptor's `params` may carry `edgeConfigOverrides` (a plain object, already vetted); the Alloy connector copies it into the SDK `sendEvent` options, like `datasetId`. Generic pushes never forward it (`toDescriptor` strips it). No `init` message, `COMMAND_MESSAGE` or capability signature (`contracts/capability.d.ts`) changes; this is a new optional `params` key on the existing event message.
4. The command bridge now hands `edgeConfigOverrides` to the handle (it no longer diagnoses a drop itself); the handle owns the decision and the diagnostic.

## Consequences

- Default behaviour is unchanged for every existing host; hosts that opt in get `meta.configOverrides` as stock sends it (bug 011 test against capture s9-00).
- Residual: a host that sets `true` trusts every page script that can reach `sendEvent` with the datastream's override surface. Prefer an allowlist.
- Only the main thread writes the field; the chamber is not asked to add overrides.
- Residual risk: the egress seam does not check `meta.configOverrides` on interact bodies (only the consent rebuild filters it, `core/wrapped-sdk-host.js`). A compromised chamber could in principle add overrides itself. Not widened here.
- Values are cloned like stock: an undefined value is omitted; a value that cannot be serialised is dropped with an `unsupported-option` diagnostic, never thrown.
