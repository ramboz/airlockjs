---
status: ready
frame_review: false
dependencies: [071-80]
last_verified: 2026-12-16
---

## Slice 071-86 — Default consent out (ADR-0074 D2)

**Goal:** A page `defaultConsent: "out"` holds until the consent manager actually grants. The worker never resets it to `"pending"`. A bad value is rejected like stock Alloy and `"in"` is refused. Closes acceptance rows E-18 and E-19.3 through the ADR-0073 sink; E-06.6 stays open.

**Plain summary.** Today `bootAlloy` never passes the page's `defaultConsent` on, and the chamber overwrites whatever it has with the posture derived from the consent manager (`"pending"` while nothing is decided). So a page cannot ask for "out". This slice forwards the page value, validates it at boot, and changes the merge so a page `"out"` wins over a derived `"pending"`. Only the consent manager's grant lifts it. A page cannot grant itself consent, so `"in"` is refused.

**Decision record.** [ADR-0074](../../decisions/adr-0074-chamber-config-file.md) D2 and owner answer Q5 (a page `"out"` holds until the consent manager grants; the worker never resets it to `"pending"`). Sink use is owner-approved for E-18 and E-19.3 only (no other row moves; E-06.6 stays open). This is a product change authorised by ADR-0074's slice plan; it is not counted in the ADR-0073 Tier A tally unless the coordinator says otherwise.

### Acceptance criteria

1. **Merge.** `mergeDefaultConsent(pageValue, derived)` in `connectors/alloy/consent.js` returns `"out"` for a page `"out"` whatever the derived posture; otherwise the derived posture, then the page value. The worker uses it for the `defaultConsent` it passes to `configure`.
2. **Validation at boot.** `bootAlloy` accepts `"out"` and `"pending"` (and undefined), refuses `"in"` with a message that names the consent manager, and rejects any other value with stock's exact message (`[alloy] Resolve these configuration problems: ... 'defaultConsent': Expected one of these values: ["in","out","pending"], but got ...`), before the worker starts. It also refuses `"out"` combined with `consentHold: false` and no `consent`: no grant could reach the chamber, so nothing could ever lift it (the error points to the consent manager).
3. **Forwarded.** The page value reaches the worker config, so the ADR-0074 file-versus-page equality check for `defaultConsent` is live.
4. **E-18, sink-served.** The stock recording of the declined path (`default-out-send` in `local-recording-071-65.json`, made locally with no network) is compared with the real chamber in real Chromium, both served only by the sink: a send resolves `{}` and sends nothing; only the grant lifts it, and the earlier send is not flushed.
5. **E-19.3, sink-served.** `appendIdentityToUrl` returns its options unchanged and sends nothing, on stock and on the chamber (`append-identity-default-out`).
6. **E-06.6 stays open.** Only the single-option enum message is matched; the multi-problem clause is not met, so the row stays open and `test/adobe-071-65-row-replays.test.js` pins that.
7. **Evidence.** The guarded offline run (`AIRLOCK_OFFLINE=1`) is regenerated as the last commit, failure set equal to the base by test id, 0 outbound. Acceptance map, status, gap register, spec, README and CHANGELOG count 57 of 304 accepted (142 open in scope). The rows carry `PENDING-REVIEW-COMMIT` until the coordinator's independent review commit.
8. **Fresh review.** The head carries `Jig-Spec: 071-86`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-86-default-consent.test.js`): merge and validation at node level, plus the E-18 and E-19.3 sink pairs in real Chromium. No live traffic; the recording was made locally by 071-65.
