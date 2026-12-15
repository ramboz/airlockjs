// Spec 071-95 (SR-12.5): the order check on one arm's request timeline while `setConsent` is in flight and the arm booted with
// consent pending. `timeline` is [{ kind: "consent" | "interact" | "other", start, end }] in ms. Returns the violated clauses;
// an empty list means the interact left only after the set-consent response came back.
export function pendingHoldViolations(unordered, { minConsentMs = 0 } = {}) {
  const timeline = [...unordered].sort((a, b) => a.start - b.start);
  const out = [];
  // With two set-consent requests the clause is checked against the last one: the first only makes consent "in" so that suspend() has
// a state to leave, and the hold must come from the second set-consent being in flight.
  const consent = [...timeline].reverse().find((t) => t.kind === "consent");
  const interact = timeline.find((t) => t.kind === "interact");
  if (!consent) return ["no-set-consent-request"];
  if (!interact) return ["no-interact-request"];
  if (consent.end - consent.start < minConsentMs) out.push("consent-not-in-flight");
  if (interact.start < consent.end) out.push("interact-left-before-consent-response");
  if (timeline.findIndex((t) => t === interact) < timeline.findIndex((t) => t === consent)) out.push("interact-before-set-consent-in-wire-order");
  return out;
}
