---
slice: 070-03 — Offline preflight runner (authoring only)
pass: frame-critique
verdict: needs-changes
reviewer: Independent frame reviewer (Opus 5.5)
reviewed_at: 2026-12-08T23:16:07Z
prompt_source: review.py frame-critique / candidate e1314430
---

VERDICT: needs-changes

REASONING: The request classification is specific enough to write without the SDK. Rows 1, 3, 4 and 5 match on method and path suffix, row 2 adds a body check and a once-per-sample limit, and every other request aborts before an answer is chosen. The weak point is the answers. Their status and payload are fixed, but the CORS headers (the cross-origin permission headers on a response) are specified only for the `OPTIONS` row. The smoke's successful path depended on those headers being on every answer, and SDK-free stub tests cannot catch them being missing. The full-journey limits and the §8 execution gates are kept outside the claim correctly. This one gap is inside the authoring claim, and the run card's stop rule does not cover it.

SPECIFIC ISSUES:
- **The assumption most likely to fail:** that the 5 matrix rows in run card §12.4c, lines 201–207, are complete enough to answer a real credentialed browser request. Only row 5 (lines 207, `OPTIONS`) names CORS headers. Rows 1–3 (lines 203–205) give only status, a request id and a handle. Row 4 (line 206) gives a 204 "as the capture recorded".
- **What the smoke actually did:** the retained smoke (SHA-256 checked, `offline-adopter-smoke.mjs`; read, not run) sets one header set at lines 41–42: echoed `access-control-allow-origin`, `access-control-allow-credentials: true` and `content-type: application/json`. It puts that set on every answer, including the `POST` 200s at line 52.
- **Why the existing helper does not fill the gap:** the current `replayFixture` gets its CORS headers from the recorded answer (`rig/adobe-b1-replay.mjs:183-186`). §12.4b items 2 and 4 (lines 189–191) forbid strict mode from reading the recorded capture, so that source is gone. Slice AC2 (line 23) says a recorded or default answer never answers a request, so nothing else fills it either.
- **Nothing in the tests checks headers:** I looked at slice AC3 (line 24) and run card §12.6 (lines 232–249). They check the row's answer and where 204s come from, never the headers. A literal implementation can pass every SDK-free test and still have the browser refuse every `POST` answer at load 1. That depends on Alloy sending its fetch with credentials, which comes from my knowledge of Alloy; I did not read the pinned SDK to confirm it.
- **What happens if it fails:** the run has zero retries, and any rerun needs a new grant (run card §7, line 73). §7 also records "no render / missing display" as a product result (line 73). So both arms would most likely show no offer, no render and no display. That would be logged as a product finding, or as the arms agreeing, rather than as a harness defect. The stop rule in slice line 40 and card line 211 ("a real request outside it stops the run") catches only requests no row classifies. It does not catch a request that is classified but answered with incomplete headers.
- **Suggested fix:** fix the headers per row for rows 1–3: echoed origin, `access-control-allow-credentials: true` and content type. Add one SDK-free test per row that checks them.
- **Smaller wording issue:** "carries the `propositionFetch` query for the frozen scope" (card line 204) should be a defined body check. The smoke only did a substring match (line 48). Unmatched bodies still abort by default, so this does not affect whether classification is determinate.
- **Scout coverage:** I read the repo docs and source through Scout, with the working tree verified at index commit `ffa5d2b`. Alloy's behaviour above is not from indexed source.
