// Shared third-party tag configuration for the 072-08 f-4f four-arm comparison. Both the hand-built Launch container
// (fixtures/launch/src) and the Airlock arm (third-party/airlock-tags.js) import it, so the two arms are configured
// from one place. Every identifier is an obvious placeholder; every host is answered by the local stub (perf-072.mjs).
export const GA4_MEASUREMENT_ID = 'G-DEMOPLACEHOLDER';
export const ADS_CONVERSION_ID = 'AW-000000000';
export const META_PIXEL_ID = '000000000000000';
// Placeholders equal to the connectors' own synthetic defaults, so the Launch and Airlock arms send the same ids.
export const LINKEDIN_PARTNER_ID = '0000000';
export const LINKEDIN_CONVERSION_ID = '00000000';
export const BING_TAG_ID = '00000000';

export const HOSTS = {
  launch: 'https://assets.adobedtm.com',
  gtag: 'https://www.googletagmanager.com',
  ga: 'https://www.google-analytics.com',
  ads: 'https://www.google.com',
  fbevents: 'https://connect.facebook.net',
  fb: 'https://www.facebook.com',
  heatmap: 'https://static.heatmap-demo.example',
  cmp: 'https://cmp.consent-demo.example',
  linkedin: 'https://snap.licdn.com',
  bing: 'https://bat.bing.com',
  chat: 'https://widget.chat-demo.example',
  video: 'https://analytics.video-demo.example',
};

// One consent state for the tag vendors, the same in every arm: the visitor accepted analytics and advertising.
// (Adobe's own consent stays DEMO_CONSENT from demo-config.js, unchanged across arms.)
export const TAG_CONSENT = {
  analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted',
};

export const CMP_COOKIE = 'demo_cmp';

// Container tiers (f-4g). Each tier lists the tags it carries; the Airlock arm (airlock-tags.js, ?tier=) and the Launch container
// (fixtures/launch/src/tiers.js) read the same list so both arms run the same tags. `connector` tags go through Airlock connectors
// in the Airlock arm; the others run on the main thread in both arms.
export const TIER_TAGS = {
  S: ['ga4', 'ads', 'meta', 'heatmap', 'banner'],
  M: ['ga4', 'ads', 'meta', 'heatmap', 'banner', 'linkedin', 'bing', 'chat'],
  L: ['ga4', 'ads', 'meta', 'heatmap', 'banner', 'linkedin', 'bing', 'chat', 'video'],
};
export const tierOf = (v) => (TIER_TAGS[v] ? v : 'S');
