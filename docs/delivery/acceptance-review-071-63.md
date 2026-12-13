# Per-ID acceptance review (071-63) — DRAFT

Review date: 2026-12-12

> DRAFT: written by the slice author; it becomes the confirmed review only after a fresh independent Opus reviewer passes it. A row is accepted only with a reviewed `PASS` line and no unsuperseded `FAIL` (acceptance gate R55-8).

Per-ID review of the 10 rows accepted by [slice 071-63](../specs/071-alloy-full-parity-completion/slice-63-rec-local-recording.md) (20 rows tried), each replayed through Airlock against a local recording of the pinned stock Alloy 2.31.1 bundle (`boot:false`, zero outbound requests).
Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json), run at commit `45f2e8df0783ed1b0c15e4325d24c9f30fe18828`; run record: [run-record-071-63.md](offline-replay-evidence/run-record-071-63.md). Every entry below has status `passed`, nonFixtureRequests `0`, syntheticFulfils `0`. Anchor fixture: `test/fixtures/adobe-capture/local-recording-071-63.json`.

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-04.1 | PASS | "071-63 E-04.1 ..." | a missing required option is rejected by the chamber's stock validator; Airlock's text equals the recorded stock "'responseBody' is a required option" text verbatim. |
| E-04.2 | PASS | "071-63 E-04.2 ..." | an extra key is rejected and the text, equal to the recorded stock text, names it as "Unknown field". |
| E-04.3 | PASS | "071-63 E-04.3 ..." | a non-object value is rejected with the path, "Expected an object, but got" and the value, equal to the recorded text. |
| E-04.4 | PASS | "071-63 E-04.4 ..." | a bad array element is reported at its indexed path (`responseBody.handle[0]`), equal to the recorded text. |
| E-04.6 | PASS | "071-63 E-04.6 ..." | a getIdentity option error ends with the default documentation link, equal to the recorded text. |
| E-04.7 | PASS | "071-63 E-04.7 ..." | a sendEvent option error ends with the sendEvent link and not the default one, equal to the recorded text. |
| E-04.8 | PASS | "071-63 E-04.8 ..." | an applyResponse option error ends with "For command documentation see: " and nothing after it, equal to the recorded text. |
| E-06.3 | PASS | "071-63 E-06.3 ..." | a number where `orgId` needs a string fails the chamber's configure and carries the stock "Expected a string, but got 5." text. Covers the string type only; the row's other types are not exercised. |
| E-10 | PASS | "071-63 E-10 ..." | with `thirdPartyCookiesEnabled:false` getIdentity for CORE rejects locally with the recorded stock message, with no outbound request. |
| E-41 | PASS | "071-63 E-41 ..." | three different commands' errors each carry the `[alloy]` prefix and equal the recorded stock texts. |

Rows tried and kept open (no verdict line, each with a test that records the divergence): E-01, E-02, E-03, E-05, E-06.1, E-06.4, E-07, SR-02.1, SR-02.2; E-04.5 is not command-reachable. Rows not tried: E-06.2, E-06.6, E-06.9, E-42, E-34 (not command-reachable) and E-20, E-21, E-33, E-39 (need an Edge response).

Count: **39 of 304** accepted; 265 open; release closeout blockers 3 and 4 remain open.
