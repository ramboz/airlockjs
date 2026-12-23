// 30 rules, grouped as a typical production container is: library-loaded setup, DOM-ready and window-loaded page-level tags,
// click and form rules, scroll-depth, timers, visibility, history, error and direct-call rules. Conditions are real
// predicates over data elements and the event; actions call the extensions. (Their intended counterpart in the Airlock arm is
// third-party/airlock-tags.js, which wires the same triggers to the connectors.)
import { dataLayer, tags, webSdk } from './extensions.js';

const marks = (name) => {
  // The page script may not have created window.__demo yet (the container is async); it adopts these marks when it does.
  const list = window.__demo && window.__demo.events ? window.__demo.events : (window.__earlyMarks ||= []);
  list.push({ name, t: performance.now() });
};
const link = (e) => (e.target && e.target.closest ? e.target.closest('a[href]') : null);
const sameSite = (a) => a.hostname === location.hostname;
export const consent = (kind) => ({ getVar }) => getVar(`consent.${kind}`) === 'granted';
const ga = (name, params) => () => tags.ga4.event(name, params);
const gaWith = (name, fn) => ({ getVar, event }) => tags.ga4.event(name, fn({ getVar, event }));
const dlPush = (fn) => ({ getVar, event }) => dataLayer.push(fn({ getVar, event }));
const scrollRule = (depth) => ({
  name: `Scroll depth ${depth}%`,
  event: { type: 'scroll-depth', filter: (e) => e.depth === depth },
  conditions: [consent('analytics')],
  actions: [gaWith('scroll', ({ getVar }) => ({ percent_scrolled: depth, page_path: getVar('page.path') })), dlPush(() => ({ event: 'scroll', depth }))],
});

