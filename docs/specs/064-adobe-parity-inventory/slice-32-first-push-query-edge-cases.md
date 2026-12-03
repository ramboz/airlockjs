---
status: DONE
dependencies: [064-29, ADR-0066]
last_verified: 2026-11-30
arch_review: true
frame_review: true
---

## Slice 064-32 — first push query edge cases match stock

**Goal:** The decision of whether a push carries a personalization query, and what it carries, matches pinned stock Alloy 2.31.1 for the odd inputs 064-29 left out: invalid surfaces and scopes, placement scopes spent by `applyResponse`, a notification-shaped push that passes scopes, and the order of a push against an `applyResponse` call.

**DoR:**
- ✅ 064-29 done (the host tells the chamber the view cache is warm; `carriesQuery` follows stock for well-formed scopes and surfaces).

**Acceptance Criteria:**

1. (Amended by the owner, 2026-11-25; see Findings.) A push whose `personalization.surfaces` is a non-empty array sends the personalization query even when stock drops every entry as invalid (not `web://...` or `#...`), and the query carries the surfaces stock keeps (none, then). A cache-only answer, with no fetch, applies only to empty or absent surfaces, subject to scopes and default selectors. Shown by a differential test on the request bodies and the DOM. The original text said stock answers from the cache without a fetch; the pinned 2.31.1 bundle shows that is false.
2. A push whose `decisionScopes` holds an empty string or a non-string entry behaves as stock for the same call (a query, or the validation error stock raises), shown by a differential test on the request bodies and the settled result.
3. A push whose XDM names a `decisioning.proposition*` event type and passes `decisionScopes` sends the personalization query as stock does (today the connector sends none, 064-20), shown by a differential test on the request body.
4. A boot with `placements` naming scopes other than `__view__`, then `applyResponse`, then a first push that passes no scopes: the placements' scopes are not fetched (stock declares none and sends no query on a warm cache), shown by a differential test on the request bodies; the adopter docs say an earlier `applyResponse` spends the declared placement scopes.
5. (Clause b amended by the owner, round 5; see Findings.) A push enqueued before an `applyResponse` call, and still waiting when that call finishes, does not see its cache (stock runs the push first, with the declared scopes and a cold cache), and the order of a push against the redirect display of an `applyResponse` that came before it matches stock per call pattern (original wording: "an event pushed after an `applyResponse` never reaches the wire ahead of that response's redirect display", which pinned stock contradicts when the apply is not awaited), shown by a differential test on the request order. Today the host reads the cache state when an event runs, not in call order.

**DoD:**
- `npm test && npm run lint` and servo gate pass.
- Real-browser tests run under `describe.runIf(process.env.AIRLOCK_REAL_CHROMIUM === "1")` with a GATING step in the `browser-oracle` job.

**Anti-horizontal-phasing check:** Vertical: host `carriesQuery` and connector scope handling to request body and rendered view.

### Deviation log

(1) AC1 was amended by the owner to match stock: a non-empty surfaces array queries, and a cache-only answer applies to empty or absent surfaces. The original wording is kept above. (2) AC5 b: round 4 added a real-Chromium differential for the awaited apply and all three round 4 reviews returned changes-requested. Round 5 (owner: "Match stock and authorize one bounded corrective round (Recommended)") corrected the criterion: stock sends a push called behind an unawaited apply before that apply's redirect display, so the 064-29 gate is amended. The old hermetic 064-29 test ("the redirect display an in-flight applyResponse queues is sent ahead of the push waiting on that applyResponse") was reversed, not deleted, and is now "064-32 round 5: a push called behind an in-flight applyResponse is sent before the redirect display ...". The 064-29 design (push held until the apply's render and redirect display finish) is replaced by holding a push only until the apply's view cache is warmed. (2a) Round 5 added `navigationGate`: a redirect navigation waits one macrotask and, only while page events are waiting, up to 250 ms for the next edge request. It is a deviation from the plan, has no red-to-green, and the craft review found it incomplete (see the history file). (2b) Round 5 also drops the own-scopes exception in the cold hint: stock's cold first push adds `__view__` even when the call passes its own scopes, and ours now does too. (3) 064-21 is reversed on purpose: non-string surfaces are no longer dropped and repeated scopes are no longer deduped, both go to Alloy as given. (4) The carried gaps are listed in the Findings.

