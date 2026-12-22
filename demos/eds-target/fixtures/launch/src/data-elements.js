// 27 data elements, the usual spread: page and URL values, query parameters, cookies, storage, DOM reads, device values,
// time, a data-layer read, and consent state.
import { CMP_COOKIE, TAG_CONSENT } from '../../../third-party/tag-config.js';

const q = (n) => new URLSearchParams(location.search).get(n);
const cookie = (n) => { const m = document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`)); return m ? decodeURIComponent(m[1]) : undefined; };
const meta = (n) => { const el = document.querySelector(`meta[name="${n}"]`); return el ? el.content : undefined; };
const store = (area, k) => { try { return window[area].getItem(k); } catch (e) { return undefined; } };

export const dataElements = [
  { name: 'page.url', resolve: () => location.href },
  { name: 'page.path', resolve: () => location.pathname },
  { name: 'page.hostname', resolve: () => location.hostname, cache: 'session' },
  { name: 'page.title', resolve: () => document.title, default: '(untitled)' },
  { name: 'page.referrer', resolve: () => document.referrer, default: 'direct' },
  { name: 'page.language', resolve: () => document.documentElement.lang || navigator.language, cache: 'session' },
  { name: 'page.canonical', resolve: () => (document.querySelector('link[rel="canonical"]') || {}).href },
  { name: 'page.description', resolve: () => meta('description'), default: '' },
  { name: 'page.heroHeading', resolve: () => (document.querySelector('main .hero h1') || {}).textContent, transform: (v) => (v ? v.trim().slice(0, 120) : v) },
  { name: 'page.pageType', resolve: ({ getVar }) => (getVar('page.path') === '/' || /index\.html$/.test(getVar('page.path')) ? 'home' : 'content') },
  { name: 'query.utm_source', resolve: () => q('utm_source'), default: '(none)' },
  { name: 'query.utm_medium', resolve: () => q('utm_medium'), default: '(none)' },
  { name: 'query.utm_campaign', resolve: () => q('utm_campaign'), default: '(none)' },
  { name: 'query.audience', resolve: () => q('audience'), default: 'default' },
  { name: 'cookie.cmp', resolve: () => cookie(CMP_COOKIE), default: 'unset' },
  { name: 'cookie.ga', resolve: () => (cookie('_ga') || '').replace(/^GA\d\.\d\./, ''), default: '' },
  { name: 'storage.visitCount', resolve: () => String((Number(store('localStorage', 'demo_visits')) || 0) + 1), cache: 'session' },
  { name: 'storage.pageCount', resolve: () => String((Number(store('sessionStorage', 'demo_pages')) || 0) + 1), cache: 'session' },
  { name: 'device.viewport', resolve: () => `${innerWidth}x${innerHeight}` },
  { name: 'device.screen', resolve: () => `${screen.width}x${screen.height}`, cache: 'session' },
  { name: 'device.pixelRatio', resolve: () => String(devicePixelRatio), cache: 'session' },
  { name: 'device.connection', resolve: () => (navigator.connection || {}).effectiveType, default: 'unknown', cache: 'session' },
  { name: 'time.localHour', resolve: () => new Date().getHours() },
  { name: 'time.iso', resolve: () => new Date().toISOString() },
  { name: 'dl.pageName', resolve: () => ((window.adobeDataLayer && window.adobeDataLayer.getState && window.adobeDataLayer.getState('page')) || {}).name, default: 'demo-home' },
  { name: 'consent.analytics', resolve: () => TAG_CONSENT.analytics_storage, cache: 'session' },
  { name: 'consent.advertising', resolve: () => TAG_CONSENT.ad_storage, cache: 'session' },
];
