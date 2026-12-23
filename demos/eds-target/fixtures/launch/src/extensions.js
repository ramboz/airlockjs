// The extensions a typical container carries: the Adobe Experience Platform Web SDK extension (the pinned Alloy and the same
// configuration and decision scopes as the other arms), the Adobe Client Data Layer, and custom-code tags for GA4, Google
// Ads, a Meta pixel, a heatmap recorder and a consent banner. Vendors that ship a script are loaded from the stub hosts
// the way a container's tag templates load them.
import { WEB_SDK_CONFIG, DEMO_CONSENT, MARTECH_CONFIG } from '../../../scripts/demo-config.js';
import { ADS_CONVERSION_ID, BING_TAG_ID, GA4_MEASUREMENT_ID, HOSTS, LINKEDIN_CONVERSION_ID, LINKEDIN_PARTNER_ID, META_PIXEL_ID, TAG_CONSENT } from '../../../third-party/tag-config.js';
import { installChat, installVideo } from '../../../third-party/script-tags.js';
import { installHeatmap } from '../../../third-party/heatmap-tag.js';
import { installConsentBanner } from '../../../third-party/consent-banner-tag.js';

const loadScript = (src) => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  s.onload = resolve;
  s.onerror = reject;
  document.head.appendChild(s);
});

let configured;

export const webSdk = {
  // "Configure" action: same configuration the other arms use (a launch extension adds its own onBeforeEventSend).
  configure() {
    if (configured) return configured;
    configured = window.alloy('configure', {
      context: ['web', 'device', 'environment'],
      ...WEB_SDK_CONFIG,
      onBeforeEventSend: (payload) => {
        payload.data ||= {};
        payload.data.__adobe ||= {};
        if (!Object.keys(payload.data.__adobe.target || {}).length) delete payload.data.__adobe.target;
        if (!Object.keys(payload.data.__adobe.analytics || {}).length) delete payload.data.__adobe.analytics;
        if (!Object.keys(payload.data.__adobe).length) delete payload.data.__adobe;
        if (!Object.keys(payload.data).length) delete payload.data;
        return true;
      },
    });
    return configured;
  },
  // "Set consent" action: Adobe Standard 2.0, from the same preset state as the other arms.
  async setConsent() {
    await webSdk.configure();
    return window.alloy('setConsent', {
      consent: [{
        standard: 'Adobe',
        version: '2.0',
        value: {
          collect: { val: DEMO_CONSENT.collect ? 'y' : 'n' },
          marketing: { any: { val: DEMO_CONSENT.marketing ? 'y' : 'n' }, preferred: 'email' },
          personalize: { content: { val: DEMO_CONSENT.personalize ? 'y' : 'n' } },
          share: { val: DEMO_CONSENT.share ? 'y' : 'n' },
        },
      }],
    });
  },
  // "Send event" action with personalization: one interact that carries the decision scopes.
  async sendEvent(options) {
    await webSdk.configure();
    return window.alloy('sendEvent', options);
  },
  personalize() {
    return webSdk.sendEvent({ renderDecisions: true, decisionScopes: ['__view__', ...MARTECH_CONFIG.decisionScopes] });
  },
  pageView(xdm = {}) {
    return webSdk.sendEvent({ xdm: { eventType: 'web.webpagedetails.pageViews', ...xdm } });
  },
};

export const dataLayer = {
  init(getVar) {
    window.adobeDataLayer = window.adobeDataLayer || [];
    window.adobeDataLayer.push({ page: { name: getVar('dl.pageName'), type: getVar('page.pageType'), language: getVar('page.language') } });
  },
  push(entry) { (window.adobeDataLayer = window.adobeDataLayer || []).push(entry); },
};

const granted = (k) => TAG_CONSENT[k] === 'granted';

export const tags = {
  ga4: {
    ready: Promise.resolve(),
    load() {
      if (!granted('analytics_storage')) return this.ready;
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag() { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('consent', 'default', TAG_CONSENT);
      window.gtag('config', GA4_MEASUREMENT_ID, { send_page_view: false });
      if (granted('ad_storage')) window.gtag('config', ADS_CONVERSION_ID);
      this.ready = loadScript(`${HOSTS.gtag}/gtag.js?id=${GA4_MEASUREMENT_ID}`);
      return this.ready;
    },
    // send_to keeps a GA4 event on the GA4 stream: without it gtag sends the event to every configured id, including the Ads one.
    event(name, params) { if (window.gtag && granted('analytics_storage')) window.gtag('event', name, { send_to: GA4_MEASUREMENT_ID, ...(params || {}) }); },
  },
  ads: {
    event(name, params) { if (window.gtag && granted('ad_storage')) window.gtag('event', name, { send_to: ADS_CONVERSION_ID, ...(params || {}) }); },
  },
  meta: {
    async load() {
      if (!granted('ad_storage')) return;
      const n = window.fbq = function fbq() { (n.queue = n.queue || []).push(arguments); };
      window.fbq('init', META_PIXEL_ID);
      await loadScript(`${HOSTS.fbevents}/fbevents.js`);
    },
    track(name, params) { if (window.fbq && granted('ad_storage')) window.fbq('track', name, params || {}); },
  },
  linkedin: {
    async load() {
      if (!granted('ad_storage')) return;
      window._linkedin_data_partner_ids = [LINKEDIN_PARTNER_ID];
      window.lintrk = function lintrk(...a) { (window.lintrk.q = window.lintrk.q || []).push(a); };
      await loadScript(`${HOSTS.linkedin}/li.lms-analytics/insight.min.js`);
    },
    lead() { if (window.lintrk && granted('ad_storage')) window.lintrk('track', { conversion_id: LINKEDIN_CONVERSION_ID }); },
  },
  bing: {
    async load() {
      if (!granted('ad_storage')) return;
      window.uetq = window.uetq || [];
      window.uetq.push({ ti: BING_TAG_ID });
      await loadScript(`${HOSTS.bing}/bat.js`);
    },
    lead() { if (window.uetq && granted('ad_storage')) window.uetq.push('event', 'lead', {}); },
  },
  chat: { load: () => installChat() },
  video: { load: () => installVideo() },
  heatmap: { load: () => installHeatmap() },
  banner: { load: () => installConsentBanner() },
};
