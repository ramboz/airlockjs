---
status: in-progress
frame_review: false
dependencies: [071-117]
last_verified: 2026-12-18
---

## Slice 071-130 — Expose `personalizationStorageEnabled` and grant `<org>.decisioning.events` (OD-C57-2)

**Plain summary.** Stock Alloy can keep a small history of the personalization offers it has shown (a rules-engine key, `com.adobe.alloy.<org>.decisioning.events`), but only when the page sets `personalizationStorageEnabled: true`. Today Airlock neither passes that option to the chamber nor lets the chamber use that storage key, so the option cannot work. This slice adds the option (boolean, only when `true`) and, only when it is on, grants that one key with the `personalization` purpose. Without the option nothing changes.

**Main tradeoff.** The option is page-controlled, so a chamber config file that sets it without the page now fails with `chamber-config-conflict` (the same rule every mirrored key follows). That is a new, deliberate behaviour, pinned below.

**Decision record.** Tier A for this one change: OD-C57-2, granted "2 yes now" (`owner-decision-c57-ext-ods.md`, sha256 `1c783f6a…`; plan `c57-next-slices-plan.md` v7, section 071-130). Files: `adapters/eds/chamber-config.js`, `connectors/alloy/chamber-config.js`, `adapters/eds/index.js`, `connectors/alloy/connector.js` only. Not `adapters/eds/martech.js`: `initMartech` keeps its `unsupported-option` diagnostic for this key, recorded as a residual. Rows: S-08.1 and S-08.2 (prerequisite only). No row flips; delta +0 (112 of 304 on the base). No traffic, no fixtures, no constructed responses.

**Stock behaviour (pinned bundle 2.31.1).** Namespace `sanitize(orgId) + ".decisioning."`, key `events`. Flag off: `persistent.clear()` at component build. Flag on: switch to persistent storage after `awaitConsent()`, clear on rejection. Writes happen only for AJO propositions with display or interact. No recording at the base has one.

**Disclosure (ADR-0070 lesson).** A granted key is persisted and seeded back into the chamber on the next page (`scopeSeedStorage`). For `decisioning.events` that is stock's own behaviour with the flag on (rules-engine history), and it feeds no consent or seal decision. The grant is the narrowest that works: one exact key, only when the flag is `true`, purpose `["personalization"]` (not the `functional` fallback), and `storageGrantNarrowing` still narrows it. The consent-hash entries are not touched by this slice.

### Acceptance criteria

1. **Grant.** `alloyStorageGrant(org, { personalizationStorageEnabled: true })` adds exactly `com.adobe.alloy.<org @→_>.decisioning.events`, with purposes `["personalization"]`. With the flag off, absent or not `true`, no `decisioning` key is granted.
2. **Resolve.** With the flag on, `resolveStorageGrant` accepts a narrowing to that key; with the flag off it still throws "outside the connector's stock" and `storageKeyGranted` is false.
3. **File and page mirror.** A page value `true` is mirrored into the chamber's `configure`. A page `false` or non-boolean is not set. **New, pinned:** a file-only value with no page value, and a file `false` with a page `false`, both throw `chamber-config-conflict` (the built config omits the key unless it is `true`).
4. **Host.** Through `bootAlloy` with a stubbed Worker, stubbed page Storage and a `fetch` that throws and is never called: with the page flag on, `init.config.personalizationStorageEnabled === true` and the boot seed contains the pre-seeded decisioning key; without the flag the config has no such key and the seed omits it.
5. **Page override.** `chamberConfig.personalizationStorageEnabled: true` is accepted and reaches the worker `init.config`; a top-level `false` with `chamberConfig` `true` rejects with `chamber-config-conflict`.
6. **Existing pin narrowed.** The `alloy-connector` pin "grants nothing stock does not write: no click data, decisioning events or push keys" now holds for the flag off and absent; it is narrowed, not deleted.
7. **Evidence.** The guarded offline run and the Adobe-path record are regenerated on the committed tree; the failure set equals the base by test id; 0 outbound. Counts are unchanged (112 of 304).
8. **Fresh review.** The head carries `Jig-Spec: 071-130`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (RED against the base, by assertion), then the four product hunks (GREEN). No test uses the synthetic answers in `test/adobe-storage-grant.test.js`.
