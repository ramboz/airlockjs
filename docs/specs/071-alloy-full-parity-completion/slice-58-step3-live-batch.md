---
status: ready
frame_review: false
dependencies: [071-47, 071-49, 071-50, 071-51, 071-57]
---

## Slice 071-58: step 3 live batch, five items, once each

**Plain summary.** Five release checks were deferred to a live run. This slice runs each of them one time against the real Edge, records what happened with secrets and identity values removed, and stops. A failed item stays failed and open. Nothing here changes runtime code or accepts a row from a failed run.

**Main tradeoff.** One attempt per item means an infrastructure hiccup spends that item's grant. The owner chose that over open-ended retries.

**Authority.** Owner decision record `owner-decision-071-56-breach-and-step3.md` (kept outside the repo, sha256 `fcef490205dd489b37f8a6017e166ca69f1764527dd318e9e0186634c3ef1d46`): "the five items, once each, with secrets and identity redacted. A-11, A-13 and DS-12 are excluded." The Alloy copy is the cached, byte-pinned one, not a new download.

### The five items

Source citations below were read locally at `7b8e17b06c6bd7ef3db27c55a6811fd69f32f54d`. Scout could not serve this unattached worktree, so they are **UNINDEXED**.

| # | Item | What the run must observe | Defined at |
|---|---|---|---|
| 1 | H2 | The real-SDK rejection texts and verdicts held back from earlier slices (validation text, the new `DataCloneError` and plain-`Error` paths). | `slice-36-grouped-click-consumed-after-validation.md:19,108`; `slice-45-personalization-options-shape.md:17,131` |
| 2 | S4 cold notification | A page-called cold display notification: the request with its default query, the response, and the page-visible `sendEvent` result (propositions, decisions, `renderAttempted` flags). The recorded warm S4 files are not touched. | `test/fixtures/adobe-capture/s4-PENDING-RERECORD.md:3-9`; `slice-49-cold-display-returns-propositions.md:60-67` |
| 3 | 071-47 bridge text | What real Alloy 2.31.1 rejects for a non-object `xdm` or `data`, next to the bridge-written message, so the text difference is recorded (not pinned). | `slice-47-non-object-xdm-data.md:43-44,78` |
| 4 | ADR-0070 TCF round trip | A TCF-only `setConsent` on a vector boot: the request the Edge receives, the verdict the main thread reads, and the identity fence on the response. | `docs/decisions/adr-0070-tcf-consent-edge-verdict.md:87-93`; `slice-50-tcf-consent-edge-verdict.md:81` |
| 5 | Alloy 2.31.1 `initializePersonalization` | Whether the pinned SDK accepts or rejects the option, and the page-visible result. The union-of-versions key stays until this is read. | `slice-51-options-writer.md:24,38,68` |

### Acceptance criteria

1. **Run record per item.** Each of the five items has a committed run record with: the commit SHA and tree SHA the run executed at, the UTC start and end time, the exact command with secret values elided, the outcome (`pass`, `fail` or `blocked`), and the path of its redacted evidence. The code that runs is committed before the run, so the record's tree is the committed tree.
2. **Once only.** Each item runs exactly once. An attempt counts as spent when its command starts, including a setup or infrastructure failure. There is no rerun, no recovery call and no alternate scenario for a spent item. The ledger states that no other live call happened.
3. **Failure outcome.** A failed assertion, a missing required observation, or an infrastructure failure is recorded as `fail`, with the cause, and the item stays open. Nothing from a failed item is accepted as parity evidence, and the slice never says all five passed unless all five did. An item that was never started because an earlier safety check failed is `blocked` with zero attempts.
4. **Redaction.** Committed output contains no org or datastream ID, ECID, cookie, identity value, IP address or token, in bodies, headers, URLs, results or error text. Consent and TCF string values are redacted too. Raw captures stay in a git-ignored path and are never pasted into a chat, a report or a review.
5. **Redaction check.** Before every commit, all of these run and print only pass or fail, never a value: (a) `gitleaks` on the full staged diff with redacted output finds nothing; (b) an in-process comparison of the staged diff against every nonempty value in `.env`, at minimum every `ALLOY_*` key (`ALLOY_ORG_ID`, `ALLOY_DATASTREAM_ID`, and `ALLOY_ATTACKER_DATASTREAM_ID`, which `rig/alloy-live-reroute.mjs:20` reads); (c) an in-process identity scan that extracts every identity value from the raw captures (ECID, `kndctr_*` cookie values, IP addresses, tokens, consent and TCF strings) and confirms none appears in the staged diff; (d) pattern scans of the staged diff for 38-digit ECID-shaped values and IPv4/IPv6-shaped values; (e) the redacted files are read for the field classes in AC4, because (a) to (d) alone do not prove that. The record states each scanner command, its exit status and the review outcome. Any hit, or a scan that cannot run, blocks the commit.
6. **Credentials.** The values come only from the git-ignored `.env` in this worktree root, through the existing rig environment loading. `.env` is never printed, copied, committed or deleted here, and the main checkout is never read.
7. **Excluded items.** A-11, A-13 and DS-12 are out of scope. They are not run, retried or accepted, and the ledger lists them as excluded.
8. **Pinned Alloy only.** The only Alloy used is `/Users/ramboz/.copilot/session-state/3cd088c9-5972-448e-8966-66f8ad393994/files/alloy-2.31.1.min.js`. Its sha256 is checked before any run and must equal `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`; the record keeps the path and digest. A mismatch or a missing file blocks the batch. No Alloy or other martech or vendor script is downloaded.
9. **Fresh review.** The final head carries `Jig-Review: pass tree:<tree> opus-fresh-reviewer covers:071-58` from a fresh Opus reviewer who sees only the redacted evidence. No placeholder trailer is committed ahead of that review, and the slice flips to `done` only after it.
10. **Fast-forward only.** The result is publishable only as a non-force fast-forward from `7b8e17b06c6bd7ef3db27c55a6811fd69f32f54d`: that commit is an ancestor of the head, and no history before it is rewritten. This session does not push.
11. **Commit hygiene.** Commits use Conventional Commits and the required `Co-authored-by` trailer.
12. **Gate order.** This frame is committed before any live call. No live call runs until the coordinator relays that the frame review passed.
13. **Raw-capture directory.** Raw captures go only to `rig/out/` (git-ignored). Before any live call, `git check-ignore rig/out` must succeed (exit 0). If it does not, the whole batch is `blocked` with zero attempts and nothing is run.
14. **Pass conditions, fixed before the run.** Item 1 (H2), item 3 (071-47 bridge text) and item 5 (`initializePersonalization`) pass when every observation listed for them in the table is captured, regardless of the returned text or whether the SDK accepts or rejects. A missing observation is `fail`. Item 2 (S4 cold) runs the slice-49 AC1 scenario: a cold page-called `handle.sendEvent` display notification with the default query on and no `renderDecisions`, `personalization` or other options (`slice-49-cold-display-returns-propositions.md` AC1, with AC7 for the no-render case); it passes only if the page-visible result holds propositions each with `renderAttempted:false` and `decisions` equal to them (slice-49 AC1), otherwise `fail`. Item 4 (TCF) is a TCF-only `setConsent` on a vector boot; it passes only if the consent verdict is present on the main thread and the identity fence on the response holds (`slice-50` and ADR-0070 `:87-93`); if either fails, the item is `fail`.
