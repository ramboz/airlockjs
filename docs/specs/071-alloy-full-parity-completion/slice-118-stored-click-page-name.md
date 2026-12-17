---
status: in-progress
frame_review: false
dependencies: [071-104, 071-112]
last_verified: 2026-12-16
---

## Slice 071-118 — stored click carries the page name (S-09)

**Goal:** After the next named page-view event, the chamber's stored click entry carries the event's page name (`pageIDType` 1), as stock's does. S-09's register wording is corrected to "stored, then overwritten with the page name".

**Plain summary.** With click grouping and session storage on, an internal click is kept in `sessionStorage` until the next page-view event. Stock then overwrites that entry with the new page's name. The chamber overwrote it with the clicked page's URL. The owner granted a narrow product change so the chamber writes the name too, and ruled that the register wording is "stored, then overwritten with the page name" (neither arm removes the key).

**Decision record.** Owner decision OD-8 (`owner-decision-c51-batch4-approval.md`, sha256 `17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb`): Tier A for S-09 only, limited to `adapters/eds/link-click.js` (the `savePage` sites, `:184`, `:296`, `:310`) and `adapters/eds/index.js` (`pageNameOf`, `:2797-2810`), and the S-09 wording correction. E-35 (`adapters/eds/link-click.js:175-191`) is NOT approved and its behavior is unchanged (pinned by 071-111). Evidence: the existing `local-recording-071-104.json` (no new recording).

### Acceptance criteria

1. **S-09.** In the `storage-on` scenario, after the click step and after the next page-view event the chamber's stored click entry equals the stock recording's, key and value (`{ pageName: "next-page", pageIDType: 1 }` after the event).
2. **No other change.** The stored click after the click step and every 071-104 comparison still agree; no product line outside the OD-8 scope changes.
3. **E-35 pinned.** The 071-111 test still passes unchanged: E-35 behavior is not altered.
4. **Wording.** The acceptance map and gap register describe S-09 as "stored, then overwritten with the page name".
5. **Evidence.** The guarded offline run and the Adobe-path record are regenerated; the failure set equals the base by id; 0 outbound.
6. **Fresh review.** The head carries `Jig-Spec: 071-118`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-118-stored-click-page-name.test.js`): RED against the unchanged chamber, GREEN after the change. The 071-104 pin that recorded the divergence is updated to the agreement.

### After 071-118

101 of 304 accepted on head evidence (101 of 199 in scope), 98 open, 105 de-scoped. S-09 is accepted: the stored click entry is overwritten with the next page-view event's name (`pageIDType` 1) on both arms. The change is confined to `adapters/eds/link-click.js` (OD-8); E-35 is unchanged and stays pinned open.
