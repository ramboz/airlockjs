// The apex-domain probe, shared by core (bootAlloy) and the early head boot so both compute the same value from the same inputs (072-08 S6f f-4b).
// It reads only the page host and the granted cookie names, so the early key needs no apex member.
/**
 * The registrable domain the browser would accept a cookie for, found the way Alloy does: write a
 * probe cookie at each shorter host suffix and keep the first the real jar reads back. The chamber
 * has no public-suffix list, so it takes this answer instead of accepting every Domain attribute
 * (an `aem.page` write would otherwise "succeed" and Alloy would scope its state to a suffix the
 * browser rejects). Empty when there is no document.
 */
export function probeApexDomain(granted) {
  if (Array.isArray(granted) && !granted.includes("com.adobe.alloy.getTld")) return "";
  if (typeof document === "undefined" || typeof location === "undefined" || !location.hostname) return "";
  const parts = location.hostname.split(".");
  const name = "com.adobe.alloy.getTld";
  for (let i = parts.length - 1; i >= 0; i--) {
    const candidate = parts.slice(i).join(".");
    try {
      document.cookie = `${name}=1; domain=${candidate}`;
      if (document.cookie.includes(`${name}=1`)) {
        document.cookie = `${name}=; domain=${candidate}; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
        return candidate;
      }
    } catch { /* try the next suffix */ }
  }
  return "";
}
