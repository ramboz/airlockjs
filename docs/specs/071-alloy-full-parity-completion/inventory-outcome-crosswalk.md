# 071-01 inventory-to-outcome crosswalk (proposed)

> Status: **Proposed working note. Not accepted.** The register freezes 304 required outcomes for
> 071-01 review, with 0 accepted; scorecard adoption waits for 071-01 reconciliation. Written against
> public `vendor-adobe` `7b1978f3420cc2a4ca7c15241e69e9a43108053e` (the **audit baseline**) and
> reconciled to the register at `f2ec50f5afe3376805abf909db38e49e17444888` (an earlier
> reconciliation point, since superseded; the register at the branch head is the owner/index). Docs only. Adds no outcome ID, no acceptance and no count. Slice
> [071-01](slice-01-gap-register.md) lifecycle is untouched.

## Baseline versus current index

The tables below keep the audit-baseline mapping so the historical audit stays readable. The
[register](../../delivery/gap-register.md) is the only authority for current ID membership and
counts; this note keeps no tally of its own.

- **Retired parents.** Several parent IDs named below were later retired into children. At the
  current register these include SR-02, SR-03, SR-04, SR-05, SR-08 to SR-12, SR-14, SR-16, SR-19,
  SR-21 to SR-27, SR-29 to SR-31 and SR-34, E-04, E-06, E-17, E-19, E-27, E-36 and S-04, S-08, S-12,
  S-15, S-16, S-19. SR-28, SR-32 and SR-33 are also split into children, and E-40 is folded into
  E-17.1/.2 and E-18. A parent named in a table below is **historical**: read it as its register
  children. Where this note links a parent to a row, the link is lineage, not a statement that the
  parent is still an active ID. Look up the children in the register's ID index.
- **Resolved dispositions.** Four baseline "none evidenced" or UNKNOWN placements are now owned:
  WIRE-03 (R-17) to SR-30.5, WIRE-05 (R-27) to SR-36, ID-03 (R-22) to SR-37, and the live-only
  holds LAUNCH-01 (A-11) to SR-39, DBG-01 (A-13) to SR-38 (with SR-37 for the request side) and
  DSM-02 (DS-12) to SR-40. SR-36 to SR-40 are open outcomes, not accepted. The candidate names
  proposed earlier in this note are superseded by those IDs.
- **Historical parents.** SR-17 (retired into SR-17.1 to SR-17.28), E-28 (retired into E-28.1 to
  E-28.5) and E-31 (retired into E-31.1 and E-31.2) are retired parents. Rows citing them below
  carry lineage only; the children are defined in the [register](../../delivery/gap-register.md)
  (paragraphs "SR-17 (retired into 28)" and "E-28 (retired into five)", and the E-31.1 and E-31.2 rows).
- **Lineage versus proof.** Slice and test-file links (Annex A) are retained lineage. They are not
  proof on the current build, and nothing was run for this update.

## Purpose and rules

Links each of the 123 frozen inventory rows, through the gap register's 54 items, to the outcome IDs
the register already defines. Source for every mapping is the
[gap register](../../delivery/gap-register.md): the Items table (row membership), the
observable-outcome index (E-01..E-39 and S-01..S-22, each with an owning item) and the
success-result table (SR-01..SR-34 at the audit baseline, each with an owner item; since extended, see the section above). Inventory evidence itself is in the
[compatibility report](../../releases/adobe-compatibility-report.md) and
[spec 064](../064-adobe-parity-inventory/spec.md); it is linked, not re-audited.

- **Prefixes.** Inventory row IDs and outcome IDs share spellings. `S-12` alone is the inventory row
  (egress pair); `o/S-12` is the outcome unit (transport choice). `E-` and `SR-` are always outcome IDs.
- **Link is not a count.** One row may reach several IDs through its item; the 123 rows and 54
  items stay the only legacy counts. The link follows the item's owner column; where an outcome is
  owned by a different item than the row's, the item link is shown, not a direct row-to-outcome claim.
- **`none evidenced`** means the register assigned no E/S/SR outcome to that item at the audit
  baseline. No ID is invented; cells later resolved by the register show the current ID.