Round 6 (owner: "Authorize one bounded round 6 (Recommended)"): the redirect navigation waits on each pending entry's own issued promise instead of the `waiting` queue alone (cap 250 ms), so a push dequeued but not yet issued is no longer lost. Rejected applies are not counted, `warmed` needs a successful store, and the stock guarantee asserted is display invoke before navigation intent only. Status stays IN_PROGRESS until the final reviews pass.

Round 7 (owner: "Authorize one bounded round 7"): a request releases the navigation only when it is the pending push's own (an events request whose first event has the entry's declared `eventType`); identity, other-type and display requests do not. Round 8 supersedes this attribution (see below): a request is credited to the oldest pending entry it could belong to, never to the running entry. Tests and honest limits are in `reviews/slice-32-history.md`. The "ours navigates before push" gap is restated: push versus navigation order is not asserted, as it is not a stock invariant.

Round 8 (owner: "i authorize it", one bounded round): the navigation gate credits a request to the oldest pending entry it could belong to (an events request whose first event has the entry's declared `eventType`; an untyped entry matches any events request), instead of the entry running when the request arrives. A documentUnloading entry that settled before its request is released by that request. One that issues none is retired after the 250 ms cap, so the pending set does not grow. Equal bodies stay interchangeable, so an unrelated same-type request can still release an equal-typed push; no body-level tag exists without a core or chamber contract change. Round 7 final reviews on `f18f648b`: all three needs-changes. Final-review status: failed, pending owner decision. The slice stays IN_PROGRESS; see `reviews/slice-32-history.md`.

Round 9 (framing; owner: "ok, do it and continue", after the eight rejections): the origin-identity criterion from the round 7 and round 8 repair briefs is retired as a review requirement. No AC asks for it. The proposed mechanism is in the Proposed ADR-0066: the chamber posts `result` and `fatal` behind its drive's bridge requests, and the navigation gate waits for each pending push to settle, with no request attribution. Nothing is implemented yet. AC5 b stays open until the regression contract below is witnessed on an exact commit and fresh final reviews pass. The original and amended AC wording and all eight failed attempts stay as recorded. The owner has not yet accepted ADR-0066.

Round 9 frame correction: the fresh frame critique on `d09543ef` passed the ADR and returned needs-changes for this slice (records in `reviews/slice-32-frame-critique.md` and `docs/decisions/reviews/adr-0066-frame-critique.md`). T5 had required a core-parked fetch to settle before the cap, which cannot hold: the parked fetch stays pending and the gate releases at the cap. T5 and the ADR sentence now say so. This corrects an unimplemented test premise only. Core behavior, the acceptance criteria and the 250 ms cap are unchanged, and nothing is waived. A new frame critique is still needed.

### Reconciliation sweep

Reconciliation (corrected 2026-11-30): an earlier version of this paragraph said CHANGELOG, the ADR-0063 consequence line, refinement-todo and the spec.md rows were reconciled. The final compliance review on `fb239b2c` showed they still described the round 8 mechanism or a pre-implementation state. They are now corrected: CHANGELOG, the spec.md status rows and refinement-todo were rewritten, and ADR-0063 got an append-only dated amendment (original text kept). This slice's Findings and Deviation log and the adopter JSDoc on `placements` were reconciled earlier. The 064-29 record still lists its review items as owned by 064-32; they stay open here. No closure is claimed until the round 9 contract below is witnessed and a fresh final review passes. (Update 2026-11-30: the contract is witnessed and the final passes at `eb0314ca` are recorded; see the REVIEWED closeout at the end.) The review findings are recorded in `reviews/slice-32-history.md`. Round 5 also touched the 064-29 gate description (ADR-0063 call-order line, 064-29 hermetic test).

## Assumptions

These come from ADR-0066. None is asserted as fact.

- **A1.** Stock Alloy 2.31.1 calls `sendBeacon` or `fetch` for an event, and for any request it starts for that event, before that `sendEvent` promise resolves. Not read: the pinned bundle is not cached in the worktree. Witness: T4. One successful run does not enumerate every path. Kill: T4 shows a request posted after its `result`. Then stop and return option A to the owner.
- **A2.** The chamber's Blob body read settles (fulfils or rejects) for the bodies Alloy passes. Witness: T8. Kill: a read that does not settle, a stalled pump, or no way to show settlement. Then stop with evidence. No bodyless beacon fallback and no new timeout is authorized.
- **A3.** The host dispatches or holds each `intercepted-fetch` before it handles the next message. Read in `core/wrapped-sdk-host.js:629-667` and `687-806`. Witness: T4.

## Regression contract (frozen on ADR-0066 acceptance, round 9; implemented since f39aa2ce, see Round 11 sections below and the REVIEWED closeout)

Written first on the implementation commit, each red on `e808b4b1` or on the named mutation. Commands: `npx vitest run test/adobe-apply-response-queue.test.js`, `AIRLOCK_REAL_CHROMIUM=1 npx vitest run test/adobe-b4-personalization.test.js -t "navigationGate"`, and the chamber ordering test.

- **T1** A documentUnloading push whose beacon body read is delayed: the gate does not release before the beacon is dispatched.
- **T2** Two queued pushes of the same event type, the first with a delayed request: a redirect after push 1 waits for push 1 to settle. Push 2's request does not release it.
- **T3** An untyped push pending beside a typed request from another entry: the other request does not release the gate.
- **T4** Real chamber, real Chromium: a documentUnloading `sendEvent` with a Blob beacon shows `intercepted-fetch` before `result` at the host. Red with mutation M1 (`result` posted directly again). Witnesses A1 and A3.
- **T5** (frozen wording; the ring-drop clause was corrected by the owner on 2026-11-30, see Round 11 below) A push that completes without a request (consent ring drop, Alloy rejection or fatal) settles and releases the gate before the cap. A fetch parked at the core consent seam stays pending: assert that no egress happens and that the gate releases at the 250 ms cap, not before. No park signal, synthetic response or timeout is added. No claim is made for a parked beacon.
- **T6** An entry whose result never arrives: navigation proceeds at or before 250 ms (kept).
- **T7** The bug 007 order test stays green.
- **T8** A Blob body whose read is delayed, fulfilled and rejected: `result` is posted after the slot fills, in each case. If the harness cannot show a read settling, report it. Do not assume.
- **T9** Negative: a retired entry's late request does not credit a newer entry, and a request after settle never releases a different entry. A post-settle vendor retry stays outside the bounded stock guarantee.

Mutations (M4 is red on the ring-drop or rejection case of T5, not the parked fetch, which releases only at the cap by design): M1 `result` posted outside `postInOrder`; M2 `fatal` posted outside it; M3 an entry retired on a request instead of its settlement; M4 the gate released by the cap alone. Each mutation must turn at least one test red, with the receipt on the exact commit.

Stays as accepted: display before navigation intent; push-before-navigation is not asserted; the gate snapshot (a push made after it looked is not waited for); display draining; the 250 ms cap; the `redirectWaitMs` renderer timeout path; query and cache behavior; every seal, consent, allowlist, tenant, ceiling and config-integrity check; serialized dispatch. The gate waits for settlement, so it does not release early on a push's own egress.

## Notes

Found by the 064-29 reconciliation review (M1, M2, L1 to L3, AC1 to AC4) and the round 2 craft review (AC5). Use SYNTHETIC responses only; if a new live capture is needed, stop and report `blocked`. Confirm each stock behavior in the pinned 2.31.1 bundle before building the AC (the review read stock from memory).

## Findings

(Historical wording from round 10. Current state: REVIEWED, see the closeout at the end of this file.) No acceptance criterion is accepted yet. AC1 to AC4 and AC5 a and c were implemented and compared in real Chromium, but no final review has passed. AC5 b is open: the order of a push against the redirect display was matched in round 5, and the navigation gate that protects a pending push failed final review in rounds 6, 7 and 8. Rounds 1 to 4 did not pass review (all three round 4 verdicts were changes-requested); rounds 5 to 8 each failed final review. Stock was read from the pinned 2.31.1 bundle (SHA-256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`, matching `ALLOY_SHA256`) and compared in real Chromium, SYNTHETIC responses, 0 captures. No `core/` change.

**Owner decision on AC1 (2026-11-25).** The first run of the differential showed AC1's premise was wrong. In stock, `shouldFetchData` is `hasScopes() || hasSurfaces() || shouldRequestDefaultPersonalization()`, and `hasSurfaces` is a raw non-empty-array check. Entries are filtered only later, so an all-invalid or empty-string surfaces array still sends a query (with `surfaces: []`). Airlock already sent that query. The owner approved correcting the AC to match stock ("Approve the stock-matching correction (Recommended)"), kept the request-body and DOM comparison, and left the other ACs unchanged. The original wording is kept in the amended criterion above. The decision and the differential's evidence are in the coordinator's session record, not in this repo.

- **AC1.** The host's `carriesQuery` and the chamber now share one rule, `carriesPersonalizationQuery` (`connectors/alloy/connector.js`): a raw non-empty array of scopes or surfaces, an explicit default `true`, or a value that is not an array (so Alloy rejects it, as stock does). Test: "AC1 (owner-amended)" in `test/adobe-b4-personalization.test.js`.
- **AC2.** A scope list with an empty, non-string or repeated entry goes to Alloy as given, boot scopes after the page's own so the index in the error stays stock's. `""` and `null` query, `[1]`, `"x"` and `["a","a"]` reject with stock's message (the namespace prefix differs, `[alloy]` against `[stockAlloy]`, and the test normalizes only that). Well-formed lists are merged as before. Surfaces now go through as given too. This replaces 064-21's silent drop of non-string surfaces and its dedupe of repeated scopes: both differ from stock, which rejects them. Tests: "AC2" plus the connector tests.
- **AC3.** A `decisioning.proposition*` push that passes scopes, surfaces or an explicit default is a query: no boot scopes, `sendDisplayEvent: false`. A notification with no query input is unchanged. Test: "AC3", warm and cold. Still open: such a push does not deliver its decisions to the page.
- **AC4.** Already matched stock, so no code change; the differential is the proof. Test: "AC4". The adopter note (an earlier `applyResponse` spends the declared placement scopes) is in the `placements` option JSDoc, ADR-0063 and the CHANGELOG.
- **AC5.** a) A push now takes its cache warmth from call order: it is warm only if the cache was initialized when it was called, or an apply in flight at that time succeeded, or an earlier push fetched. Before, it read the cache when it ran. The differential uses a push rejected by option validation (no request, no scopes spent) as the slow predecessor. Hermetic: "AC5: a push queued before an applyResponse call runs cold ...". b) Round 4 added a real stock-versus-chamber differential. The redirect navigation is intercepted with `page.route(url, r => r.abort("aborted"))`, which keeps the page context alive, and the edge requests are traced from the Playwright side. With the apply awaited, both stock and ours send the display, then the push; the test asserts that order and that both navigate. Round 4 also removed the drain's extra front check from round 1: with it deleted, the differential and the 064-29 hermetic test stay green, so no test showed it was reachable. c) Round 4 fixed two call-order gaps found in review. A boot with no declared scopes now sends the default view query when the push was called before an apply (the host sends `viewCacheCold`, and the chamber turns it into `defaultPersonalizationEnabled`). A failed apply no longer warms a push called behind it when a later apply succeeds. Both have red-to-green differentials.
- **Red to green.** With the production change reverted: AC1, AC2, AC3 and AC5 fail in real Chromium (AC4 already passed), and the hermetic AC5 test fails (p1 reads warm). All pass with it.
- **Finding (round 4, unawaited apply; resolved in round 5):** when the apply is not awaited and a push is called right after it, stock sends the push first, then the redirect display. Ours holds the push behind the display (the 064-29 gate). Observed stock `[pageViews, display]`, ours `[display, pageViews]`. For an awaited apply both agree on display then push, but stock navigates after the push and ours navigates before it. AC5 b is covered for the awaited case only. Round 4 left it for an owner decision.
- **Round 5 (owner: "Match stock and authorize one bounded corrective round (Recommended)").** a) *Order policy.* The host gate now waits for an in-flight apply's view cache warm (a `warmed` hook right after the apply is applied), not for its render and redirect display. Observed request traces, real Chromium, stock against ours, redirect scope `__view__`: unawaited apply then push, stock and ours both `[pageViews, display, navigate]`; awaited apply then push, stock `[display, pageViews, navigate]`. Both patterns also run with a real navigation (the target fulfilled with a stub page, not aborted) and give the same traces as the aborted runs. b) *Navigation timing.* For the awaited case ours starts the navigation before the push request (`[display, navigate, pageViews]`) in every run. Stock usually navigates after the push, but a repeat run under CPU load showed stock itself navigating first, so its navigation order is a race. The push request starts in both arms in every run, so nothing is lost. The test pins the edge events and that both navigate, and not the navigation order for that case. A full-suite run then caught the push request missing in our arm (the page navigated before the worker hop issued it), where stock had sent it. So the renderer now holds the navigation after the display is sent: one macrotask, then, only when page events are still waiting, until the next edge request is issued, bounded to 250 ms (`navigationGate`, `NAVIGATION_GATE_MS`). The loss was intermittent and could not be reproduced on demand, so there is no red-to-green for this gate; the evidence is the failing full-suite run and green repeats under CPU load after it. The navigation-order difference is not otherwise claimed as matched. c) *Cache timing race.* The cold hint no longer reads the host's `isInitialized()` when the push runs. The host counts applies issued (`appliesIssued`): a push is cold when it was called before an apply that was issued later and no warming apply ran first. Sending the hint when the chamber is truly cold is harmless. d) *Own scopes.* A cold push that passes its own scopes also queries `__view__` in stock (differential "AC5 (round 5)", red before the connector change, which dropped the hint when the call carried a query); the connector now keeps the hint unless the page passes an explicit `defaultPersonalizationEnabled`. e) *Recorded limit.* An apply that warms the cache but fails to render counts as warm, as in stock. f) The hermetic AC5 test also asserts the `viewCacheCold` flags. The differential trace wait grew to 4 s because a full-suite run under load missed the push in one run.
- **Round 1 review fixes:** a malformed top-level `decisionScopes` no longer drops a well-formed `personalization.decisionScopes` (AC2 differential case added); a notification-shaped push that carries a query is held behind an in-flight `applyResponse` like any push; a `null` value counts as absent in the query rule.
- **Carried, not fixed here (owner: a follow-up slice):** in the awaited-apply pattern the order of the push request against the navigation is a stock race and is not asserted (see the round 9 entry; only display before navigation intent is a stock guarantee); a bare `decisionScopes: null` renders the cache view where stock does not (unverified cause); the differential's wire view hides every root surface. Also: the page's default surface `web://host/` in the query (unattributed domain mismatch, filtered in the test's wire view), the 064-35 `getTld` mirror, bug 007 residuals, the 064-24 redirect-order flake, and the notification decision-delivery gap above.

### Round 8 final reviews: failed

All three fresh final passes on `e808b4b1` returned needs-changes. Request origin identity is still not established: oldest eventType matching can credit another entry. The met, closure and own-request wording above is not supported and stands as a failed-review finding. Round 8 is exhausted. The slice stays IN_PROGRESS, pending owner decision. Details are in `reviews/slice-32-history.md`.

## Round 10: implementation of ADR-0066 (candidate, not reviewed)

The chamber now posts `result` and `fatal` through `postInOrder`, so they follow the bridge requests the event reserved. The adapter no longer credits requests to entries. An entry retires on its own settlement, a consent-ring drop, or dispose. The 250 ms cap, the gate snapshot, display draining, the `redirectWaitMs` path and every seal, consent and allowlist check are unchanged. Core is unchanged.

Tests T1 to T9 are in `test/adobe-apply-response-queue.test.js` (hermetic: T2, T3, T5, T6, T9) and `test/adobe-b4-personalization.test.js` (real Chromium with pinned Alloy 2.31.1: T1, T4, T8). T7 is the existing bug 007 test in `test/adobe-b2-egress.test.js`, still green. On the unchanged `dc7f54eb` source, T2, T3 and T9 fail and the three T4/T8 variants fail. A1 and A2 were witnessed: the beacon's `intercepted-fetch` reaches the host after the old `result`, and the Blob read settles whether it is fulfilled or rejected.

Mutations: M1 (`result` outside `postInOrder`) turns T4/T8 red (3 tests). M3 (an entry credited on a fetch) turns 2 hermetic tests red. M4 (retirement left to the cap alone) turns 5 hermetic tests red; it uses completed cases, not the parked fetch. M2 (`fatal` outside `postInOrder`) turns nothing red. `routeBatch` records a failing event as a drop and does not throw, so the `fatal` branch has no reachable path I could drive. That ordering is kept for consistency and is not proved by a test.

Residuals, stated plainly:
- A parked fetch has no egress and no settlement. The 250 ms cap releases it. This is by design in ADR-0066.
- The ring-drop release is not tested on its own. One drop leaves other pending entries, so it is not observable.
- The hermetic cap test models a held push with no result and no egress. It does not drive a real core-parked fetch.
- A vendor retry after settlement is outside the bounded guarantee (T9).
- The `-t navigationGate` selector from the dispatch matches no test name in the b4 file (84 skipped). The real runs use `-t ADR-0066`.
- The browser-oracle job failed once on the accepted docs commit in an unrelated test (064-21 B5). It was not diagnosed.
- CI run 46448213112 on `fb239b2c`, attempt 1, failed in the b4 test "prehides the body, sends the display with keepalive, then navigates, as stock" (line 675). The observed order was `[request, navigate, request]` where `[request, request, navigate]` is expected. The failing arm (stock or ours) is unknown, because the assertion did not name it. Attempt 2 passed. The failure is undiagnosed and is not called a flake. See Round 11 diagnosis below.

Raw receipts are kept outside the repository. Nothing here is accepted. (Historical wording from round 9. Current state: see the REVIEWED closeout at the end of this file.)

## Round 11: ring-drop evidence correction (2026-11-30, owner-approved)

This is post-implementation evidence correction. It does not change the frozen contract above, and it is not a full temporal proof.

The frozen T5 asked for a consent-ring drop to release the gate before the cap. Round 11 added T2f (fatal order), T5r (ring drop) and T5p (core-parked fetch), each with a red mutation (M2, M5, M6). Two further attempts to watch a drop after a gate snapshot failed. With real timers the cap released the navigation at about 302 ms with 110 of 200 held entries sent. With fake timers, 128 of 200 were sent by 253 virtual ms. With zero-width steps nothing progressed. In this harness the serial pump needs more than the 250 ms cap to settle the other entries.

The owner approved this T5 correction for ring drops (decision approve-bounded-proof, 2026-11-30): "For consent-ring drops, T5r proves that the dropped push sends nothing and leaves no pending entry delaying a later navigation to the cap; mutation M5 must fail. A drop after an existing gate snapshot is not directly witnessed by the current harness. This limitation remains recorded. Production behavior, the 250 ms cap and 200-entry ring are unchanged."

The original T5 and M1 to M4 wording stays as frozen. The failed attempts stay in the history file. Runtime and tests are unchanged at `ba445d42`. Nothing here is accepted and no review has passed. The slice stays IN_PROGRESS. (Historical wording from the round 11 evidence pass. Current state: see the closeout at the end of this file.)

### Round 11 definitions and provenance (added 2026-11-30)

The ring-drop and core-park evidence rests on one mechanism. Each push entry holds an `issued` promise that the navigation gate awaits (`adapters/eds/index.js`). Settlement, a consent-ring drop (`markIssued()` on the dropped entry) and dispose all resolve that same promise. A drop before or after the gate snapshot therefore takes the same path.

- M5: remove the `markIssued()` call on the ring-drop path in `adapters/eds/index.js`. T5r must go red.
- M6: add a `rejectHeld(req, "fabricated settlement")` call to the core `park` path in `core/wrapped-sdk-host.js`, so a parked fetch gets a made-up settlement. T5p must go red.

M2, M5 and M6 receipts come from clean `ba445d42`, the mutants being changed trees. Runtime, test, rig and package files are identical between `ba445d42` and `fb239b2c`; only docs differ. M1, M3 and M4 were replayed on clean `fb239b2c` and each went red and restored green.

Residuals kept: a drop after a gate snapshot is not directly witnessed (owner-approved T5 limit). A parked fetch releases only at the cap. A vendor retry after settlement is outside the guarantee (T9). T5p's chamber side is a hermetic Worker mock. The `-t navigationGate` selector matches no test.

### Round 11 final compliance and CI diagnosis (2026-11-30)

The final compliance review on `fb239b2c` returned needs-changes (record in `reviews/slice-32-compliance.md`, history in `reviews/slice-32-history.md`). This docs pass answers it.

The decisions index `docs/decisions/README.md` is derived and is not hand-edited. Running `adr.py index` on this head changes nothing, so the current index is what the helper produces. The index diff against `06fcee01` is larger than ADR-0066 alone: an earlier helper regeneration (when ADR-0063 to ADR-0066 were added) also normalized other summaries and dropped the ADR-0031 to ADR-0037 renumbering note. That churn is deliberate helper output and is recorded here. This is not a zero-churn change, and no ADR body changed except the dated ADR-0063 amendment above.

Diagnosis of the b4 failure: the assertion now names its arm, a test-only change. The focused selector ran three times on this head and passed each time, so the failure did not reproduce. The original failing arm stays unknown and undiagnosed. Naming the arm now is not proof about the earlier run. No assertion, wait or runtime changed. Receipts are kept outside the repository.

## Round 11 closeout: REVIEWED (2026-11-30)

Three fresh final reviews read the exact head `eb0314ca` and passed: compliance (Claude Opus 5.5, id 146039dd, cumulative over the `5dc79364` source and the later docs delta), craft (id 9798ccc1) and architecture (id 9dd0f816). The records are `reviews/slice-32-{compliance,craft,arch}.md`. Each `reviewed_at` is the helper's recording time. The original read clocks stay in the reviewers' own events, kept outside the repository. The earlier failed records stay in `reviews/slice-32-history.md`. The slice moved to REVIEWED through `workflow.py transition`. This paragraph is dated. The current lifecycle state is the frontmatter above, and landing is pending. Nothing here claims acceptance.

### Deviation log (round 11)

- ADR-0066 replaced round 8 request crediting with settlement-only release. The chamber posts `result` and `fatal` in bridge order. The 250 ms cap and the 200-entry ring are unchanged.
- T5 ring-drop proof is bounded by the owner decision of 2026-11-30. T5r proves a pre-snapshot drop. A drop after a gate snapshot is not directly witnessed.
- T5p parks a real core fetch. The chamber side is a Worker mock.
- Mutations M1 to M6 are the authoritative mutation evidence. Each turned a test red and restored green on clean `5dc79364`. No M7 is claimed. The disposal regression keeps the evidence it has.
- In round 11, ADR-0063 got one append-only dated amendment (owner approved). Earlier, already-reviewed rounds also edited its consequence line in place while it was Accepted. ADR-0066 is unchanged.
- The decisions index was regenerated by the helper. Its diff is deliberate, derived output.

### Reconciliation sweep (round 11)

Live prose checked against current source: CHANGELOG (lines 16 and 17, with Round 7 marked superseded), `spec.md` status rows, `docs/refinement-todo.md`, and this slice. `docs/architecture.md`, `docs/memory/glossary.md` and `docs/inbox.md` carry no 064-32 gate claim, so they need no change. Historical records (frozen headings, failed rounds, Accepted ADR text) keep their original wording. The frozen contract heading now points to this closeout.

Namespace check for the ADR-0066 number: remote `main` at `d2fc4b74` and vendor `06fcee01` have no `adr-0066-*` path. It is recorded here, not in the Accepted ADR.

### Nit dispositions

- Duplicated query predicate in `connectors/alloy/connector.js` (two copies): deferred. No implementation scope in this pass.
- Wall-clock timing bounds in the hermetic queue test, the fixed `waitForTimeout(1500)` in T1 and the persistent rig patches: deferred. Test and rig changes are out of scope.
- Decisions index summaries and the dropped renumbering pointer: a generator follow-up, deferred.
- ADR-0066 text about ADR-0063 and the provisional number stays historical. No new amendment.
- The `-t navigationGate` selector in the frozen command matches no test. The ADR-0066 selector is the one that runs.
- The b4 CI failure on `fb239b2c` attempt 1 stays undiagnosed and is not called a flake. If it recurs, the test now names its arm. That arm goes into a new bug record unless the owner reopens this slice.
- Residuals kept as stated above: pre-snapshot-only drop witness, mock chamber in T5p, vendor retries outside T9, the historical B5 CI residual.

### Round 11 closeout cleanup (2026-11-30, owner-approved docs-only pass)

A fresh reconciliation review on `4c71aa63` (id 6365cb64) returned needs-changes. Source, tests, rig and Accepted records were clean. The findings were live status lines that still said IN_PROGRESS. This pass fixes them. The record is `reviews/slice-32-reconciliation.md`. The round 3 reconciliation stub it replaces is in git history, and its round 3 verdict stays superseded.

Fixed: `spec.md` rows at the Personalization table, the B4 amendment and the B4 status line, `docs/refinement-todo.md` (SPA view cache entry), the Findings opener and the round 11 ring-drop paragraph, which now carry historical pointers.

Sweep, by path. Derived board `docs/specs/README.md`: regenerated by `workflow.py status-board`, not hand-edited. I searched all of `docs/` and `CHANGELOG.md` for "IN_PROGRESS" and "no review has passed" next to 064-32. Each remaining hit is either dated history (failed rounds, frozen headings, `reviews/slice-32-history.md`) or another slice. The live current-state lines now say REVIEWED. CHANGELOG says "still in review", which holds until landing.

Review metadata: the helper has no flag to set `applied_skill`. It derives it from config or a candidates sidecar, and none was recorded for these passes. I did not invent one. The craft reviewer read the scout-pr-review skill and the architecture report body says the arch-review skill was applied. The craft `prompt_source` says so. The arch `prompt_source` only says the helper recorded no `applied_skill`, and the report body is the proof of the skill. The compliance `prompt_source` says the report applied scope corrections. The report bodies and verdicts are unchanged. `reviewed_at` is the helper's recording time. The compliance, craft and arch records were re-recorded during this cleanup at 21:39Z, so that is their `reviewed_at`. The first recording was at 18:44Z, and the original read clocks stay in the reviewers' own events.

Deferred nits are now tracked in `docs/inbox.md` with a trigger and owner. Memory sync: run with the installed memory-sync skill. No new glossary term, learning or decision came out of it. The ADR, this slice and the inbox entry above already hold what matters. `memory.py summary .` reported 32 glossary entries, 25 learnings and 20 inbox items, exit 0. `memory.py team-check .` found the opt-out marker `.jig/no-people-md` present, so there was no nudge and nothing was written, exit 0. Receipts are kept outside the repository.

### Round 11 reconciliation outcome

The same reviewer (Claude Opus 5.5, id 6365cb64) read the exact head `82c04b8c` after the cleanup and passed the reconciliation. All four required reviews now pass: final compliance, craft and architecture at `eb0314ca`, and reconciliation at `82c04b8c`. The current lifecycle state is the frontmatter of this file. Landing on `vendor-adobe` is pending and nothing here claims it. Two optional metadata notes from that review are answered above in the review-metadata paragraph. The residuals listed earlier stay as stated.

## Amendments
### 2026-11-30 — DoD completion evidence
The original DoD and acceptance criteria remain unchanged. This checklist records completion, not a waiver.
- [x] `npm test && npm run lint` and servo gate pass.
- [x] Real-browser tests run under `describe.runIf(process.env.AIRLOCK_REAL_CHROMIUM === "1")` with a GATING step in the `browser-oracle` job.

Evidence: CI 46525186249 at 736cfd03 passed on attempt 1; the clean-head servo gate passed with composite 1.0 and exit 0.

### 2026-12-03 — Follow-up: a query-bearing notification push now delivers its decisions
This follows the AC3 line "Still open: such a push does not deliver its decisions to the page". The accepted history above is unchanged, and this is not a DONE or parity claim.
- **Change:** in `adapters/eds/index.js` a notification-shaped push counts as renderless only when it carries no query (`isNotificationDescriptor && !carriesQuery(params)`). A query-bearing one now gets its result, DOM render and single host display, as stock does.
- **Proof (offline, cached SDK, real Chromium, synthetic answers):** the "064-32 follow-up" case in `test/adobe-069-01-handle-results-chromium.test.js` compares the results, DOM, event kinds and the unfiltered query surfaces with stock. `test/adobe-notification-delivery.test.js` covers it hermetically.
- **Retained difference (asserted, not fixed):** a query-less notification still returns no propositions in the airlock, while stock adds a default query and returns the server-fed ones.
- **Open:** the cold cache hint is withheld from query-bearing notifications (`withCacheHint`, connector `!calledNotification`). In the apply-issued-after-call race stock may add the root default surface where a warm chamber does not. This is unverified, pre-existing and untested. ADR-0061 point 4 still needs its own slice before any DONE or parity claim.
