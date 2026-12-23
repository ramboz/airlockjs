// Filler for the larger container tiers. A production container is mostly housekeeping that no connector replaces: data elements that read
// the URL, cookies, storage and the DOM, and rules that keep counters, push data-layer entries and run custom code. They are generated
// from a seed so the tiers are reproducible, and every action does small, plausible work (reads, JSON, storage, a data-layer push).
// They send no tag events, so the Launch and Airlock arms fire the same vendor traffic; Airlock replaces tag firing, not this logic.
import { rng } from '../../vendor-gen/gen.mjs';

const q = (n) => new URLSearchParams(location.search).get(n);
const cookie = (n) => { const m = document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`)); return m ? decodeURIComponent(m[1]) : undefined; };
const store = (area, k) => { try { return window[area].getItem(k); } catch (e) { return undefined; } };
const SELECTORS = ['footer a', '.card a', 'nav button', 'main .columns a', 'main h2', '[data-track]', 'form input', 'main .tabs button', 'main picture img'];
const EVENTS = ['dom-ready', 'window-loaded', 'click', 'click', 'scroll-depth', 'visibility-hidden'];

export function fillerDataElements(count, seed) {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const key = `f${i}_${Math.floor(r() * 1e6).toString(36)}`;
    const kind = i % 6;
    const name = `fill.${key}`;
    if (kind === 0) return { name, resolve: () => q(`p_${key}`), default: '(none)' };
    if (kind === 1) return { name, resolve: () => cookie(`c_${key}`), default: '' };
    if (kind === 2) return { name, resolve: () => store('localStorage', `s_${key}`), default: '0', cache: 'session' };
    if (kind === 3) return { name, resolve: () => String(document.querySelectorAll(SELECTORS[i % SELECTORS.length]).length), cache: 'session' };
    if (kind === 4) return { name, resolve: ({ getVar }) => `${getVar('page.pageType')}:${getVar('page.language')}:${i}`, cache: 'session' };
    return { name, resolve: () => (document.querySelector(`meta[name="m_${key}"]`) || {}).content, default: '' };
  });
}

export function fillerRules(count, seed, deNames) {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const type = EVENTS[Math.floor(r() * EVENTS.length)];
    const de = deNames[Math.floor(r() * deNames.length)];
    const de2 = deNames[Math.floor(r() * deNames.length)];
    const rule = { name: `Filler ${i}: ${type}`, event: { type }, conditions: [], actions: [] };
    if (type === 'click') rule.event.selector = i % 5 === 0 ? 'main a.cta' : SELECTORS[Math.floor(r() * SELECTORS.length)];
    if (type === 'scroll-depth') { const d = [25, 50, 75, 90][i % 4]; rule.event.filter = (e) => e.depth === d; }
    if (i % 3 === 0) rule.conditions.push(({ getVar }) => getVar(de) !== undefined);
    const kind = i % 4;
    if (kind === 0) rule.actions.push(({ getVar }) => { (window.adobeDataLayer = window.adobeDataLayer || []).push({ event: `filler-${i}`, v: getVar(de), w: getVar(de2) }); });
    else if (kind === 1) rule.actions.push(({ getVar }) => { try { sessionStorage.setItem(`filler_${i}`, JSON.stringify({ a: getVar(de), t: Date.now() })); } catch (e) { /* storage blocked */ } });
    else if (kind === 2) rule.actions.push(({ getVar }) => { const o = { a: getVar(de), b: getVar(de2) }; window.__fillerState = { ...(window.__fillerState || {}), [`k${i}`]: JSON.stringify(o).length }; });
    else rule.actions.push(({ getVar }) => { window.dispatchEvent(new CustomEvent('filler', { detail: { i, v: getVar(de) } })); });
    return rule;
  });
}