export const rules = [
  // library loaded -----------------------------------------------------------------------------------------------
  { name: 'Core: initialise the data layer', event: { type: 'library-loaded' }, actions: [({ getVar }) => dataLayer.init(getVar)] },
  {
    name: 'Web SDK: configure, set consent and request personalization',
    event: { type: 'library-loaded' },
    actions: [async () => {
      await webSdk.configure();
      marks('launch:init');
      await webSdk.setConsent();
      const response = await webSdk.personalize();
      window.__launchResponse = response;
      if (window.__demoFill) window.__demoFill(response);
      marks('launch:eager');
    }],
  },
  { name: 'CMP: show the banner when no choice is stored', event: { type: 'library-loaded' }, conditions: [({ getVar }) => getVar('cookie.cmp') === 'unset'], actions: [() => tags.banner.load()] },
  // DOM ready ----------------------------------------------------------------------------------------------------
  {
    name: 'GA4: load and send page_view',
    event: { type: 'dom-ready' },
    conditions: [consent('analytics')],
    actions: [async ({ getVar }) => {
      await tags.ga4.load();
      tags.ga4.event('page_view', { page_title: getVar('page.title'), page_location: getVar('page.url'), page_referrer: getVar('page.referrer') });
    }],
  },
  {
    name: 'Google Ads: page_view conversion linker',
    event: { type: 'dom-ready' },
    conditions: [consent('advertising'), ({ getVar }) => getVar('page.pageType') !== 'checkout'],
    actions: [async () => { await tags.ga4.ready; tags.ads.event('page_view'); }],
  },
  {
    name: 'Meta: load pixel and send PageView',
    event: { type: 'dom-ready' },
    conditions: [consent('advertising')],
    actions: [async () => { await tags.meta.load(); tags.meta.track('PageView'); }],
  },
  { name: 'Data layer: page loaded', event: { type: 'dom-ready' }, actions: [dlPush(({ getVar }) => ({ event: 'page-loaded', page: { path: getVar('page.path'), title: getVar('page.title'), visits: getVar('storage.visitCount') } }))] },
  { name: 'Core: record UTM parameters', event: { type: 'dom-ready' }, conditions: [({ getVar }) => getVar('query.utm_source') !== '(none)'], actions: [({ getVar }) => { try { sessionStorage.setItem('demo_utm', JSON.stringify({ s: getVar('query.utm_source'), m: getVar('query.utm_medium'), c: getVar('query.utm_campaign') })); } catch (e) { /* storage blocked */ } }] },
  // window loaded ------------------------------------------------------------------------------------------------
  { name: 'Web SDK: page view (analytics)', event: { type: 'window-loaded' }, actions: [({ getVar }) => webSdk.pageView({ web: { webPageDetails: { name: getVar('dl.pageName'), URL: getVar('page.url') } } })] },
  { name: 'Heatmap: load recorder', event: { type: 'window-loaded' }, actions: [() => tags.heatmap.load()] },
  { name: 'Core: update visit counters', event: { type: 'window-loaded' }, actions: [({ getVar }) => { try { localStorage.setItem('demo_visits', getVar('storage.visitCount')); sessionStorage.setItem('demo_pages', getVar('storage.pageCount')); } catch (e) { /* storage blocked */ } }] },
  // clicks and forms ---------------------------------------------------------------------------------------------
  {
    name: 'Offer CTA click',
    event: { type: 'click', selector: 'main a.cta' },
    actions: [ga('select_promotion', { promotion_name: 'demo-xt-offer' }), () => tags.meta.track('Lead', { content_name: 'demo-xt-offer' }), dlPush(() => ({ event: 'offer-click' }))],
  },
  { name: 'Hero link click', event: { type: 'click', selector: 'main .hero a' }, actions: [gaWith('select_content', ({ getVar }) => ({ content_type: 'hero', item_id: getVar('page.heroHeading') }))] },
  { name: 'Navigation click', event: { type: 'click', selector: 'header a, nav a' }, conditions: [consent('analytics')], actions: [gaWith('click', ({ event }) => ({ link_text: (link(event) || {}).textContent }))] },
  { name: 'Outbound link click', event: { type: 'click', selector: 'a[href^="http"]' }, conditions: [({ event }) => { const a = link(event); return !!a && !sameSite(a); }], actions: [gaWith('click', ({ event }) => ({ outbound: true, link_url: link(event).href }))] },
  { name: 'File download click', event: { type: 'click', selector: 'a[href]' }, conditions: [({ event }) => /\.(pdf|zip|docx?|xlsx?)(\?|$)/i.test((link(event) || {}).href || '')], actions: [gaWith('file_download', ({ event }) => ({ file_name: link(event).pathname }))] },
  { name: 'mailto/tel click', event: { type: 'click', selector: 'a[href^="mailto:"], a[href^="tel:"]' }, actions: [ga('contact', {})] },
  { name: 'Button click to data layer', event: { type: 'click', selector: 'button, [role="button"]' }, actions: [dlPush(({ event }) => ({ event: 'button-click', label: (event.target.textContent || '').trim().slice(0, 40) }))] },
  { name: 'Form submit', event: { type: 'submit' }, conditions: [consent('analytics')], actions: [gaWith('form_submit', ({ event }) => ({ form_id: event.target.id || '(none)' })), () => tags.meta.track('Lead', {})] },
  // scroll depth -------------------------------------------------------------------------------------------------
  scrollRule(25), scrollRule(50), scrollRule(75), scrollRule(90),
  // timers and visibility ----------------------------------------------------------------------------------------
  { name: 'Engaged 10s', event: { type: 'timer', ms: 10000 }, conditions: [consent('analytics'), () => document.visibilityState === 'visible'], actions: [ga('user_engagement', { engagement_time_msec: 10000 })] },
  { name: 'Engaged 30s', event: { type: 'timer', ms: 30000 }, conditions: [consent('analytics'), () => document.visibilityState === 'visible'], actions: [ga('user_engagement', { engagement_time_msec: 30000 })] },
  { name: 'Page hidden', event: { type: 'visibility-hidden' }, actions: [dlPush(() => ({ event: 'page-hidden' }))] },
  // history, errors and direct calls -----------------------------------------------------------------------------
  { name: 'SPA route change', event: { type: 'history-change' }, actions: [({ getVar }) => { webSdk.pageView({ web: { webPageDetails: { URL: getVar('page.url') } } }); tags.ga4.event('page_view', { page_location: getVar('page.url') }); tags.meta.track('PageView'); }] },
  { name: 'JS error', event: { type: 'error' }, conditions: [consent('analytics')], actions: [gaWith('exception', ({ event }) => ({ description: String(event.message).slice(0, 100), fatal: false }))] },
  { name: 'Direct call: lead', event: { type: 'direct-call', filter: (e) => e.name === 'lead' }, actions: [ga('generate_lead', {}), () => tags.meta.track('Lead', {})] },
  { name: 'Direct call: view-offer', event: { type: 'direct-call', filter: (e) => e.name === 'view-offer' }, actions: [dlPush(() => ({ event: 'view-offer' }))] },
];