- Totals reconcile to the register: 54 items (16 IP, 27 IU, 4 MI, 7 IN), 123 rows.

## Priority 1: open or non-clean items (38 items, classes IU/MI/IN)

| Item | Class | Inventory rows | Outcome E/S (o/ = outcome S) | Success SR |
|---|---|---|---|---|
| CMD-02 | IU | C-02 | o/S-06 | SR-02 |
| CMD-04 | IU | C-04 | none evidenced | SR-06 |
| CMD-10 | IU | C-10 | none evidenced | SR-07 |
| CMD-11 | MI | C-11 | none evidenced | SR-08 |
| CMD-12 | IU | C-12, F-04 | none evidenced | SR-09 |
| MED-01 | IN | C-13, C-14, C-15, F-05, H-07, DS-24 | E-22, E-23, E-24, E-25, o/S-20 | SR-15, SR-16, SR-17, SR-24, SR-32 |
| PUSH-01 | IN | C-16 | E-26, E-27, E-28, E-29, o/S-10 | SR-18, SR-33 |
| CONV-01 | IN | C-17, H-08 | E-30, E-31, E-32, o/S-21 | SR-19, SR-34 |
| STRM-01 | IN | F-06 | none evidenced | SR-20 |
| CB-01 | IN | F-01 | E-15, E-16 | SR-21 |
| CB-02 | IN | F-02 | none evidenced | SR-22 |
| CB-03 | IN | F-03 | none evidenced | SR-23 |
| WIRE-02 | IU | R-02 | none evidenced | none evidenced |
| WIRE-03 | MI | R-17 | none evidenced | SR-30.5 (baseline: none evidenced) |
| WIRE-04 | IU | R-19 | none evidenced | none evidenced |
| WIRE-05 | IU | R-27 | none evidenced | SR-36 (baseline: none evidenced) |
| ID-03 | IU | R-22 | none evidenced | SR-37 (baseline: none evidenced) |
| PERS-01 | IU | A-08, H-04, S-04 | E-37, E-38, o/S-08, o/S-15, o/S-16, o/S-17 | SR-05, SR-29 |
| LAUNCH-01 | IU | A-11, S-10 | none evidenced | SR-39 (live-only, open; baseline: none evidenced) |
| DBG-01 | IU | A-13 | o/S-07 | SR-37 (request side), SR-38 (live session, open); baseline: none evidenced |
| ADV-01 | MI | A-12, DS-22 | E-33, E-34, o/S-18, o/S-19, o/S-22 | SR-31 |
| AUD-01 | IU | H-05, H-06 | o/S-02 | none evidenced |
| HND-01 | IU | H-09, H-10 | none evidenced | none evidenced |
| EVID-01 | IU | S-11, S-12, S-13 | none evidenced | none evidenced |
| DSA-01 | IU | DS-01, DS-02, DS-03, DS-04 | none evidenced | none evidenced |
| DST-01 | IU | DS-05, DS-06, DS-07, DS-08, DS-09 | none evidenced | none evidenced |
| DSM-01 | IU | DS-10, DS-11 | none evidenced | none evidenced |
| DSM-02 | IU | DS-12 | none evidenced | SR-40 (baseline: none evidenced) |
| DSP-01 | IU | DS-13, DS-14, DS-15, DS-16, DS-21, DS-23 | none evidenced | none evidenced |
| DSG-17 | IU | DS-17 | none evidenced | none evidenced |
| DSG-18 | IU | DS-18 | none evidenced | none evidenced |
| DSG-19 | IU | DS-19 | none evidenced | none evidenced |
| DSG-20 | IU | DS-20 | none evidenced | none evidenced |
| DSG-34 | MI | DS-34 | none evidenced | none evidenced |
| DSL-01 | IU | DS-25, DS-26, DS-27, DS-28, DS-31, DS-33 | none evidenced | none evidenced |
| DSE-01 | IU | DS-29 | none evidenced | none evidenced |
| DSE-04 | IU | DS-32, S-09 | none evidenced | none evidenced |
| DSE-05 | IU | DS-35 | none evidenced | none evidenced |

