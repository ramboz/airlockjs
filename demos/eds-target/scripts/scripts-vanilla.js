/* Spec 072-08 f-4f: the reference arm. The same page as the other arms with no martech and no tags at all: no personalization
 * request, no reserved boxes to fill, nothing to wait for. It is the floor every other arm is measured against. */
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
window.__demo = { events: [], variant: 'vanilla' };
const rec = (name) => window.__demo.events.push({ name, t: performance.now() });

function decorateMain(main) {
  decorateIcons(main);
  decorateSections(main);
  decorateBlocks(main);
}

async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();
  const main = doc.querySelector('main');
  if (!main) return undefined;
  decorateMain(main);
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
  window.__demo.done = true;
}

loadPage();
