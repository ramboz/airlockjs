/* aem-boilerplate scripts.js (same template as probes/eds-testbed @ d75bfd2), wired for the aem-martech-style
 * calls served by the Airlock martech library: initMartech + martechEager in loadEager, martechLazy in loadLazy,
 * martechDelayed in loadDelayed. Alloy runs in the chamber, off the main thread. */
import {
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
} from './aem.js';
import {
  AIRLOCK_URLS,
  DEMO_CONSENT,
  MARTECH_CONFIG,
  RESERVE_CONFIG,
  WEB_SDK_CONFIG,
} from './demo-config.js';

// The page CSP requires Trusted Types; as in the testbed, a pass-through default policy stands in for a site's own.
if (window.trustedTypes && window.trustedTypes.createPolicy) {
  window.trustedTypes.createPolicy('default', {
    createHTML: (input) => input,
    createScriptURL: (input) => input,
    createScript: (input) => input,
  });
}

window.__demo = { events: [] };
const rec = (name) => window.__demo.events.push({ name, t: performance.now() });

function decorateMain(main) {
  decorateIcons(main);
  decorateSections(main);
  decorateBlocks(main);
}

// Spec 072-08: only the lean loader and the reserve module are awaited before the reveal (the Airlock JS awaited before the reveal,
// measured by rig/critical-path-budget.mjs). The loader fetches the full library as one extra request in parallel; the
// init, consent and eager calls are queued behind it and replayed in order, and the prehidden hero fills when they settle.
async function loadMartechEager() {
  const [{ reservePersonalization }, martech] = await Promise.all([
    import(`${window.hlx.codeBasePath}/scripts/airlock/reserve-personalization.js`),
    import(`${window.hlx.codeBasePath}/scripts/airlock/martech.js`),
  ]);
  // Synchronous: sizes and prehides the hero box before the first paint; the handles go to initMartech.
  const { reservedPlacements } = reservePersonalization(RESERVE_CONFIG);
  rec('airlock:reserve');
  const ready = (async () => {
    await martech.initMartech(WEB_SDK_CONFIG, {
      ...MARTECH_CONFIG,
      // ?hubSession=1 opts in to the ADR-0075 hub session (default off; the hub path has no render applier until S7, so the hero is not personalized there).
      airlock: { ...AIRLOCK_URLS, reservedPlacements, ...(new URLSearchParams(location.search).get('hubSession') === '1' ? { hubSession: true } : {}) },
    });
    rec('airlock:init');
    await martech.updateUserConsent(DEMO_CONSENT);
    await martech.martechEager();
    rec('airlock:eager');
  })();
  ready.catch(() => {});
  return { martech, ready };
}

// OpTel variant (spec 072-04): airlock bootHelixRum by default, stock sampleRUM with ?rum=stock. Its own try:
// a RUM failure never touches the page or martech.
async function bootOptel() {
  if (window.__demoRumVariant !== 'airlock') return;
  try {
    const { bootHelixRum } = await import(`${window.hlx.codeBasePath}/scripts/airlock/eds.js`);
    window.__demo.rum = bootHelixRum();
    rec('airlock:rum');
  } catch (e) {
    window.__demo.rumFailed = String(e);
    console.warn('airlock RUM boot failed (page unaffected):', e);
  }
}

async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();
  const main = doc.querySelector('main');
  if (!main) return undefined;
  decorateMain(main);
  bootOptel();
  let martech;
  try {
    martech = await loadMartechEager();
    window.__demo.martech = martech.martech;
  } catch (e) {
    window.__demo.martechFailed = String(e);
    console.warn('martech failed (page unaffected):', e);
  }
  doc.body.classList.add('appear');
  rec('body:appear');
  await loadSection(main.querySelector('.section'), waitForFirstImage);
  return martech;
}

async function loadLazy(doc, martech) {
  const main = doc.querySelector('main');
  await loadSections(main);
  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  if (martech) {
    try {
      await martech.ready;
      await martech.martech.martechLazy();
      rec('airlock:lazy');
    } catch (e) {
      window.__demo.martechFailed = String(e);
    }
  }
}

function loadDelayed(martech) {
  // Stock variant: the boilerplate loads the RUM enhancer here (airlock does not load it; see README).
  if (window.__demoRumVariant === 'stock' && window.hlx.rum && window.hlx.rum.sampleRUM) {
    window.hlx.rum.sampleRUM.enhance();
  }
  if (martech) setTimeout(() => Promise.resolve(martech.martech.martechDelayed()).catch((e) => console.warn('martechDelayed failed (page unaffected):', e)), 3000);
}

// ?tags=1 (spec 072-08 f-4f): the third-party tags the Launch arm runs, through the Airlock connectors. A separate dynamic import,
// started in parallel with the lazy phase and never awaited, so it is not part of the Airlock JS awaited before the reveal.
function startTags() {
  // Offline perf harness and local dev only: a hosted page must never load the vendor tag scripts.
  if (!['airlock-perf.test', 'localhost', '127.0.0.1'].includes(location.hostname)) return;
  if (new URLSearchParams(location.search).get('tags') !== '1') return;
  import(`${window.hlx.codeBasePath}/scripts/airlock/airlock-tags.js`)
    .then((m) => m.startTags(new URLSearchParams(location.search).get('tier')))
    .then(() => rec('airlock:tags'))
    .catch((e) => { window.__demo.tagsFailed = String(e); console.warn('tags failed (page unaffected):', e); });
}

async function loadPage() {
  const martech = await loadEager(document);
  startTags();
  await loadLazy(document, martech);
  loadDelayed(martech);
  window.__demo.done = true;
}

loadPage();