"none evidenced" in these columns is a column fact, not a gap: at the audit baseline 29 of 38 items
had no E/S owner and 24 no SR owner (six of those SR cells are now filled, above), but an absent
column does not mean missing behavior. The next section
classifies each such entry against its inventory criterion. Fold links the register itself records
(its SR-to-E/S pairing table) add: CMD-04 to o/S-01, CMD-10 to o/S-15..17, CMD-12 to o/S-08,
CMD-02 to o/S-06 (already shown), SR-22/SR-23 to E-35, SR-21 to E-15/E-16.

## Priority 1b: entries without a direct ID, classified

Classes: **covered** (an active ID elsewhere already holds the behavior), **evidence/placement**
(the row records proof state, a setting or an accepted difference; no distinct outcome is implied),
**candidate** (an observable stock behavior with no active ID found; a descriptive ID is proposed
in this note only, with no tally change and no decision on membership). Criterion text is the
compatibility report's, quoted in short.

| Entry | Inventory criterion (report) | Existing active ID elsewhere | Class |
|---|---|---|---|
| C-04 `applyResponse` | differential vs stock; view cache and first push match (064-28/29) | SR-06, o/S-01 | covered |
| C-10 `applyPropositions` | rendering, prehiding, click collection proven vs stock; notification-shaped push, default surface query and three smaller gaps carried | SR-07, o/S-15..17, SR-05.x, SR-29.4..6; the carried gaps are residuals of those rows | covered |
| C-11 `evaluateRulesets` | rig-only, not site-callable | SR-08; site-callability is open decision 4 | covered (decision separate) |
| R-02 interact vs collect | S10 collect bodies are SYNTHETIC vs stock | o/S-12.1 and o/S-12.3 hold the beacon/collect and interact endpoint choice; SR-04 holds body fields | covered; the gap is proof state (synthetic), tied to A-11 |
| R-17 client hints | "not collected, carried gap, no claim" | **SR-30.5** (opt-in `highEntropyUserAgentHints`, owner WIRE-03; register source `components/Context/`). Baseline classification: SR-30 as one unsplit row, hints UNKNOWN | now owned by SR-30.5; the baseline UNKNOWN is resolved. Parent SR-30 is retired into SR-30.1..8 |
| R-19 Accept-Language | browser-set; owner accepted S12 header differences | none needed | evidence/placement |
| R-27 `x-adobe-edge` | delivered to chamber, "not acted on (F2, carried)" | **SR-36** (`getIdentity().edge` exposes the extracted region; owners CMD-05 and WIRE-05). Baseline: none, stock behavior unstated | now owned by SR-36 (open); the baseline UNKNOWN is resolved by the register's pinned-source read |
| R-22 `adobeAepValidationToken` | request side synthetic (064-22) | o/S-07 covers only the persisted validation client ID; **SR-37** holds the request-side field (owner DBG-01, also ID-03) | now owned by SR-37 (open), separate from o/S-07 persistence; supersedes the baseline candidate `ASSURANCE-VALIDATION-TOKEN-PARAM` |
| H-05 / H-06 activation | consumed; cookie destinations dropped unless `kndctr_`; URL destinations tag pixel-not-bridged | o/S-02 (destination cookies), E-36.1 (failure) | cookie path covered; URL path see DS-12 |
| H-09 / H-10 | observed in corpus; Alloy ignores them | none | evidence/placement (no observable stock effect) |
| S-11, S-12, S-13 (inventory) | recordings and reference captures | n/a | evidence/placement |
| DS-01..04, 07..09, 11, 25..28, 31, 33, 35 | datastream settings recorded, mostly "no effect (C)", several not-claimed | DS-35 page-sent overrides: SR-04.5, SR-25.7 | evidence/placement (server-side settings; DS-35 covered) |
| DS-05, DS-06 Target on/off, token | decisions handle vanishes or returns after ~61 s | SR-05, o/S-08 hold decision delivery | covered; proof state recorded |
| DS-10, 13..16, 21, 23, 29, 32 | not-claimed or skipped windows; DS-29 FPID needs a first-party CNAME; DS-32 unauthenticated sendEvent fails as expected | DS-32: E-12 (non-success status) | evidence/placement; DS-32 covered by E-12 |
| DS-17, DS-18, DS-19, DS-20, DS-34 | gap, live-only, "outside v1.0 (D11)"; client side is `decisionScopes` / `personalization.surfaces` | SR-05 holds the client side | covered on the client side; server effect is placement only. The D11 label is not an acceptance. |
| DS-22, DS-24 | gap, incompatible client side | ADV-01 (SR-31, o/S-18/19/22), MED-01 | covered by those item IDs |

