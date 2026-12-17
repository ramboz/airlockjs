---
status: in-progress
frame_review: false
dependencies: [071-105, 071-109]
last_verified: 2026-12-16
---

## Slice 071-116 — prehidingStyle only on a rendering request (SR-29.1)

**Goal:** Make the chamber apply the `prehidingStyle` element when an event that renders decisions is sent, not at boot, so the page is hidden only when stock hides it. Row SR-29.1 only.

**Plain summary.** Today the page is hidden the moment Airlock boots, even if no event will render anything. Stock Alloy hides the page only while a request that renders is pending. This slice moves the hide to the point where such an event starts, and leaves everything else (the style text, the timeout, the reveal after the answer) as it is.

**Decision record.** Tier A for SR-29.1 only, granted as OD-6 (`owner-decision-c51-batch4-approval.md`, sha256 `17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb`), limited to `adapters/eds/index.js` (the boot-time `applyPrehidingStyle` and the request path that calls it). `adapters/eds/personalization-render.js` stays unchanged. Rows owned by a differential item count only on the 071-56 replay conditions (OD-3 (b)). The evidence is the existing held-request recording `test/fixtures/adobe-capture/local-recording-071-105.json` (0 outbound); no new recording.

### Acceptance criteria

1. **Not at boot.** With `prehidingStyle` set, no `#alloy-prehiding` element exists after boot, on the Airlock arm, as on the recorded stock arm.
2. **Rendering request.** An event with `renderDecisions: true` holds one style element in `head` while its request is pending, on both arms; with the option unset neither arm has it.
3. **Non-rendering request.** An event with `renderDecisions: false`, or one that omits it, adds no style on either arm.
4. **Reveal unchanged.** The style is removed after the event settles, on the backstop timeout, and on dispose; 071-109's E-11 pin passes unchanged.
5. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound. The acceptance map, gap register, status, spec, README and CHANGELOG count SR-29.1 consistently (107 of 304).
6. **Fresh review.** The head carries `Jig-Spec: 071-116`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-116-prehiding-request.test.js`): RED against the boot-time behaviour, GREEN after the move.
