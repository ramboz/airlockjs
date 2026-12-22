/* Spec 072-08 f-4f: the same page as scripts-direct.js, with the Adobe Web SDK delivered the way most sites run it: through a
 * Launch (Tags) container loaded by an async script in the head (launch.html). The container configures the same Alloy, sets
 * the same consent and requests the same decision scopes; this page owns the reserved boxes and fills them from the response,
 * exactly like the other arms. The page does not wait for the container (async). */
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
import { RESERVE_CONFIG } from './demo-config.js';
window.__demo = { events: window.__earlyMarks || [], variant: 'launch' };
const rec = (name) => window.__demo.events.push({ name, t: performance.now() });

const HTML_ITEM = 'https://ns.adobe.com/personalization/html-content-item';
const PREHIDE_BACKSTOP_MS = 3000;

function decorateMain(main) {
  decorateIcons(main);
  decorateSections(main);
  decorateBlocks(main);
}

// Mirrors the Airlock reserve (adapters/eds/dom.js reserveSpace): min-height = max-height, clip, prehide, backstop.
function reserveBoxes() {
  const boxes = {};
  for (const { scope, selector, minHeight } of RESERVE_CONFIG.connectors[0].placements) {
    const el = document.querySelector(selector);
    if (!el) continue;
    el.style.minHeight = `${minHeight}px`;
    el.style.maxHeight = `${minHeight}px`;
    el.style.overflow = 'clip';
    el.style.visibility = 'hidden';
    const reveal = () => { el.style.visibility = 'visible'; };
    setTimeout(reveal, PREHIDE_BACKSTOP_MS);
    boxes[scope] = { el, reveal };
  }
  return boxes;
}

function fillBoxes(boxes, response) {
  for (const p of (response && response.propositions) || []) {
    const box = boxes[p.scope];
    const item = box && p.items.find((i) => i.schema === HTML_ITEM && i.data && typeof i.data.content === 'string');
    if (!item || box.el.hasAttribute('data-airlock-filled')) continue;
    box.el.innerHTML = item.data.content;
    // Same marker as the Airlock fill, so the offer block skips its control decoration identically.
    box.el.setAttribute('data-airlock-filled', '1');
    box.reveal();
  }
}

async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();
  const main = doc.querySelector('main');
  if (!main) return undefined;
  decorateMain(main);
  const boxes = reserveBoxes();
  rec('launch:reserve');
  // The container calls this when its personalization response arrives (or the page picks the response up if it came first).
  window.__demoFill = (response) => {
    fillBoxes(boxes, response);
    rec('launch:filled');
  };
  if (window.__launchResponse) window.__demoFill(window.__launchResponse);
  doc.body.classList.add('appear');
  rec('body:appear');
  await loadSection(main.querySelector('.section'), waitForFirstImage);
}

async function loadLazy(doc) {
  const main = doc.querySelector('main');
  await loadSections(main);
  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
}

function loadDelayed() {
  if (window.hlx.rum && window.hlx.rum.sampleRUM) window.hlx.rum.sampleRUM.enhance();
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
  // The container is async: finish once its eager response has been applied (or after a generous cap).
  await new Promise((resolve) => {
    const t0 = performance.now();
    const poll = () => (window.__launchResponse || performance.now() - t0 > 10000 ? resolve() : setTimeout(poll, 25));
    poll();
  });
  window.__demo.done = true;
}

loadPage();
