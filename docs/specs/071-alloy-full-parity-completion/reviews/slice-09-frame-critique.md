---
slice: 071-09 — Activity-map-only click grouping
pass: frame-critique
verdict: pass
reviewer: coordinator 7965a661 (retroactive, after implementation)
reviewed_at: 2026-12-09T02:30:53Z
prompt_source: frame vs pinned stock a175b806
---

VERDICT: pass
REASONING: This critique is RETROACTIVE. The writer coded before the frame at 9fcf07d1 was approved; the process deviation is recorded in the slice doc. The coordinator compared the frame with pinned stock a175b806 and the claims hold:
- Case 4 is at createInjectClickedElementProperties.js:76-77, and the legacy bypass applies to the link branch only (:62-65).
- Map validity is defined at createClickedElementProperties.js:142-148.
- Recall merges each part separately when valid and saves only the page fields afterwards (createRecallAndInjectClickedElementProperties.js:23-34).
- Recall is gated on eventGroupingEnabled (index.js:99-105).
- The Airlock analysis is correct: findClickable and the URL fallback match stock (getAbsoluteUrlFromAnchorElement, determineLinkType), so map-only data arises only from a filter.
- The ACs keep the 071-08 consent, disposal and isolation rules, keep Target immediate (064-25 AC1), and add no storage, API or capability.
- The minimalXdm limitation restates the 067-08 contract.
NOTES: Stock's save at :76 also runs with grouping off, but recall is gated on grouping, so AC1's "nothing saved" causes no observable difference.
