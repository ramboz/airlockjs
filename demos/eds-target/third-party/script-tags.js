// Tags with no Airlock connector beyond the heatmap and the banner: a chat widget and a video-analytics script. Like heatmap-tag.js they inject the
// vendor script (served by the local stub) and run on the main thread in BOTH arms, from this same file.
import { HOSTS } from './tag-config.js';

const inject = (src, doc) => {
  const s = doc.createElement('script');
  s.async = true;
  s.src = src;
  doc.head.appendChild(s);
};
export const installChat = (win = window) => inject(`${HOSTS.chat}/widget.js?org=demo`, win.document);
export const installVideo = (win = window) => inject(`${HOSTS.video}/v.js?site=demo`, win.document);
