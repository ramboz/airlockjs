---
status: DRAFT
skill:
use_cases: [UC-4]
---

# Spec 073: Alloy Advertising identity bridge

> Stub. Follow-up for the planned gap in owner decision OD-C57-6 (2026-12-17): the Advertising rows stay open and this spec will bridge vendor script and iframe loads. Rows: [acceptance map](../../delivery/acceptance-map.md). Decision: [lightweight decisions](../../decisions/lightweight-decisions.md). No slices yet.

## Overview

Stock Alloy's Advertising component collects identities by loading vendor scripts and an iframe from the page. The chamber has no DOM and no ambient loads, so none of this is bridged today. This spec will bridge it through the capability bridge.

## Rows covered (all `open`, unchanged)

- SR-31.1: ID5 identity collected only when `id5PartnerId` and `dspEnabled` are both set.
- SR-31.2: RAMP identity collected only when `rampIdJSPath` and `dspEnabled` are both set.
- SR-31.3: `advertiserSettings` normalized into the request's advertiser ID list. Added by coordinator analysis (the owner listed seven rows): stock's configure/`auto` path makes SurferID/hashed-IP iframe calls and a view-through ad-conversion request that no recording serves.
- E-33: Advertising identity failures are non-fatal.
- S-18: SurferID element appended to body.
- S-19.1: RampID script is loaded.
- S-19.2: ID5 script is loaded.
- S-22: identity wait timers (RampID, ID5, SurferID).

## Vendor surfaces

- SurferID and hashed-IP calls through `pixel.everesttech.net`.
- ID5 and RampID scripts loaded by the page.
- View-through ad-conversion request.

## Open questions

- Which loads can cross the airlock and under which capability?
- Where do the responses come from? Constructed responses are not granted, so each row needs a real recording first.
- Does a bridged load change the seal and consent rules (ADR-0039)?

## Slices

None yet.