### Live-only rows: criterion and class

| Row | Exact criterion (report) | Active ID elsewhere | Class |
|---|---|---|---|
| A-11 / S-10 (inventory) | S10 set-consent and interact replay; the two collects SYNTHETIC; "Launch extension bridge is live-only" | set-consent: SR-12 (children), o/S-04; interact: SR-03/SR-04 (children); collects: o/S-12.1; Launch bridge: **SR-39** | replay parts covered; Launch bridge behavior is SR-39 (live-only, open), superseding the baseline candidate `LAUNCH-EXTENSION-BRIDGE-LIVE` |
| A-13 | request side with SYNTHETIC inputs; "Assurance session itself is live-only" | o/S-07 (client ID persisted); **SR-37** (request field); **SR-38** (live session) | request param SR-37 and live session SR-38 (live-only, open), superseding the baseline candidates `ASSURANCE-VALIDATION-TOKEN-PARAM` and `ASSURANCE-SESSION-LIVE` |
| DS-12 | Audience Manager URL destinations: no response change; "URL destinations do not leave the chamber (IMG tagged pixel-not-bridged)" | o/S-02 holds cookie destinations only; **SR-40** (URL destination image request distinct from a cookie destination) | SR-40 (source path confirmed in the register; synthetic proof and live confirmation open), superseding the baseline candidate `AUDIENCE-URL-DESTINATION-PIXEL` |

The earlier working names are superseded by the register IDs shown in each row. They are kept in
the rows only as baseline history; none is accepted.

### DBG-01 and o/S-07

Verified against the register: o/S-07 is "Assurance validation client ID persisted"
(`utils/request/createGetAssuranceValidationTokenParams.js:23`), owner DBG-01, proof RT. The
link is sound for DBG-01, and R-22 shares that source file. It covers persistence of the client ID
only, so it does not close A-13's request-parameter or live-session parts. Closure and authority
stay separate: this note links, it does not accept.

## Priority 2: the three live-only required rows

| Inventory row | Item | Outcome links | Evidence source and state | Unresolved |
|---|---|---|---|---|
| A-11 (Launch and aem-martech) | LAUNCH-01 (with S-10) | SR-39 (open) | Compatibility report row A-11: differential; two collect bodies are SYNTHETIC; Launch bridge live-only. Register: "Live-only, required, open"; test `test/adobe-069-03-martech.test.js` | Live grant (register open decision 6); SR-39 proof is live-only |
| A-13 (Debug) | DBG-01 | o/S-07 (persisted client ID); SR-37 (request field); SR-38 (live session, open) | Report row A-13: synthetic for the Assurance request side; Assurance session live-only | Live grant for SR-38; o/S-07 verified for DBG-01 (see below) |
| DS-12 (Audience Manager URL destinations) | DSM-02 | SR-40 (open) | Report row DS-12: recorded, no response change in 10 min; effect live-only | Synthetic proof, then live grant; no acceptance claimed |

DS-02 (DSA-01) is live-only but nonblocking per the register. Open decision 6 (a live grant for
LAUNCH-01, DBG-01 and DSM-02) is the single unresolved dependency shared by all three.

## Priority 3: retained acceptance, as the register states it

Only statements already in the register are repeated; no acceptance is added or claimed.

