// The container tiers of the f-4g comparison, from one parameterised builder. S is the f-4f container (30 rules, 27 data elements, five tags).
// M and L add the tags listed in tag-config.js TIER_TAGS, filler data elements and rules, and `extModules` generated extension modules
// (the code an extension package ships: helpers, templates, validators), which bring the library to the target size. The counts and
// sizes are documented, with their basis and caveats, in docs/delivery/perf-072-08/f4g-realistic-launch.md.
import { TIER_TAGS } from '../../../third-party/tag-config.js';
import { dataElements as baseDataElements } from './data-elements.js';
import { rules as baseRules, consent } from './rules.js';
import { tags } from './extensions.js';
import { fillerDataElements, fillerRules } from './filler.js';

export const TIERS = {
  S: { rules: 30, dataElements: 27, extModules: 0 },
  M: { rules: 80, dataElements: 70, extModules: 80 },
  L: { rules: 200, dataElements: 150, extModules: 215 },
};

const tagRules = (list) => {
  const out = [];
  if (list.includes('linkedin')) {
    out.push({ name: 'LinkedIn: load Insight tag (base tag)', event: { type: 'dom-ready' }, conditions: [consent('advertising')], actions: [() => tags.linkedin.load()] });
    out.push({ name: 'LinkedIn: lead conversion', event: { type: 'click', selector: 'main a.cta' }, conditions: [consent('advertising')], actions: [() => tags.linkedin.lead()] });
  }
  if (list.includes('bing')) {
    out.push({ name: 'Bing UET: load tag (pageLoad)', event: { type: 'dom-ready' }, conditions: [consent('advertising')], actions: [() => tags.bing.load()] });
    out.push({ name: 'Bing UET: lead event', event: { type: 'click', selector: 'main a.cta' }, conditions: [consent('advertising')], actions: [() => tags.bing.lead()] });
  }
  if (list.includes('chat')) out.push({ name: 'Chat: load widget', event: { type: 'window-loaded' }, actions: [() => tags.chat.load()] });
  if (list.includes('video')) out.push({ name: 'Video analytics: load', event: { type: 'window-loaded' }, actions: [() => tags.video.load()] });
  return out;
};

export function buildContainer(tier = 'S') {
  const spec = TIERS[tier] || TIERS.S;
  const list = TIER_TAGS[tier] || TIER_TAGS.S;
  const extra = tagRules(list);
  const fillDes = fillerDataElements(Math.max(0, spec.dataElements - baseDataElements.length), 7001);
  const dataElements = [...baseDataElements, ...fillDes];
  const fill = fillerRules(Math.max(0, spec.rules - baseRules.length - extra.length), 7002, dataElements.map((d) => d.name));
  return { dataElements, rules: [...baseRules, ...extra, ...fill], extModules: spec.extModules };
}
