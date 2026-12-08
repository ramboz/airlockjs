---
slice: 070-03 — Offline preflight runner (authoring only)
pass: frame-critique
verdict: needs-changes
reviewer: jig:reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:09:53Z
prompt_source: review.py frame-critique / candidate a3e1efda
---

VERDICT: needs-changes

REASONING:
The slice's acceptance criterion 2 assumes that answering every intercepted vendor request from one fixed synthetic answer can drive the full journey once the recorded-capture and 204 fallbacks are removed. Nothing on disk supports that. The only passing journey was the contained smoke, built on the 069-05 pattern, and it answered only the offer fetch and consent synthetically. Every other vendor request fell back to the recorded capture, and the repo's own record shows that a generic synthetic consent answer hangs pending consent. This sits inside the authoring scope and no later stop condition covers it, so the spec needs to name every synthetic answer before the runner is written, not after a grant is spent. Scout was not in my toolset, so all findings come from reading the source directly and are UNINDEXED; Scout's impact and affected-test analyses are unknown, not negative.

SPECIFIC ISSUES:
- **Primary assumption: one fixed synthetic answer is enough.** The wording is "answered only from the fixed synthetic answer" (`slice-03-offline-preflight-runner.md`, AC2) and "answered by one fixed `syntheticAnswer` function for both arms" (`preflight-run-card.md:153`, §12.2).
  - **Where it comes from:** `test/adobe-b5-martech.test.js:154-159`. `syntheticAnswer` only ever returns a `personalization:decisions` handle. `withOffer` (`:466-469`) returns `null` for anything other than a `propositionFetch` POST.
  - **Why that matters:** when `respond` returns null, `rig/adobe-b1-replay.mjs:173-182` answers from `recorded[index] || recorded[recorded.length - 1]`. That covers the page view, the display notification, link-click collect and identity requests. Those are exactly the paths that strict mode (§12.4b items 2 and 4) forbids.
  - **What the smoke actually used:** the receipt (`docs/delivery/remaining-frontier.md:133-135`) lists only "a synthetic consent answer and `setHtml` offer". Everything else came from capture fallback, so the smoke does not show the journey working under strict mode.
  - **Evidence against it:** the same record (`remaining-frontier.md:119-123`) says pending-consent release "initially timed out with an empty synthetic consent response" and passed only with "a synthetic `state:store` consent handle". So a single answer shaped for decisions plausibly cannot release consent, and may not settle the page view or display calls either.
  - **Gaps:** the slice does not carry over run-card assumption A1 (`preflight-run-card.md:93`). The negative-test matrix row "Vendor-host request beyond the fixed answers … fixed synthetic answer only" (`:226`) says what must be refused but never says what the allowed answers are.
  - **Downstream cost:** a runner written to AC2 as worded would pass its SDK-free tests and then fail on the first stock load of phase B as harness-invalid. The run card allows zero retries (`:73`), so that one failure uses up the separately granted browser run.
  - **Fix:** amend AC2 and §12.4b to list a fixed table of synthetic answers per request kind: consent with a `state:store` handle, interact with decisions or an empty payload, collect/beacon with an explicit fixed status, and identity if the stock arm makes that call. Each entry should be labelled synthetic and identical in both arms, and the SDK-free tests should cover each kind. A slip-through-the-cracks default answer stays forbidden.
- **Secondary, not blocking** (`slice-03…md`, Assumptions bullet 1; `preflight-run-card.md:155`). The slice says "the entry itself is not the open question" on the strength of a report from the coordinator. The repo receipt (`remaining-frontier.md:129`) names only "the 069-05 eager/lazy display pattern". In that pattern every library test that renders an offer boots through `useHandle: true` plus `AIRLOCK_BOOT` placements (`test/adobe-b5-martech.test.js:486-488, 580`). No test renders an offer through `airlock: { bundleUrl, workerUrl }` alone; the only such uses are `:80`, the non-display flow, and `:651-655`, failed boot. The chamber derives decision scopes only from placements (`adapters/eds/index.js:2039`). So the entry is itself unproven for rendering, not just the `#offer` geometry. The run card already admits the repo receipt does not back the report, and the stop condition covers the outcome, so this does not block authoring. The slice should still drop the "not the open question" framing.