| Item(s) | Retained work named by the register | Residual or open link |
|---|---|---|
| CMD-04 | 064-26 (site-callable via `handle.command`); test `test/adobe-apply-response-queue.test.js` | shared-gap-2 |
| CMD-08 | 064-34 retry and generation residuals; 067-03 stale "in" cookie while consent pending | open residuals |
| PERS-01 | 064-32 (notification-shaped push does not deliver decisions) | open residual; browser-oracle failure on the 064-32 docs commit undiagnosed |
| STORE-01 | "064-35" consent-retry and storage slice | **Unfiled**: named only in bug 006 and the report; no slice file |
| HND-01 | 069-01 (`test/adobe-069-01-handle-results.test.js`) | shared-gap-1 |
| LAUNCH-01, DSE-05 | 069-03 (`test/adobe-069-03-martech.test.js`) | LAUNCH-01 live-only; DSE-05 shared-gap-5 |
| CB-01..CB-03 | none; 069-04 (Proxy trap-free rejection) is ready, unscheduled | shared-gap-3, design decision |
| Global | DONE and reused: 064-02..04, 064-15..34, 068-01..04, 045-01..03, 049-01..02, 069-01/02/03/05, bugs 001 and 004..008 | 064-01 and 064-05..14 abandoned |

The register does not map the global DONE list to individual rows beyond the lines above; further
row-level retained-acceptance links are not asserted here.

## Priority 4: remaining 16 clean items (class IP), mapped without a closure claim

| Item | Inventory rows | Outcome E/S | Success SR |
|---|---|---|---|
| CMD-01 | C-01 | E-01, E-02, E-03, E-05, E-06, E-07, E-08 | SR-01 |
| CMD-03 | C-03, S-01, S-02, S-03 | E-05 | SR-03 |
| CMD-05 | C-05, H-02, H-03, R-24, S-05, A-05 | E-10, E-20, E-21, E-39, o/S-03, o/S-13 | SR-10 |
| CMD-06 | C-06, R-21 | none evidenced | SR-11 |
| CMD-07 | C-07 | none evidenced | SR-14 |
| CMD-08 | C-08, R-23, S-06, A-06 | E-17, E-18, E-19, o/S-04 | SR-12, SR-27 |
| CMD-09 | C-09, R-20 | none evidenced | SR-13 |
| WIRE-01 | R-01, R-03 to R-16, R-18, R-26 | none evidenced | SR-04, SR-25 |
| NET-01 | A-01, A-02, S-00 | E-14, o/S-12, o/S-14 | none evidenced |
| RESP-01 | A-03 | none evidenced | none evidenced |
| ERR-01 | A-10, S-08 | E-04, E-11, E-12, E-13, E-36 | none evidenced |
| STORE-01 | A-04, H-01, R-25 | o/S-01, o/S-05, o/S-11 | SR-28 |
| CTX-01 | A-07 | none evidenced | SR-30 |
| LIFE-01 | A-09, S-07 | E-35, o/S-09 | SR-26 |
| DSE-02 | DS-36 | none evidenced | none evidenced |
| DSE-03 | DS-30 | none evidenced | none evidenced |

## Reconciliation and residuals

### Pinned source follow-up

- R-17 maps to SR-30.5. `components/Context/index.js` registers the opt-in context and
  `injectHighEntropyUserAgentHints.js:25-39` reads it where available.
- R-27 maps to SR-36. `core/injectCreateResponse.js:58-62` extracts edge information from
  `x-adobe-edge`; `components/Identity/createComponent.js:52-59,92-99` retains it and returns
  it in `getIdentity().edge`. This is separate from the identity namespaces in SR-10.
- R-22 and the synthetic part of A-13 map to SR-37. `utils/request/createGetAssuranceValidationTokenParams.js:28-41`
  constructs the outgoing query parameter from a page session identifier and a stored client ID.
  S-07 covers persistence only. The live Assurance session is separately SR-38.
- A-11's live Launch bridge is SR-39, separate from the existing replay checks.
- DS-12 maps to SR-40. `components/Audiences/injectProcessDestinations.js:40-58` dispatches URL
  destinations as images; S-02 covers cookies. No pixel or live vendor call was made for this check.

- Rows covered: every row of every item above appears once under its item (123 rows, 54 items).
- Where the register folds outcomes (for example SR-20 duplicates E-31/E-32 deliveries, SR-21
  duplicates E-15/E-16), this note links both IDs and does not apply or change the fold.
