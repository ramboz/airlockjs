---
status: Accepted
dependencies: [adr-0006, adr-0025, adr-0062]
last_verified: 2026-12-09
frame_review: true
---

# ADR-0068: Endpoint-ceiling granularity for a per-user path tail: a typed, anchored tail token (extends ADR-0006 and ADR-0025)

## Plain-language summary

- **What changes:** the stock Alloy ceiling can admit the recorded `dpm.demdex.net/ibs:dpid=411&dpuuid=<id>` ID-sync request, which was held before this ADR.
- **Why it matters:** ADR-0062 point 7 already says the default allowlist covers every destination stock Alloy contacts in the frozen inventory, and S9-05 records this one. Today the matcher cannot express it, so a promised destination is blocked.
- **Main tradeoff:** the ceiling gains one new, narrow matching form. It stays an allowlist (pinned host and path, bounded id characters), but it is a new rule in a security control, so frontdoor adjudicated it (Accepted, 2026-12-09) before any source changes.

## Status

Accepted (2026-12-09), Option A, by coordinator adjudication under ADR-0062 (not a new human policy grant); architecture review `adr-0068-architecture-review.md` (sha256 871cf499…0386). Proposed 2026-12-08. **Extends [ADR-0006](adr-0006-capability-manifest.md)** (the declared-endpoints ceiling) and
**[ADR-0025](adr-0025-endpoint-ceiling-matrix-prefix-match.md)** (segment-anchored `;` prefix). Resolves, for a per-user
value carried in the path, the granularity question ADR-0006 left open ("literal URL vs origin vs parameterized
template"). Implements [ADR-0062](adr-0062-stock-default-parity.md) point 7 for this destination. Ordinary query/fragment removal (`originPath`) is unchanged; the rejection covers encoded delimiters (`%`, `;`, `/`) and any other character outside `[A-Za-z0-9_-]{1,64}` in the pathname id, not an ordinary query.

## Context

S9-05 (`test/fixtures/adobe-capture/s9-05.json`) records two ID-sync requests. `https://cm.everesttech.net/cm/dd` fits the
existing exact mode (the matcher drops the query) and is covered separately. The other is
`https://dpm.demdex.net/ibs:dpid=411&dpuuid=<per-user id>`: the per-user value sits in the **path**, so `originPath()`
(origin + pathname) differs for every user.

None of the current modes can match it:
- **Exact** needs the literal path, which contains the user id.
- **ADR-0025 prefix** is opt-in on a `;` in the declared path and admits only `prefix + ";"`; this URL has no `;`.
- **`{hint}`** is a whole-segment `[a-z][a-z0-9]{1,9}` token, and the id is not a separate segment or that shape.

ADR-0062 point 7 (owner answer 3) already makes the destination part of the default allowlist, so this is a
**representation gap, not a policy question**: the destination is approved, the matcher cannot say it.

## Decision Options Considered

### Option A (recommended): a typed, anchored tail token
- A declared endpoint may end its path with a typed tail token, e.g. `https://dpm.demdex.net/ibs:dpid=411&dpuuid={id}`.
  `{id}` is a **final-position** token that admits one run of `[A-Za-z0-9_-]{1,64}` to the **end of the pathname**.
- The origin and everything before the token stay pinned literally and anchored (`^...$`, like `{hint}`), so a value
  extension of `dpid=411`, a different path, a different host or scheme, extra segments (`/`), `;`, `%`, `?`-smuggled
  text or an over-long id are all held.
- Opt-in is structural (the declared string contains `{id}`), so every existing exact, `;`-prefix and `{hint}` endpoint
  keeps its current behavior.
- **Pros:** allowlist-shaped, vendor-neutral, minimal, parallel to the existing `{hint}` design. **Cons:** a new
  token type in a security matcher; the id charset and length bound are a judgment call.

### Option B: widen `{hint}`
- Let `{hint}` also match this tail. **Rejected:** `{hint}` is a whole-segment, location-hint-shaped token used in four
  edge endpoints; widening it would loosen those too.

### Option C: strip the per-user value, then match exactly (ADR-0025 option B shape)
- Normalize `dpuuid=<id>` out of the destination before an exact match. **Rejected:** couples the vendor-neutral
  ceiling to one parameter name (a denylist), which ADR-0025 already rejected as fragile.

### Option D: origin-only for `dpm.demdex.net`
- **Rejected:** admits any path on the host, discarding the `/ibs:dpid=411` pin (ADR-0025 option C reasoning).

## Recommended Decision

**Option A.** The destination, host and path prefix are the recorded, already-approved ones. The only variable part is
a bounded id charset at the end of the path.

## Permission-scope argument

- **Same destination:** the pinned origin and path prefix are exactly the recorded S9-05 request.
- **Variable channel no wider than today's:** the id lives in the path rather than the (already dropped) query. ADR-0006
  residual (i) already accepts that the ceiling does not constrain query/value data on an allowed endpoint; the tail
  admits at most 64 id characters on the same pinned path.
- **Controls unchanged:** consent (ADR-0010, `ALLOY_EGRESS_PURPOSES`), host policy and site narrowing (narrowing cannot
  widen; its covered-by-stock check must understand the token), and dispatch through the seam.
- **If the frontdoor finds this widens scope or needs a human decision, stop; this draft does not assume otherwise.**

## Residual risk

- The id characters can carry up to 64 bytes of data to a pinned, approved destination. A hostile chamber could encode
  data there; this is the same class as ADR-0006 residual (i), now in the path. Consent still gates the request, and
  the destination is Adobe's own.
- The charset and length bound is a tuning choice. A real id outside it would be held (fail closed), not leaked.

## Consequences

- If accepted: add a final-position typed token to `core/endpoint-ceiling.js`, update `coveredByStock` for narrowing,
  add the dpm entry to `ALLOY_STOCK_ENDPOINTS`, and test through the configured path with value-extension, charset,
  anchor and lookalike attacks (Part C of the DS-30 worklist).
- If rejected: the dpm ID-sync stays held with an `endpoint-ceiling` diagnostic, and ADR-0062 point 7 is recorded as
  not met for this one destination.
