---
adr: 0067
pass: frame-critique
verdict: needs-changes
reviewer: jig:reviewer (Claude Opus 5.5)
reviewed_at: 2026-12-08T17:28:59Z
prompt_source: review.py frame-critique docs/decisions/adr-0067-shared-gap-placement-and-delivery-boundary.md
---

VERDICT: needs-changes

REASONING:
The ADR's main weak point is its own assumption that one accountable owner, with explicit per-layer work, is enough to keep a cross-layer fix moving. The ADR says work in `core/` or the shared host is held until it is "separately authorized and landed", but nobody is named to give that authorization. The accepted precedent, 068-03, only moved because the coordinator directed it ("landing it on `main` first is coordinator direction"). The ADR, though, limits the coordinator to reviewing contracts and sequencing, and the plan says a dependency outside `vendor-adobe` is "not permission". I checked ADR-0064, 068-03 and the delivery plan, and none of them names who authorizes this. The fix is small: name who authorizes, or state that it is the coordinator, and add a kill criterion for waiting on authorization.

SPECIFIC ISSUES:
- docs/decisions/adr-0067-shared-gap-placement-and-delivery-boundary.md:42 (with :65–:69 and delivery plan :59) — **Premise:** once a row records the dependency's owner, paths, contract, landing branch and order, the fix keeps moving. **Attack:** the placement rule sends every shared-neutral fix to `core/` or the shared wrapped-SDK host, which are vendor-neutral and land on `main`. So for parity lanes on `vendor-adobe`, a cross-branch dependency will be the usual case, not a rare one. 068-03/064-33 is the concrete example. The vendor-neutral host check had to land on `main` first. It could not get an end-to-end proof there, because on `main` the Alloy endpoint ceiling (the allowed endpoints) does not include set-consent (068-03 AC4). That proof went to 064-33 on `vendor-adobe`. All of this only went ahead because the coordinator stepped outside the role this ADR now gives it. Under ADR-0067, a row like that can record everything correctly and still wait forever for an authorization no one owns. None of the three kill criteria fire: the branch and order are recorded, the placement is already made, and no work is duplicated. **Cost:** closure lanes stall on exactly the shared-neutral gaps the ADR most wants fixed once, and the stall is invisible. The one end-to-end check stays blocked, and the register shows "held" with no one responsible for clearing it.