- Trace-only outcomes (E-08, E-09, E-38, S-11) are linked where an owner item lists them but are
  not observable candidates in the register's count.
- Annex A links retained acceptance history without treating it as current-build proof.

## Annex A: historical evidence audit (standalone; tables above unchanged)

Read-only. Source: slice files under [064](../064-adobe-parity-inventory/spec.md) and
[069](../069-airlock-martech-library/spec.md) at `7b1978f3`, their `status:` lines and acceptance
text, and test-file existence in the tree. Nothing was run, so no row below is proof on the current
build. Labels:

- **Lineage (L)**: a slice with `status: DONE` whose acceptance text covers the behavior. This is
  history, not acceptance of the outcome ID, and the slices are not reopened.
- **Artifact (T)**: the named test file exists at the base. "Not re-run" always applies. Tests marked
  *gated* run only with `AIRLOCK_REAL_CHROMIUM=1`.
- **Missing (X)**: no artifact located, or the artifact is inaccessible from this tree.
- The [register](../../delivery/gap-register.md) now contains SR-30.x, SR-35.x and SR-36–40
  (reconciliation point `f2ec50f5`; the register head is authoritative).
  Those IDs were not defined at the audit baseline; the annex links only the behavior supported
  by the named slice text, not all children added after the audit baseline.

### A1. Priority 3 items

| Item | Outcome IDs | L (slice, what its text covers) | T (not re-run) | X |
|---|---|---|---|---|
| CMD-04 | SR-06, o/S-01 | 064-26 host command entry; 064-28 view cache; 064-29 first-push parity; 064-32 first-push edge cases | `adobe-apply-response-queue`, `adobe-h1-host-command`, `adobe-b4-personalization` | 064-32 residual (notification-shaped push); no current-build proof |
| CMD-10 | SR-07, o/S-15..17 | 064-20, 064-23, 064-24, 064-25, 064-29 | `adobe-b4-personalization` | carried gaps in C-10 note; no run |
| CMD-08 | SR-12, SR-27, E-17..19, o/S-04 | 064-30 full Adobe consent object; 064-33 opt-out forward check; 064-34 registration overlap (SYNTHETIC responses, 0 captures); 068-01..04 | `alloy-adobe-consent`, `opt-out-consent-registration`, `adobe-064-34-consent-refusal-chromium` (*gated*) | 067-03 stale "in" cookie; "064-35" unfiled; 068 slice text not re-read here |
| STORE-01 | SR-28, o/S-01, o/S-05 | 064-27 storage grant (consent hash persists, `validation.clientId` generated once, two real-Chromium loads); 064-17 storage before-state replay | `adobe-storage-grant`, `eds-boot-alloy-storage-default`, `adobe-b1-replay` | "064-35" consent-retry and storage slice unfiled; o/S-11 is trace-only |
| PERS-01 | SR-05.x, SR-29.4..6, o/S-08, o/S-15..17, E-37 | 064-20 host DOM; 064-23 SPA view cache and decision scopes; 064-24 redirect and display notification; 064-25 interact notification; 064-32 | `adobe-b4-personalization`, `adobe-notification-delivery` | 064-32 residual; browser-oracle failure on the 064-32 docs commit undiagnosed (register) |
| HND-01 | none (H-09/H-10 are evidence-only per the crosswalk) | 069-01 handle results | `adobe-069-01-handle-results`, `adobe-069-01-handle-results-chromium` | fixture is referenced as `s10-base.js`; only `s10-base.json` exists, so the name in the slice does not resolve |
| LAUNCH-01 | SR-03, SR-12, o/S-04; SR-39 (open) | 064-21 martech launch; 069-03 library; 069-05 display flows | `adobe-b5-martech`, `adobe-069-03-martech`, `alloy-connector` | collect bodies SYNTHETIC; Launch bridge live-only; no live grant |
| DSE-05 | SR-04.5, SR-35.x | 069-03 per-event overrides (per the register) | `adobe-069-03-martech` | SR-35 children are not individually attested by this lineage |
| CB-01..03 | SR-21, SR-22, SR-23, E-15, E-16 | 064-19 acceptance 2: dispositioned as incompatible plus an `unsupported-callback` diagnostic. This is a disposition, not parity | `adobe-b3-commands` | 069-04 (`READY_FOR_IMPLEMENTATION`) has no implementation; no parity evidence exists |
| Global DONE list | n/a | 064-02..04 (datastream record, capture tooling and session), 064-15/16 (report, release check): infrastructure, no outcome proof | `adobe-capture-recorder`, `adobe-stock-wire-recorder`, `adobe-compat-report`, `adobe-release-check` | 064-01 and 064-05..14 abandoned: not used as lineage |

