# Per-ID acceptance review (072-03) — REVERTED

**Reverted by owner decision on 2026-12-17.** The five flips below (SR-05.1, SR-05.3, SR-05.4, SR-05.5, SR-07) were taken back out of the acceptance map: the count is 112 of 304 accepted (87 open in scope). The rows need recorded real-tag propositions under OD-3 (b), deferred until after the live run. The verdicts below are the historical review of the reverted state and do not describe the committed map. The replay tests remain as regression coverage only.

Review date: 2026-12-18

Per-ID review of the 7 rows tried by [slice 072-03](../specs/072-eds-target-demo/slice-03-offline-action-acceptance.md) (5 accepted, SR-05.17 and SR-05.19 kept open). Written by the slice author and passed by a fresh independent Opus review (claude-opus-5.5) of the final state; a first review of an earlier state failed SR-07 as too weak, and the test was strengthened before the final review. Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-072-03.md](offline-replay-evidence/run-record-072-03.md). Fixture: `test/fixtures/adobe-capture/local-recording-072-03.json`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-05.1 | PASS | "072-03 SR-05.1 setHtml empties the container and appends the new content, on both arms" | stock removes every old child node (element, loose text, span) and appends the new content; the Airlock arm's container markup equals stock's and both report render-attempted |
| SR-05.3 | PASS | "072-03 SR-05.3 setText sets the container textContent literally, on both arms" | markup-looking text is stored as text, replacing the old child element; Airlock arm equals stock |
| SR-05.4 | PASS | "072-03 SR-05.4 setAttribute sets each given attribute on the container, on both arms" | both attributes land and the container's own class is kept; Airlock arm equals stock |
| SR-05.5 | PASS | "072-03 SR-05.5 setImageSource replaces src on an image container and leaves a non-image container unchanged, on both arms" | img src replaced; the non-image container is byte-identical before and after, on both arms |
| SR-05.17 | FAIL | "072-03 SR-05.17 (setHtml only, NOT accepted: the row spans 11 actions) ..." | the replay covers setHtml only; the other 10 actions of the shared row are not replayed, so the row stays open |
| SR-05.19 | FAIL | "072-03 SR-05.19 (NOT accepted: preload) ..." | stock requests the inserted image; the Airlock renderer has no preload step (product gap; the browser fetches the image only after insertion), so the row stays open |
| SR-07 | PASS | "072-03 SR-07 applyPropositions renders the supplied propositions into the page, on both arms, and sends no request of its own" | stock renders the literal markup and marks propositions render-attempted; the Airlock arm renders the same markup, resolves the same ids, and sends no interact or collect request |

Notes for the owner:

- Input provenance: the propositions are test-built command arguments (`airlock.fixture.*` scopes), not Adobe-sent bytes; no recorded Adobe response carries a dom-action item. The stock outcome is a local, zero-outbound recording of the pinned bundle (sha256 7dd09409…32e8). This proves action behaviour, not that Target sends such payloads. The reviewer ruled it defensible under ADR-0073 and OD-3 (b).
- Rendering on the Airlock arm happens on the main thread (`adapters/eds/personalization-render.js` through `applyPropositions` in `adapters/eds/index.js`), not in the chamber.
- Spec AC3's display/interact notification half is not observable: stock `applyPropositions` makes 0 requests. SR-07 is accepted on its row text only; logged as a deviation.
- SR-05.1/.3/.4/.5 and SR-07 are differential-owned rows (PERS-01, CMD-10) accepted with no request at all; flagged for the owner.
- Two guarded reruns were disclosed in the run record (synthetic same-origin image fulfils replaced by data URIs; the SR-05.19 pin corrected).

Count at the time of this review: **117 of 304** accepted (reverted to 112 of 304; 87 open, 105 de-scoped, 112 of 199 in scope); release closeout blockers 3 and 4 remain open.
