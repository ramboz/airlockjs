---
status: in-progress
frame_review: false
dependencies: [071-84, 071-112]
last_verified: 2026-12-16
---

## Slice 071-113 — Assurance validation token and stored client id (SR-37, S-07)

**Goal:** Compare the pinned stock Alloy 2.31.1 bundle (main thread) with the Airlock arm (the real chamber and seam in real Chromium), both answered only by the ADR-0073 local sink from the recorded s1-base interact body, for the Assurance validation query field (SR-37) and the persisted Assurance client id (S-07). A row is accepted only when both arms agree and the assertion can fail. No product change (Tier A): if a row diverges it stays open with a pinning test.

**Plain summary.** When a page URL carries `adb_validation_sessionid=<session>`, Alloy adds `adobeAepValidationToken=<session>|<clientId>` to its Edge requests so Assurance can pair the session with this browser. The client id is made once and kept in `localStorage`. This slice loads the page twice on each arm and compares the token on the request and the stored id.

**Why the earlier premises no longer hold.** ADR-0073 put SR-37 in Tier C ("needs owner decision") and S-07 under "no sink-visible evidence". Both were written before the ruling that a test-chosen page input is acceptable when the response is recorded. The session id here is a URL parameter chosen by the test, as the config values of 071-100 (SR-25.1) and the page storage of 071-99 (S-06) are; it is not a response, and nothing is invented for the reply: load 1 is answered by the sink from the recorded s1-base bytes (matching ignores the query string), and load 2 is a held request that is never answered. The client id is visible to the sink and to the test as the second half of the serialized token and as the `localStorage` value, so the "no sink-visible evidence" premise is false. The fresh review ruled that no owner ruling (worklist OD-12) is needed.

### Acceptance criteria

1. **SR-37 shape.** On both arms the first interact request carries `adobeAepValidationToken=<session>|<clientId>`, the session part equals the page URL parameter and the client id is a uuid; the two arms ask the same URL apart from the query values.
2. **SR-37 stored id.** On each arm the client id in the token equals `localStorage["com.adobe.alloy.validation.clientId"]`.
3. **S-07 persisted.** After load 1 the key exists on both arms and holds a generated uuid.
4. **S-07 reused.** On load 2 with the same storage both arms keep the stored id and send it again in the token.
5. **Evidence.** The guarded offline run (`AIRLOCK_OFFLINE=1`) is regenerated as the last non-docs commit with the new test in its explicit list; outbound 0, no synthetic or non-fixture responses, the failure set equals the base by test id. The acceptance map, gap register, status, spec, README and CHANGELOG count the accepted rows consistently.
6. **Fresh review.** The head carries `Jig-Spec: 071-113`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-113-assurance-validation.test.js`): RED while no recorded answer is wired (every request aborted, so `sendEvent` rejects), GREEN once the sink answers load 1 from `s1-base`.

### After 071-113

105 of 304 accepted on head evidence (105 of 199 in scope), 94 open, 105 de-scoped. SR-37 and S-07 are accepted on a real-Chromium replay of stock and the chamber through the ADR-0073 sink: load 1 is answered from the recorded s1-base body and load 2 is held. Both arms send `adobeAepValidationToken=<session>|<clientId>` with the stored `com.adobe.alloy.validation.clientId`, and load 2 reuses the stored id. No product change. The session id is a test-chosen page URL input, as in 071-100 and 071-99; the fresh review ruled that no owner ruling (OD-12) is needed.
