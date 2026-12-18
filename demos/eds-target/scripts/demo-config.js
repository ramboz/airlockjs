// Placeholder configuration for the spec 072 demo. Nothing here is a real Adobe identifier: the org, datastream and
// report-suite values are obvious placeholders and the test refuses anything shaped like a real one. A live run
// (slice 072-05, owner-gated) supplies real values outside the repo.
export const HERO_SCOPE = 'demo-hero';
export const XT_SCOPE = 'demo-xt-offer';

export const WEB_SDK_CONFIG = {
  orgId: 'DEMOPLACEHOLDER000000000@AdobeOrg',
  datastreamId: '00000000-0000-0000-0000-000000000000',
  edgeDomain: 'edge.adobedc.net',
  defaultConsent: 'pending',
  debugEnabled: false,
  thirdPartyCookiesEnabled: false,
  targetMigrationEnabled: false,
  clickCollectionEnabled: false,
  autoCollectPropositionInteractions: { AJO: 'never', TGT: 'never' },
};

export const MARTECH_CONFIG = {
  analytics: true,
  personalization: true,
  trackPageView: true,
  dataLayer: true,
  includeDataLayerState: false,
  performanceOptimized: true,
  decisionScopes: [HERO_SCOPE, XT_SCOPE],
  launchUrls: [],
};

// Where the built Airlock files are served from (see README: `npm run build`).
export const AIRLOCK_URLS = {
  bundleUrl: '/scripts/airlock/alloy.min.js',
  workerUrl: '/scripts/airlock/alloy-chamber.worker.js',
};

// The hero box is reserved before paint (spec 033-03 / 072-02) so the A/B hero swaps without layout shift. The XT
// offer box is reserved too (072-05): real form-based Target delivers its offer as an html-content-item under the
// named scope, and the library renders html-content only on a reserved scope. minHeight fits the control offer, so a
// visitor outside the audience sees it unclipped once the prehide backstop reveals the box.
export const RESERVE_CONFIG = {
  connectors: [{
    type: 'alloy',
    placements: [
      { scope: HERO_SCOPE, selector: 'main .hero', minHeight: 320 },
      { scope: XT_SCOPE, selector: 'main .offer', minHeight: 240 },
    ],
  }],
};

// The demo has no consent banner; it stands in for a site whose visitor already accepted.
export const DEMO_CONSENT = {
  collect: true, marketing: false, personalize: true, share: false,
};
