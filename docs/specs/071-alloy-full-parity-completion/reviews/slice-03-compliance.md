---
slice: 071-03 — T-CFG config forwarding characterization
pass: compliance
verdict: pass
reviewer: jig:reviewer
reviewed_at: 2026-12-08T19:43:04Z
prompt_source: review.py implementation 071-03 at 209624ad
---

VERDICT: pass

REASONING:
The T-CFG block (test/eds-boot-alloy.test.js:1310-1387) meets AC1–3 as written. It captures the real `init` message from `boot({ connectors: [entry] })` before it installs the fake `self`, passes a structuredClone of that same message to the real `alloy-chamber.worker.js`, and records `configure` through the stub bundle handover. It checks that each control key arrives with its entry value. It also pins each block's per-hop result, with `firstDivergence: "init"`. AC4's red-then-reverted result and the green runs (both targeted tests pass; 66 pass in the full file on `209624ad`) are recorded only in the slice's Findings. I did not run anything to confirm them, as the brief required. The test is labelled a characterization with T-CFG still unproven, and it checks for zero I/O. No runtime file forwards the three blocks.

SPECIFIC ISSUES:
- test/eds-boot-alloy.test.js:1366 — Entry presence (`key in entry`) is true by construction, so hop 1 is not really observed. The test header (:1312) says so openly. It does not affect AC3's pinned first divergence. Low severity.
- slice-03-config-forwarding-proof.md (Findings) — I can only see AC4's red evidence as text written by the coordinator: "one test failed (`undefined` instead of `true`) and one passed". No run log or mutation diff is cited. I am accepting it as recorded, not as something I confirmed.
- AC5 (only test files in the diff) was not checked against a diff, because I only had read-only tools and no git. Indirect evidence: a search of adapters/, connectors/ and core/ finds no forwarding of `streamingMedia`, `pushNotifications` or `conversation`. The only hits are connectors/alloy/connector.js:83 ("brand-concierge:conversation") and :141 (a doc comment), neither of which forwards a block. This slice did not use Scout; these findings come from reading the source directly.
- slice-03 DoD checkboxes are still unchecked and status is IN_PROGRESS. They should be ticked at closure.

RECONCILIATION NOTES:
- The fake `self` uses only `postMessage`, `fetch` and `importScripts` (listed in the header at :1313-1314). `trustedTypes` is absent, so `loadStockBundle` takes the raw-URL branch. No extra members were needed, which settles the spec's "UNKNOWN until first run" item.
- The postMessage boundary is simulated with `structuredClone` (:1345). The payload is not rebuilt, so this is consistent with "no re-typing between hops".
- Outcome to record: the first drop is the host's init configuration list (hop 2/3). All three controls reach `configure`. The runtime is unchanged and T-CFG stays unproven; no parity outcome is accepted.
- `firstDivergence` uses the hop labels "entry/init/configure" rather than the spec's example wording "init config". The meaning is the same.
