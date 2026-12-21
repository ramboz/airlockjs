/*
 * Copyright the Airlock contributors.
 * Licensed under the Apache License, Version 2.0 (the "License"); see ./martech.js for the license notice.
 */
// The Adobe 2.0 consent object, as its own tiny pure module so the early hub loader can build it without importing the library (spec 072-08 S6f f-1).
/** The Adobe 2.0 consent object `aem-martech`'s `updateUserConsent` builds. */
export function buildConsentObject(consent) {
  let marketingConfig;
  if (typeof consent.marketing === "boolean") {
    marketingConfig = { any: { val: consent.marketing ? "y" : "n" }, preferred: "email" };
  } else if (typeof consent.marketing === "object") {
    marketingConfig = {
      preferred: consent.marketing.preferred || "email",
      any: { val: (consent.marketing.email || consent.marketing.push || consent.marketing.sms) ? "y" : "n" },
      email: { val: consent.marketing.email ? "y" : "n" },
      push: { val: consent.marketing.push ? "y" : "n" },
      sms: { val: consent.marketing.sms ? "y" : "n" },
    };
  }
  return [{
    standard: "Adobe",
    version: "2.0",
    value: {
      collect: { val: consent.collect ? "y" : "n" },
      marketing: marketingConfig,
      personalize: { content: { val: consent.personalize ? "y" : "n" } },
      share: { val: consent.share ? "y" : "n" },
    },
  }];
}

/** Early `adobe-consent` ids (sent by the hub loader before core loads) live far above core's own counter, so an early outcome can never settle a core call. */
export const EARLY_CONSENT_ID_BASE = 1_000_000_000;
