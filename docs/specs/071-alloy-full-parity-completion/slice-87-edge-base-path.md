---
status: done
frame_review: false
dependencies: [071-81, 071-82]
last_verified: 2026-12-15
---

## Slice 071-87 — edgeBasePath and configuration-level edgeConfigOverrides (ADR-0074 D3)

**Goal:** `edgeBasePath` and a configuration-level `edgeConfigOverrides` become real page data, mirrored with the chamber config file. `edgeBasePath` feeds the egress allowlist. The overrides are carried only from page data and vetted by the host under ADR-0071 `allowEdgeConfigOverrides` (default drop, or an allow list). Closes acceptance rows SR-25.2 (a local stock recording; the held custom-path request URL is compared on both arms and no response is served) and SR-35.3 (the ADR-0073 sink).

**Plain summary.** Before this slice both options were accepted on the page but ignored ("accepted on the page but the chamber does not enforce it yet"). Now `bootAlloy` passes `edgeBasePath` on to the chamber and builds the egress ceiling on that path segment, so a site on `/custom-ee/` is not blocked by a ceiling that only knows `/ee/`. A configuration-level `edgeConfigOverrides` crosses only if the host allows it: by default it is dropped with a diagnostic, exactly like the per-event ones.

**Decision record.** [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) D3 and its slice plan, and [ADR-0071](../../decisions/adr-0071-host-opt-in-edge-config-overrides.md) for the host vetting. Local stock recordings and sink use are owner-approved for SR-25.2 and SR-35.3 only, under the owner decision `/Users/ramboz/.copilot/session-state/96fe1bfb-d0f9-42f5-9699-126e459c263d/files/owner-decision-c41-batch2.md` (sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`). No live traffic: the recording ran stock Alloy 2.31.1 with the request held and never answered (0 outbound).

### Acceptance criteria

1. **Recording.** `rig/adobe-local-recording.mjs` slice `071-87` records stock for a default, a custom, an empty and a non-string `edgeBasePath` and for a configuration-level `edgeConfigOverrides`, into `test/fixtures/adobe-capture/local-recording-071-87.json`.
2. **edgeBasePath validation.** An empty string or a non-string is rejected at boot with stock's own message. A value that is not one path segment of letters, digits, `-`, `_` or `.` is refused, because it would widen the egress ceiling.
3. **Egress ceiling.** `stockEndpointsForBasePath(base)` and `allowlistForEdgeDomain(host, base)` build the allowed endpoints on the configured segment; the default `ee` is unchanged.
4. **SR-25.2, request URL only.** With `edgeBasePath: "custom-ee"` every Edge request on stock and on the chamber starts with `/custom-ee/`, none with `/ee/`; the chamber's `getLibraryInfo` configs carry the value.
5. **SR-35.3, sink-served.** With a host allow, the configuration-level overrides appear in the chamber's `getLibraryInfo` configs and in the request `meta.configOverrides`, as on stock.
6. **ADR-0071 vetting.** By default the overrides are dropped with an `unsupported-option` diagnostic (reason names "configuration-level", `keys` lists them) and nothing reaches the chamber; an allow list carries only the listed top-level keys; `true` carries all; a `chamberConfig` value equal to the page value is accepted and vetted the same way, a different one is a boot error.
7. **Mirrored, not inert.** `edgeBasePath` and `edgeConfigOverrides` no longer raise the "does not enforce it yet" warning.
8. **Evidence.** The guarded offline run (`AIRLOCK_OFFLINE=1`) is regenerated as the last non-docs commit, failure set equal to the base by test id, 0 outbound. Acceptance map, status, gap register, spec, README and CHANGELOG count 78 of 304 accepted (121 open in scope). The rows cite the review commit `53c7492d274e34e12cbfd2ca5cf5de656e3dd9a9`; content reviews v2 FAIL (fixed) 1c29b9b8…, v3 FAIL (fixed) 79fdc6a1…, v4 PASS 539e95a3….
9. **Fresh review.** The head carries `Jig-Spec: 071-87`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-87-edge-base-path.test.js`): node-level validation and allowlist tests, the SR-25.2 held-request comparison, the SR-35.3 stock-versus-chamber sink pair and the vetting tests in real Chromium. A null `edgeBasePath` is unset, as for stock (recorded as `base-path-null`).
