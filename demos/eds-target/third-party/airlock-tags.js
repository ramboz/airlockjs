// Arm 4 of the f-4f comparison: the same tags the Launch container runs, run through Airlock connectors where one exists
// (GA4 gtag, Google Ads, the Meta pixel). The triggers mirror the Launch rules that fire those tags (page view, offer CTA,
// hero link, navigation, outbound, download, mailto/tel, form submit, scroll depth, engagement timers, errors). The
// heatmap recorder and the consent banner have no connector and run on the main thread, from the same modules and at the
// same moments, as in the Launch arm; they are not omitted. Opted in with ?tags=1 and never awaited by the page.
import { bootGa4Gtag, bootGoogleAds, bootMetaPixel } from '../../../adapters/eds/index.js';
import { ADS_CONVERSION_ID, GA4_MEASUREMENT_ID, META_PIXEL_ID, TAG_CONSENT } from './tag-config.js';
import { installHeatmap } from './heatmap-tag.js';
import { installConsentBanner } from './consent-banner-tag.js';

const closest = (e, selector) => (e.target && e.target.closest ? e.target.closest(selector) : null);

export async function startTags() {
  const common = { consent: TAG_CONSENT };
  const [ga4, ads, meta] = await Promise.all([
    bootGa4Gtag({ ...common, measurementId: GA4_MEASUREMENT_ID }),
    bootGoogleAds({ ...common, conversionId: ADS_CONVERSION_ID }),
    bootMetaPixel({ ...common, pixelId: META_PIXEL_ID }),
  ]);
  const gaEvent = (event, params) => ga4.push({ event, ...(params || {}) });
  const adsEvent = (event, params) => ads.push({ event, ...(params || {}) });
  const metaEvent = (event, params) => meta.push({ event, ...(params || {}) });

  // The consent banner and its page_view pair run once the DOM is parsed, like the Launch rules.
  if (!/(?:^|; )demo_cmp=/.test(document.cookie)) installConsentBanner();
  gaEvent('page_view', { page_title: document.title, page_location: location.href, page_referrer: document.referrer });
  adsEvent('page_view');
  metaEvent('page_view');
  const onLoad = () => installHeatmap();
  if (document.readyState === 'complete') onLoad(); else addEventListener('load', onLoad);

  document.addEventListener('click', (e) => {
    if (closest(e, 'main .offer a')) {
      gaEvent('select_promotion', { promotion_name: 'demo-xt-offer' });
      metaEvent('lead', { content_name: 'demo-xt-offer' });
    }
    if (closest(e, 'main .hero a')) {
      const h = document.querySelector('main .hero h1');
      gaEvent('select_content', { content_type: 'hero', item_id: (h && h.textContent) || '' });
    }
    const a = closest(e, 'a[href]');
    if (closest(e, 'header a, nav a')) gaEvent('click', { link_text: a && a.textContent });
    if (a && closest(e, 'a[href^="http"]') && a.hostname !== location.hostname) gaEvent('click', { outbound: true, link_url: a.href });
    if (a && /\.(pdf|zip|docx?|xlsx?)(\?|$)/i.test(a.href)) gaEvent('file_download', { file_name: a.pathname });
    if (closest(e, 'a[href^="mailto:"], a[href^="tel:"]')) gaEvent('contact');
  }, true);
  document.addEventListener('submit', (e) => {
    gaEvent('form_submit', { form_id: (e.target && e.target.id) || '(none)' });
    metaEvent('lead');
  }, true);

  const seen = new Set();
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const h = document.documentElement.scrollHeight - innerHeight;
      if (h <= 0) return;
      const pct = Math.round((scrollY / h) * 100);
      for (const depth of [25, 50, 75, 90]) {
        if (pct >= depth && !seen.has(depth)) { seen.add(depth); gaEvent('scroll', { percent_scrolled: depth, page_path: location.pathname }); }
      }
    });
  }, { passive: true });
  for (const ms of [10000, 30000]) {
    setTimeout(() => { if (document.visibilityState === 'visible') gaEvent('user_engagement', { engagement_time_msec: ms }); }, ms);
  }
  addEventListener('error', (e) => gaEvent('exception', { description: String(e.message).slice(0, 100), fatal: false }));
  return { ga4, ads, meta };
}
