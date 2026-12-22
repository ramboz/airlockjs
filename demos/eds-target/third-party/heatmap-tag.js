// A session-recording / heatmap tag, written the way these vendors ship: a small loader that injects the vendor
// recorder script (served by the local stub), which then watches the DOM and the pointer and posts batches. It has
// no Airlock connector, so it runs on the main thread in BOTH arms, from this same file.
import { HOSTS } from './tag-config.js';

export function installHeatmap(win = window) {
  const doc = win.document;
  const s = doc.createElement('script');
  s.async = true;
  s.src = `${HOSTS.heatmap}/recorder.js?site=demo`;
  doc.head.appendChild(s);
}
