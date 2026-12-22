// A consent banner (CMP) tag. No Airlock connector exists for it, so it runs on the main thread in BOTH arms from
// this same file. It fetches its banner configuration from the vendor host (stub), reads the stored choice, and
// renders a fixed-position bar when there is none. The page's consent state is preset identically in every arm, so
// the banner is display-only here: it never gates the other tags.
import { CMP_COOKIE, HOSTS } from './tag-config.js';

const readChoice = (doc) => {
  const m = doc.cookie.match(new RegExp(`(?:^|; )${CMP_COOKIE}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
};

export async function installConsentBanner(win = window) {
  const doc = win.document;
  if (readChoice(doc)) return;
  let cfg;
  try {
    const res = await win.fetch(`${HOSTS.cmp}/banner-config.json`, { credentials: 'omit' });
    cfg = await res.json();
  } catch (e) {
    return;
  }
  const bar = doc.createElement('div');
  bar.setAttribute('role', 'dialog');
  bar.setAttribute('aria-label', cfg.title);
  bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;padding:12px 16px;background:#222;color:#fff;font:14px/1.4 sans-serif;display:flex;gap:12px;align-items:center;justify-content:space-between';
  const text = doc.createElement('span');
  text.textContent = cfg.message;
  const accept = doc.createElement('button');
  accept.textContent = cfg.accept;
  accept.addEventListener('click', () => {
    doc.cookie = `${CMP_COOKIE}=${encodeURIComponent('all')}; path=/; max-age=31536000; samesite=lax`;
    bar.remove();
  });
  bar.append(text, accept);
  doc.body.appendChild(bar);
}