### A2. The 16 clean (IP) items

| Item | Outcome IDs | L | T (not re-run) | X |
|---|---|---|---|---|
| CMD-01 | SR-01, E-01..E-03, E-05..E-08 | 064-17 S1, S2, S5 compare clean | `adobe-b1-replay` | error branches are RT in the register: no retained slice names them |
| CMD-03 | SR-03, E-05 | 064-19 S3 to S7 compare clean | `adobe-b3-commands` | none located |
| CMD-05 | SR-10, E-10, E-20, E-21, E-39, o/S-03, o/S-13 | 064-19 rows 3 to 9 | `adobe-b3-commands` | decode-failure (E-39) not named in any slice text read |
| CMD-06, CMD-07, CMD-09 | SR-11, SR-14, SR-13 | 064-19 rows 3 to 9 | `adobe-b3-commands` | none located |
| CMD-08 | see A1 | see A1 | see A1 | see A1 |
| WIRE-01 | SR-04, SR-25 | 064-18 S0, S3, S6, S8, S11 request and transport shape through chamber dispatch | `adobe-b2-egress`, `egress-bridge-seam` | none located; SR-25.x sub-rows not individually named |
| NET-01 | E-14, o/S-12, o/S-14 | 064-18 (fetch init carried, `sendBeacon` routed or denied with diagnostic) | `adobe-b2-egress`, `egress-bridge-seam` | E-14 demdex retry and S-14 retry timer are RT with no named slice |
| RESP-01 | none evidenced | 064-18 acceptance 4 (unknown handle raises a visible error) | `adobe-b2-egress` | none located |
| ERR-01 | E-04, E-11..E-13, E-36 | 064-18 transport; error semantics not separately named in a slice | `adobe-b2-egress` | E-04.x validator sub-rows have no slice; E-13 resolved in register text only |
| CTX-01 | SR-30 (SR-30.1..4 default, SR-30.5 opt-in hints) | 064-17 acceptance 1: defaults `[web, device, environment, placeContext]` fed by real host values; a reduced list is a site opt-in | `adobe-b1-replay` | SR-30.5..8 not named in the slice; hints R-17 "not collected, carried gap" |
| LIFE-01 | SR-26, E-35, o/S-09 | 064-19 S7 page, link, SPA view clean; 064-20 link-click collection and `clickCollectionEnabled:false` | `adobe-b3-commands`, `adobe-b4-personalization` | SR-26.x config keys not individually named |
| DSE-02 | none evidenced (DS-36) | 064-18 acceptance 3 (edge domain kind honored); report DS-36 compared clean, first-party CNAME never recorded | `adobe-b2-egress` | first-party CNAME case unclaimed |
| DSE-03 | none evidenced (DS-30) | 064-18 acceptance 5 (default allowlist covers ID-sync destinations); report S9-05 replays through the chamber | `adobe-b2-egress` | none located |

### A3. What this audit leaves open

- No current-build proof is claimed. A test-file link is not a passing check; the proof queue is
  separate from the required-outcome count. E-14, S-14, E-39 and E-04.x have no named retained
  slice in this audit.
- 064-35 is unfiled. The 064-32 and 067-03 residuals remain open, and the 069-01 fixture name
  does not resolve. This annex does not amend those records.
- CB-01..03 have disposition lineage only. The contract remains open (the register's SR-21 to SR-23 children carry the current obligations), as do the required live
  checks for A-11 (SR-39), A-13 (SR-38) and DS-12 (SR-40).
