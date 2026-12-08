---
status: IN_PROGRESS
skill:
use_cases: [UC-2, UC-4, UC-11]
---

<!-- jig self-defining vocabulary (soft, forward-only): expand each acronym on first use and link the term to docs/memory/glossary.md (or jig's lexicon). See docs/workflow.md "Self-defining vocabulary". -->

# Spec 070: Adobe adopter demo value experiment

> Plan: [Alloy adopter value demo](../../releases/alloy-adopter-value-demo.md) (candidate). Order and owners: [delivery plan](../../delivery/alloy-delivery-plan.md). Builds on [spec 057](../057-adobe-adoption-release-qualification/spec.md) and [spec 069](../069-airlock-martech-library/spec.md).

## Overview

A 3 working day experiment that answers one question: does an adopter site get a better result through Airlock than through competent phased stock `aem-martech`? One supported journey runs in three equivalent arms with preregistered rules and real vendor confirmation, and a second session reproduces it. The output is a recommendation for the owner, not a release claim.

## Assumptions

- The existing lab ([report](../../releases/adobe-compatibility-report.md), Adobe-path measurement) used a synthetic offer and synthetic latency, with 0 ms TBT in both martech arms. It shows no TBT gain and some extra journey time. It is not a business win and not a whole-product failure. Read from the report, not re-run here.
- No numeric performance band is approved. The record reports differences only until the owner approves a band.
- The accepted `vendor-adobe` source differs from a private notification candidate. Nothing here relies on the candidate, and its measurements are not claimed for this branch.
- The supported demo journey does not need a separate bare-notification API form unless its own contract uses one. Not yet checked against the journey; the day 1 freeze must confirm it.
- Live or hosted access does not exist today. Controlled measurement can run offline. The genuine vendor confirmation (real owned Target offer, Analytics page event) needs applicable existing evidence or a new narrow owner grant. Without either, the demo is blocked, not deferred.

## Decomposition

Paths: 070-01 produces the three-arm record, 070-02 reproduces it independently and recommends.

## Slices

- [070-01 — Three-arm adopter journey](slice-01-three-arm-journey.md)
- [070-02 — Independent reproduction and recommendation](slice-02-reproduction-and-recommendation.md)
- [070-03 — Offline preflight runner (authoring only)](slice-03-offline-preflight-runner.md)

Record: [Day 1 freeze](day-1-freeze.md) (journey, access, baseline and measurement rules for 070-01).
