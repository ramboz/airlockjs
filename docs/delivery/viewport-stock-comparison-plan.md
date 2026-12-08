# Viewport zero-dimension stock comparison: one-run card

> Status: Draft, preparation only. Nothing here was run. Parity credit for WIRE-01 / SR-30.3 stays **zero**.

Covers the recorded stock comparison pending in
[071-02](../specs/071-alloy-full-parity-completion/slice-02-first-shared-gap-closure.md)
for [WIRE-01 / SR-30.3](gap-register.md). Lane: `viewport-stock-plan` in the
[campaign manifest](campaign-manifest.md).

## Outcome in one paragraph

No retained sanitized recording exercises a genuine zero document-root dimension, so no qualifying
recorded comparison exists today. The only retained viewport recording is positive. A qualifying run needs a
**new** recording, which is a browser effect and needs a fresh narrow grant. The harness to replay it
exists; the zero-case selector does not, and I name it as a prerequisite rather than guess a command.

## 1. What the retained corpus holds (static read of all 47 recorded files)

- Scanned the recorded request bodies for `environment.browserDetails.viewportWidth/Height`,
  `device.screenWidth/Height` and `innerWidth`. **No value is `0`** in any file.
- `s1-viewport` is the only viewport-varying recording: headed, 800x600 window, 15px scrollbar,
  recorded `viewportWidth` 785 and `viewportHeight` 600. It proves the nonzero path only.
- Recorded files carry `requests[]` with method, URL, request and response headers, bodies and status. They
  carry the input state (window, locale, timezone, referrer, mode) but **not the measured document-root
  `clientWidth` / `clientHeight`**. A recording can therefore show zero only if the stock request body does.
- No other retained fixture, spec note or inventory row records a collapsed root. 071-02 already says the
  same (no qualifying capture is known).

**Not qualifying:** any positive-dimension recording; the synthetic fake-page tests in
`test/stock-context.test.js`, `test/alloy-stock-shim.test.js` and `test/adobe-069-01-handle-results.test.js`;
the pinned-source reading of `Context/injectEnvironment.js` (it keeps values `>= 0`). These support the fix
but are not stock behavior observed from the pinned bundle.

## 2. Two kinds of evidence, kept separate

| Kind | What it is | Credit |
|---|---|---|
| Offline synthetic differential | Pinned stock bundle and the Airlock path both run on one synthetic page with a collapsed root, answers fulfilled by the harness. | Useful signal. It is **not** a recorded stock comparison and does not satisfy the 071-02 recorded check. |
| Qualifying recorded stock comparison | A sanitized recording of the pinned 2.31.1 bundle (digest-verified) on a page whose document root measures 0 in one or both dimensions, then the Airlock request compared to it by the existing replay diff. | The only evidence that can advance WIRE-01 / SR-30.3 acceptance. |

The synthetic differential does not waive the recorded check, and a recording with a synthetic page still has
to say so in its manifest.

**Governing wording.** [Release goal](../releases/alloy-full-parity-completion.md) item 2 requires the
closed gap to pass "its recorded real-tag request and response check". The campaign manifest repeats it for
`shared-gap-<n>` ("the row's recorded real-tag check"), and 071-02 says "only a scoped recorded stock
request/response comparison that exercises the corrected case can advance parity acceptance".

- **Observational recording of the pinned SDK on a synthetic page** is recorded here as a separate evidence
  class. It observes the real pinned bundle, but on a page we construct, not the recorded real-tag page. It is
  not assumed to satisfy the real-tag requirement.
- **Open eligibility decision (named, not assumed):** whether a recording of the pinned bundle on a constructed
  collapsed-root page counts as the "recorded real-tag" check, or whether a zero root must be recorded on the
  real tag's page. The existing corpus has no such record, and the wording does not say. The coordinator or
  owner must decide before the run; until then the result earns zero acceptance credit either way.

## 3. What a qualifying capture must contain

Inputs:

- The pinned bundle, SHA-256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`, verified before use.
- A page whose `document.documentElement.clientWidth` and/or `clientHeight` is genuinely 0 at collection time
  (for example a root with no layout box), with a positive window so a truthy fallback would be visible.
  Cover three cases, subject to the geometry preflight below: width zero only, height zero only, both zero. A positive control reuses `s1-viewport`.
- **Geometry preflight (not established):** that both-zero is reachable is plausible (a root with no layout box),
  but it is not verified here. Width-only or height-only zero is **not known to be possible**: in standards mode
  the root's client size follows the viewport, so an independent zero may need a quirks-mode page or may be
  unreachable. Preflight must prove each case on the page before any recording; record unreachable cases as
  such rather than forcing them. 071-02's independent-dimension acceptance then stays recorded-pending for them.
- Window size, locale, timezone, referrer and mode recorded in the manifest like the existing files; fixed
  synthetic datastream and org identifiers; no account data.

Output (same shape as the retained recordings, sanitized):

- Manifest: input state, loaded digests, the measured `clientWidth`/`clientHeight` (**new, required**, so the case is
  provable from the file itself), and the page-construction note.
- One `POST .../ee/v1/interact` per case with request body, headers, status and response body.
- Fields compared: `events[0].xdm.environment.browserDetails.viewportWidth` and `.viewportHeight`; secondarily
  `events[0].xdm.device.screenWidth/Height` unchanged. Pass: the Airlock request equals the recorded stock request
  under the existing `diffBodies` rules, with the zero present (not absent, not replaced by the window size).

## 4. Environment and prerequisites

- An isolated checkout at the published base with dependencies already installed. This worktree has none and none
  were installed here; installing is not part of this card.
- The pinned bundle supplied locally through the harness bundle override and hash-verified. If the override
  is unset the harness downloads the bundle when its cache is missing, so the grant must deny that and the
  operator must verify the file beforehand.
- A Playwright Chromium revision matching the locked version, already present locally. Launch does not
  download it; a missing revision is an abort, not an install.
- Chromium only, headless or headed as the existing manifest states. The retained recordings are headed; a
  headless recording is acceptable only if the zero case does not depend on mode, stated in the manifest.

## 5. Containment

- Every page request is fulfilled by the harness (`page.route("**/*")`); edge hosts get synthetic answers and any
  other host gets an empty 204. Nothing is meant to reach a vendor.
- Browser-internal traffic is not controlled by the harness; the grant needs an OS-level no-egress guard
  and a receipt that no egress was observed.
- Allowed local writes: Playwright's own temporary browser profile and temp files, and test-runner temp output,
  in throwaway locations.
- Forbidden: the harness bundle download and its cache write (taken only when the bundle override is unset or
  the file is missing), and any Playwright browser download.
- Browser: one headless or headed Chromium, one context per case, closed in `finally`; verify no leftover processes.

## 6. Commands

Real and inspected (nonzero control only; needs the grant, not run here). `package.json` has
`"test": "vitest run"`, so extra arguments pass through. Precondition first: `PINNED_ALLOY_BUNDLE` points to an
existing local file whose SHA-256 equals the pin above (check, and abort if not).

```
AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_ALLOY_BUNDLE="$PINNED_ALLOY_BUNDLE" npm test -- test/adobe-b1-replay.test.js -t 's1-viewport'
```

The `-t 's1-viewport'` filter matches two tests: the offline recorded-variant check (`s1-viewport`, no browser)
and the real-Chromium `s1-viewport: the chamber's request equals the recorded stock request` (positive
control). Pass requires both to run, with no skips. Without `AIRLOCK_REAL_CHROMIUM=1` only the offline one runs, which
is not browser evidence. `npm test` and dependencies are assumed already installed in the isolated checkout;
this worktree has none, so the preflight verifies that before any run.

**Missing, not guessed:**

1. A zero-dimension recording step. No existing recorder entry point is known to build a collapsed-root page;
   the existing capture tools (`rig/chamber-capture.*`, `rig/generic-capture.js`) do not set root dimensions.
2. A replay selector for the three zero cases. The harness already offers a stock-only arm (`boot: false`),
   `run(page)` and synthetic fixtures, so the next lane can author it. No command exists until it does.

Both need a separate lane and a code or test change, outside this card.

## 7. Pass, fail and abort

- **Pass:** pinned digest verified; capture manifest proves the zero measurement; stock request shows 0 in the
  expected field(s); Airlock request equals it; positive control still equals the recorded 785 x 600.
- **Fail:** Airlock sends the window size or omits the field where stock sends 0; any digest mismatch; any unexpected
  field difference.
- **Abort and report, no retry past the named issue:** egress guard reports any outbound request; the bundle
  would be downloaded; a dependency or browser install would be required; the zero case cannot be built; more
  than one coherent correction plus one targeted retry per named tooling issue (harness cap, no counter reset).
- Local passing alone remains zero parity credit.

## 8. Redaction

Synthetic identifiers only. Publish only sanitized recordings (no cookies, tokens, real hosts, local paths or
account data) and receipts that state pass or fail, case names, the digest check and the egress statement.

## 9. Minimum separate permission

One fresh narrow owner grant, requested by the coordinator (campaign manifest: browser effects need a fresh
narrow owner grant), limited to: a local Chromium for one recording session (the geometry-feasible zero cases
plus the positive control) against local synthetic pages; no vendor, public or paid endpoints.

Installing dependencies or browsers, or any download, is **not** covered and the coordinator cannot grant it.
It would need its own explicit owner authorization, separate from this grant. No other scope change and no retry
of the held demo.

## 10. Blocker

Blocked on a missing capture and a missing selector, not on a hunt for recordings: the retained corpus has no
qualifying zero-dimension record. The smallest unblock is the grant above, the eligibility decision
above, and one lane to author the zero-case recorder and replay selector.
