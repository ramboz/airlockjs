// 071-114: an init script that records every `document.cookie` write (the raw string) in `window.__cookieWrites`, installed in the page
// head before any other script so the apex-domain probe of stock Alloy and of the chamber's main-thread broker is seen. Test/harness code only.
export const COOKIE_HOOK_SCRIPT = `(() => {
  const d = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  window.__cookieWrites = [];
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get() { return d.get.call(document); },
    set(v) { window.__cookieWrites.push(String(v)); d.set.call(document, v); },
  });
})();`;

const PROBE_NAME = "com.adobe.alloy.getTld";

/** The writes that set or expire the apex probe cookie. */
export const probeWrites = (writes) => writes.filter((w) => w.split("=")[0].trim() === PROBE_NAME);

/** A write that expires its cookie: an empty value with an `expires` in the past or a non-positive `max-age`. */
export function isExpiry(write) {
  const maxAge = /max-age=(-?\d+)/i.exec(write);
  if (maxAge && Number(maxAge[1]) <= 0) return true;
  const expires = /expires=([^;]+)/i.exec(write);
  return !!expires && Date.parse(expires[1]) <= Date.now();
}
