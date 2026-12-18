# Per-ID acceptance review (071-125)

Review date: 2026-12-18

DRAFT, awaiting independent review. Per-ID review of the 1 row accepted by [slice 071-125](../specs/071-alloy-full-parity-completion/slice-125-s-04-4-replay.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-125.md](offline-replay-evidence/run-record-071-125.md)

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| S-04.4 | PENDING | "071-125 S-04.4 both arms send the Adobe 2.0 call to /ee/v1 then the Adobe 1.0 call on the cluster path; each writes a hash key per standard.version" | on the redacted derivation of the 071-124 live capture, stock and the real chamber send Adobe 2.0 to `/ee/v1/privacy/set-consent` then Adobe 1.0 on `/ee/or2/v1/` (no-recorded-match 0); after the first success only the Adobe.2.0 hash key exists, after the second both Adobe.1.0 and Adobe.2.0, with the recorded hashes, and the chamber drops nothing |

**Disclosure (OD-C57-7, Tier A):** the chamber's storage grant (`alloyStorageGrant`) now lists the Adobe 1.0 consent-hash key beside Adobe 2.0 (one-line product change, nothing else widened). Before it the chamber's seal dropped the Adobe 1.0 write-back (pinned by `10a4e4c6`). Decision file sha256 1c783f6a32eea5008924846ee2b1e958a6d6aef4a5a8ee623a1975c4332a9851.

**Disclosure (OD-C57-9, Tier A, within 071-125 only):** the boot seed trusts chamber-writable hashes and cookies, so it skips a call only when EVERY entry is an explicit grant (Adobe 1.0 `general: "in"`, Adobe 2.0 with every `val` "y"), an allowlist (review v3 B3, replacing a refusal-only denylist). Any other entry (refusal, pending, other standard, mixed call) adopts nothing and the whole call goes to the seal; a refusal that is not sent leaves the seal pending with events held (fail-safe, not denied). Pinned by the planted-hash, mixed-call and pending tests (RED `ae1582bb`, GREEN `1e9eb53b`; the first planted-hash test RED `600c4430`, GREEN `c30d9a10`). The cookie gate is a `;`-split regex, not stock's full cookie parser: an accepted divergence that can only make the seed apply less often. Decision file sha256 e71f9faab0702ac7bd61cdee24ae4e539e4f9a4bfe9cf68b2d92827e1e48d59b.

**Disclosure (OD-C57-8, Tier A, within 071-125 only):** persisting the Adobe 1.0 hash (OD-C57-7) interacts with ADR-0070 point 7: without boot seeding, a returning visitor's identical Adobe 1.0-only `setConsent` sent nothing (stock) but left the chamber's seal pending, so events stayed held. The one added product change is in `adapters/eds/index.js`: at the first consent call the adapter seeds its in-memory hash copy from the saved `consentHashes` keys, only with stock's identity and consent cookies present (as stock clears its store otherwise), and adopts them only when every entry of that call is an explicit grant (OD-C57-9 allowlist: Adobe 1.0 `general:"in"`, Adobe 2.0 every `val:"y"`), so an identical grant repeat resolves `{}` without a pending reset while any refusal or pending entry goes to the seal. TCF stays ungranted. Pinned by the returning-visitor test (RED `6bbe55c5`, GREEN `8ec28bcc`; review v2 N1 narrowed the seed to stock's gate (a `general` entry required), RED then GREEN on the commits after them). ADR-0070 carries a dated amendment. Decision file sha256 3307f38aefc2a215559cc97f9d4e4137ad25c076634415419aef12db5545a92c.

**Reviewer must check:** TCF and every other standard stay ungranted (the 071-50 and G50-b tests), and the replay fixture is redacted (placeholders only, the two consent-hash values kept).

Count: **113 of 304** accepted; 86 open, 105 de-scoped (113 of 199 in scope); release closeout blockers 3 and 4 remain open.
